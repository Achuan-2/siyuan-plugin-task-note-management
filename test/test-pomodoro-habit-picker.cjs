const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');

function compile(relative) {
    return ts.transpileModule(fs.readFileSync(path.join(__dirname, relative), 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }
    }).outputText;
}

const habitUtils = { exports: {} };
new Function('require', 'exports', compile('../src/utils/habitUtils.ts'))(() => ({}), habitUtils.exports);
const linkedHabitPomodoro = {};
new Function('exports', compile('../src/utils/linkedHabitPomodoro.ts'))(linkedHabitPomodoro);
const groupFilterCode = compile('../src/components/dialog/HabitGroupFilterDialog.ts');
const pickerCode = compile('../src/components/dialog/PomodoroTaskPicker.ts');

class Element {
    children = [];
    listeners = {};
    style = {};
    dataset = {};
    attributes = {};
    isConnected = true;
    hidden = false;
    value = '';

    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    setAttribute(name, value) { this.attributes[name] = value; }
    removeAttribute(name) { delete this.attributes[name]; }
    addEventListener(type, listener) { this.listeners[type] = listener; }
    click() { this.listeners.click(); }
}

function fixture(habits, settings, groups = [], collapsedGroups = []) {
    const messages = [];
    const selected = [];
    const dialogs = [];
    const document = { createElement: () => new Element(), createElementNS: () => new Element() };
    class Dialog {
        constructor(options) {
            this.options = options;
            this.content = new Element();
            this.element = { querySelector: () => this.content };
            dialogs.push(this);
        }
        destroy() { this.options.destroyCallback?.(); }
    }
    const state = {
        load: async () => habits,
        select: async habit => { selected.push(habit); },
        reminders: {},
        summaries: {},
        focusMinutes: () => 0,
    };
    const dependencies = {
        siyuan: { Dialog, showMessage: message => messages.push(message) },
        '../../pluginInstance': { i18n: key => key },
        '../../utils/dateUtils': {
            getLogicalDateString: () => '2026-11-29',
            getRelativeDateString: offset => offset < 0 ? '2026-11-28' : '2026-11-30'
        },
        '../../utils/habitUtils': habitUtils.exports,
        '../../utils/linkedHabitPomodoro': linkedHabitPomodoro,
        '../dataManager/habitGroupManager': { HabitGroupManager: { getInstance: () => ({
            initialize: async () => {},
            getAllGroups: () => groups,
            getGroupById: id => groups.find(group => group.id === id),
        }) } },
        '../dataManager/pomodoroRecord': { PomodoroRecordManager: { getInstance: () => ({
            refreshData: async () => {},
            getDailySummaries: () => state.summaries,
            getEventFocusTime: (...args) => state.focusMinutes(...args),
        }) } },
    };
    const requireModule = name => dependencies[name] || {};
    const groupFilterModule = {};
    new Function('require', 'exports', 'document', 'localStorage', groupFilterCode)(
        requireModule, groupFilterModule, document, { getItem: () => JSON.stringify(collapsedGroups) }
    );
    dependencies['./HabitGroupFilterDialog'] = groupFilterModule;
    const exports = {};
    new Function('require', 'exports', 'document', 'console', pickerCode)(
        requireModule, exports, document, { error() {} }
    );
    const container = new Element();
    const picker = exports.mountPomodoroHabitPicker(container, {
        loadHabitData: () => state.load(), loadReminderData: async () => state.reminders, settings
    }, habit => state.select(habit));
    const [toolbar, list] = container.children;
    const [controls, search] = toolbar.children;
    const [filter, groupFilter] = controls.children;
    const [status, results] = list.children;
    return { state, filter, groupFilter, search, status, results, picker, selected, messages, dialogs };
}

const flush = () => new Promise(resolve => setImmediate(resolve));
const groupLabels = view => view.results.children.map(group => group.children[0].children[0].textContent);
const rows = view => view.results.children.flatMap(group => group.children[1].hidden ? [] : group.children[1].children);
const rowLabel = row => row.children.map(child => child.textContent).join(' ');
const labels = view => rows(view).map(rowLabel);

async function showFilter(view, filter) {
    view.filter.value = filter;
    view.filter.listeners.change();
    await flush();
}

