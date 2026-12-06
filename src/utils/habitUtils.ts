import { getMonthlyWeekRules, getMonthlyWeekdayDate, type MonthlyRepeatFields } from "./monthlyRepeat";
import type { HolidayData, ReminderSkipWeekendMode } from "./reminderSkipDate";

export function normalizeReminderSkipWeekendMode(value: any): ReminderSkipWeekendMode | undefined {
    if (value === true) return 'saturdaySunday';
    if (value === false) return 'none';
    if (typeof value !== 'string') return undefined;

    switch (value) {
        case 'none':
        case 'saturdaySunday':
        case 'saturday':
        case 'sunday':
            return value;
        case 'both':
        case 'weekend':
        case 'weekends':
            return 'saturdaySunday';
        default:
            return undefined;
    }
}

function isWeekendSkippedDate(dateStr: string | undefined, mode: ReminderSkipWeekendMode): boolean {
    if (!dateStr || mode === 'none') return false;
    const date = new Date(`${dateStr}T00:00:00`);
    if (isNaN(date.getTime())) return false;
    const day = date.getDay();
    if (mode === 'saturdaySunday') return day === 0 || day === 6;
    if (mode === 'saturday') return day === 6;
    if (mode === 'sunday') return day === 0;
    return false;
}

function isHolidayDate(dateStr: string | undefined, holidayData?: HolidayData): boolean {
    if (!dateStr || !holidayData) return false;
    const holiday = holidayData[dateStr];
    if (!holiday) return false;
    if (typeof holiday === 'string') return true;
    return holiday.type !== 'workday';
}

export type HabitGoalType = "count" | "pomodoro" | "either";
export type HabitSkippedDateAction = "skip" | "postpone";

export interface HabitScheduleOptions {
    holidayData?: HolidayData;
}

// 自动打卡的来源标识已写入历史记录，必须固定，不能随界面语言翻译。
export const POMODORO_TARGET_AUTO_CHECKIN_MEANING = "番茄达标自动补录";
export const POMODORO_PER_SESSION_AUTO_CHECKIN_MEANING = "自动番茄打卡";

export type HabitFrequencyType = "daily" | "weekly" | "monthly" | "yearly" | "ebbinghaus" | "custom" | "none";

export type HabitMemoSyncMode = "none" | "checkin" | "note";

export type HabitCheckInDaysMode = "streak" | "total";

export const HABIT_FILTER_OPTIONS = [
    ['today', 'filterTodayPending'],
    ['todayCompleted', 'filterTodayCompleted'],
    ['yesterdayCompleted', 'filterYesterdayCompleted'],
    ['tomorrow', 'filterTomorrow'],
    ['noFixedFrequency', 'filterNoFixedFrequencyHabits'],
    ['all', 'filterAll'],
    ['ended', 'filterEnded'],
    ['abandoned', 'filterAbandoned'],
] as const;

export type HabitFilter = typeof HABIT_FILTER_OPTIONS[number][0];
export const DEFAULT_HABIT_FILTER = HABIT_FILTER_OPTIONS[0][0];
export const TODAY_COMPLETED_HABIT_GROUP_ID = '__today_completed__';

export interface HabitFrequencyLike extends MonthlyRepeatFields {
    type?: HabitFrequencyType;
    interval?: number;
    weekdays?: number[];
    monthDays?: number[];
    months?: number[];
}

export interface HabitReminderTimeEntry {
    time: string;
    endTime?: string;
    note?: string;
}

export interface HabitReminderTimeModification {
    reminderTimes?: (string | HabitReminderTimeEntry)[];
    modifiedAt?: string;
}

export interface HabitLike {
    id?: string;
    abandoned?: boolean;
    startDate?: string;
    endDate?: string;
    target?: number;
    goalType?: HabitGoalType;
    pomodoroTargetHours?: number;
    pomodoroTargetMinutes?: number;
    frequency?: HabitFrequencyLike;
    reminderTime?: string;
    reminderTimes?: (string | HabitReminderTimeEntry)[];
    reminderTimeModifications?: {
        [date: string]: HabitReminderTimeModification;
    };
    reminderSkipWeekendMode?: ReminderSkipWeekendMode;
    reminderSkipHolidays?: boolean;
    skippedDateAction?: HabitSkippedDateAction;
    url?: string;
    habitMemoSyncMode?: HabitMemoSyncMode;
    habitMemoBlockId?: string;
    checkIns?: {
        [date: string]: {
            count?: number;
        };
    };
}

