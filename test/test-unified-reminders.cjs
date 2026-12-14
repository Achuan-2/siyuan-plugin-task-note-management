const assert = require('node:assert/strict');
const fs = require('node:fs');
const { test } = require('node:test');
const ts = require('typescript');
const { createKernelLoader } = require('./helpers/kernel-loader.cjs');
const load = createKernelLoader();
const { KernelReminderService, WEBHOOK_STATE_FILE } = load('src/kernel/reminderService.ts');
const { FrontendReminderService } = load('src/services/FrontendReminderService.ts');
const { buildReminderSchedule } = load('src/services/ReminderSchedule.ts');
const {
    computeTimedTaskAdvanceOccurrences,
    getTimedTaskAdvanceLookAheadDays,
    normalizeTimedTaskAdvanceReminders,
} = load('src/utils/timedTaskAdvanceReminder.ts');

const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));
const flush = async () => { for (let i = 0; i < 200; i++) await Promise.resolve(); };
const at = () => new Date('2026-10-08T09:30:10');

function fixture(t, overrides = {}) {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: at().getTime() });
    const files = {
        'reminder-settings.json': { reminderWebhookEnabled: false, todayStartTime: '03:00', dailyNotificationEnabled: false },
        'reminder.json': { task: { id: 'task', date: '2026-10-08', time: '09:30', title: '任务', completed: false } },
        ...clone(overrides)
    };
    const handlers = new Map(), broadcasts = [], errors = [], requests = [];
    let failWebhook = false;
    const storage = {
        loadData: async file => clone(files[file]), saveData: async (file, data) => { files[file] = clone(data); },
        readDir: async () => []
    };
    const runtime = { rpc: { broadcast: async (method, data) => {
        broadcasts.push({ method, data: clone(data) });
        // 实际广播不等待前端 UI 处理完成。
        const params = Array.isArray(data) ? clone(data) : [clone(data)];
        for (const handler of handlers.get(method) || []) void handler(...params);
    } } };
    const client = { fetch: async url => url === '/api/system/getConf' ? { json: async () => ({}) } : {
        ok: true, json: async () => { requests.push(url); return { code: 0, data: { status: failWebhook ? 500 : 200, body: '{}' } }; }
    } };
    const logger = { info: async () => {}, warn: async () => {}, error: async error => errors.push(error) };
    let service = new KernelReminderService(storage, client, logger, runtime);
    function receiver(owner, options = {}) {
        const shown = [], marked = [], dates = [], calls = [];
        let rpcFailure = false;
        const local = new Set();
        const frontend = new FrontendReminderService({
            owner, canReceive: () => true, isReady: () => options.ready !== false,
            bind(method, handler) { if (!handlers.has(method)) handlers.set(method, new Set()); handlers.get(method).add(handler); },
            unbind(method, handler) { handlers.get(method)?.delete(handler); },
            call: async (method, params) => {
                calls.push(method);
                if (options.emptyResponse) return undefined;
                if (rpcFailure) throw new Error('kernel not ready');
                if (method === 'get-reminder-events') return service.getFrontendEvents();
                if (method === 'claim-reminder-event') return service.claimFrontendEvent(params.key, params.owner);
                if (method === 'ack-reminder-event') return service.acknowledgeFrontendEvent(params.key, params.owner);
                if (method === 'release-reminder-event') return service.releaseFrontendEvent(params.key, params.owner);
                assert.fail(`unexpected RPC ${method}`);
            },
            hasNotified: async event => { if (options.waitHas) await options.waitHas; return local.has(event.frontendKey); },
            markNotified: async event => { marked.push(event.frontendKey); local.add(event.frontendKey); },
            show: async event => { if (options.failShow) throw new Error('UI failed'); shown.push(clone(event)); },
            onLogicalDate: date => dates.push(date), onError: error => errors.push(error)
        });
        return { frontend, shown, marked, dates, calls, setRpcFailure(value) { rpcFailure = value; } };
    }
    return { files, storage, service, broadcasts, errors, requests, receiver,
        setFailure(value) { failWebhook = value; },
        restart() { service = new KernelReminderService(storage, client, logger, runtime); return service; } };
}

