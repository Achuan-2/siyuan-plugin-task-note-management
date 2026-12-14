import { generateRepeatInstances, resolveRepeatReminderTimes, addDaysToDate, getDaysDifference, getRelativeReminderWindow, withSubscribedReminderTimes } from "../components/dataManager/repeatUtils";
import { isOpenEndedStartDateTask } from "../utils/startDateOverdue";
import { shouldSkipReminderOnDate, type HolidayData } from "../utils/reminderSkipDate";
import {
    computeTimedTaskAdvanceOccurrences,
    getTimedTaskAdvanceLookAheadDays,
    type TimedTaskAdvanceReminderPreset,
} from "../utils/timedTaskAdvanceReminder";

export interface ReminderTimeScannerHost {
    settings: any;
    notifiedReminders: Map<string, boolean>;
    hasReminderNotified(key: string): Promise<boolean>;
    markReminderNotified(key: string): Promise<void>;
    showTimeReminder(
        reminder: any,
        triggerField?: 'time' | 'reminderTimes' | 'advance',
        triggeredTime?: string,
        advancePreset?: TimedTaskAdvanceReminderPreset
    ): Promise<void>;
}

/** 由内核统一判断到期规则，供生成调度计划和实际提醒事件使用。 */
export class ReminderTimeScanner {
    constructor(private readonly host: ReminderTimeScannerHost, private readonly translate: (key: string) => string) { }

    private canReminderNotifyOnDate(reminder: any, date: string, holidayData: HolidayData): boolean {
        return !shouldSkipReminderOnDate(reminder, date, this.host.settings, holidayData);
    }

    private hasTimedTaskTime(reminder: any): boolean {
        if (reminder?.time) return true;
        const instStates = reminder?.repeat?.instances;
        if (!instStates || typeof instStates !== 'object') return false;
        return Object.values(instStates).some((state: any) => state && !state.deleted && !!state.time);
    }

    private normalizeClock(value?: string): string | null {
        const { time } = this.extractDateAndTime(value);
        if (!time) return null;
        const parts = time.split(':');
        if (parts.length < 2) return null;
        return `${parts[0].padStart(2, '0')}:${parts[1].padStart(2, '0')}`;
    }

    private async triggerTimedTaskAdvanceReminders(
        target: any,
        anchorDate: string | undefined,
        targetId: string,
        today: string,
        currentTime: string | null,
        holidayData: HolidayData,
        explicitTodayTimes: Set<string>
    ): Promise<void> {
        if (!target?.time || !anchorDate) return;
        if (!this.canReminderNotifyOnDate(target, anchorDate, holidayData)) return;

        const occurrences = computeTimedTaskAdvanceOccurrences(anchorDate, target.time, this.host.settings);
        if (occurrences.length === 0) return;

        const currentNum = currentTime === null ? null : this.timeStringToNumber(currentTime);
        for (const occ of occurrences) {
            if (occ.date !== today) continue;
            if (explicitTodayTimes.has(occ.time)) continue;

            const reminderNum = this.timeStringToNumber(occ.dateTime);
            const notifyKey = `${targetId}_${today}_${occ.dateTime}_advance_${occ.preset}`;
            if (!this.host.notifiedReminders.has(notifyKey) && (currentNum === null || currentNum === reminderNum)) {
                if (await this.host.hasReminderNotified(notifyKey)) {
                    this.host.notifiedReminders.set(notifyKey, true);
                } else {
                    console.debug('checkTimeReminders - triggering advance reminder', {
                        id: targetId,
                        date: anchorDate,
                        time: target.time,
                        preset: occ.preset,
                        triggerTime: occ.dateTime,
                    });
                    await this.host.showTimeReminder(target, 'advance', occ.dateTime, occ.preset);
                    this.host.notifiedReminders.set(notifyKey, true);
                    await this.host.markReminderNotified(notifyKey);
                }
            }
        }
    }