export interface HabitEmojiConfig {
    emoji: string;
    meaning: string;
    value?: number;
    group?: string;
    promptNote?: boolean;
    countsAsSuccess?: boolean;
    // Legacy flag kept for old data; new sync behavior is controlled by Habit.habitMemoSyncMode.
    syncMemoToBlock?: boolean;
    // Optional per-option override. Empty means use Habit.habitMemoBlockId.
    memoBlockId?: string;
}

export interface HabitCheckInEntry {
    emoji: string;
    timestamp: string;
    note?: string;
    meaning?: string;
    group?: string;
    memoBlockId?: string;
    memoSyncKey?: string;
}

export interface HabitCheckIn {
    count: number;
    status: string[];
    timestamp: string;
    entries?: HabitCheckInEntry[];
}

export interface Habit extends HabitLike {
    id: string;
    title: string;
    icon?: string;
    color?: string;
    note?: string;
    blockId?: string;
    url?: string;
    habitMemoSyncMode?: HabitMemoSyncMode;
    habitMemoBlockId?: string;
    target: number;
    goalType?: HabitGoalType;
    pomodoroTargetHours?: number;
    pomodoroTargetMinutes?: number;
    autoCheckInAfterPomodoro?: boolean;
    autoCheckInEmoji?: string;
    checkInButtonType?: 'pomodoro' | 'countup';
    frequency: HabitFrequencyLike & {
        type: HabitFrequencyType;
    };
    startDate: string;
    endDate?: string;
    reminderTime?: string;
    reminderTimes?: (string | HabitReminderTimeEntry)[];
    reminderTimeModifications?: {
        [date: string]: HabitReminderTimeModification;
    };
    reminderSkipWeekendMode?: ReminderSkipWeekendMode;
    reminderSkipHolidays?: boolean;
    skippedDateAction?: HabitSkippedDateAction;
    groupId?: string;
    priority?: 'high' | 'medium' | 'low' | 'none';
    checkInEmojis: HabitEmojiConfig[];
    checkIns: {
        [date: string]: HabitCheckIn;
    };
    hasNotify?: { [date: string]: boolean | { [time: string]: boolean } };
    totalCheckIns: number;
    createdAt: string;
    updatedAt: string;
    hideCheckedToday?: boolean;
    sort?: number;
    abandoned?: boolean;
}

export function getHabitGoalType(habit: HabitLike): HabitGoalType {
    return habit?.goalType === "either" ? "either" : habit?.goalType === "pomodoro" ? "pomodoro" : "count";
}

export function hasHabitPomodoroGoal(habit: HabitLike): boolean {
    return getHabitGoalType(habit) !== "count";
}

export function getHabitPomodoroTargetMinutes(habit: HabitLike): number {
    const hours = Math.max(0, Number(habit?.pomodoroTargetHours) || 0);
    const minutes = Math.max(0, Number(habit?.pomodoroTargetMinutes) || 0);
    const total = (hours * 60) + minutes;
    if (total > 0) return total;
    // 组合目标的 target 保存次数，不能作为番茄分钟数的回退值。
    if (getHabitGoalType(habit) === "either") return 30;
    return Math.max(1, Number(habit?.target) || 1);
}

function addDaysToDateString(date: string, days: number): string {
    const [year, month, day] = date.split('-').map(Number);
    const value = new Date(Date.UTC(year, month - 1, day));
    value.setUTCDate(value.getUTCDate() + days);
    return [
        value.getUTCFullYear(),
        String(value.getUTCMonth() + 1).padStart(2, '0'),
        String(value.getUTCDate()).padStart(2, '0')
    ].join('-');
}

export function getHabitSkipWeekendMode(habit?: HabitLike | null): ReminderSkipWeekendMode {
    return normalizeReminderSkipWeekendMode(habit?.reminderSkipWeekendMode) || "none";
}

export function getHabitSkipHolidays(habit?: HabitLike | null): boolean {
    return habit?.reminderSkipHolidays === true;
}