test('默认打开今日待打卡并按侧栏设置显示已打卡区，所有习惯支持搜索', async () => {
    const view = fixture({
        reading: { id: 'reading', title: '阅读 Read', startDate: '2026-11-29', endDate: '2026-11-29', checkIns: { '2026-11-29': { count: 1 } } },
        walk: { id: 'walk', title: '散步', frequency: { type: 'none' }, sort: 1 },
        ended: { id: 'ended', title: '已结束', endDate: '2026-11-28' },
        abandoned: { id: 'abandoned', title: '已放弃', abandoned: true },
        future: { id: 'future', title: '未开始', startDate: '2026-11-30', sort: 2 }
    });
    assert.equal(view.status.textContent, 'loading');
    assert.equal(view.filter.value, 'today');
    assert.match(view.search.style.cssText, /box-sizing:border-box/);
    assert.match(view.search.style.cssText, /max-width:100%/);
    await flush();
    assert.deepEqual(groupLabels(view), ['todayCheckedSection']);
    assert.deepEqual(labels(view), ['🌱 阅读 Read']);
    await showFilter(view, 'all');
    assert.deepEqual(labels(view), ['🌱 阅读 Read', '🌱 散步', '🌱 未开始']);
    view.search.value = 'read 阅读';
    view.search.listeners.input();
    assert.deepEqual(labels(view), ['🌱 阅读 Read']);
    view.search.value = '不存在';
    view.search.listeners.input();
    assert.equal(view.status.textContent, 'noMatchResult');
    assert.equal(view.status.hidden, false);
});

test('按习惯面板口径筛选待打卡及已打卡，并与搜索组合', async () => {
    const view = fixture({
        pending: { id: 'pending', title: '待打卡 Read', startDate: '2026-11-28' },
        pomo: { id: 'pomo', title: '专注阅读', goalType: 'pomodoro', pomodoroTargetMinutes: 20 },
        flexible: { id: 'flexible', title: '散步', frequency: { type: 'none' }, checkIns: { '2026-11-28': { count: 1 } } },
    }, { habitPanelShowCompletedInTodayPending: false });
    view.state.reminders = { task: { id: 'task', linkedHabitId: 'pomo', linkedHabitSyncPomodoroToday: true } };
    view.state.summaries = { '2026-11-29': { workByEvent: { task: { count: 1, duration: 15 } } } };
    view.state.focusMinutes = (id, date) => id === 'pomo' && date === '2026-11-29' ? 5 : 0;
    await flush();
    const options = view.filter.children.map(option => option.value);
    assert.deepEqual(options, ['today', 'todayCompleted', 'yesterdayCompleted', 'tomorrow', 'noFixedFrequency', 'all', 'ended', 'abandoned']);
    assert.deepEqual(labels(view), ['🌱 待打卡 Read']);
    async function checkFilter(filter, expected) {
        await showFilter(view, filter);
        assert.deepEqual(labels(view), expected);
    }
    await checkFilter('today', ['🌱 待打卡 Read']);
    await checkFilter('todayCompleted', ['🌱 专注阅读']);
    await checkFilter('yesterdayCompleted', ['🌱 散步']);
    await checkFilter('noFixedFrequency', ['🌱 散步']);
    view.search.value = 'read';
    view.search.listeners.input();
    await checkFilter('tomorrow', ['🌱 待打卡 Read']);
});

test('今日待打卡选择器遵循侧栏的无固定频率开关', async () => {
    const view = fixture({
        pending: { id: 'pending', title: '散步', frequency: { type: 'none' } },
        done: { id: 'done', title: '已打卡', frequency: { type: 'none' }, checkIns: { '2026-11-29': { count: 1 } } },
        ended: { id: 'ended', title: '已结束', frequency: { type: 'none' }, endDate: '2026-11-28' },
    }, { habitPanelShowNoFixedFrequencyInTodayPending: true });
    await flush();
    assert.deepEqual(labels(view), ['🌱 散步', '🌱 已打卡']);
    assert.deepEqual(groupLabels(view), ['noneGroupName', 'todayCheckedSection']);
    await showFilter(view, 'tomorrow');
    assert.deepEqual(labels(view), []);
});

test('明日、已结束和已放弃的筛选遵循侧栏规则，对应习惯可以专注', async () => {
    const view = fixture({
        future: { id: 'future', title: '明日开始', startDate: '2026-11-30' },
        ended: { id: 'ended', title: '已结束', endDate: '2026-11-28' },
        abandoned: { id: 'abandoned', title: '已放弃', endDate: '2026-11-28', abandoned: true },
    });
    await flush();
    for (const [filter, label, id] of [
        ['tomorrow', '明日开始', 'future'],
        ['ended', '已结束', 'ended'],
        ['abandoned', '已放弃', 'abandoned']
    ]) {
        await showFilter(view, filter);
        assert.deepEqual(labels(view), [`🌱 ${label}`]);
        rows(view)[0].click();
        await flush();
        assert.equal(view.selected.at(-1).id, id);
    }
});

