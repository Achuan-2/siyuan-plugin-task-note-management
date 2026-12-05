const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');

const compiled = ts.transpileModule(fs.readFileSync(
    path.join(__dirname, '../src/components/panel/PomodoroTimer.ts'), 'utf8'
), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;

function deferred() {
    let resolve;
    const promise = new Promise(done => { resolve = done; });
    return { promise, resolve };
}

function fixture({ isCountUp = false, inheritState, reminder = { id: 'task', title: 'Task' } } = {}) {
    const audioReady = deferred();
    const intervals = new Map();
    const sessions = [];
    const targetUpdates = [];
    const events = [];
    const title = {};
    const clearButton = {};
    const dialogs = [];
    const messages = [];
    let nextInterval = 0;
    let now = 1000000;
    let windowsCreated = 0;
    class Clock extends Date { static now() { return now; } }
    const manager = {
        initialize: async () => {},
        startWorkSession: async (...args) => { sessions.push(args); return 'session-1'; },
        updateActiveSessionTarget: async (...args) => { targetUpdates.push(args); return true; }
    };
    const dependencies = {
        siyuan: { showMessage: (...args) => messages.push(args) },
        '../dataManager/pomodoroRecord': { PomodoroRecordManager: { getInstance: () => manager } },
        '../../pluginInstance': { i18n: key => key },
        '../dialog/QuickReminderDialog': {
            QuickReminderDialog: class {
                async show() {}
                async enableFocusTargetSelection(select, tab) { dialogs.push({ select, tab }); }
            }
        },
        '../dialog/HabitEditDialog': {
            HabitEditDialog: class {
                constructor(_habit, onSaved) { this.onSaved = onSaved; }
                async show(switchTarget) { dialogs.push({ switchTarget, saveHabit: this.onSaved }); }
            }
        }
    };
    const module = { exports: {} };
    const window = {
        focus() {},
        dispatchEvent: event => { events.push(event); },
        setInterval: callback => { intervals.set(++nextInterval, callback); return nextInterval; }
    };
    new Function('require', 'module', 'exports', 'window', 'clearInterval', 'Date', 'CustomEvent', compiled)(
        name => dependencies[name] || {}, module, module.exports, window,
        id => intervals.delete(id), Clock, class CustomEvent {
            constructor(type, { detail } = {}) { Object.assign(this, { type, detail }); }
        }
    );
    const { PomodoroTimer } = module.exports;
    for (const method of ['initSystemNotification', 'attachAudioUnlockListeners',
        'findAndAttachOrphanedWindow', 'updateStatsDisplay', 'updateDisplay',
        'closePomodoroEndWindow', 'startRandomRestTimer', 'scheduleAllMobileNotifications',
        'recordPartialWorkSession']) {
        PomodoroTimer.prototype[method] = () => {};
    }
    PomodoroTimer.prototype.initAudio = () => audioReady.promise;
    PomodoroTimer.prototype.createWindow = async function () {
        windowsCreated++;
        this.container = {
            querySelectorAll: () => [title],
            querySelector: selector => selector === '.pomodoro-clear-target' ? clearButton : null
        };
    };
    PomodoroTimer.prototype.initializeAudioPlayback = async () => {};
    const timer = new PomodoroTimer(reminder, {
        workDuration: 25, breakDuration: 5, longBreakDuration: 15
    }, isCountUp, inheritState);
    return { timer, sessions, intervals, messages, audioReady, manager, targetUpdates, events, title, dialogs, clearButton,
        get windowsCreated() { return windowsCreated; },
        advance(seconds) {
            now += seconds * 1000;
            for (const tick of intervals.values()) tick();
        }
    };
}

for (const isCountUp of [false, true]) {
    test(`${isCountUp ? '正计时' : '番茄钟'}打开后直接运行并创建专注记录`, async () => {
        const view = fixture({ isCountUp });
        const started = view.timer.show();
        view.audioReady.resolve();
        await started;
        assert.equal(view.timer.isRunning, true);
        assert.equal(view.timer.isPaused, false);
        assert.equal(view.intervals.size, 1);
        assert.equal(view.sessions.length, 1);
        assert.equal(view.sessions[0][3], isCountUp);
        view.advance(2);
        if (isCountUp) assert.equal(view.timer.timeElapsed, 2);
        else assert.equal(view.timer.timeLeft, 25 * 60 - 2);
    });
}

test('初始化未完成时等待准备就绪，再启动一次', async () => {
    const view = fixture();
    const first = view.timer.show();
    const second = view.timer.show();
    await Promise.resolve();
    assert.equal(view.timer.isRunning, false);
    assert.equal(view.windowsCreated, 0);
    assert.equal(view.sessions.length, 0);
    view.audioReady.resolve();
    await Promise.all([first, second]);
    assert.equal(view.windowsCreated, 1);
    assert.equal(view.sessions.length, 1);
    assert.equal(view.intervals.size, 1);
});

test('顶栏仅打开窗口不创建记录，点击开始后再正常计时', async () => {
    const view = fixture();
    const opened = view.timer.show(false);
    view.audioReady.resolve();
    await opened;
    assert.equal(view.windowsCreated, 1);
    assert.equal(view.timer.isRunning, false);
    assert.equal(view.sessions.length, 0);
    assert.equal(view.intervals.size, 0);
    await view.timer.show();
    assert.equal(view.timer.isRunning, true);
    assert.equal(view.sessions.length, 1);
    assert.equal(view.intervals.size, 1);
});

test('顶栏等待现有计时器就绪时，不重置计时或恢复暂停', async () => {
    const view = fixture();
    view.audioReady.resolve();
    await view.timer.show();
    view.advance(7);
    await view.timer.show(false);
    assert.equal(view.timer.timeLeft, 25 * 60 - 7);
    assert.equal(view.sessions.length, 1);
    assert.equal(view.intervals.size, 1);
    view.intervals.clear();
    view.timer.isPaused = true;
    await view.timer.show(false);
    assert.equal(view.timer.isPaused, true);
    assert.equal(view.intervals.size, 0);
});

test('重复显示不会重置进度，也不会恢复用户之后暂停的计时', async () => {
    const view = fixture();
    view.audioReady.resolve();
    await view.timer.show();
    view.advance(3);
    await view.timer.show();
    assert.equal(view.timer.timeLeft, 25 * 60 - 3);
    view.intervals.clear();
    view.timer.timer = null;
    view.timer.isPaused = true;
    await view.timer.show();
    assert.equal(view.timer.isPaused, true);
    assert.equal(view.intervals.size, 0);
    assert.equal(view.sessions.length, 1);
});

test('初始化期间关闭后，不再创建窗口或启动计时', async () => {
    const view = fixture();
    const started = view.timer.show();
    view.timer.isWindowClosed = true;
    view.audioReady.resolve();
    await started;
    assert.equal(view.windowsCreated, 0);
    assert.equal(view.timer.isRunning, false);
    assert.equal(view.sessions.length, 0);
    assert.equal(view.intervals.size, 0);
});

test('确认切换后继承剩余进度并直接计时', async () => {
    const view = fixture({ inheritState: {
        isRunning: true, isPaused: false, isWorkPhase: true, isLongBreak: false,
        reminderId: 'previous-task', timeLeft: 600, timeElapsed: 900
    } });
    view.audioReady.resolve();
    await view.timer.show();
    assert.equal(view.timer.timeLeft, 600);
    assert.equal(view.intervals.size, 1);
    view.advance(2);
    assert.equal(view.timer.timeLeft, 598);
});

test('用户已手动启动时，自动启动入口不重复启动', async () => {
    const view = fixture();
    view.audioReady.resolve();
    await view.timer.componentsReady;
    await view.timer.startTimer();
    view.advance(2);
    await view.timer.show();
    assert.equal(view.timer.timeLeft, 25 * 60 - 2);
    assert.equal(view.sessions.length, 1);
    assert.equal(view.intervals.size, 1);
});

test('待开始时绑定习惯，开始后用习惯 ID 记录时长并按设置触发自动打卡', async () => {
    const view = fixture();
    view.audioReady.resolve();
    await view.timer.show(false);
    await view.timer.bindFocusTarget({ id: 'habit-reading', title: '阅读', autoCheckInAfterPomodoro: true, autoCheckInEmoji: '📚' });
    assert.equal(view.title.textContent, '阅读');
    assert.equal(view.timer.isRunning, false);
    assert.equal(view.sessions.length, 0);
    await view.timer.show();
    assert.deepEqual(view.sessions[0].slice(0, 2), ['habit-reading', '阅读']);
    view.timer.triggerHabitAutoCheckInAfterPomodoro();
    assert.deepEqual(view.events.find(event => event.type === 'habitPomodoroCompleted').detail, {
        habitId: 'habit-reading', autoCheckInEmoji: '📚'
    });
});

test('点击已绑定的习惯标题直接打开习惯切换页，右键入口仍可编辑', async () => {
    const view = fixture({ reminder: { id: 'pomodoro-standalone', title: '番茄专注' } });
    view.audioReady.resolve();
    await view.timer.show(false);
    await view.timer.handleTaskTitleClick();
    const initial = view.dialogs.at(-1);
    assert.equal(initial.tab, 'select-task');
    await initial.select({ id: 'habit-reading', title: '阅读', checkInEmojis: [], blockId: 'linked-note' });
    await view.timer.handleTaskTitleClick();
    assert.equal(view.dialogs.at(-1).tab, 'select-habit');
    await view.timer.openTaskEditDialog();
    let editorClosed = false;
    await view.dialogs.at(-1).switchTarget(() => { editorClosed = true; });
    const reopened = view.dialogs.at(-1);
    assert.equal(reopened.tab, 'select-habit');
    assert.equal(editorClosed, false);
    await reopened.select({ id: 'task', title: '任务' });
    assert.equal(editorClosed, true);
    assert.equal(view.title.textContent, '任务');
});

test('清除已绑定的习惯更新活动记录，回到番茄专注并继续计时', async () => {
    const view = fixture({ reminder: { id: 'habit-reading', title: '阅读', autoCheckInAfterPomodoro: true } });
    view.audioReady.resolve();
    await view.timer.show();
    view.advance(7);
    await view.timer.clearFocusTarget();
    assert.deepEqual(view.targetUpdates, [['session-1', 'pomodoro-standalone', 'pomodoroFocusDefault']]);
    assert.equal(view.timer.reminder.autoCheckInAfterPomodoro, undefined);
    assert.equal(view.timer.isRunning, true);
    assert.equal(view.timer.timeLeft, 25 * 60 - 7);
    assert.equal(view.clearButton.hidden, true);
    await view.timer.clearFocusTarget();
    assert.equal(view.targetUpdates.length, 1);
});

test('清除目标后保存之前打开的习惯编辑框，不恢复旧目标', async () => {
    const habit = { id: 'habit-reading', title: '阅读' };
    const view = fixture({ reminder: habit });
    let habitData = { [habit.id]: habit };
    view.timer.plugin = {
        loadHabitData: async () => habitData,
        saveHabitData: async next => { habitData = next; },
    };
    await view.timer.openTaskEditDialog();
    await view.timer.clearFocusTarget();
    await view.dialogs[0].saveHabit({ ...habit, title: '读书' });
    assert.equal(habitData[habit.id].title, '读书');
    assert.equal(view.timer.reminder.id, 'pomodoro-standalone');
    assert.equal(view.events.filter(event => event.type === 'habitUpdated').length, 1);
});

test('保存中断记录时清除目标，记录和块属性仍归同一个原目标', async () => {
    const reminder = { id: 'task', title: '任务', blockId: 'task-block', isBlockPomodoro: true };
    const view = fixture({ reminder });
    view.timer.activeWorkSessionId = 'session-1';
    const saveStarted = deferred();
    const saveDone = deferred();
    const blockUpdates = [];
    view.manager.finishWorkSession = (...args) => {
        saveStarted.resolve(args);
        return saveDone.promise;
    };
    view.timer.updateBlockPomodoroAttrsByBlockId = async (...args) => { blockUpdates.push(args); };
    view.timer.openPomodoroCompletionNotePopup = () => {};

    const recording = view.timer.recordInterruptedWorkSession(2, reminder, 25);
    const [sessionId, minutes, eventId] = await saveStarted.promise;
    assert.deepEqual([sessionId, minutes, eventId], ['session-1', 2, reminder.id]);
    await view.timer.clearFocusTarget();
    saveDone.resolve({ id: sessionId, eventId });
    await recording;

    assert.equal(view.timer.reminder.id, 'pomodoro-standalone');
    assert.deepEqual(blockUpdates, [['task-block', 2]]);
});

test('热重载恢复习惯设置，并用原有迷你窗模式刷新标题控件', async () => {
    const view = fixture({ reminder: { id: 'habit-reading', title: '阅读' } });
    view.timer.plugin = { loadHabitData: async () => ({
        'habit-reading': { id: 'habit-reading', title: '阅读', autoCheckInAfterPomodoro: true }
    }) };
    await view.timer.restoreHabitFocusTarget();
    assert.equal(view.timer.reminder.autoCheckInAfterPomodoro, true);
    const button = { position: 'absolute', borderRadius: '50%', borderTopWidth: '1px' };
    const document = {
        querySelector: () => button,
        body: { classList: { contains: name => name === 'mini-mode' } }
    };
    const win = { webContents: { executeJavaScript: async script =>
        new Function('document', 'getComputedStyle', `return ${script}`)(document, element => element)
    } };
    const refreshes = [];
    view.timer.updateBrowserWindowContent = async (...args) => { refreshes.push(args); };
    let displayUpdates = 0;
    view.timer.updateBrowserWindowDisplay = () => { displayUpdates++; };
    await view.timer.refreshRecoveredBrowserWindow(win);
    assert.equal(view.timer.isMiniMode, true);
    assert.deepEqual(refreshes, [[win, true]]);
    button.borderTopWidth = '0px';
    await view.timer.refreshRecoveredBrowserWindow(win);
    assert.equal(refreshes.length, 1);
    assert.equal(displayUpdates, 1);
});

test('正计时从任务切换到习惯，暂停后还能绑定另一习惯并切回任务', async () => {
    const view = fixture({ isCountUp: true });
    view.audioReady.resolve();
    await view.timer.show();
    view.advance(7);
    await view.timer.bindFocusTarget({ id: 'habit-walk', title: '散步' });
    assert.equal(view.timer.isRunning, true);
    assert.equal(view.timer.timeElapsed, 7);
    view.intervals.clear();
    view.timer.isPaused = true;
    await view.timer.bindFocusTarget({ id: 'habit-reading', title: '阅读' });
    await view.timer.bindFocusTarget({ id: 'task', title: '任务' });
    assert.deepEqual(view.targetUpdates, [
        ['session-1', 'habit-walk', '散步'],
        ['session-1', 'habit-reading', '阅读'],
        ['session-1', 'task', '任务']
    ]);
    assert.equal(view.title.textContent, '任务');
    assert.equal(view.timer.isCountUp, true);
    assert.equal(view.timer.timeElapsed, 7);
    assert.equal(view.timer.isPaused, true);
    assert.equal(view.sessions.length, 1);
});

test('进行中记录写入失败保留原目标，可重试绑定', async () => {
    const view = fixture();
    view.audioReady.resolve();
    await view.timer.show();
    const save = view.manager.updateActiveSessionTarget;
    view.manager.updateActiveSessionTarget = async () => false;
    const habit = { id: 'habit-reading', title: '阅读' };
    await assert.rejects(view.timer.bindFocusTarget(habit), /Failed to bind/);
    assert.equal(view.timer.reminder.id, 'task');
    assert.equal(view.timer.isRunning, true);
    view.manager.updateActiveSessionTarget = save;
    await view.timer.bindFocusTarget(habit);
    assert.deepEqual(view.targetUpdates, [['session-1', 'habit-reading', '阅读']]);
});

test('等待绑定时旧阶段结束，将新目标绑定到接续的专注记录', async () => {
    const view = fixture();
    view.audioReady.resolve();
    await view.timer.show();
    const firstUpdate = deferred();
    const save = view.manager.updateActiveSessionTarget;
    view.manager.updateActiveSessionTarget = (id, ...args) => id === 'session-1' ? firstUpdate.promise : save(id, ...args);
    const selection = view.timer.bindFocusTarget({ id: 'habit-reading', title: '阅读' });
    view.timer.activeWorkSessionId = 'session-2';
    firstUpdate.resolve(false);
    await selection;
    assert.deepEqual(view.targetUpdates, [['session-2', 'habit-reading', '阅读']]);
    assert.equal(view.timer.reminder.id, 'habit-reading');
});