export function getHabitSkippedDateAction(habit?: HabitLike | null): HabitSkippedDateAction {
    return habit?.skippedDateAction === "postpone" ? "postpone" : "skip";
}

export function hasHabitSkipConfig(habit?: HabitLike | null): boolean {
    return getHabitSkipWeekendMode(habit) !== "none" || getHabitSkipHolidays(habit);
}

export function isHabitDateSkipped(habit: HabitLike, date: string, holidayData?: HolidayData): boolean {
    if (!date || habit?.frequency?.type === "none") return false;
    if (isWeekendSkippedDate(date, getHabitSkipWeekendMode(habit))) return true;
    if (getHabitSkipHolidays(habit) && isHolidayDate(date, holidayData)) return true;
    return false;
}

function isDateWithinHabitBounds(habit: HabitLike, date: string): boolean {
    if (!date) return false;
    if (habit?.startDate && habit.startDate > date) return false;
    if (habit?.endDate && habit.endDate < date) return false;
    return true;
}

function matchesHabitBaseFrequency(habit: HabitLike, date: string): boolean {
    const frequency = habit?.frequency || { type: "daily" as HabitFrequencyType };
    const checkDate = new Date(`${date}T00:00:00`);
    const startDate = new Date(`${habit?.startDate || date}T00:00:00`);
    if (Number.isNaN(checkDate.getTime()) || Number.isNaN(startDate.getTime())) return false;

    switch (frequency.type) {
        case "none":
            // 仅记录实际发生的打卡，不生成应打卡日期。
            return false;
        case "daily":
            if (frequency.interval) {
                const daysDiff = Math.floor((checkDate.getTime() - startDate.getTime()) / 86400000);
                return daysDiff >= 0 && daysDiff % frequency.interval === 0;
            }
            return true;

        case "weekly":
            if (frequency.weekdays && frequency.weekdays.length > 0) {
                return frequency.weekdays.includes(checkDate.getDay());
            }
            if (frequency.interval) {
                const weeksDiff = Math.floor((checkDate.getTime() - startDate.getTime()) / (86400000 * 7));
                return weeksDiff >= 0 && weeksDiff % frequency.interval === 0 && checkDate.getDay() === startDate.getDay();
            }
            return checkDate.getDay() === startDate.getDay();

        case "monthly": {
            // 日期字符串表示本地日历日，按本地午夜解析，避免负时区落到前一天。
            const monthsDiff = (checkDate.getFullYear() - startDate.getFullYear()) * 12 +
                checkDate.getMonth() - startDate.getMonth();
            const interval = Math.max(1, Math.floor(frequency.interval || 1));
            if (date < (habit.startDate || date) || monthsDiff % interval !== 0) return false;
            if (frequency.monthlyRepeatMode === 'weekday') {
                return getMonthlyWeekRules(frequency).some(rule => getMonthlyWeekdayDate(
                    checkDate.getFullYear(), checkDate.getMonth(), rule.order, rule.weekday
                ) === checkDate.getDate());
            }
            if (frequency.monthDays && frequency.monthDays.length > 0) {
                return frequency.monthDays.includes(checkDate.getDate());
            }
            return checkDate.getDate() === startDate.getDate();
        }

        case "yearly":
            if (frequency.months && frequency.months.length > 0) {
                if (!frequency.months.includes(checkDate.getMonth() + 1)) return false;
                if (frequency.monthDays && frequency.monthDays.length > 0) {
                    return frequency.monthDays.includes(checkDate.getDate());
                }
                return checkDate.getDate() === startDate.getDate();
            }
            if (frequency.interval) {
                const yearsDiff = checkDate.getFullYear() - startDate.getFullYear();
                return yearsDiff >= 0 &&
                    yearsDiff % frequency.interval === 0 &&
                    checkDate.getMonth() === startDate.getMonth() &&
                    checkDate.getDate() === startDate.getDate();
            }
            return checkDate.getMonth() === startDate.getMonth() &&
                checkDate.getDate() === startDate.getDate();

        case "ebbinghaus":
            const ebbinghausDaysDiff = Math.floor((checkDate.getTime() - startDate.getTime()) / 86400000);
            const ebbinghausPattern = [1, 2, 4, 7, 15];
            const maxPatternDay = 15;
            if (ebbinghausDaysDiff < 0) return false;
            if (ebbinghausDaysDiff === 0) return true;
            if (ebbinghausPattern.includes(ebbinghausDaysDiff)) return true;
            return ebbinghausDaysDiff > maxPatternDay && (ebbinghausDaysDiff - maxPatternDay) % 15 === 0;

        case "custom":
            if (frequency.weekdays && frequency.weekdays.length > 0) {
                return frequency.weekdays.includes(checkDate.getDay());
            }
            if (frequency.monthDays && frequency.monthDays.length > 0) {
                return frequency.monthDays.includes(checkDate.getDate());
            }
            return true;

        default:
            return true;
    }
}

