// Run with: node --test test/test-habit-crossday-and-skip.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');
const { createKernelLoader } = require('./helpers/kernel-loader.cjs');

const load = createKernelLoader();
const utils = load('src/utils/habitUtils.ts');
const skipDate = load('src/utils/reminderSkipDate.ts');
const monthly = load('src/utils/monthlyRepeat.ts');
const schedule = load('src/services/ReminderSchedule.ts');

test('跨日提醒时间判断、日期区间解析与文案格式化', () => {
    assert.equal(utils.isHabitReminderTimeCrossDay({ time: '23:00', endTime: '04:00' }), true);
    assert.equal(utils.isHabitReminderTimeCrossDay({ time: '09:00', endTime: '10:30' }), false);
    assert.equal(utils.isHabitReminderTimeCrossDay({ time: '09:00', endTime: '09:00' }), false);
    assert.equal(utils.isHabitReminderTimeCrossDay({ time: '23:00' }), false);

    const crossDayRange = utils.resolveHabitReminderTimeRange('2026-12-31', { time: '23:00', endTime: '04:00' }, 15);
    assert.equal(crossDayRange.startDate, '2026-12-31');
    assert.equal(crossDayRange.startTime, '23:00');
    assert.equal(crossDayRange.endDate, '2027-01-01');
    assert.equal(crossDayRange.endTime, '04:00');
    assert.equal(crossDayRange.isCrossDay, true);

    const sameDayRange = utils.resolveHabitReminderTimeRange('2026-12-06', { time: '08:30', endTime: '09:15' }, 15);
    assert.equal(sameDayRange.startDate, '2026-12-06');
    assert.equal(sameDayRange.endDate, '2026-12-06');
    assert.equal(sameDayRange.isCrossDay, false);

    const equalFallback = utils.resolveHabitReminderTimeRange('2026-12-06', { time: '23:50', endTime: '23:50' }, 15);
    assert.equal(equalFallback.endDate, '2026-12-07');
    assert.equal(equalFallback.endTime, '00:05');
    assert.equal(equalFallback.isCrossDay, true);

    assert.equal(utils.formatHabitReminderTimeDisplay({ time: '23:00', endTime: '04:00' }, '次日'), '23:00 - 次日 04:00');
    assert.equal(utils.formatHabitReminderTimeDisplay({ time: '23:00', endTime: '04:00' }), '23:00 - 04:00 (+1)');
    assert.equal(utils.formatHabitReminderTimeDisplay({ time: '09:00', endTime: '10:00' }, '次日'), '09:00 - 10:00');
});

test('习惯跳过周末/节假日：跳过本周期与顺延到下一个可用日', () => {
    const holidayData = {
        '2026-09-28': { type: 'holiday', title: '中秋调休假' },
        '2026-09-29': { type: 'holiday', title: '中秋调休假' },
        '2026-09-20': { type: 'workday', title: '补班' }
    };

    const weeklySkipHabit = {
        id: 'h-skip',
        title: '周一例会习惯',
        startDate: '2026-09-01',
        target: 1,
        frequency: { type: 'weekly', weekdays: [1] },
        reminderSkipHolidays: true,
        skippedDateAction: 'skip',
        checkIns: {},
        checkInEmojis: [{ emoji: '✅', countsAsSuccess: true }],
        reminderTimes: [{ time: '09:00' }]
    };

    // 2026-09-28 是周一且为节假日：跳过模式下当天跳过，也不顺延到 09-30
    assert.equal(utils.shouldCheckInOnDate(weeklySkipHabit, '2026-09-28', { holidayData }), false);
    assert.equal(utils.shouldCheckInOnDate(weeklySkipHabit, '2026-09-30', { holidayData }), false);
    assert.equal(utils.shouldCheckInOnDate(weeklySkipHabit, '2026-10-05', { holidayData }), true);

    const weeklyPostponeHabit = {
        ...weeklySkipHabit,
        skippedDateAction: 'postpone'
    };
    // 顺延模式：09-28 跳过 -> 09-29 也为节假日继续顺延 -> 09-30 应打卡，且不影响下周一 10-05
    assert.equal(utils.shouldCheckInOnDate(weeklyPostponeHabit, '2026-09-28', { holidayData }), false);
    assert.equal(utils.shouldCheckInOnDate(weeklyPostponeHabit, '2026-09-29', { holidayData }), false);
    assert.equal(utils.shouldCheckInOnDate(weeklyPostponeHabit, '2026-09-30', { holidayData }), true);
    assert.equal(utils.shouldCheckInOnDate(weeklyPostponeHabit, '2026-10-01', { holidayData }), false);
    assert.equal(utils.shouldCheckInOnDate(weeklyPostponeHabit, '2026-10-05', { holidayData }), true);

    // 跳过周末 + 节假日连续顺延：周六(09-26) -> 周日(09-27) -> 周一假(09-28) -> 周二假(09-29) -> 周三(09-30)
    const weekendAndHolidayPostpone = {
        ...weeklyPostponeHabit,
        frequency: { type: 'weekly', weekdays: [6] },
        reminderSkipWeekendMode: 'saturdaySunday',
        reminderSkipHolidays: true
    };
    assert.equal(utils.shouldCheckInOnDate(weekendAndHolidayPostpone, '2026-09-26', { holidayData }), false);
    assert.equal(utils.shouldCheckInOnDate(weekendAndHolidayPostpone, '2026-09-27', { holidayData }), false);
    assert.equal(utils.shouldCheckInOnDate(weekendAndHolidayPostpone, '2026-09-30', { holidayData }), true);

    // 调休补班日(type: 'workday')不被当作节假日跳过
    const holidayOnlyDaily = {
        ...weeklySkipHabit,
        frequency: { type: 'daily' },
        reminderSkipWeekendMode: 'none',
        reminderSkipHolidays: true
    };
    assert.equal(utils.shouldCheckInOnDate(holidayOnlyDaily, '2026-09-20', { holidayData }), true);
    assert.equal(utils.shouldCheckInOnDate(holidayOnlyDaily, '2026-09-28', { holidayData }), false);
});