test('关闭 Webhook 时，内核仍统一生成任务和习惯事件并推送前端', async t => {
    const f = fixture(t, { 'habit.json': { habit: { id: 'habit', title: '习惯', startDate: '2026-10-01',
        frequency: { type: 'daily' }, target: 1, reminderTimes: ['09:30'] } } });
    const front = f.receiver('desktop');
    front.frontend.start();
    await front.frontend.recover(); await flush();
    assert.equal(front.shown.length, 2);
    assert.deepEqual(front.shown.map(event => event.reminderInfo.notificationKind), ['task', 'habit']);
    assert.equal(f.requests.length, 0);
    assert.equal((await f.service.getFrontendEvents()).events.length, 0);
    front.frontend.stop();
});

test('已同步的滴答提醒进入内核计划，完成、删除和关闭提醒的任务不通知', async t => {
    const due = { time: '2026-10-08T09:30', dayOffset: -1 };
    const tasks = {
        advance: { id: 'advance', title: '提前提醒', date: '2026-10-09', time: '09:30', didaReminderTimes: [due], repeat: { enabled: true, type: 'daily' } },
        finished: { id: 'finished', date: '2026-10-09', completed: true, didaReminderTimes: [due] },
        deleted: { id: 'deleted', date: '2026-10-09', manualDelete: true, didaReminderTimes: [due] },
        silent: { id: 'silent', date: '2026-10-08', time: '09:30', didaReminderTimes: [] },
    };
    const f = fixture(t, { 'reminder.json': {}, 'ics-subscriptions.json': { subscriptions: { dida: { id: 'dida', type: 'dida', enabled: true } } },
        'Subscribe/dida.json': tasks });
    const schedule = await buildReminderSchedule(tasks, {}, f.files['reminder-settings.json'], {}, at());
    assert.deepEqual([...schedule.times], ['09:30']);
    const { events } = await f.service.getFrontendEvents();
    assert.deepEqual(events.map(event => event.reminderInfo.originalId), ['advance']);
    assert.equal(events[0].reminderInfo.instanceId, 'advance_2026-10-09');
});