function hasPostponedHabitOccurrenceOnDate(habit: HabitLike, date: string, holidayData?: HolidayData): boolean {
    if (!date || habit?.frequency?.type === "none") return false;
    if (!hasHabitSkipConfig(habit) || getHabitSkippedDateAction(habit) !== "postpone") return false;
    if (isHabitDateSkipped(habit, date, holidayData)) return false;
    if (habit?.startDate && date < habit.startDate) return false;

    // 顺延只可能来自紧邻 date 之前的连续跳过区间，遇到第一个非跳过日即可停止。
    let cursor = addDaysToDateString(date, -1);
    for (let step = 0; step < 365; step++) {
        if (habit?.startDate && cursor < habit.startDate) break;
        if (!isHabitDateSkipped(habit, cursor, holidayData)) break;
        if (isDateWithinHabitBounds(habit, cursor) && matchesHabitBaseFrequency(habit, cursor)) {
            return true;
        }
        cursor = addDaysToDateString(cursor, -1);
    }
    return false;
}

export function getHabitEffectiveEndDate(habit: HabitLike, holidayData?: HolidayData): string | undefined {
    if (!habit?.endDate) return undefined;
    if (habit.frequency?.type === "none") return habit.endDate;
    if (!hasHabitSkipConfig(habit) || getHabitSkippedDateAction(habit) !== "postpone") {
        return habit.endDate;
    }
    if (!isHabitDateSkipped(habit, habit.endDate, holidayData)) {
        return habit.endDate;
    }
    let candidate = addDaysToDateString(habit.endDate, 1);
    for (let step = 0; step < 365; step++) {
        if (!isHabitDateSkipped(habit, candidate, holidayData)) {
            return hasPostponedHabitOccurrenceOnDate(habit, candidate, holidayData) ? candidate : habit.endDate;
        }
        candidate = addDaysToDateString(candidate, 1);
    }
    return habit.endDate;
}

export function isHabitActiveOnDate(habit: HabitLike, date: string, options?: HabitScheduleOptions): boolean {
    if (!date) return false;
    if (habit?.startDate && habit.startDate > date) return false;
    if (habit?.endDate && habit.endDate < date) {
        return hasPostponedHabitOccurrenceOnDate(habit, date, options?.holidayData);
    }
    return true;
}

export function shouldCheckInOnDate(habit: HabitLike, date: string, options?: HabitScheduleOptions): boolean {
    if (!date || habit?.frequency?.type === "none") return false;
    if (!hasHabitSkipConfig(habit)) {
        return matchesHabitBaseFrequency(habit, date);
    }
    const holidayData = options?.holidayData;
    if (isHabitDateSkipped(habit, date, holidayData)) {
        return false;
    }
    if (isDateWithinHabitBounds(habit, date) && matchesHabitBaseFrequency(habit, date)) {
        return true;
    }
    if (getHabitSkippedDateAction(habit) === "postpone") {
        return hasPostponedHabitOccurrenceOnDate(habit, date, holidayData);
    }
    return false;
}

export interface HabitProgress {
    current: number;
    target: number;
    count: { current: number; target: number };
    pomodoro: { current: number; target: number };
}

