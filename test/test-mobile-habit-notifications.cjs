const assert = require('node:assert/strict');
const fs = require('node:fs');
const { test } = require('node:test');
const ts = require('typescript');

const sourcePath = require.resolve('../src/index.ts');
const source = ts.createSourceFile(sourcePath, fs.readFileSync(sourcePath, 'utf8'), ts.ScriptTarget.Latest, true);
const pluginClass = source.statements.find(node => ts.isClassDeclaration(node) && node.name.text === 'ReminderPlugin');
const names = [
    'getMobileNotifyFileName', 'getMobileHabitNotifyFileName', 'getNotifyDeviceKey',
    'loadMobileNotifyData', 'saveMobileNotifyData', 'loadMobileHabitNotifyData', 'saveMobileHabitNotifyData',
    'saveMobileHabitNotificationId', 'saveMobileNotificationId', 'queueMobileNotificationRebuild', 'runMobileNotificationOperation',
    'rebuildMobileNotificationPlans', 'buildMobileNotificationPlan', 'isSameMobileNotificationPlan',
    'cancelMobileNotification', 'cancelMobileNotificationNow', 'cancelAllCurrentDeviceMobileNotifications', 'cancelNativeReminderNotifications',
    'replaceMobileNotificationPlan', 'scheduleMobileNotificationsAtTimes', 'extractDateAndTime', 'updateMobileNotification',
];
const methods = pluginClass.members.filter(node => names.includes(node.name?.getText(source))).map(node => node.getText(source));
const compiled = ts.transpileModule(`class MobileHost { ${methods.join('\n')} }`, {
    compilerOptions: { target: ts.ScriptTarget.ES2020 },
}).outputText;

const habitFile = 'mobileNotify/phone-habits.json';
const taskFile = 'mobileNotify/phone.json';
const notifyFile = 'notify.json';
const habit = { id: 'habit-1', title: '习惯' };
const firstTime = new Date('2026-10-08T08:00');
const nextTime = new Date('2026-10-09T08:00');
const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));

function fixture(t, files = {}, pending = []) {
    t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-10-08T07:00').getTime() });
    const notifications = new Map(pending.map(id => [id, firstTime.getTime()]));
    const canceled = [], sent = [], warnings = [], controls = {};
    let nextId = 100;
    const read = async file => {
        if (controls.failRead === file) throw new Error('Failed to read notification IDs');
        return clone(files[file] ?? null);
    };
    const MobileHost = new Function('getAllReminders', 'i18n', 'getLocalDateString', 'getLogicalDateString', 'cancelNotification',
        'window', 'navigator', 'NOTIFY_DATA_FILE', 'console', `${compiled}; return MobileHost;`)(
        async () => ({}), key => key, date => date.toISOString().slice(0, 10), () => '2026-10-08', id => {
            if (controls.failCancel === id) return false;
            canceled.push(id);
            notifications.delete(id);
            return true;
        }, { siyuan: { config: { system: { id: 'phone' } } } }, {}, notifyFile, { warn: (...args) => warnings.push(args) }
    );
    const host = Object.assign(new MobileHost(), {
        isInMobileApp: true, habitDataCache: { [habit.id]: habit },
        mobileNotificationOperations: Promise.resolve(), unrecordedMobileNotificationIds: new Map(),
        getWorkspaceScopedChannelName: name => name,
        getLinkedTaskPomodoroStatsSnapshot: () => new Map(),
        getReminderSystemNotificationEnabled: async () => controls.enabled !== false,
        calculateHabitNotificationTimes: () => [firstTime, nextTime],
        loadData: read, protectedStorage: { load: read },
        saveData: async (file, data) => {
            if (controls.failWrite === file) throw new Error('Failed to save notification IDs');
            files[file] = clone(data);
        },
        showReminderSystemNotification: async (_title, _message, _info, time) => {
            const id = nextId++;
            notifications.set(id, time.getTime());
            sent.push(id);
            await controls.pauseSend?.(id);
            return id;
        },
    });
    return { host, notifications, files, canceled, sent, warnings, controls };
}

test('保存同一习惯和同步重建并发时，每个日期的 08:00 都只有一条系统通知', async t => {
    const f = fixture(t);
    let resumeSend;
    const waitForSend = new Promise(resolve => { resumeSend = resolve; });
    f.controls.pauseSend = id => id === 100 ? waitForSend : undefined;

    const edit = f.host.updateMobileNotification(habit);
    await new Promise(setImmediate);
    assert.deepEqual(f.sent, [100]);
    const rebuild = f.host.queueMobileNotificationRebuild();
    const secondEdit = f.host.updateMobileNotification(habit);
    await new Promise(setImmediate);
    assert.deepEqual(f.sent, [100], '新一轮取消和注册必须等第一批 ID 写入');

    resumeSend();
    await Promise.all([edit, rebuild, secondEdit]);
    assert.deepEqual([...f.notifications.values()], [firstTime.getTime(), nextTime.getTime()]);
    assert.deepEqual(f.files[habitFile], { [habit.id]: [...f.notifications.keys()] });
    assert.deepEqual(f.warnings, []);
});

test('重建迁移并清理本机旧习惯通知，保留其他设备的记录', async t => {
    const legacy = { habit: { phone: { [habit.id]: [1, 2] }, tablet: { [habit.id]: [3] } } };
    const f = fixture(t, { [notifyFile]: clone(legacy), [taskFile]: { [habit.id]: [2, 4] } }, [1, 2, 4]);
    await f.host.queueMobileNotificationRebuild();
    assert.deepEqual(f.canceled.sort(), [1, 2, 4]);
    assert.deepEqual([...f.notifications.values()], [firstTime.getTime(), nextTime.getTime()]);
    assert.deepEqual(f.files[notifyFile], legacy);
    assert.deepEqual(f.files[taskFile], {});
    assert.deepEqual(f.files[habitFile], { [habit.id]: [...f.notifications.keys()] });

    f.controls.enabled = false;
    await f.host.queueMobileNotificationRebuild();
    assert.equal(f.notifications.size, 0);
    assert.deepEqual(f.files[habitFile], {});
    assert.deepEqual(f.files[notifyFile], legacy);
});

test('旧通知取消失败时保留 ID，随后重试不会产生第二批通知', async t => {
    const f = fixture(t, { [habitFile]: { [habit.id]: [1] } }, [1]);
    f.controls.failCancel = 1;
    await f.host.updateMobileNotification(habit);
    assert.deepEqual(f.sent, []);
    assert.deepEqual(f.files[habitFile], { [habit.id]: [1] });

    f.controls.failCancel = undefined;
    await f.host.updateMobileNotification(habit);
    assert.deepEqual([...f.notifications.values()], [firstTime.getTime(), nextTime.getTime()]);
});

test('读取失败时不注册新通知，写入失败时撤回未记录的新通知', async t => {
    const f = fixture(t, { [habitFile]: {} });
    f.controls.failRead = habitFile;
    await f.host.updateMobileNotification(habit);
    assert.deepEqual(f.sent, []);

    f.controls.failRead = undefined;
    f.controls.failWrite = habitFile;
    await f.host.updateMobileNotification(habit);
    assert.deepEqual(f.sent, [100]);
    assert.deepEqual(f.canceled, [100]);
    assert.equal(f.notifications.size, 0);

    f.controls.failWrite = undefined;
    await f.host.updateMobileNotification(habit);
    assert.deepEqual([...f.notifications.values()], [firstTime.getTime(), nextTime.getTime()]);
});