test('移动端通知计划包含滴答提醒，移除远端提醒后重建并保留本地任务通知', async t => {
    t.mock.timers.enable({ apis: ['Date'], now: at().getTime() });
    const sourcePath = require.resolve('../src/index.ts');
    const source = ts.createSourceFile(sourcePath, fs.readFileSync(sourcePath, 'utf8'), ts.ScriptTarget.Latest, true);
    const pluginClass = source.statements.find(node => ts.isClassDeclaration(node) && node.name.text === 'ReminderPlugin');
    const names = ['rebuildMobileNotificationPlans', 'buildMobileNotificationPlan', 'isSameMobileNotificationPlan',
        'calculateAllNotificationTimes', 'extractDateAndTime', 'getRepeatNotificationScanDays'];
    const methods = pluginClass.members.filter(node => names.includes(node.name?.getText(source))).map(node => node.getText(source));
    const compiled = ts.transpileModule(`class MobileHost { ${methods.join('\n')} }`, {
        compilerOptions: { target: ts.ScriptTarget.ES2020 },
    }).outputText;
    const datedTask = { id: 'local', date: '2026-10-08', time: '10:00' };
    const dida = { id: 'dida', date: '2026-10-08', time: '11:00', isSubscribed: true, subscriptionType: 'dida',
        didaReminderTimes: [{ time: '2026-10-08T10:30', dayOffset: 0 }] };
    const tasks = { local: datedTask, dida };
    const calls = [];
    const { withSubscribedReminderTimes } = load('src/components/dataManager/repeatUtils.ts');
    const { getLogicalDateString } = load('src/utils/dateUtils.ts');
    const MobileHost = new Function(
        'getAllReminders',
        'withSubscribedReminderTimes',
        'getLogicalDateString',
        'computeTimedTaskAdvanceOccurrences',
        'getTimedTaskAdvanceLookAheadDays',
        `${compiled}; return MobileHost;`
    )(
        async () => tasks,
        withSubscribedReminderTimes,
        getLogicalDateString,
        computeTimedTaskAdvanceOccurrences,
        getTimedTaskAdvanceLookAheadDays,
    );
    const host = Object.assign(new MobileHost(), {
        habitDataCache: {}, getLinkedTaskPomodoroStatsSnapshot: () => new Map(),
        getReminderSkipHolidayDataSnapshot: () => ({}), canReminderNotifyOnDate: () => true,
        getReminderSystemNotificationEnabled: async () => true,
        cancelAllCurrentDeviceMobileNotifications: async () => { calls.push('cancel'); return true; },
        scheduleMobileNotificationsAtTimes: async (task, times) => {
            calls.push([task.id, ...times]);
            return times.map((_, index) => index + 1);
        },
    });
    const local = ['local', new Date('2026-10-08T10:00').toISOString()];
    await host.rebuildMobileNotificationPlans();
    assert.deepEqual(calls, ['cancel', local, ['dida', new Date('2026-10-08T10:30').toISOString()]]);
    dida.didaReminderTimes = [];
    calls.length = 0;
    await host.rebuildMobileNotificationPlans();
    await host.rebuildMobileNotificationPlans();
    assert.deepEqual(calls, ['cancel', local]);
});

for (const [startDate, endDate, due] of [
    ['2026-10-09', undefined, false],
    ['2026-10-01', '2026-10-08', true],
    ['2026-10-01', '2026-10-07', false]
]) {
    test(`习惯提醒排程和发送遵守起止日期（${startDate} 至 ${endDate ?? '未结束'}）`, async t => {
        const habits = { habit: { id: 'habit', title: '冥想', startDate, endDate,
            frequency: { type: 'daily' }, reminderTimes: ['09:30'] } };
        const f = fixture(t, { 'reminder.json': {}, 'habit.json': habits });

        const schedule = await buildReminderSchedule({}, habits, f.files['reminder-settings.json'], {}, at());
        const { events } = await f.service.getFrontendEvents();
        assert.deepEqual([...schedule.times], due ? ['09:30'] : []);
        assert.deepEqual(events.map(event => event.event), due ? ['habit-reminder'] : []);
    });
}

for (const [count, minutes, notify] of [[2, 0, false], [0, 20, false], [1, 10, true]]) {
    test(`组合目标提醒：${count} 次、${minutes} 分钟${notify ? '仍提醒' : '不再提醒'}`, async t => {
        const date = '2026-10-08';
        const f = fixture(t, {
            'reminder.json': {},
            'habit.json': { habit: { id: 'habit', title: '复习', startDate: '2026-10-01',
                frequency: { type: 'daily' }, goalType: 'either', target: 2, pomodoroTargetMinutes: 20,
                reminderTimes: ['09:30'] } },
            'habitCheckin/habit.json': { checkIns: { [date]: { count, status: Array(count).fill('✅') } } },
            [`pomodoroRecords/${date}.json`]: { sessions: [{ eventId: 'habit', type: 'work', duration: minutes }] }
        });
        const front = f.receiver('desktop');
        front.frontend.start();
        await front.frontend.recover(); await flush();
        assert.equal(front.shown.length, notify ? 1 : 0);
        front.frontend.stop();
    });
}