export function getHabitProgressOnDate(
    habit: HabitLike,
    date: string,
    options?: {
        getPomodoroFocusMinutes?: (habitId: string, logicalDate: string) => number;
    }
): HabitProgress {
    const goalType = getHabitGoalType(habit);
    const count = {
        current: goalType === "either" ? getHabitSuccessfulCheckInCount(habit as Habit, date) : (habit?.checkIns?.[date]?.count || 0),
        target: Math.max(1, Number(habit?.target) || 1)
    };
    const pomodoro = {
        current: hasHabitPomodoroGoal(habit) && habit?.id && options?.getPomodoroFocusMinutes
            ? (options.getPomodoroFocusMinutes(habit.id, date) || 0) : 0,
        target: getHabitPomodoroTargetMinutes(habit)
    };
    if (goalType === "either") {
        // 使用较高的达标比例；两项不足的进度不能相加成为完成。
        return { current: Math.max(count.current / count.target, pomodoro.current / pomodoro.target), target: 1, count, pomodoro };
    }
    const progress = goalType === "pomodoro" ? pomodoro : count;
    return { ...progress, count, pomodoro };
}

export function isHabitCompletedOnDate(
    habit: HabitLike,
    date: string,
    options?: {
        getPomodoroFocusMinutes?: (habitId: string, logicalDate: string) => number;
    }
): boolean {
    const { current, target } = getHabitProgressOnDate(habit, date, options);
    return current >= target;
}

export function isHabitCheckInDayComplete(
    habit: Habit,
    date: string,
    options?: {
        getPomodoroFocusMinutes?: (habitId: string, logicalDate: string) => number;
    }
): boolean {
    if (hasHabitPomodoroGoal(habit)) {
        return isHabitCompletedOnDate(habit, date, options);
    }

    return getHabitSuccessfulCheckInCount(habit, date) >= Math.max(1, Number(habit.target) || 1);
}

export function getHabitSuccessfulCheckInCount(habit: Habit, date: string): number {
    const checkIn = habit?.checkIns?.[date];
    if (!checkIn) return 0;

    const emojis = Array.isArray(checkIn.entries) && checkIn.entries.length > 0
        ? checkIn.entries.map(entry => entry.emoji).filter(Boolean)
        : (checkIn.status || []).filter(Boolean);
    const successCount = emojis.length > 0
        ? emojis.filter(emoji => {
            const config = habit.checkInEmojis?.find(item => item.emoji === emoji);
            return config ? config.countsAsSuccess !== false : true;
        }).length
        : Math.max(0, Number(checkIn.count) || 0);

    return successCount;
}

function getPreviousDateString(date: string): string {
    const [year, month, day] = date.split('-').map(Number);
    const value = new Date(Date.UTC(year, month - 1, day));
    value.setUTCDate(value.getUTCDate() - 1);
    return [
        value.getUTCFullYear(),
        String(value.getUTCMonth() + 1).padStart(2, '0'),
        String(value.getUTCDate()).padStart(2, '0')
    ].join('-');
}

export function getHabitCompletedDaysCount(
    habit: Habit,
    options?: {
        getPomodoroFocusMinutes?: (habitId: string, logicalDate: string) => number;
    }
): number {
    return Object.keys(habit?.checkIns || {}).filter(date =>
        isHabitCheckInDayComplete(habit, date, options)
    ).length;
}

export function getHabitStreakDays(
    habit: Habit,
    asOfDate: string,
    options?: {
        getPomodoroFocusMinutes?: (habitId: string, logicalDate: string) => number;
        holidayData?: HolidayData;
    }
): number {
    if (habit.frequency?.type === "none") return 0;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(asOfDate)) return 0;

    const startDate = habit?.startDate || asOfDate;
    const effectiveEndDate = getHabitEffectiveEndDate(habit, options?.holidayData);
    let cursor = effectiveEndDate && effectiveEndDate < asOfDate ? effectiveEndDate : asOfDate;
    if (cursor < startDate) return 0;

    let streak = 0;
    while (cursor >= startDate) {
        if (isHabitActiveOnDate(habit, cursor, options) && shouldCheckInOnDate(habit, cursor, options)) {
            if (isHabitCheckInDayComplete(habit, cursor, options)) {
                streak++;
            } else if (cursor !== asOfDate) {
                break;
            }
            // 今天仍有时间完成，因此今天未打卡暂不打断此前的连续记录。
        }
        cursor = getPreviousDateString(cursor);
    }

    return streak;
}

