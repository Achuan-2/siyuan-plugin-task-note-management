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
const pickerCode = compile('../src/components/dialog/PomodoroTaskPicker.ts');

class Element {
    children = [];
    listeners = {};
    style = {};
    isConnected = true;
    value = '';

    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    setAttribute() {}
    removeAttribute() {}
    addEventListener(type, listener) { this.listeners[type] = listener; }
    click() { this.listeners.click(); }
}

function fixture(habits) {
    const messages = [];
    const selected = [];
    const state = {
        load: async () => habits,
        select: async habit => { selected.push(habit); },
        reminders: {},
        summaries: {},
        focusMinutes: () => 0,
    };
    const dependencies = {
        siyuan: { showMessage: message => messages.push(message) },
        '../../pluginInstance': { i18n: key => key },
        '../../utils/dateUtils': {
            getLogicalDateString: () => '2026-11-29',
            getRelativeDateString: offset => offset < 0 ? '2026-11-28' : '2026-11-30'
        },
        '../../utils/habitUtils': habitUtils.exports,
        '../../utils/linkedHabitPomodoro': linkedHabitPomodoro,
        '../dataManager/pomodoroRecord': { PomodoroRecordManager: { getInstance: () => ({
            initialize: async () => {},
            getDailySummaries: () => state.summaries,
            getEventFocusTime: (...args) => state.focusMinutes(...args),
        }) } },
    };
    const exports = {};
    new Function('require', 'exports', 'document', 'console', pickerCode)(
        name => dependencies[name] || {}, exports, { createElement: () => new Element() }, { error() {} }
    );
    const container = new Element();
    const picker = exports.mountPomodoroHabitPicker(container, {
        loadHabitData: () => state.load(), loadReminderData: async () => state.reminders
    }, habit => state.select(habit));
    const [toolbar, list] = container.children;
    const [filter, search] = toolbar.children;
    const [status, results] = list.children;
    return { state, filter, search, status, results, picker, selected, messages };
}

const flush = () => new Promise(resolve => setImmediate(resolve));

test('习惯列表支持名称搜索，包含已打卡和无固定频率习惯', async () => {
    const view = fixture({
        reading: { id: 'reading', title: '阅读 Read', startDate: '2026-11-29', endDate: '2026-11-29', checkIns: { '2026-11-29': { count: 1 } } },
        walk: { id: 'walk', title: '散步', frequency: { type: 'none' }, sort: 1 },
        ended: { id: 'ended', title: '已结束', endDate: '2026-11-28' },
        abandoned: { id: 'abandoned', title: '已放弃', abandoned: true },
        future: { id: 'future', title: '未开始', startDate: '2026-11-30' }
    });
    assert.equal(view.status.textContent, 'loading');
    await flush();
    assert.deepEqual(view.results.children.map(row => row.textContent), ['🌱 阅读 Read', '🌱 散步']);
    view.search.value = 'read 阅读';
    view.search.listeners.input();
    assert.deepEqual(view.results.children.map(row => row.textContent), ['🌱 阅读 Read']);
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
    });
    view.state.reminders = { task: { id: 'task', linkedHabitId: 'pomo', linkedHabitSyncPomodoroToday: true } };
    view.state.summaries = { '2026-11-29': { workByEvent: { task: { count: 1, duration: 15 } } } };
    view.state.focusMinutes = (id, date) => id === 'pomo' && date === '2026-11-29' ? 5 : 0;
    await flush();
    const options = view.filter.children.map(option => option.value);
    assert.deepEqual(options, ['all', 'today', 'todayCompleted', 'yesterdayCompleted', 'tomorrow', 'noFixedFrequency']);
    async function checkFilter(filter, expected) {
        view.filter.value = filter;
        view.filter.listeners.change();
        await flush();
        assert.deepEqual(view.results.children.map(row => row.textContent), expected);
    }
    await checkFilter('today', ['🌱 待打卡 Read']);
    await checkFilter('todayCompleted', ['🌱 专注阅读']);
    await checkFilter('yesterdayCompleted', ['🌱 散步']);
    await checkFilter('noFixedFrequency', ['🌱 散步']);
    view.search.value = 'read';
    view.search.listeners.input();
    await checkFilter('tomorrow', ['🌱 待打卡 Read']);
});

test('条目失效时刷新列表，绑定失败后可用最新习惯重试', async () => {
    const view = fixture({
        reading: { id: 'reading', title: '阅读' },
        walk: { id: 'walk', title: '散步' }
    });
    await flush();
    const current = { id: 'walk', title: '晚上散步', autoCheckInAfterPomodoro: true };
    view.state.load = async () => ({ walk: current });
    view.results.children.find(row => row.textContent.includes('阅读')).click();
    await flush();
    assert.deepEqual(view.messages, ['pomodoroHabitUnavailable']);
    assert.equal(view.results.children[0].textContent, '🌱 晚上散步');

    const select = view.state.select;
    view.state.select = async () => { throw new Error('Save failed'); };
    view.results.children[0].click();
    await flush();
    assert.equal(view.messages.at(-1), 'operationFailed');
    assert.equal(view.selected.length, 0);
    view.state.select = select;
    view.results.children[0].click();
    await flush();
    assert.deepEqual(view.selected, [current]);
});