test('仅有组合目标的习惯也读取绑定任务番茄时长，达标后不提醒', async t => {
    const date = '2026-10-08';
    const f = fixture(t, {
        'reminder.json': { task: { id: 'task', linkedHabitId: 'habit', linkedHabitSyncPomodoroToday: true } },
        'habit.json': { habit: { id: 'habit', title: '复习', startDate: '2026-10-01',
            frequency: { type: 'daily' }, goalType: 'either', target: 2, pomodoroTargetMinutes: 20,
            reminderTimes: ['09:30'] } },
        [`pomodoroRecords/${date}.json`]: { sessions: [{ eventId: 'task', type: 'work', duration: 20 }] }
    });
    const front = f.receiver('desktop');
    front.frontend.start();
    await front.frontend.recover(); await flush();
    assert.equal(front.shown.length, 0);
    front.frontend.stop();
});

test('两个窗口同时补取及接收广播，只允许一个窗口显示，每条事件独立领取', async t => {
    const f = fixture(t, { 'reminder.json': {
        a: { id: 'a', date: '2026-10-08', time: '09:30', title: '任务 A' },
        b: { id: 'b', date: '2026-10-08', time: '09:30', title: '任务 B' }
    } });
    const a = f.receiver('window-a'), b = f.receiver('window-b');
    a.frontend.start(); b.frontend.start();
    await Promise.all([a.frontend.recover(), b.frontend.recover()]); await flush();
    assert.equal(a.shown.length + b.shown.length, 2);
    const events = f.broadcasts.find(item => item.method === 'reminder-due').data.events;
    await Promise.all([a.frontend.receive(events), b.frontend.receive(events)]);
    assert.equal(a.shown.length + b.shown.length, 2);
    a.frontend.stop(); b.frontend.stop();
});

test('前端晚启动可补当前分钟，内核重启后已确认的事件不再补发', async t => {
    const f = fixture(t);
    await f.service.check();
    const front = f.receiver('late-window');
    front.frontend.start(); await front.frontend.recover();
    assert.equal(front.shown.length, 1);
    front.frontend.stop();
    f.restart();
    const restarted = f.receiver('restarted-window');
    restarted.frontend.start(); await restarted.frontend.recover();
    assert.equal(restarted.shown.length, 0);
    restarted.frontend.stop();
});

test('内核尚未就绪时前端不建立计时器，后续恢复连接可以补取提醒', async t => {
    const f = fixture(t);
    const front = f.receiver('early-window');
    front.setRpcFailure(true); front.frontend.start(); await front.frontend.recover();
    assert.equal(front.shown.length, 0);
    front.setRpcFailure(false); await front.frontend.recover();
    assert.equal(front.shown.length, 1);
    front.frontend.stop();
});

test('内核加载中不调用 RPC，运行后仍可补取提醒', async t => {
    const f = fixture(t), options = { ready: false };
    const front = f.receiver('early-window', options);
    front.frontend.start(); await front.frontend.recover();
    assert.deepEqual(front.calls, []);
    assert.deepEqual(f.errors, []);
    options.ready = true;
    await front.frontend.recover();
    assert.equal(front.shown.length, 1);
    front.frontend.stop();
});

test('补取 RPC 返回空结果时不读取 logicalDate，后续响应恢复后正常展示', async t => {
    const f = fixture(t), options = { emptyResponse: true };
    const front = f.receiver('reconnecting-window', options);
    front.frontend.start(); await front.frontend.recover();
    assert.deepEqual(f.errors, []);
    assert.deepEqual(front.dates, []);
    assert.deepEqual(front.shown, []);
    options.emptyResponse = false;
    await front.frontend.recover();
    assert.deepEqual([...new Set(front.dates)], ['2026-10-08']);
    assert.equal(front.shown.length, 1);
    front.frontend.stop();
});