function normalizeHabitReminderTimes(
    reminderTimes?: (string | HabitReminderTimeEntry)[],
    reminderTime?: string
): HabitReminderTimeEntry[] {
    const entries: HabitReminderTimeEntry[] = [];
    if (Array.isArray(reminderTimes) && reminderTimes.length > 0) {
        for (const rt of reminderTimes) {
            if (typeof rt === "string") {
                entries.push({ time: rt });
            } else if (rt && typeof rt === "object" && typeof rt.time === "string" && rt.time) {
                entries.push({
                    time: rt.time,
                    endTime: typeof rt.endTime === "string" ? rt.endTime : undefined,
                    note: rt.note
                });
            }
        }
        return entries;
    }

    if (reminderTime) {
        entries.push({ time: reminderTime });
    }
    return entries;
}

export function getHabitReminderTimes(habit: HabitLike): HabitReminderTimeEntry[] {
    if (habit.frequency?.type === "none") return [];
    return normalizeHabitReminderTimes(habit?.reminderTimes, habit?.reminderTime);
}

export function getHabitReminderTimesForDate(habit: HabitLike, date: string): HabitReminderTimeEntry[] {
    if (habit.frequency?.type === "none") return [];
    const modification = date ? habit?.reminderTimeModifications?.[date] : undefined;
    if (modification && Array.isArray(modification.reminderTimes)) {
        return normalizeHabitReminderTimes(modification.reminderTimes);
    }
    return getHabitReminderTimes(habit);
}

function parseHabitReminderClock(raw?: string): { date?: string; time: string; minutes: number } | null {
    if (!raw || typeof raw !== "string") return null;
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const match = trimmed.match(/^(?:(\d{4}-\d{2}-\d{2})[T ])?(\d{1,2}):(\d{2})(?::\d{2})?$/);
    if (!match) return null;
    const hour = Number(match[2]);
    const minute = Number(match[3]);
    if (!Number.isInteger(hour) || !Number.isInteger(minute) || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
        return null;
    }
    return {
        date: match[1] || undefined,
        time: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
        minutes: hour * 60 + minute
    };
}

export function isHabitReminderTimeCrossDay(entry?: HabitReminderTimeEntry | null): boolean {
    if (!entry?.time || !entry?.endTime) return false;
    const start = parseHabitReminderClock(entry.time);
    const end = parseHabitReminderClock(entry.endTime);
    if (!start || !end) return false;
    if (start.date && end.date) {
        return end.date > start.date;
    }
    return end.minutes < start.minutes;
}

export interface ResolvedHabitReminderTimeRange {
    startDate: string;
    startTime: string;
    endDate: string;
    endTime: string;
    isCrossDay: boolean;
    start: Date;
    end: Date;
}

export function resolveHabitReminderTimeRange(
    dateStr: string,
    entry: HabitReminderTimeEntry,
    defaultDurationMinutes: number = 15
): ResolvedHabitReminderTimeRange | null {
    const parsedStart = parseHabitReminderClock(entry?.time);
    if (!parsedStart) return null;
    const startDate = parsedStart.date || dateStr;
    if (!startDate) return null;
    const start = new Date(`${startDate}T${parsedStart.time}:00`);
    if (Number.isNaN(start.getTime())) return null;

    let end: Date | null = null;
    let endDate = startDate;
    let endTime = parsedStart.time;
    let isCrossDay = false;

    if (entry.endTime) {
        const parsedEnd = parseHabitReminderClock(entry.endTime);
        if (parsedEnd) {
            if (parsedEnd.date) {
                const candidate = new Date(`${parsedEnd.date}T${parsedEnd.time}:00`);
                if (!Number.isNaN(candidate.getTime()) && candidate > start) {
                    end = candidate;
                    endDate = parsedEnd.date;
                    endTime = parsedEnd.time;
                    isCrossDay = endDate > startDate;
                }
            } else if (parsedEnd.minutes > parsedStart.minutes) {
                const candidate = new Date(`${startDate}T${parsedEnd.time}:00`);
                if (!Number.isNaN(candidate.getTime())) {
                    end = candidate;
                    endDate = startDate;
                    endTime = parsedEnd.time;
                    isCrossDay = false;
                }
            } else if (parsedEnd.minutes < parsedStart.minutes) {
                const nextDate = addDaysToDateString(startDate, 1);
                const candidate = new Date(`${nextDate}T${parsedEnd.time}:00`);
                if (!Number.isNaN(candidate.getTime()) && candidate > start) {
                    end = candidate;
                    endDate = nextDate;
                    endTime = parsedEnd.time;
                    isCrossDay = true;
                }
            }
        }
    }

    if (!end) {
        end = new Date(start.getTime() + defaultDurationMinutes * 60 * 1000);
        endDate = `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, "0")}-${String(end.getDate()).padStart(2, "0")}`;
        endTime = `${String(end.getHours()).padStart(2, "0")}:${String(end.getMinutes()).padStart(2, "0")}`;
        isCrossDay = endDate > startDate;
    }

    return {
        startDate,
        startTime: parsedStart.time,
        endDate,
        endTime,
        isCrossDay,
        start,
        end
    };
}