test('顺延跨越 endDate、连续打卡天数、筛选桶与内核提醒调度一致', async () => {
    const holidayData = {
        '2026-10-01': { type: 'holiday' },
        '2026-10-02': { type: 'holiday' }
    };
    const endingPostponeHabit = {
        id: 'h-end',
        title: '月度总结',
        startDate: '2026-09-01',
        endDate: '2026-10-01',
        target: 1,
        frequency: { type: 'monthly', monthDays: [1] },
        reminderSkipWeekendMode: 'saturdaySunday',
        reminderSkipHolidays: true,
        skippedDateAction: 'postpone',
        reminderTimes: [{ time: '23:00', endTime: '04:00' }],
        checkIns: {
            '2026-09-01': { count: 1, status: ['✅'], timestamp: '2026-09-01 23:10' },
            '2026-10-05': { count: 1, status: ['✅'], timestamp: '2026-10-05 23:10' }
        },
        checkInEmojis: [{ emoji: '✅', countsAsSuccess: true }]
    };

    // 10-01(周四假), 10-02(周五假), 10-03(周六), 10-04(周日) -> 顺延到 10-05(周一)
    assert.equal(utils.getHabitEffectiveEndDate(endingPostponeHabit, holidayData), '2026-10-05');
    assert.equal(utils.isHabitEndedOnDate(endingPostponeHabit, '2026-10-05', { holidayData }), false);
    assert.equal(utils.isHabitEndedOnDate(endingPostponeHabit, '2026-10-06', { holidayData }), true);
    assert.equal(utils.isHabitActiveOnDate(endingPostponeHabit, '2026-10-05', { holidayData }), true);
    assert.equal(utils.shouldCheckInOnDate(endingPostponeHabit, '2026-10-05', { holidayData }), true);
    assert.equal(utils.getHabitStreakDays(endingPostponeHabit, '2026-10-05', { holidayData }), 2);

    // 提醒调度：10-01 跳过日不调度，10-05 顺延日正常调度 23:00
    const skippedSchedule = await schedule.buildReminderSchedule(
        {},
        { [endingPostponeHabit.id]: endingPostponeHabit },
        {},
        holidayData,
        new Date('2026-10-01T08:00:00')
    );
    assert.equal(skippedSchedule.times.has('23:00'), false);

    const postponedSchedule = await schedule.buildReminderSchedule(
        {},
        { [endingPostponeHabit.id]: endingPostponeHabit },
        {},
        holidayData,
        new Date('2026-10-05T08:00:00')
    );
    assert.equal(postponedSchedule.times.has('23:00'), true);
});

class MockElement {
    constructor(tag) {
        this.tagName = tag;
        this.children = [];
        this.style = {};
        this.listeners = {};
        this.value = '';
        this.className = '';
        this.classList = { add() {} };
    }
    set innerHTML(html) {
        this.html = html;
        if (this.tagName === 'select') {
            this.value = /value="([^"]*)"/.exec(html)?.[1] || '';
        }
    }
    get innerHTML() { return this.html || ''; }
    appendChild(child) { child.parent = this; this.children.push(child); return child; }
    remove() { this.parent.children = this.parent.children.filter(item => item !== this); }
    setAttribute() {}
    addEventListener(name, callback) { this.listeners[name] = callback; }
    change(value) { this.value = value; this.listeners.change?.(); }
    querySelectorAll(selector) {
        const nodes = this.children.flatMap(child => [child, ...child.querySelectorAll('*')]);
        return nodes.filter(node => {
            if (selector === '*') return true;
            if (selector.startsWith('.')) return (node.className || '').split(' ').includes(selector.slice(1));
            const match = /^(\w+)?\[name="([^"]+)"\]$/.exec(selector);
            return match ? (!match[1] || node.tagName === match[1]) && node.name === match[2] : node.tagName === selector;
        });
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
}