test('Webhook 失败重试不会重复桌面通知，Webhook 记录损坏也不阻止桌面推送', async t => {
    const f = fixture(t);
    Object.assign(f.files['reminder-settings.json'], { reminderWebhookEnabled: true,
        reminderWebhookUrl: 'https://example.invalid', reminderWebhookJsonType: 'wecom' });
    f.setFailure(true);
    const front = f.receiver('desktop');
    front.frontend.start(); await front.frontend.recover();
    assert.equal(front.shown.length, 1);
    assert.equal(f.requests.length, 1);
    f.setFailure(false);
    await f.service.check(new Date('2026-10-08T09:31:10'));
    assert.equal(f.requests.length, 2);
    assert.equal(front.shown.length, 1);
    assert.equal(f.broadcasts.filter(item => item.method === 'reminder-due').length, 1);
    front.frontend.stop();
    // 新任务配合损坏的 Webhook 记录，仍能生成可补取的桌面事件。
    f.files[WEBHOOK_STATE_FILE] = { broken: true };
    f.files['reminder.json'].newTask = { id: 'newTask', date: '2026-10-08', time: '09:30', title: '新任务' };
    f.restart();
    const next = f.receiver('desktop-next');
    next.frontend.start(); await next.frontend.recover();
    assert.equal(next.shown.length, 1);
    assert.equal(next.shown[0].reminderInfo.id, 'newTask');
    next.frontend.stop();
});

test('补取不发送过期时间提醒，今日汇总补取使用最新未完成任务', async t => {
    const f = fixture(t, { 'reminder-settings.json': { reminderWebhookEnabled: false,
        dailyNotificationEnabled: true, dailyNotificationTime: '08:00' }, 'reminder.json': {
        task: { id: 'task', date: '2026-10-08', time: '09:30', title: '定点任务' },
        daily: { id: 'daily', date: '2026-10-08', title: '全天任务' }
    } });
    await f.service.check();
    t.mock.timers.tick(60_000);
    f.files['reminder.json'].task.completed = true;
    const front = f.receiver('late-window');
    front.frontend.start(); await front.frontend.recover();
    assert.equal(front.shown.length, 1);
    assert.equal(front.shown[0].event, 'daily-reminders');
    assert.deepEqual(front.shown[0].reminders.map(item => item.id), ['daily']);
    front.frontend.stop();
});

test('前端显示失败会释放领取，其他窗口可再次领取；过期租约也能重新领取', async t => {
    const f = fixture(t);
    const failed = f.receiver('failed-window', { failShow: true });
    failed.frontend.start(); await failed.frontend.recover(); failed.frontend.stop();
    const snapshot = await f.service.getFrontendEvents();
    assert.equal(await f.service.claimFrontendEvent(snapshot.events[0].key, 'disconnected-window'), true);
    assert.equal(await f.service.claimFrontendEvent(snapshot.events[0].key, 'other-window'), false);
    t.mock.timers.tick(30_001);
    const front = f.receiver('other-window');
    front.frontend.start(); await front.frontend.recover();
    assert.equal(front.shown.length, 1);
    front.frontend.stop();
});

test('卸载前端后不会响应事件，已领取且尚未展示的事件会释放', async t => {
    const f = fixture(t);
    await f.service.check();
    let release;
    const waitHas = new Promise(resolve => { release = resolve; });
    const front = f.receiver('desktop', { waitHas });
    front.frontend.start(); await flush();
    front.frontend.stop(); release(); await flush();
    const events = (await f.service.getFrontendEvents()).events;
    await front.frontend.receive(events);
    assert.equal(front.shown.length, 0);
    assert.equal(await f.service.claimFrontendEvent(events[0].key, 'another-window'), true);
    assert.equal([...f.broadcasts].filter(item => item.method === 'reminder-due').length, 1);
});