export function formatHabitReminderTimeDisplay(entry: HabitReminderTimeEntry, nextDayLabel?: string): string {
    if (!entry?.time) return "";
    if (entry.endTime && entry.endTime !== entry.time) {
        if (isHabitReminderTimeCrossDay(entry)) {
            return nextDayLabel
                ? `${entry.time} - ${nextDayLabel} ${entry.endTime}`
                : `${entry.time} - ${entry.endTime} (+1)`;
        }
        return `${entry.time} - ${entry.endTime}`;
    }
    return entry.time;
}

export function getTodayHabitBuckets<T extends HabitLike>(
    habits: T[],
    today: string,
    options?: {
        getPomodoroFocusMinutes?: (habitId: string, logicalDate: string) => number;
        includeNoFixedFrequency?: boolean;
        holidayData?: HolidayData;
    }
): {
    dueHabits: T[];
    pendingHabits: T[];
    completedHabits: T[];
} {
    const dueHabits: T[] = [];
    const pendingHabits: T[] = [];
    const completedHabits: T[] = [];

    for (const habit of habits) {
        if (habit?.abandoned === true || !isHabitActiveOnDate(habit, today, options)) continue;

        const isScheduled = shouldCheckInOnDate(habit, today, options);
        if (!isScheduled && habit.frequency?.type !== "none") continue;
        if (isScheduled) dueHabits.push(habit);

        if (isHabitCompletedOnDate(habit, today, options)) {
            completedHabits.push(habit);
        } else if (isScheduled || options?.includeNoFixedFrequency) {
            pendingHabits.push(habit);
        }
    }

    return { dueHabits, pendingHabits, completedHabits };
}

export function isHabitEndedOnDate(habit: HabitLike, date: string, options?: HabitScheduleOptions): boolean {
    if (habit.abandoned || !habit.endDate) return false;
    const effectiveEndDate = getHabitEffectiveEndDate(habit, options?.holidayData);
    return !!effectiveEndDate && effectiveEndDate < date;
}

export function filterHabits<T extends HabitLike>(
    habits: T[],
    filter: HabitFilter,
    dates: { today: string; tomorrow: string; yesterday: string },
    options?: Parameters<typeof getTodayHabitBuckets>[2]
): T[] {
    const { today, tomorrow, yesterday } = dates;
    if (filter === 'abandoned') return habits.filter(habit => habit.abandoned);
    if (filter === 'ended') return habits.filter(habit => isHabitEndedOnDate(habit, today, options));

    const activeHabits = habits.filter(habit => !habit.abandoned && !isHabitEndedOnDate(habit, today, options));
    switch (filter) {
        case 'today':
            return getTodayHabitBuckets(activeHabits, today, options).pendingHabits;
        case 'todayCompleted':
            return getTodayHabitBuckets(activeHabits, today, options).completedHabits;
        case 'yesterdayCompleted':
            return activeHabits.filter(habit => isHabitCompletedOnDate(habit, yesterday, options));
        case 'tomorrow':
            return activeHabits.filter(habit => isHabitActiveOnDate(habit, tomorrow, options) && shouldCheckInOnDate(habit, tomorrow, options));
        case 'noFixedFrequency':
            return activeHabits.filter(habit => habit.frequency?.type === 'none');
        default:
            return activeHabits;
    }
}

export function getCompletedHabitsForTodayPending<T extends HabitLike>(
    habits: T[],
    today: string,
    options?: Parameters<typeof isHabitCompletedOnDate>[2]
): T[] {
    return habits.filter(habit => isHabitCompletedOnDate(habit, today, options));
}