test('条目失效时刷新列表，绑定失败后可用最新习惯重试', async () => {
    const view = fixture({
        reading: { id: 'reading', title: '阅读' },
        walk: { id: 'walk', title: '散步' }
    });
    await flush();
    const current = { id: 'walk', title: '晚上散步', autoCheckInAfterPomodoro: true };
    view.state.load = async () => ({ walk: current });
    rows(view).find(row => rowLabel(row).includes('阅读')).click();
    await flush();
    assert.deepEqual(view.messages, ['pomodoroHabitUnavailable']);
    assert.equal(labels(view)[0], '🌱 晚上散步');

    const select = view.state.select;
    view.state.select = async () => { throw new Error('Save failed'); };
    rows(view)[0].click();
    await flush();
    assert.equal(view.messages.at(-1), 'operationFailed');
    assert.equal(view.selected.length, 0);
    view.state.select = select;
    rows(view)[0].click();
    await flush();
    assert.deepEqual(view.selected, [current]);
});

test('按侧栏顺序显示分组和组内习惯，并保留展开状态', async () => {
    const view = fixture({
        read: { id: 'read', title: '阅读', groupId: 'study', sort: 2 },
        write: { id: 'write', title: '写作', groupId: 'study', sort: 1 },
        run: { id: 'run', title: '跑步', groupId: 'sport' },
        rest: { id: 'rest', title: '休息' },
    }, {}, [{ id: 'sport', name: '运动' }, { id: 'study', name: '学习' }], ['study']);
    await flush();
    assert.deepEqual(groupLabels(view), ['运动', '学习', 'noneGroupName']);
    const studyGroup = view.results.children[1];
    const [header, content] = studyGroup.children;
    assert.equal(studyGroup.className, 'pomodoro-habit-picker__group');
    assert.match(header.className, /pomodoro-habit-picker__group-heading/);
    assert.match(content.children[0].className, /pomodoro-habit-picker__habit$/);
    assert.equal(header.attributes['aria-expanded'], 'false');
    assert.equal(content.hidden, true);
    assert.equal(header.children[1].textContent, '2');
    header.click();
    assert.equal(header.attributes['aria-expanded'], 'true');
    await showFilter(view, 'all');
    assert.deepEqual(labels(view), ['🌱 跑步', '🌱 写作', '🌱 阅读', '🌱 休息']);
    rows(view).find(row => rowLabel(row).includes('写作')).click();
    await flush();
    assert.equal(view.selected[0].id, 'write');
});

test('复用侧栏分组多选，并可与搜索、打卡状态共同使用', async () => {
    const savedSettings = { habitPanelSelectedGroups: ['study'] };
    const view = fixture({
        read: { id: 'read', title: '阅读', groupId: 'study' },
        done: { id: 'done', title: '写作', groupId: 'study', checkIns: { '2026-11-29': { count: 1 } } },
        run: { id: 'run', title: '跑步', groupId: 'sport', note: '户外' },
        rest: { id: 'rest', title: '休息' },
    }, savedSettings, [{ id: 'sport', name: '运动' }, { id: 'study', name: '学习' }]);
    await flush();
    assert.deepEqual(groupLabels(view), ['学习', 'todayCheckedSection']);
    assert.equal(view.groupFilter.textContent, '学习');

    view.groupFilter.click();
    const [options, save] = view.dialogs.at(-1).content.children;
    const [all, none, sport, study] = options.children.map(option => option.children[0]);
    assert.deepEqual([all.checked, none.checked, sport.checked, study.checked], [false, false, false, true]);
    study.checked = false;
    study.listeners.change();
    none.checked = true;
    none.listeners.change();
    sport.checked = true;
    sport.listeners.change();
    save.click();
    assert.deepEqual(groupLabels(view), ['运动', 'noneGroupName']);
    assert.deepEqual(savedSettings.habitPanelSelectedGroups, ['study']);

    view.search.value = '运动 户外';
    view.search.listeners.input();
    assert.deepEqual(labels(view), ['🌱 跑步']);
    view.search.value = '';
    view.search.listeners.input();
    await showFilter(view, 'todayCompleted');
    assert.deepEqual(labels(view), []);

    view.groupFilter.click();
    const [reopened, reset] = view.dialogs.at(-1).content.children;
    reopened.children[0].children[0].listeners.change();
    reset.click();
    assert.deepEqual(labels(view), ['🌱 写作']);
});