test('时间段任务全局提前提醒：支持多选预设规范化与 9 个偏移时间计算', () => {
    const normalized = normalizeTimedTaskAdvanceReminders(['1w', '15m', 'invalid', '5m', '15m', '3d', '2h', '1h', '30m', '2d', '1d']);
    assert.deepEqual(normalized, ['5m', '15m', '30m', '1h', '2h', '1d', '2d', '3d', '1w']);

    const occurrences = computeTimedTaskAdvanceOccurrences('2026-10-15', '00:10', {
        timedTaskAdvanceReminders: normalized,
    });
    assert.deepEqual(
        occurrences.map(item => [item.preset, item.dateTime]),
        [
            ['5m', '2026-10-15T00:05'],
            ['15m', '2026-10-14T23:55'],
            ['30m', '2026-10-14T23:40'],
            ['1h', '2026-10-14T23:10'],
            ['2h', '2026-10-14T22:10'],
            ['1d', '2026-10-14T00:10'],
            ['2d', '2026-10-13T00:10'],
            ['3d', '2026-10-12T00:10'],
            ['1w', '2026-10-08T00:10'],
        ]
    );
    assert.equal(getTimedTaskAdvanceLookAheadDays({ timedTaskAdvanceReminders: ['5m'] }), 1);
    assert.equal(getTimedTaskAdvanceLookAheadDays({ timedTaskAdvanceReminders: ['3d'] }), 3);
    assert.equal(getTimedTaskAdvanceLookAheadDays({ timedTaskAdvanceReminders: ['1w'] }), 7);
});

test('时间段任务全局提前提醒进入内核计划与通知，排除全天与滴答任务并避免重复触发', async t => {
    const settings = {
        reminderWebhookEnabled: false,
        todayStartTime: '03:00',
        dailyNotificationEnabled: false,
        timedTaskAdvanceReminders: ['15m', '1h', '1d', '1w'],
    };
    const tasks = {
        todayTimed: { id: 'todayTimed', title: '评审会', date: '2026-10-08', time: '09:45', endTime: '10:30', completed: false },
        nextWeekTimed: { id: 'nextWeekTimed', title: '发布日', date: '2026-10-15', time: '09:30', completed: false },
        dedupManual: {
            id: 'dedupManual',
            title: '手动已有提醒',
            date: '2026-10-08',
            time: '09:45',
            reminderTimes: [{ time: '2026-10-08T09:30', note: '自定义备注' }],
            completed: false,
        },
        allDay: { id: 'allDay', title: '全天事项', date: '2026-10-08', completed: false },
        didaSilent: { id: 'didaSilent', title: '滴答静默', date: '2026-10-08', time: '09:45', didaReminderTimes: [], completed: false },
    };
    const f = fixture(t, { 'reminder-settings.json': settings, 'reminder.json': tasks });

    const schedule = await buildReminderSchedule(tasks, {}, settings, {}, at());
    // todayTimed: 08:45 (1h), 09:30 (15m), 09:45 (on-time); nextWeekTimed: 09:30 (1w)
    assert.deepEqual([...schedule.times].sort(), ['08:45', '09:30', '09:45']);

    const { events } = await f.service.getFrontendEvents();
    const byId = new Map(events.map(event => [event.reminderInfo.id, event]));
    assert.deepEqual([...byId.keys()].sort(), ['dedupManual', 'nextWeekTimed', 'todayTimed']);

    const todayEvent = byId.get('todayTimed');
    assert.equal(todayEvent.reminderInfo._triggerField, 'advance');
    assert.equal(todayEvent.reminderInfo.advancePreset, '15m');
    assert.equal(todayEvent.reminderInfo.time, '09:45');
    assert.equal(todayEvent.message, '09:45 评审会（15分钟后）');

    const weekEvent = byId.get('nextWeekTimed');
    assert.equal(weekEvent.reminderInfo._triggerField, 'advance');
    assert.equal(weekEvent.reminderInfo.advancePreset, '1w');
    assert.equal(weekEvent.reminderInfo.date, '2026-10-15');
    assert.equal(weekEvent.message, '09:30 发布日（1周后）');

    // 手动 reminderTimes 与全局 15m 命中同一分钟时，只触发一次手动提醒，不重复推送
    const dedupEvent = byId.get('dedupManual');
    assert.equal(dedupEvent.reminderInfo._triggerField, 'reminderTimes');
    assert.equal(dedupEvent.message, '09:30 手动已有提醒（自定义备注）');
});