export function filterHabitsByGroup(habits: Habit[], selectedGroups: string[]): Habit[] {
    if (selectedGroups.length === 0 || selectedGroups.includes('all')) return habits;
    return habits.filter(habit => selectedGroups.includes(habit.groupId || 'none'));
}

export function searchHabits(habits: Habit[], query: string, getGroupName: (id?: string) => string): Habit[] {
    const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (terms.length === 0) return habits;
    return habits.filter(habit => {
        const text = [habit.title, habit.note, habit.url, getGroupName(habit.groupId), habit.groupId].join(' ').toLowerCase();
        return terms.every(term => text.includes(term));
    });
}

export function groupHabitsInOrder(habits: Habit[], orderedGroupIds: string[]): Map<string, Habit[]> {
    const groups = new Map<string, Habit[]>([...orderedGroupIds, 'none'].map(id => [id, []]));
    for (const habit of habits) {
        const groupId = habit.groupId || 'none';
        if (!groups.has(groupId)) groups.set(groupId, []);
        groups.get(groupId)!.push(habit);
    }
    for (const [id, members] of groups) {
        if (members.length === 0) groups.delete(id);
    }
    return groups;
}

export function sortHabitsInGroup(habits: Habit[]): Habit[] {
    return [...habits].sort((a, b) => {
        const aSort = typeof a.sort === 'number' ? a.sort : 0;
        const bSort = typeof b.sort === 'number' ? b.sort : 0;
        return aSort - bSort || (a.title || '').localeCompare(b.title || '', 'zh-CN', { sensitivity: 'base' });
    });
}

export interface HabitDayVisualState {
    required: boolean;
    done: boolean;
    hasRecord: boolean;
    hasPomodoroProgress: boolean;
    hasActivity: boolean;
    isPartial: boolean;
    percentage: number;
    displayEmojis: string[];
    fallbackSymbol: string;
}

export function getHabitDayVisualState(
    habit: Habit,
    date: string,
    today: string,
    options?: {
        getPomodoroFocusMinutes?: (habitId: string, logicalDate: string) => number;
        holidayData?: HolidayData;
    }
): HabitDayVisualState {
    const required = isHabitActiveOnDate(habit, date, options) && shouldCheckInOnDate(habit, date, options);
    const done = isHabitCheckInDayComplete(habit, date, options);
    const checkIn = habit?.checkIns?.[date];
    let emojis: string[] = [];
    if (checkIn?.entries && checkIn.entries.length > 0) {
        emojis = checkIn.entries.map(entry => entry.emoji).filter(Boolean);
    } else if (checkIn?.status && checkIn.status.length > 0) {
        emojis = checkIn.status.filter(Boolean);
    } else if (typeof checkIn?.count === "number" && checkIn.count > 0) {
        const fallback = habit.autoCheckInEmoji || "🍅";
        emojis = Array.from({ length: Math.min(checkIn.count, 8) }, () => fallback);
    }
    const count = Math.max(emojis.length, checkIn?.count || 0);
    const hasRecord = count > 0;
    const progress = getHabitProgressOnDate(habit, date, options);
    const hasPomodoroProgress = progress.pomodoro.current > 0;
    const hasActivity = hasRecord || hasPomodoroProgress;
    const goalType = getHabitGoalType(habit);
    const ratio = goalType === "count"
        ? getHabitSuccessfulCheckInCount(habit, date) / progress.count.target
        : progress.current / progress.target;
    const percentage = done
        ? 100
        : Math.max(0, Math.min(99, Math.round((Number.isFinite(ratio) ? ratio : 0) * 100)));
    const isPartial = !done && hasActivity;
    const displayEmojis = emojis.length > 0
        ? emojis
        : (done || hasPomodoroProgress)
            ? [habit.autoCheckInEmoji || "🍅"]
            : [];
    const fallbackSymbol = displayEmojis.length > 0
        ? ""
        : done
            ? "✓"
            : !required
                ? "—"
                : date < today
                    ? "×"
                    : "";

    return {
        required,
        done,
        hasRecord,
        hasPomodoroProgress,
        hasActivity,
        isPartial,
        percentage,
        displayEmojis,
        fallbackSymbol
    };
}