    /** null 表示生成当天计划，使用相同规则收集所有到期时间，不触发真实通知。 */
    public async check(reminderData: any, today: string, currentTime: string | null, holidayData: HolidayData = {}) {
        try {
            for (const reminder of Object.values(reminderData)) {
                if (!reminder || typeof reminder !== 'object') continue;

                const reminderObj = withSubscribedReminderTimes(reminder as any);
                const hasDidaReminderSchedule = Array.isArray(reminderObj.didaReminderTimes);

                // 跳过已完成、已放弃或没有时间的提醒
                if (reminderObj.completed || reminderObj.manualDelete || reminderObj.kanbanStatus === 'abandoned') continue;
                if (!this.canReminderNotifyOnDate(reminderObj, today, holidayData)) continue;

                // 如果是跨天事件且今日已完成，跳过其所有通知提醒
                const checkStartDate = reminderObj.date || reminderObj.endDate;
                const checkEndDate = reminderObj.endDate || checkStartDate;
                const checkIsCrossDay = checkStartDate && checkEndDate && checkStartDate !== checkEndDate;
                if (checkIsCrossDay && reminderObj.dailyCompletions && reminderObj.dailyCompletions[today] === true) {
                    continue;
                }

                // 处理普通提醒
                if (!reminderObj.repeat?.enabled) {
                    // 普通（非重复）提醒：按字段分别处理 time 和 reminderTimes

                    // 计算任务的起止范围与开放式任务判定（对齐日历视图与 ReminderPanel）
                    const hasExplicitTaskDate = !!(reminderObj.date || reminderObj.endDate);
                    const isOpenEnded = isOpenEndedStartDateTask(reminderObj, this.host.settings);
                    const checkIsCrossDay = !!(reminderObj.date && reminderObj.endDate && reminderObj.endDate > reminderObj.date);

                    let inDateRange = false;
                    if (!hasExplicitTaskDate) {
                        inDateRange = true;
                    } else if (isOpenEnded) {
                        inDateRange = today >= reminderObj.date;
                    } else if (checkIsCrossDay) {
                        inDateRange = reminderObj.date <= today && today <= reminderObj.endDate;
                    } else {
                        const singleDate = reminderObj.date || reminderObj.endDate;
                        inDateRange = today === singleDate;
                    }

                    const explicitTodayTimes = new Set<string>();

                    // 检查 time 提醒
                    if (!hasDidaReminderSchedule && reminderObj.time && inDateRange) {
                        const normalizedTime = this.normalizeClock(reminderObj.time);
                        if (normalizedTime) explicitTodayTimes.add(normalizedTime);
                        const notifyKey = `${reminderObj.id}_${today}_${reminderObj.time}_time`;
                        if (!this.host.notifiedReminders.has(notifyKey) && this.shouldNotifyNow(reminderObj, today, currentTime, 'time')) {
                            // 二次检查持久化记录，防止多窗口并发
                            if (await this.host.hasReminderNotified(notifyKey)) {
                                this.host.notifiedReminders.set(notifyKey, true);
                            } else {
                                console.debug('checkTimeReminders - triggering time reminder', { id: reminderObj.id, date: reminderObj.date, time: reminderObj.time });
                                await this.host.showTimeReminder(reminderObj, 'time');
                                this.host.notifiedReminders.set(notifyKey, true);
                                await this.host.markReminderNotified(notifyKey);
                            }
                        }
                    }

                    // 检查 reminderTimes 提醒
                    if (reminderObj.reminderTimes && Array.isArray(reminderObj.reminderTimes)) {
                        for (const rtItem of reminderObj.reminderTimes) {
                            if (rtItem?.overrides?.[today]?.deleted) continue;
                            const rt = typeof rtItem === 'string' ? rtItem : rtItem.time;
                            const note = typeof rtItem === 'string' ? '' : rtItem.note;

                            const parsed = this.extractDateAndTime(rt);
                            const hasDate = !!parsed.date;

                            let shouldCheck = false;
                            if (hasDate) {
                                shouldCheck = (parsed.date === today);
                            } else {
                                shouldCheck = inDateRange;
                            }

                            if (shouldCheck) {
                                const normalizedRt = this.normalizeClock(rt);
                                if (normalizedRt) explicitTodayTimes.add(normalizedRt);
                                const notifyKey = `${reminderObj.id}_${today}_${rt}_reminderTimes`;
                                const currentNum = currentTime === null ? null : this.timeStringToNumber(currentTime);
                                const reminderNum = this.timeStringToNumber(rt);
                                // 只检测当前分钟，不检测过期提醒
                                if (!this.host.notifiedReminders.has(notifyKey) && (currentNum === null || currentNum === reminderNum)) {
                                    // 二次检查持久化记录
                                    if (await this.host.hasReminderNotified(notifyKey)) {
                                        this.host.notifiedReminders.set(notifyKey, true);
                                    } else {
                                        console.debug('checkTimeReminders - triggering reminderTimes reminder', { id: reminderObj.id, rt });
                                        const tempReminder = { ...reminderObj, note: note ? (reminderObj.note ? reminderObj.note + '\n' + note : note) : reminderObj.note };
                                        await this.host.showTimeReminder(tempReminder, 'reminderTimes', rt);
                                        this.host.notifiedReminders.set(notifyKey, true);
                                        await this.host.markReminderNotified(notifyKey);
                                    }
                                }
                            }
                        }
                    }

                    // 检查时间段任务全局提前提醒
                    if (!hasDidaReminderSchedule && reminderObj.time) {
                        const anchorDate = reminderObj.date || reminderObj.endDate;
                        const skipAdvanceForCompletedCrossDay = checkIsCrossDay && reminderObj.dailyCompletions?.[anchorDate] === true;
                        if (anchorDate && !skipAdvanceForCompletedCrossDay) {
                            await this.triggerTimedTaskAdvanceReminders(
                                reminderObj,
                                anchorDate,
                                reminderObj.id,
                                today,
                                currentTime,
                                holidayData,
                                explicitTodayTimes
                            );
                        }
                    }
                } else {
                    // 处理重复提醒
                    const relativeWindow = getRelativeReminderWindow(
                        reminderObj.didaReminderTimes, reminderObj.date, reminderObj.endDate,
                    );
                    const advanceLookAheadDays = (!hasDidaReminderSchedule && this.hasTimedTaskTime(reminderObj))
                        ? getTimedTaskAdvanceLookAheadDays(this.host.settings)
                        : 0;
                    const lookBackDays = relativeWindow.lookBackDays;
                    const lookAheadDays = Math.max(relativeWindow.lookAheadDays, advanceLookAheadDays);
                    const instancesStart = lookBackDays ? addDaysToDate(today, -lookBackDays) : today;
                    const instancesEnd = lookAheadDays ? addDaysToDate(today, lookAheadDays) : today;
                    let instances = generateRepeatInstances(reminderObj, instancesStart, instancesEnd, Math.max(100, lookBackDays + lookAheadDays + 1), {
                        settings: this.host.settings,
                        holidayData,
                        includePendingCompletionRepeat: true
                    });
                    const legacyInstanceStates = reminderObj.repeat.type === 'after-completion' ? {} : (reminderObj.repeat.instances || {});

                    // 额外处理：如果存在 repeat.instances，将那些被修改后日期落在扫描窗口内的实例也加入检查。
                    // 情形：原始实例键（例如 2025-12-01）被修改为另一个日期（例如 2025-12-05），当目标日期在扫描范围内时
                    // generateRepeatInstances 可能不会基于原始键生成该实例，因此需要显式加入被移动的实例。
                    try {
                        for (const [origKey, state] of Object.entries(legacyInstanceStates)) {
                            try {
                                if (!state || typeof state !== 'object') continue;
                                const stateObj = state as any;
                                if (!stateObj.date || stateObj.date < instancesStart || stateObj.date > instancesEnd) continue;
                                if (stateObj.deleted) continue;
                                const instanceId = `${reminderObj.id}_${origKey}`;
                                const exists = instances.some((it: any) => it.instanceId === instanceId);
                                if (exists) continue;

                                const constructed = {
                                    title: stateObj.title || reminderObj.title || this.translate('unnamedNote'),
                                    date: stateObj.date || today,
                                    time: stateObj.time !== undefined ? stateObj.time : reminderObj.time,
                                    endDate: stateObj.endDate !== undefined ? stateObj.endDate : reminderObj.endDate,
                                    endTime: stateObj.endTime !== undefined ? stateObj.endTime : reminderObj.endTime,
                                    reminderTimes: stateObj.reminderTimes !== undefined ? stateObj.reminderTimes : reminderObj.reminderTimes,
                                    customReminderPreset: stateObj.customReminderPreset !== undefined ? stateObj.customReminderPreset : reminderObj.customReminderPreset,
                                    instanceId: instanceId,
                                    originalId: reminderObj.id,
                                    isRepeatedInstance: true,
                                    completed: !!stateObj.completed,
                                    completedTime: stateObj.completed ? stateObj.completedTime : undefined,
                                    note: stateObj.note !== undefined ? stateObj.note : reminderObj.note,
                                    priority: stateObj.priority !== undefined ? stateObj.priority : reminderObj.priority,
                                    categoryId: stateObj.categoryId !== undefined ? stateObj.categoryId : reminderObj.categoryId,
                                    projectId: stateObj.projectId !== undefined ? stateObj.projectId : reminderObj.projectId
                                };

                                instances.push(constructed as any);
                            } catch (e) {
                                console.warn("Error processing repeat.instances", e);
                            }
                        }
                    } catch (e) {
                        console.warn("Error processing repeat.instances of recurring instance:", e);
                    }

                    // 将生成的实例与原始 reminderObj 合并，确保实例包含 title、note、priority 等字段
                    instances = instances.map((inst: any) => ({
                        ...reminderObj,
                        ...inst,
                        id: inst.instanceId,
                        isRepeatInstance: true,
                        originalId: inst.originalId || reminderObj.id
                    }));

                    const processedInstanceIds = new Set<string>();

                    for (const instance of instances) {
                        const instanceId = instance.instanceId || (instance as any).id;
                        processedInstanceIds.add(instanceId);
                        const originalInstanceDate = (instanceId && instanceId.includes('_'))
                            ? instanceId.split('_').pop()
                            : instance.date;
                        // 重复实例已完成（含每日完成标记）时，不应再触发时间提醒
                        if (instance.completed || (originalInstanceDate && reminderObj.dailyCompletions?.[originalInstanceDate])) {
                            continue;
                        }
                        if (!this.canReminderNotifyOnDate(instance, today, holidayData)) {
                            continue;
                        }

                        const instStartDate = instance.date;
                        const instEndDate = instance.endDate || instStartDate;
                        const isInstanceDueToday = !instStartDate || (instStartDate <= today && today <= instEndDate);
                        const explicitTodayTimes = new Set<string>();

                        // 检查实例是否需要提醒
                        // 时间提醒（仅当实例发生日在今天或跨天覆盖今天时触发）
                        if (!hasDidaReminderSchedule && instance.time && isInstanceDueToday) {
                            const normalizedTime = this.normalizeClock(instance.time);
                            if (normalizedTime) explicitTodayTimes.add(normalizedTime);
                            const notifyKey = `${instanceId}_${today}_${instance.time}_time`;
                            if (!this.host.notifiedReminders.has(notifyKey) && this.shouldNotifyNow(instance, today, currentTime, 'time')) {
                                // 二次检查持久化记录
                                if (await this.host.hasReminderNotified(notifyKey)) {
                                    this.host.notifiedReminders.set(notifyKey, true);
                                } else {
                                    console.debug('checkTimeReminders - triggering repeat instance time reminder', { id: instanceId, date: instance.date, time: instance.time });
                                    await this.host.showTimeReminder(instance, 'time');
                                    this.host.notifiedReminders.set(notifyKey, true);
                                    await this.host.markReminderNotified(notifyKey);
                                }
                            }
                        }

                        // reminderTimes 实例提醒
                        if (instance.reminderTimes && Array.isArray(instance.reminderTimes)) {
                            for (const rtItem of instance.reminderTimes) {
                                if (rtItem?.overrides?.[today]?.deleted) continue;
                                const rt = typeof rtItem === 'string' ? rtItem : rtItem.time;

                                const parsed = this.extractDateAndTime(rt);
                                if (parsed.date && parsed.date !== today) continue;
                                if (!parsed.date && !isInstanceDueToday) continue;

                                const normalizedRt = this.normalizeClock(rt);
                                if (normalizedRt) explicitTodayTimes.add(normalizedRt);

                                const currentNum = currentTime === null ? null : this.timeStringToNumber(currentTime);
                                const reminderNum = this.timeStringToNumber(rt);

                                // 只检测当前分钟，不检测过期提醒
                                const notifyKey = `${instanceId}_${today}_${rt}_reminderTimes`;
                                if (!this.host.notifiedReminders.has(notifyKey) && (currentNum === null || currentNum === reminderNum)) {
                                    // 二次检查持久化记录
                                    if (await this.host.hasReminderNotified(notifyKey)) {
                                        this.host.notifiedReminders.set(notifyKey, true);
                                    } else {
                                        console.debug('checkTimeReminders - triggering repeat instance reminderTimes reminder', { id: instanceId, rt });
                                        await this.host.showTimeReminder(instance, 'reminderTimes', rt);
                                        this.host.notifiedReminders.set(notifyKey, true);
                                        await this.host.markReminderNotified(notifyKey);
                                    }
                                }
                            }
                        }

                        // 时间段任务全局提前提醒
                        if (!hasDidaReminderSchedule && instance.time && instance.date) {
                            await this.triggerTimedTaskAdvanceReminders(
                                instance,
                                instance.date,
                                instanceId,
                                today,
                                currentTime,
                                holidayData,
                                explicitTodayTimes
                            );
                        }
                    }

                    // 额外扫描 repeat.instances：处理实例级自定义提醒中的“指定日期”（可前可后），
                    // 以及“提前 x 天”等相对提醒。只要实例未完成，即使实例发生日不是今天，也应在提醒日当天触发。
                    try {
                        for (const [origKey, state] of Object.entries(legacyInstanceStates)) {
                            try {
                                if (!state || typeof state !== 'object') continue;
                                const stateObj = state as any;
                                if (stateObj.deleted || stateObj.date === null) continue;
                                if (stateObj.completed) continue;
                                if (reminderObj.dailyCompletions?.[origKey]) continue;
                                if (!stateObj.reminderTimes || !Array.isArray(stateObj.reminderTimes) || stateObj.reminderTimes.length === 0) continue;

                                const instanceId = `${reminderObj.id}_${origKey}`;
                                if (processedInstanceIds.has(instanceId)) continue;

                                const instanceDate = stateObj.date || origKey;
                                const instanceEndDate = stateObj.endDate !== undefined
                                    ? stateObj.endDate
                                    : (reminderObj.endDate && reminderObj.date
                                        ? addDaysToDate(instanceDate, getDaysDifference(reminderObj.date, reminderObj.endDate))
                                        : undefined);

                                const resolvedTimes = resolveRepeatReminderTimes(
                                    stateObj.reminderTimes,
                                    instanceDate,
                                    instanceEndDate,
                                    reminderObj.date,
                                    reminderObj.endDate
                                );
                                if (!resolvedTimes || resolvedTimes.length === 0) continue;

                                const matchingItems = resolvedTimes.filter((rt: any) => {
                                    const parsed = this.extractDateAndTime(rt.time);
                                    return parsed.date === today;
                                });
                                if (matchingItems.length === 0) continue;

                                const constructed: any = {
                                    ...reminderObj,
                                    ...stateObj,
                                    id: instanceId,
                                    instanceId,
                                    originalId: reminderObj.id,
                                    isRepeatInstance: true,
                                    date: instanceDate,
                                    endDate: instanceEndDate,
                                    reminderTimes: matchingItems
                                };
                                if (!this.canReminderNotifyOnDate(constructed, today, holidayData)) continue;

                                for (const rtItem of matchingItems) {
                                    const rt = typeof rtItem === 'string' ? rtItem : rtItem.time;
                                    const note = typeof rtItem === 'string' ? '' : rtItem.note;

                                    const parsed = this.extractDateAndTime(rt);
                                    if (parsed.date && parsed.date !== today) continue;

                                    const currentNum = currentTime === null ? null : this.timeStringToNumber(currentTime);
                                    const reminderNum = this.timeStringToNumber(rt);

                                    const notifyKey = `${instanceId}_${today}_${rt}_reminderTimes`;
                                    if (!this.host.notifiedReminders.has(notifyKey) && (currentNum === null || currentNum === reminderNum)) {
                                        if (await this.host.hasReminderNotified(notifyKey)) {
                                            this.host.notifiedReminders.set(notifyKey, true);
                                        } else {
                                            console.debug('checkTimeReminders - triggering repeat instance reminderTimes reminder (state scan)', { id: instanceId, rt });
                                            const tempReminder = { ...constructed, note: note ? (constructed.note ? constructed.note + '\n' + note : note) : constructed.note };
                                            await this.host.showTimeReminder(tempReminder, 'reminderTimes', rt);
                                            this.host.notifiedReminders.set(notifyKey, true);
                                            await this.host.markReminderNotified(notifyKey);
                                        }
                                    }
                                }
                            } catch (e) {
                                console.warn("Error scanning custom reminders in repeat.instances", e);
                            }
                        }
                    } catch (e) {
                        console.warn("Error scanning custom reminders for recurring instances:", e);
                    }
                }
            }

        } catch (error) {
            console.error("Failed to check time reminders:", error);
        }
    }