test('重复时间段任务支持跨天与 1 周提前提醒，且不会误触发未来实例正点或跳过日实例', async t => {
    const settings = {
        reminderWebhookEnabled: false,
        todayStartTime: '03:00',
        dailyNotificationEnabled: false,
        reminderSkipWeekendMode: 'saturdaySunday',
        timedTaskAdvanceReminders: ['1d', '1w'],
    };
    const tasks = {
        weekly: {
            id: 'weekly',
            title: '每周例会',
            date: '2026-10-15',
            time: '09:30',
            repeat: { enabled: true, type: 'weekly', interval: 1, weekDays: [4], endType: 'never' },
        },
        // 2026-10-09 (周五) 不会触发，因为 2026-10-10 (周六) 实例被跳过周末规则忽略；同时 2026-10-08 不应误触发 10-09 的正点
        dailySkipWeekend: {
            id: 'dailySkipWeekend',
            title: '工作日站会',
            date: '2026-10-10',
            time: '09:30',
            repeat: { enabled: true, type: 'daily', interval: 1, endType: 'never' },
        },
        // 2026-10-08 09:30 检查 2026-10-09 09:30 的 1d 提前提醒，且不应把 2026-10-09 当作今天正点触发
        tomorrowOnly: {
            id: 'tomorrowOnly',
            title: '次日会议',
            date: '2026-10-09',
            time: '09:30',
            repeat: { enabled: true, type: 'weekly', interval: 1, weekDays: [5], endType: 'never' },
        },
    };
    const f = fixture(t, { 'reminder-settings.json': settings, 'reminder.json': tasks });

    const { events } = await f.service.getFrontendEvents();
    const summary = events.map(event => [event.reminderInfo.instanceId, event.reminderInfo._triggerField, event.reminderInfo.advancePreset]).sort();
    assert.deepEqual(summary, [
        ['dailySkipWeekend_2026-10-15', 'advance', '1w'],
        ['tomorrowOnly_2026-10-09', 'advance', '1d'],
        ['weekly_2026-10-15', 'advance', '1w'],
    ]);

    // 切到周五 2026-10-09 09:30：周六 2026-10-10 的 dailySkipWeekend 实例被跳过，不应在周五触发 1d 提前提醒
    await f.service.check(new Date('2026-10-09T09:30:10'));
    const fridayEvents = (await f.service.getFrontendEvents(new Date('2026-10-09T09:30:10'))).events;
    assert.equal(fridayEvents.some(event => event.reminderInfo.originalId === 'dailySkipWeekend' && event.reminderInfo.instanceId === 'dailySkipWeekend_2026-10-10'), false);
});

test('内核提醒在实际完成前不会预排，延迟完成后只在新日期触发', async t => {
    const task = {
        id: 'gym', date: '2026-10-05', time: '09:30',
        repeat: {
            enabled: true, type: 'after-completion', interval: 3,
            instances: { '2026-10-05': { completed: true, completedTime: '2026-10-05 09:30' } }
        }
    };
    const f = fixture(t, { 'reminder.json': { gym: task } });
    const keysOn = async date => {
        const now = new Date(`${date}T09:30:10`);
        const { events } = await f.service.getFrontendEvents(now);
        return events.filter(event => event.reminderInfo.originalId === 'gym').map(event => event.reminderInfo.instanceId);
    };

    assert.deepEqual(await keysOn('2026-10-08'), ['gym_2026-10-08']);
    assert.deepEqual(await keysOn('2026-10-11'), []);

    const { setRepeatInstanceCompletion } = load('src/components/dataManager/repeatUtils.ts');
    setRepeatInstanceCompletion(f.files['reminder.json'].gym, '2026-10-08', true, '2026-10-09 09:30');
    assert.deepEqual(await keysOn('2026-10-11'), []);
    assert.deepEqual(await keysOn('2026-10-12'), ['gym_2026-10-12']);
});