test('HabitEditDialog 正确保存并回显跳过周末/节假日、顺延及跨日提醒时间', async () => {
    const file = path.join(__dirname, '../src/components/dialog/HabitEditDialog.ts');
    const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
        compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS }
    }).outputText;
    const saved = [];
    const dependencies = {
        '../../utils/habitUtils': utils,
        '../../utils/reminderSkipDate': skipDate,
        '../../utils/monthlyRepeat': monthly,
        '../../pluginInstance': { i18n: key => key },
        '../../utils/dateUtils': { getLogicalDateString: () => '2026-12-06', getLocalDateTimeString: () => '2026-12-06 09:00:00' },
        siyuan: { showMessage: () => {} }
    };
    const mod = { exports: {} };
    class FormData {
        constructor(form) { this.form = form; }
        get(key) { return this.form.values[key] ?? this.form.querySelector(`[name="${key}"]`)?.value ?? null; }
    }
    new Function('require', 'module', 'exports', 'document', 'FormData', code)(
        name => dependencies[name] || {}, mod, mod.exports,
        { createElement: tag => new MockElement(tag) }, FormData
    );

    const buildForm = (habit) => {
        const editor = new mod.exports.HabitEditDialog(habit, async result => saved.push(result));
        editor.dialog = { destroy() {} };
        const form = new MockElement('form');
        form.values = { title: '夜间值守习惯', color: '#66bb6a', startDate: '2026-12-01' };
        form.appendChild(editor.createFrequencyGroup());
        form.appendChild(editor.createSkipOptionsGroup());
        const startInput = new MockElement('input');
        startInput.name = 'reminderTimeValue';
        startInput.value = '23:00';
        const endInput = new MockElement('input');
        endInput.name = 'reminderEndTimeValue';
        endInput.value = '04:00';
        const noteInput = new MockElement('input');
        noteInput.name = 'reminderTimeNote';
        noteInput.value = '夜班';
        form.appendChild(startInput);
        form.appendChild(endInput);
        form.appendChild(noteInput);
        return { editor, form };
    };

    const first = buildForm(null);
    const weekendSelect = first.form.querySelector('[name="reminderSkipWeekendMode"]');
    const holidaySelect = first.form.querySelector('[name="reminderSkipHolidays"]');
    const actionSelect = first.form.querySelector('[name="skippedDateAction"]');
    assert.equal(actionSelect.parent.style.display, 'none', '未开启跳过时隐藏遇到跳过日期选项');

    weekendSelect.change('saturdaySunday');
    holidaySelect.change('true');
    assert.equal(actionSelect.parent.style.display, 'flex', '开启跳过后显示遇到跳过日期选项');
    actionSelect.change('postpone');

    await first.editor.handleSubmit(first.form, true, [{ emoji: '✅', countsAsSuccess: true }], false);
    const created = saved[0];
    assert.equal(created.reminderSkipWeekendMode, 'saturdaySunday');
    assert.equal(created.reminderSkipHolidays, true);
    assert.equal(created.skippedDateAction, 'postpone');
    assert.deepEqual(created.reminderTimes, [{ time: '23:00', endTime: '04:00', note: '夜班' }]);

    const reopened = buildForm(created);
    assert.equal(reopened.form.querySelector('[name="reminderSkipWeekendMode"]').value, 'saturdaySunday');
    assert.equal(reopened.form.querySelector('[name="reminderSkipHolidays"]').value, 'true');
    assert.equal(reopened.form.querySelector('[name="skippedDateAction"]').value, 'postpone');
    assert.equal(reopened.form.querySelector('[name="skippedDateAction"]').parent.style.display, 'flex');
});

