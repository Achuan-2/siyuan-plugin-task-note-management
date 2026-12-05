const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { createKernelLoader } = require('./helpers/kernel-loader.cjs');
const load = createKernelLoader();
const { ProtectedJsonStorage } = load('src/utils/protectedJsonStorage.ts');
const { carryReminderBaseline, createReminderDraft, prepareReminderSave, ReminderSaveConflict } =
    load('src/utils/reminderDraft.ts');
const { buildTaskNoteIndex, diffTaskNoteIndex } = load('src/utils/taskNoteStorage.ts');
const { TaskSyncGate, TaskSyncBusy } = load('src/utils/taskSyncGate.ts');

function response(value, status = 200) {
    return new Response(typeof value === 'string' ? value : JSON.stringify(value), { status });
}

function fixture(initial = { task: { title: '原任务' } }, timeoutMs = 1000) {
    const f = { value: initial, reads: 0, writes: [], read: null, write: null, writable: true };
    f.storage = new ProtectedJsonStorage({
        pluginName: () => 'test-plugin', appId: () => 'test-app', canWrite: () => f.writable, timeoutMs,
        fetch: async (url, options) => {
            if (url.endsWith('getFile')) {
                f.reads++;
                assert.match(JSON.parse(options.body).path, /^\/data\/storage\/petal\/test-plugin\//);
                if (f.read) return f.read(options);
                return f.value === undefined ? response({ code: 404, msg: 'not found', data: null }, 202) : response(f.value);
            }
            assert.equal(options.body.get('app'), 'test-app');
            f.writes.push(JSON.parse(await options.body.get('file').text()));
            if (f.write) return f.write(options);
            f.value = f.writes.at(-1);
            return response({ code: 0, data: null });
        },
    });
    return f;
}

for (const [name, read] of [
    ['网络中断', () => { throw new Error('network failed'); }],
    ['HTTP 错误', () => response('unavailable', 503)],
    ['空文件', () => response('')],
    ['截断 JSON', () => response('{"task":')],
    ['错误的数据类型', () => response([])],
    ['JSON null', () => response('null')],
    ['内核错误封装', () => response({ code: -1, msg: 'failed', data: null })],
    ['普通 404 页面', () => response('not found', 404)],
    ['202 权限错误', () => response({ code: 403 }, 202)],
]) {
    test(`${name}：拒绝读取，并拦截调用方捕获错误后保存空数据`, async () => {
        const f = fixture();
        f.read = read;
        await assert.rejects(f.storage.load('reminder.json', 'object'));
        await assert.rejects(f.storage.save('reminder.json', {}, 'object'), /重新加载/);
        assert.equal(f.writes.length, 0);
    });
}

test('失败后可靠重读可恢复保存，已存在的文件突然缺失则继续保护', async () => {
    const f = fixture();
    await f.storage.load('reminder.json', 'object');
    f.value = undefined;
    await assert.rejects(f.storage.load('reminder.json', 'object'), /意外缺失/);
    await assert.rejects(f.storage.save('reminder.json', {}, 'object'));
    f.value = { task: { title: '恢复的任务' } };
    const data = await f.storage.load('reminder.json', 'object');
    data.newTask = {};
    await f.storage.save('reminder.json', data, 'object');
    assert.equal(f.writes[0].task.title, '恢复的任务');
});

for (const status of [202, 404]) {
    test(`确认文件不存在 (HTTP ${status}) 时允许首次创建`, async () => {
        const f = fixture();
        f.read = () => response({ code: 404, data: null }, status);
        assert.equal(await f.storage.load('reminder.json', 'object'), null);
        await f.storage.save('reminder.json', {}, 'object');
        assert.equal(f.reads, 1);
        assert.deepEqual(f.writes, [{}]);
    });
}

test('保存前未读数据：只能创建不存在的新文件，不能盲目覆盖已有文件', async () => {
    const f = fixture();
    await assert.rejects(f.storage.save('reminder.json', {}, 'object'), /尚未加载/);
    assert.equal(f.writes.length, 0);
    f.value = undefined;
    await f.storage.save('new.json', {}, 'object');
    assert.equal(f.writes.length, 1);
});

test('可靠读取后允许用户主动清空任务和分类', async () => {
    const f = fixture();
    await f.storage.load('reminder.json', 'object');
    await f.storage.save('reminder.json', {}, 'object');
    f.value = [{ id: 'work' }];
    await f.storage.load('categories.json', 'array');
    await f.storage.save('categories.json', [], 'array');
    assert.deepEqual(f.writes, [{}, []]);
});

test('100 次并发读取合并为一次请求，正常保存不增加预读', async () => {
    const f = fixture();
    await Promise.all(Array.from({ length: 100 }, () => f.storage.load('reminder.json', 'object')));
    assert.equal(f.reads, 1);
    await f.storage.save('reminder.json', { task: {} }, 'object');
    await f.storage.save('reminder.json', { task: {}, second: {} }, 'object');
    assert.equal(f.reads, 1);
});

test('读写按调用顺序完成，保存固定快照，写后读取不复用写前请求', async () => {
    const f = fixture();
    let release;
    f.read = () => new Promise(resolve => { release = () => resolve(response(f.value)); });
    const before = f.storage.load('reminder.json', 'object');
    await Promise.resolve();
    const data = { newTask: { title: '保存时的标题' } };
    const saving = f.storage.save('reminder.json', data, 'object');
    const after = f.storage.load('reminder.json', 'object');
    data.newTask.title = '随后修改的标题';
    f.read = null;
    release();
    assert.ok((await before).task);
    await saving;
    assert.equal((await after).newTask.title, '保存时的标题');
    assert.equal(f.reads, 2);
});

test('内核保存失败后拦截已排队的后续覆盖，重读后可恢复', async () => {
    const f = fixture();
    await f.storage.load('reminder.json', 'object');
    f.write = () => response({ code: -1, msg: 'disk full' });
    const results = await Promise.allSettled([
        f.storage.save('reminder.json', { task: {} }, 'object'),
        f.storage.save('reminder.json', {}, 'object'),
    ]);
    assert.deepEqual(results.map(r => r.status), ['rejected', 'rejected']);
    assert.equal(f.writes.length, 1);
    await f.storage.load('reminder.json', 'object');
    f.write = null;
    await f.storage.save('reminder.json', { recovered: {} }, 'object');
    assert.equal(f.writes.length, 2);
});

test('读取超时中止请求并释放队列', async () => {
    const f = fixture({}, 15);
    let signal;
    f.read = options => { signal = options.signal; return new Promise(() => {}); };
    await assert.rejects(f.storage.load('reminder.json', 'object'), /超时/);
    assert.equal(signal.aborted, true);
    f.read = null;
    assert.deepEqual(await f.storage.load('reminder.json', 'object'), {});
});

test('响应体挂起或保存超时也会阻止后续覆盖', async () => {
    const f = fixture({}, 15);
    f.read = () => ({ status: 200, text: () => new Promise(() => {}) });
    await assert.rejects(f.storage.load('reminder-settings.json', 'object'), /超时/);
    await assert.rejects(f.storage.save('reminder-settings.json', {}, 'object'), /重新加载/);
    f.read = null;
    await f.storage.load('reminder-settings.json', 'object');
    f.write = () => new Promise(() => {});
    await assert.rejects(f.storage.save('reminder-settings.json', {}, 'object'), /超时/);
    await assert.rejects(f.storage.save('reminder-settings.json', {}, 'object'), /重新加载/);
    assert.equal(f.writes.length, 1);
});

test('只读或卸载状态不发送写请求', async () => {
    const f = fixture();
    await f.storage.load('reminder.json', 'object');
    f.writable = false;
    await assert.rejects(f.storage.save('reminder.json', {}, 'object'), /不可写/);
    assert.equal(f.writes.length, 0);
});

// 执行 index.ts 的真实方法，验证业务缓存与底层保护衔接；不启动思源 GUI。
const source = fs.readFileSync(path.resolve(__dirname, '../src/index.ts'), 'utf8');
const ast = ts.createSourceFile('index.ts', source, ts.ScriptTarget.Latest, true);
const declaration = ast.statements.find(n => ts.isClassDeclaration(n) && n.name?.text === 'ReminderPlugin');
const names = ['loadReminderData', 'saveReminderData', 'loadSettings', 'saveSettings', 'loadHabitData',
    'saveHabitData', 'persistHabitData', 'enqueueHabitSave', 'saveHabitPartial', 'persistHabitPartial',
    'getHabitCheckinFileName', 'stripHabitCheckinData', 'extractHabitCheckinData', 'mergeHabitWithCheckinData'];
const members = declaration.members.filter(m => names.includes(m.name?.getText(ast)));
assert.equal(members.length, names.length);
const js = ts.transpileModule(`class Fixture { ${members.map(m => m.getText(ast)).join('\n')} }`, {
    compilerOptions: { target: ts.ScriptTarget.ES2020 },
}).outputText;
const PluginFixture = new Function('REMINDER_DATA_FILE', 'SETTINGS_FILE', 'HABIT_DATA_FILE', 'HABIT_CHECKIN_DIR',
    'HABIT_CHECKIN_DATA_KEYS', 'createReminderDraft', 'prepareReminderSave', 'ReminderSaveConflict',
    'buildTaskNoteIndex', 'diffTaskNoteIndex', 'cleanupDeletedTaskNotes', 'showMessage', 'i18n', 'console',
    `${js}; return Fixture;`)(
    'reminder.json', 'reminder-settings.json', 'habit.json', 'habitCheckin', ['checkIns', 'hasNotify', 'totalCheckIns'],
    createReminderDraft, prepareReminderSave, ReminderSaveConflict, buildTaskNoteIndex, diffTaskNoteIndex,
    async () => {}, () => {}, key => key, { error() {}, warn() {} });

function reminderFixture(initial) {
    const f = fixture(initial);
    const p = new PluginFixture();
    p.data = {};
    p.protectedStorage = f.storage;
    p.dedupeDataLoad = (_key, _update, task) => task();
    p.taskSync = new TaskSyncGate();
    p.loadData = file => f.storage.load(file, 'object');
    return { f, p };
}

test('思源开始同步后，任务保存等待同步落盘再合并', async () => {
    const { f, p } = reminderFixture({ a: { title: '旧 A' }, b: { title: '旧 B' } });
    const draft = await p.loadReminderData(true);
    draft.b.title = '本机 B';
    p.taskSync.onSyncing(0);
    const pending = p.saveReminderData(draft);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(f.reads, 1);
    assert.equal(f.writes.length, 0);
    f.value.a.title = '同步 A';
    p.taskSync.onSyncing(1);
    await pending;
    assert.deepEqual(f.value, { a: { title: '同步 A' }, b: { title: '本机 B' } });
});

test('保存预读期间开始同步，丢弃首次读到的结果并重新读取', async () => {
    const { f, p } = reminderFixture({ a: { title: '旧 A' }, b: { title: '旧 B' } });
    const draft = await p.loadReminderData(true);
    draft.b.title = '本机 B';
    f.read = () => {
        const old = response(f.value);
        f.value.a.title = '同步 A';
        p.taskSync.onSyncing(0);
        p.taskSync.onSyncing(1);
        f.read = null;
        return old;
    };
    await p.saveReminderData(draft);
    assert.equal(f.reads, 3);
    assert.deepEqual(f.value, { a: { title: '同步 A' }, b: { title: '本机 B' } });
});

test('等待同步超时不写盘，收到结束通知后仍能保存同一个草稿', async () => {
    const { f, p } = reminderFixture({ task: { title: '旧标题' } });
    p.taskSync = new TaskSyncGate(15);
    const draft = await p.loadReminderData(true);
    draft.task.title = '本机标题';
    p.taskSync.onSyncing(0);
    await assert.rejects(p.saveReminderData(draft), TaskSyncBusy);
    assert.equal(f.writes.length, 0);
    p.taskSync.onSyncing(2);
    await p.saveReminderData(draft);
    assert.equal(f.value.task.title, '本机标题');
});

test('任务保存前同步落盘，保留新标题、新增任务、删除及重复实例状态', async () => {
    const { f, p } = reminderFixture({
        a: { title: '旧标题' },
        b: { title: '本机编辑', repeat: { instances: { '2026-12-01': { completed: false } } } },
        deleted: { title: '将删除' },
    });
    const draft = await p.loadReminderData(true);
    draft.b.repeat.instances['2026-12-01'].completed = true;
    assert.equal((await p.loadReminderData()).b.repeat.instances['2026-12-01'].completed, false);
    f.value.a.title = '同步的新标题';
    f.value.b.repeat.instances['2026-12-02'] = { completed: true };
    f.value.added = { title: '同步新增' };
    delete f.value.deleted;
    // 宿主通知可能已经刷新了缓存，但编辑必须继续使用读取草稿时的基线。
    await p.loadReminderData(true);
    await p.saveReminderData(draft);
    assert.deepEqual(f.value, {
        a: { title: '同步的新标题' },
        b: { title: '本机编辑', repeat: { instances: {
            '2026-12-01': { completed: true }, '2026-12-02': { completed: true },
        } } },
        added: { title: '同步新增' },
    });
    assert.equal((await p.loadReminderData()).a.title, '同步的新标题');
});

test('并发保存同一任务的不同字段，以及重试已落盘的操作', async () => {
    const { f, p } = reminderFixture({ task: { title: '旧标题', date: '2026-12-01' } });
    const [first, second, retry] = await Promise.all([
        p.loadReminderData(true), p.loadReminderData(), p.loadReminderData(),
    ]);
    first.task.title = retry.task.title = '新标题';
    second.task.date = '2026-12-05';
    first.task.updatedAt = '2026-12-05T00:00:00Z';
    second.task.updatedAt = '2026-12-05T00:01:00Z';
    await Promise.all([p.saveReminderData(first), p.saveReminderData(second)]);
    await p.saveReminderData(retry);
    assert.deepEqual(f.value.task, {
        title: '新标题', date: '2026-12-05', updatedAt: '2026-12-05T00:01:00Z',
    });
    assert.equal(f.writes.length, 2);
});

test('同字段冲突拒绝整批写入，编辑期间被删除的任务不会复活', async () => {
    const { f, p } = reminderFixture({ a: { title: '旧标题' }, b: { title: 'B' } });
    const draft = await p.loadReminderData(true);
    draft.a.title = '本机标题';
    draft.b.completed = true;
    f.value.a.title = '云端标题';
    await assert.rejects(p.saveReminderData(draft), ReminderSaveConflict);
    delete f.value.a;
    await assert.rejects(p.saveReminderData(draft), ReminderSaveConflict);
    assert.equal(f.writes.length, 0);
    assert.deepEqual(f.value, { b: { title: 'B' } });
});

test('筛选后的项目草稿删除任务时保留其他项目和同步新增任务', async () => {
    const { f, p } = reminderFixture({
        a: { projectId: 'project' }, b: { projectId: 'project' }, other: { projectId: 'other' },
    });
    const source = await p.loadReminderData(true);
    const filtered = carryReminderBaseline({ a: source.a, b: source.b }, source, 'project');
    f.value.added = { projectId: 'project' };
    await p.saveReminderData({ b: source.b }, filtered);
    assert.deepEqual(f.value, { b: source.b, other: source.other, added: { projectId: 'project' } });
    await p.saveReminderData({ b: source.b }, filtered);
    assert.equal(f.writes.length, 1);
});

test('没有基线或保存前预读失败时禁止盲写，可靠重读后可以重试', async () => {
    const { f, p } = reminderFixture({ task: { title: '旧标题' } });
    await assert.rejects(p.saveReminderData({}), ReminderSaveConflict);
    const draft = await p.loadReminderData(true);
    draft.task.title = '新标题';
    f.read = () => response('failed', 503);
    await assert.rejects(p.saveReminderData(draft), /读取失败/);
    assert.equal(f.writes.length, 0);
    f.read = null;
    await p.saveReminderData(draft);
    assert.equal(f.value.task.title, '新标题');
});

test('index：任务刷新失败保留原缓存，首次失败不生成空缓存', async () => {
    const { p } = reminderFixture({});
    const original = { task: { title: '原任务' } };
    p.reminderDataCache = original;
    p.loadData = async () => { throw new Error('read failed'); };
    await assert.rejects(p.loadReminderData(true));
    assert.equal(p.reminderDataCache, original);
    p.reminderDataCache = null;
    await assert.rejects(p.loadReminderData());
    assert.equal(p.reminderDataCache, null);
});

test('index：任务和设置保存失败不发布新缓存，设置读取失败不套用默认值', async () => {
    const p = new PluginFixture();
    p.settings = { language: 'custom' };
    p.reminderDataCache = { task: {} };
    p.saveData = p.loadData = async () => { throw new Error('failed'); };
    await assert.rejects(p.saveReminderData({}));
    await assert.rejects(p.saveSettings({}));
    await assert.rejects(p.loadSettings(true));
    assert.deepEqual(p.reminderDataCache, { task: {} });
    assert.deepEqual(p.settings, { language: 'custom' });
});

test('index：一个习惯明细读取失败，保留完整旧缓存并禁止空索引保存', async () => {
    const p = new PluginFixture();
    const f = fixture();
    p.protectedStorage = f.storage;
    p.habitSaveQueue = Promise.resolve();
    const original = { habit: { checkIns: { yesterday: true } } };
    p.habitDataCache = original;
    p.loadData = async file => {
        if (file === 'habit.json') return { habit: {} };
        throw new Error('checkin read failed');
    };
    p.saveData = () => assert.fail('不应写入');
    await assert.rejects(p.loadHabitData(true));
    assert.equal(p.habitDataCache, original);
    await assert.rejects(p.saveHabitData({}), /重新加载/);
});

test('index：并发保存不同习惯的打卡，不丢失另一习惯的索引更新', async () => {
    const p = new PluginFixture();
    p.habitDataCache = { a: { title: 'A' }, b: { title: 'B' } };
    p.habitSaveQueue = Promise.resolve();
    p.protectedStorage = { assertWritable() {} };
    const writes = [];
    p.saveData = async (file, data) => { await Promise.resolve(); writes.push([file, structuredClone(data)]); };
    await Promise.all([
        p.saveHabitPartial('a', { title: 'A2', checkIns: { today: true } }),
        p.saveHabitPartial('b', { title: 'B2', checkIns: { today: true } }),
    ]);
    assert.deepEqual(writes.at(-1), ['habit.json', { a: { title: 'A2' }, b: { title: 'B2' } }]);
});