test('移动端通知计划包含提前提醒并随实际完成日期更新', async t => {
    t.mock.timers.enable({ apis: ['Date'], now: at().getTime() });
    const sourcePath = require.resolve('../src/index.ts');
    const source = ts.createSourceFile(sourcePath, fs.readFileSync(sourcePath, 'utf8'), ts.ScriptTarget.Latest, true);
    const pluginClass = source.statements.find(node => ts.isClassDeclaration(node) && node.name.text === 'ReminderPlugin');
    const names = ['buildMobileNotificationPlan', 'calculateAllNotificationTimes', 'extractDateAndTime', 'getRepeatNotificationScanDays'];
    const methods = pluginClass.members.filter(node => names.includes(node.name?.getText(source))).map(node => node.getText(source));
    const compiled = ts.transpileModule(`class MobileHost { ${methods.join('\n')} }`, {
        compilerOptions: { target: ts.ScriptTarget.ES2020 },
    }).outputText;
    const repeatUtils = load('src/components/dataManager/repeatUtils.ts');
    const repeatDependencies = {
        withSubscribedReminderTimes: repeatUtils.withSubscribedReminderTimes,
        generateRepeatInstances: repeatUtils.generateRepeatInstances,
        getRelativeReminderWindow: repeatUtils.getRelativeReminderWindow,
        getDaysDifference: repeatUtils.getDaysDifference,
        addDaysToDate: repeatUtils.addDaysToDate,
    };
    const { getLogicalDateString } = load('src/utils/dateUtils.ts');
    const MobileHost = new Function(
        ...Object.keys(repeatDependencies),
        'getLogicalDateString',
        'computeTimedTaskAdvanceOccurrences',
        'getTimedTaskAdvanceLookAheadDays',
        `${compiled}; return MobileHost;`
    )(
        ...Object.values(repeatDependencies),
        getLogicalDateString,
        computeTimedTaskAdvanceOccurrences,
        getTimedTaskAdvanceLookAheadDays,
    );
    const host = Object.assign(new MobileHost(), {
        settings: { timedTaskAdvanceReminders: ['15m', '1d'] },
        getReminderSkipHolidayDataSnapshot: () => ({}),
        canReminderNotifyOnDate: () => true,
    });
    const plan = host.buildMobileNotificationPlan([
        { id: 'timed', date: '2026-10-09', time: '10:00', endTime: '11:00' },
        { id: 'allDay', date: '2026-10-09' },
    ], 7);
    assert.deepEqual(plan, {
        timed: [
            new Date('2026-10-08T10:00').toISOString(),
            new Date('2026-10-09T09:45').toISOString(),
            new Date('2026-10-09T10:00').toISOString(),
        ],
    });

    host.settings.timedTaskAdvanceReminders = [];
    const gym = {
        id: 'gym', date: '2026-10-05', time: '10:00',
        repeat: {
            enabled: true, type: 'after-completion', interval: 3,
            instances: {
                '2026-10-05': { completed: true, completedTime: '2026-10-05 10:00' },
                '2026-10-11': { reminderTimes: [{ time: '2026-10-11T12:00' }] }
            }
        }
    };
    assert.deepEqual(host.buildMobileNotificationPlan([gym], 7), { gym: [new Date('2026-10-08T10:00').toISOString()] });
    repeatUtils.setRepeatInstanceCompletion(gym, '2026-10-08', true, '2026-10-09 10:00');
    assert.deepEqual(host.buildMobileNotificationPlan([gym], 7), { gym: [new Date('2026-10-12T10:00').toISOString()] });
});