test('CalendarView 正确渲染跨日习惯提醒时间、完成样式及跳过/顺延排期', async (t) => {
    t.mock.method(Date, 'now', () => new Date('2026-10-09T08:00:00').getTime());
    const file = path.join(__dirname, '../src/components/panel/CalendarView.ts');
    const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
        compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS }
    }).outputText;
    const dependencies = {
        '../../utils/habitUtils': utils,
        '../../utils/dateUtils': {
            getLogicalDateString: () => '2026-10-08',
            getLocalDateString: (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
            compareDateStrings: (a, b) => a.localeCompare(b)
        },
        '../../pluginInstance': { i18n: key => key },
        '../../utils/linkedHabitPomodoro': { buildLinkedHabitPomodoroData: () => ({ statsByHabit: new Map() }), getLinkedTaskPomodoroStatsByDate: () => ({ focusMinutes: 0 }) },
        '../dataManager/pomodoroRecord': { PomodoroRecordManager: { getInstance: () => ({ initialize: async () => {}, refreshData: async () => {}, getDailySummaries: () => ({}), getEventFocusTime: () => 0 }) } }
    };
    const mod = { exports: {} };
    new Function('require', 'module', 'exports', code)(name => dependencies[name] || {}, mod, mod.exports);

    const crossDayHabit = {
        id: 'h-cross',
        title: '夜间值班',
        startDate: '2026-10-08',
        endDate: '2026-10-08',
        target: 1,
        frequency: { type: 'daily' },
        reminderTimes: [{ time: '23:00', endTime: '04:00', note: '跨日' }],
        checkIns: {},
        checkInEmojis: [{ emoji: '✅', countsAsSuccess: true }]
    };
    const holidayPostponeHabit = {
        id: 'h-postpone',
        title: '周一复盘',
        startDate: '2026-09-01',
        target: 1,
        frequency: { type: 'weekly', weekdays: [1] },
        reminderSkipHolidays: true,
        skippedDateAction: 'postpone',
        reminderTimes: [{ time: '10:00', endTime: '11:00' }],
        checkIns: {},
        checkInEmojis: [{ emoji: '✅', countsAsSuccess: true }]
    };

    const calendar = Object.create(mod.exports.CalendarView.prototype);
    Object.assign(calendar, {
        plugin: {
            loadHabitData: async () => ({ [crossDayHabit.id]: crossDayHabit, [holidayPostponeHabit.id]: holidayPostponeHabit }),
            loadReminderData: async () => ({})
        },
        holidays: { '2026-10-05': { type: 'holiday', title: '国庆' } },
        pomodoroRecordManager: { initialize: async () => {}, refreshData: async () => {}, getDailySummaries: () => ({}), getEventFocusTime: () => 0 },
        linkedHabitPomodoroStats: new Map(),
        getOrderedHabitsForCalendar: async habits => habits,
        currentCompletionFilter: 'all',
        alwaysShowHabitReminderTime: true,
        showHabitCheckInTime: false,
        showReminderTime: true
    });

    // 1. 查询 2026-10-09 单日视口：能补扫到 2026-10-08 23:00 -> 2026-10-09 04:00 的跨日习惯提醒
    const nextDayEvents = [];
    await calendar.addHabitEventsToList(nextDayEvents, '2026-10-09', '2026-10-09', true);
    const crossEvent = nextDayEvents.find(e => e.extendedProps.habitId === 'h-cross');
    assert.ok(crossEvent, '次日视口应包含前一天跨入的跨日习惯提醒');
    assert.equal(crossEvent.start, '2026-10-08T23:00:00');
    assert.equal(crossEvent.end, '2026-10-09T04:00:00');
    assert.equal(crossEvent.extendedProps.isCrossDayReminder, true);
    assert.equal(crossEvent.extendedProps.endDate, '2026-10-09');
    assert.equal(crossEvent.extendedProps.completed, false);
    assert.equal(crossEvent.className, 'habit-calendar-event habit-reminder-time-event', '过期但未达标的提醒保持正常样式');

    // 2. 节假日 2026-10-05（周一）被跳过，顺延到 2026-10-06（周二）渲染
    const holidayRangeEvents = [];
    await calendar.addHabitEventsToList(holidayRangeEvents, '2026-10-05', '2026-10-06', true);
    const postponeEvents = holidayRangeEvents.filter(e => e.extendedProps.habitId === 'h-postpone');
    assert.deepEqual(postponeEvents.map(e => [e.extendedProps.date, e.start, e.end]), [
        ['2026-10-06', '2026-10-06T10:00:00', '2026-10-06T11:00:00']
    ]);

    crossDayHabit.checkIns['2026-10-08'] = { count: 1, status: ['✅'], timestamp: '2026-10-08 23:10' };
    const completedEvents = [];
    await calendar.addHabitEventsToList(completedEvents, '2026-10-09', '2026-10-09', true);
    const completedEvent = completedEvents.find(e => e.id === crossEvent.id);
    assert.equal(completedEvent.extendedProps.completed, true);
    assert.equal(completedEvent.className, 'habit-calendar-event habit-reminder-time-event completed');
});