    private shouldNotifyNow(reminder: any, today: string, currentTime: string | null, timeField: 'time' = 'time'): boolean {
        // 不在此处强制检查日期，调用方负责判断提醒是否在当天或范围内。

        // 必须有时间字段
        if (!reminder[timeField]) return false;

        // 比较当前时间和提醒时间（支持带日期的自定义提醒）
        const rawReminderTime = reminder[timeField];
        const parsed = this.extractDateAndTime(rawReminderTime);

        // 如果提醒时间包含日期并且不是今天，则不触发
        if (parsed.date && parsed.date !== today) {
            console.debug('shouldNotifyNow - date does not match today, skip', parsed.date, 'today:', today, 'id:', reminder.id, 'field:', timeField);
            return false;
        }

        // 如果没有有效的 time 部分（比如只有日期，或解析失败），则视为非时间提醒，不触发此函数
        if (!parsed.time) {
            console.debug('shouldNotifyNow - no valid time component, skip', rawReminderTime, 'id:', reminder.id);
            return false;
        }

        if (currentTime === null) return true;
        const currentTimeNumber = this.timeStringToNumber(currentTime);
        const reminderTimeNumber = this.timeStringToNumber(rawReminderTime);
        // 只检测当前分钟的提醒，不检测过期提醒（精确匹配）
        const shouldNotify = currentTimeNumber === reminderTimeNumber;
        if (shouldNotify) {
            console.debug('shouldNotifyNow - trigger:', timeField, 'reminderId:', reminder.id, 'currentTime:', currentTime, 'reminderTime:', reminder[timeField]);
        }
        return shouldNotify;
    }

    private extractDateAndTime(value?: string): { date?: string | null, time?: string | null } {
        if (!value || typeof value !== 'string') return { date: null, time: null };
        if (value.includes('T')) {
            const [datePart, timePart] = value.split('T');
            if (!timePart) return { date: datePart, time: null };
            const time = timePart.split(':').slice(0, 2).join(':');
            return { date: datePart, time };
        }
        if (value.includes(' ')) {
            const [datePart, timePart] = value.split(' ');
            const time = (timePart || '').split(':').slice(0, 2).join(':') || null;
            return { date: datePart, time };
        }
        if (value.split(':').length >= 2) {
            return { date: null, time: value.split(':').slice(0, 2).join(':') };
        }
        return { date: null, time: null };
    }

    private timeStringToNumber(timeString: string): number {
        if (!timeString) return 0;
        const { time } = this.extractDateAndTime(timeString) || { time: null };
        if (!time) return 0;
        const parts = time.split(':');
        if (parts.length < 2) return 0;
        const hours = parseInt(parts[0], 10);
        const minutes = parseInt(parts[1], 10);
        if (isNaN(hours) || isNaN(minutes)) return 0;
        return hours * 100 + minutes;
    }
}
