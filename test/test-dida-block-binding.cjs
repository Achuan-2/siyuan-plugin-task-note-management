const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');

const blockA = '20261121000000-abcdefg';
const blockB = '20261121000001-hijklmn';
const docId = '20261121000002-opqrstu';
const blockUrl = id => `siyuan://blocks/${id}`;
const blockLink = id => `[Open Linked Block](${blockUrl(id)})`;

function fixture() {
    const subscription = {
        id: 'subscription', type: 'dida', projectId: 'project', enabled: true,
        didaToken: 'fixture-token', didaSelectedProjects: [{ id: 'list', name: 'List' }],
    };
    const remote = new Map();
    const completed = new Map();
    const completions = [];
    const writes = [];
    const tagCreates = [];
    const deletes = [];
    const deleteStatuses = new Map();
    const lostDeleteResponses = new Set();
    const blockUpdates = [];
    let local = {};
    let subscriptionTasksCache;
    let localReminders = {};
    let projectData = { project: { id: 'project' }, 'local-project': { id: 'local-project' }, 'other-local': { id: 'other-local' } };
    let tagCatalog = [];
    let rejectNextTagCreate = false;
    let raceNextTagCreate = false;
    let ignoreTagWrites = false;
    const errors = [];
    const transfers = [];
    let transferMode = 'convert';
    let nextWriteStatus = 200;
    let nextCompletionStatus = 200;
    let loseNextCompletionResponse = false;
    let failNextProjectRead = false;
    let completedReadStatus = 200;
    const completedQueries = [];
    let rejectLongQueries = false;
    let failBatchNumber;
    let createdSortOrder;
    let ignoreNextParentUpdate = false;
    let rejectNextLocalMove = false;
    let skipNextSubscriptionWrite = false;

    const fetch = async (url, { method, body }) => {
        const endpoint = new URL(url).pathname.replace('/open/v1', '');
        if (endpoint === '/project') return Response.json(subscription.didaSelectedProjects);
        if (endpoint === '/tag') {
            if (tagCatalog === null) return Response.json({}, { status: 404 });
            if (method === 'GET') return Response.json(tagCatalog);
            assert.equal(method, 'POST');
            const tag = JSON.parse(body);
            assert.equal(tag.label.toLowerCase(), tag.name);
            tagCreates.push(tag);
            if (rejectNextTagCreate) {
                rejectNextTagCreate = false;
                return Response.json({}, { status: 503 });
            }
            assert.ok(!tagCatalog.some(entry => entry.name.toLowerCase() === tag.name));
            tagCatalog.push(tag);
            if (raceNextTagCreate) {
                raceNextTagCreate = false;
                return Response.json({}, { status: 409 });
            }
            return Response.json(tag);
        }
        const listData = endpoint.match(/^\/project\/([^/]+)\/data$/);
        if (listData) {
            if (failNextProjectRead) {
                failNextProjectRead = false;
                return Response.json({}, { status: 503 });
            }
            return Response.json({ tasks: [...remote.values()].filter(task => task.projectId === listData[1]) });
        }
        if (endpoint === '/task/completed') {
            const { startDate, endDate } = JSON.parse(body);
            const days = (Date.parse(endDate) - Date.parse(startDate)) / 86400000;
            completedQueries.push(days);
            if (rejectLongQueries && days > 15) return Response.json({}, { status: 400 });
            if (completedQueries.length === failBatchNumber) return Response.json({}, { status: 429 });
            if (completedReadStatus === 204) return new Response(null, { status: 204 });
            return Response.json([...completed.values()], { status: completedReadStatus });
        }
        const taskEndpoint = endpoint.match(/^\/project\/list\/task\/([^/]+)(\/complete)?$/);
        if (taskEndpoint && method === 'GET') {
            const task = remote.get(taskEndpoint[1]) || completed.get(taskEndpoint[1]);
            return task ? Response.json(task) : Response.json({}, { status: 404 });
        }
        if (taskEndpoint?.[2] && method === 'POST') {
            const id = taskEndpoint[1];
            const task = remote.get(id);
            assert.ok(task?.repeatFlag);
            const date = task.startDate.slice(0, 10);
            completions.push(date);
            const status = nextCompletionStatus;
            nextCompletionStatus = 200;
            if (status !== 200) return Response.json({ errorMessage: 'Completion failed' }, { status });
            const count = Number(task.repeatFlag.match(/COUNT=(\d+)/)?.[1]);
            const done = { ...task, status: 2, completedTime: new Date().toISOString() };
            if (count === 1) {
                remote.delete(id);
                completed.set(id, done);
            } else {
                const historyId = `completed-${date}`;
                completed.set(historyId, { ...done, id: historyId, repeatFlag: undefined });
                const nextDate = new Date(new Date(task.startDate).getTime() + 86400000).toISOString();
                remote.set(id, {
                    ...task, startDate: nextDate, dueDate: nextDate, etag: `after-${date}`,
                    repeatFlag: count ? `RRULE:FREQ=DAILY;COUNT=${count - 1}` : task.repeatFlag,
                });
            }
            if (loseNextCompletionResponse) {
                loseNextCompletionResponse = false;
                throw new TypeError('Failed to fetch');
            }
            return new Response(null, { status: 200 });
        }
        if (method === 'DELETE') {
            const [, projectId, taskId] = endpoint.match(/^\/project\/([^/]+)\/task\/([^/]+)$/);
            deletes.push([projectId, taskId]);
            const status = deleteStatuses.get(taskId);
            if (status) return Response.json({ errorMessage: 'Delete failed' }, { status });
            remote.delete(taskId);
            if (lostDeleteResponses.has(taskId)) return Response.json({}, { status: 503 });
            return new Response(null, { status: 204 });
        }
        assert.equal(method, 'POST');
        const payload = JSON.parse(body);
        writes.push(payload);
        const status = nextWriteStatus;
        nextWriteStatus = 200;
        if (status !== 200) return Response.json({ errorMessage: 'Rate limit' }, { status });
        const { tags, ...otherFields } = payload;
        const id = payload.id || `remote-${remote.size + 1}`;
        if (ignoreNextParentUpdate && payload.id && payload.parentId) {
            ignoreNextParentUpdate = false;
            return Response.json(remote.get(id));
        }
        const task = { ...remote.get(id), ...otherFields, ...(!ignoreTagWrites && tags ? { tags } : {}), id, projectId: 'list' };
        if (!payload.id && createdSortOrder !== undefined) task.sortOrder = createdSortOrder;
        remote.set(id, task);
        return Response.json(task);
    };

    const dependencies = {
        '../api': {
            pushErrMsg: async message => { errors.push(message); },
            putFile: async (_path, _isDir, body) => {
                if (skipNextSubscriptionWrite) {
                    skipNextSubscriptionWrite = false;
                    return;
                }
                local = JSON.parse(await body.text());
            },
            getBlockByID: async id => ({ id, root_id: docId }),
            updateBindBlockAtrrs: async (id, _plugin, reminders) => {
                blockUpdates.push([id, Object.values(reminders).filter(task => task.blockId === id).map(task => task.id)]);
            },
        },
        '../pluginInstance': { i18n: () => '' },
        '../components/dialog/DidaTaskTransferDialog': {
            showDidaTaskTransferDialog: async (...args) => {
                transfers.push(args);
                return transferMode;
            },
        },
        '../components/dataManager/repeatUtils': {
            parseReminderInstanceId: () => null,
            withSubscribedReminderTimes: task => task.didaReminderTimes?.length
                ? { ...task, reminderTimes: [...(task.reminderTimes || []), ...task.didaReminderTimes] }
                : task,
        },
        './icsImport': {
            resolveDefaultKanbanStatus: async () => 'todo',
            formatDate: date => date.toLocaleDateString('sv-SE'),
            formatTime: date => date.toTimeString().slice(0, 5),
            parseIcalRRule: rrule => ({ enabled: true, type: 'daily', endCount: rrule.count || undefined }),
        },
        './caldavSubscription': {},
        './repeatTaskDeletion': {},
        './taskActionUndo': {},
        './taskNoteStorage': {
            getTaskNotePreviewText: task => task.noteSummary || '',
            loadTaskNote: async () => '完整的任务备注',
        },
    };
    const modules = new Map();
    const load = name => {
        if (name in dependencies) return dependencies[name];
        if (!name.startsWith('.')) return require(name);
        if (!modules.has(name)) {
            const source = fs.readFileSync(path.join(__dirname, '../src/utils', `${name}.ts`), 'utf8');
            const code = ts.transpileModule(source, {
                compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
            }).outputText;
            const exports = {};
            modules.set(name, exports);
            const window = {
                Lute: { NewNodeID: () => `local-${++nextId}` },
                dispatchEvent() {},
            };
            new Function('require', 'exports', 'fetch', 'window', 'console', code)(load, exports, fetch, window, { ...console, warn() {} });
        }
        return modules.get(name);
    };
    let nextId = 0;
    const api = load('./icsSubscription');
    const { createReminderDraft, prepareReminderSave } = load('./reminderDraft');
    const plugin = {
        loadSubscriptionData: async () => ({ subscriptions: { [subscription.id]: subscription } }),
        loadSubscriptionTasks: async (_id, update = false) => {
            if (update || !subscriptionTasksCache) subscriptionTasksCache = structuredClone(local);
            return subscriptionTasksCache;
        },
        loadReminderData: async () => createReminderDraft(localReminders),
        saveReminderData: async (value, source = value) => {
            if (rejectNextLocalMove && Object.values(value).some(task => task.projectId === 'local-project')) {
                rejectNextLocalMove = false;
                throw new Error('Unable to save local tasks');
            }
            if (!Object.getOwnPropertySymbols(source).length) {
                localReminders = structuredClone(value);
                return;
            }
            const changes = prepareReminderSave(value, source);
            localReminders = changes.apply(localReminders) ?? localReminders;
            changes.committed();
        },
        loadProjectData: async () => structuredClone(projectData),
        saveProjectData: async value => { projectData = structuredClone(value); },
    };
    return {
        remote, writes, tagCreates, deletes, deleteStatuses, lostDeleteResponses, blockUpdates, subscription, plugin, api, completions, errors, transfers,
        collectTaskDeletionIds: load('./taskTreeDeletion').collectTaskDeletionIds,
        sync: async () => assert.equal((await api.syncSubscription(plugin, subscription)).success, true),
        get: id => structuredClone(Object.values(local).find(task => task.didaTaskId === id)),
        seedStoredTask: task => {
            local[task.id] = task;
            subscriptionTasksCache = undefined;
        },
        getReminders: projectId => api.getAllReminders(plugin, projectId),
        getEnvironmentSafeReminders: () => load('./reminderLoadUtils').getEnvironmentSafeAllReminders(plugin),
        save: task => api.saveReminders(plugin, { [task.id]: task }),
        moveToLocal: async id => {
            const reminders = await api.getAllReminders(plugin);
            const task = reminders[id];
            task.projectId = 'local-project';
            task.customGroupId = 'local-group';
            await api.saveReminders(plugin, reminders);
        },
        rejectNextLocalMove: () => { rejectNextLocalMove = true; },
        skipNextSubscriptionWrite: () => { skipNextSubscriptionWrite = true; },
        rateLimitNextWrite: () => { nextWriteStatus = 429; },
        rateLimitNextCompletion: () => { nextCompletionStatus = 429; },
        loseNextCompletionResponse: () => { loseNextCompletionResponse = true; },
        failNextProjectRead: () => { failNextProjectRead = true; },
        completed,
        completedQueries,
        rejectLongQueries: failAt => { rejectLongQueries = true; failBatchNumber = failAt; },
        setCompletedReadStatus: status => { completedReadStatus = status; },
        setCreatedSortOrder: value => { createdSortOrder = value; },
        ignoreNextParentUpdate: () => { ignoreNextParentUpdate = true; },
        setTagCatalog: value => { tagCatalog = value; },
        rejectNextTagCreate: () => { rejectNextTagCreate = true; },
        raceNextTagCreate: () => { raceNextTagCreate = true; },
        ignoreTagWrites: () => { ignoreTagWrites = true; },
        setTransferMode: value => { transferMode = value; },
    };
}

test('滴答已完成查询失败时保留本地记录，仍同步进行中任务和重新打开的任务', async () => {
    const f = fixture();
    const done = { id: 'done', projectId: 'list', title: '已完成', status: 2, completedTime: new Date().toISOString() };
    f.completed.set(done.id, done);
    await f.sync();
    const saved = f.get(done.id);
    assert.ok(saved.completed);
    f.setCompletedReadStatus(503);
    await f.sync();
    assert.deepEqual(f.get(done.id), saved);
    assert.equal((await f.getReminders('project'))[saved.id].completed, true);
    f.remote.set('active', { id: 'active', projectId: 'list', title: '新增' });
    f.setCompletedReadStatus(204);
    await f.sync();
    assert.deepEqual(f.get(done.id), saved);
    assert.equal(f.get('active').title, '新增');
    f.remote.set(done.id, { ...done, status: 0 });
    await f.sync();
    assert.equal(f.get(done.id).id, saved.id);
    assert.equal(f.get(done.id).completed, false);
    assert.equal(f.get(done.id).completedTime, undefined);
});

test('滴答保留仍订阅的清单与收集箱的已完成记录，移除取消订阅的清单记录', async () => {
    const f = fixture();
    f.subscription.didaSelectedProjects.push({ id: 'inbox', name: '收集箱' }, { id: 'other', name: '其他' });
    f.subscription.didaInboxProjectId = 'real-inbox';
    for (const id of ['list', 'real-inbox', 'other']) {
        f.completed.set(id, { id, projectId: id, title: id, status: 2 });
    }
    await f.sync();
    const saved = f.get('real-inbox');
    assert.equal(saved.didaListId, 'inbox');
    f.subscription.didaSelectedProjects.pop();
    delete f.subscription.didaInboxProjectId;
    f.completed.clear();
    await f.sync();
    assert.deepEqual(f.get('real-inbox'), saved);
    assert.equal(f.get('list').completed, true);
    assert.equal(f.get('other'), undefined);
});

test('滴答完成时间按本地日期提供给看板，成功返回空数组时仍保留历史记录', async () => {
    const f = fixture();
    const completedTime = new Date(2026, 10, 22, 0, 15).toISOString();
    f.completed.set('done', { id: 'done', projectId: 'list', title: '已完成', status: 2, completedTime });
    await f.sync();
    assert.equal(f.get('done').completedTime, '2026-11-22 00:15');
    f.completed.clear();
    await f.sync();
    assert.equal(f.get('done').completedTime, '2026-11-22 00:15');
});

test('滴答首次查询一年，成功后增量同步，长时间离线和新增清单扩展查询范围', async () => {
    const f = fixture();
    f.setCompletedReadStatus(503);
    await f.sync();
    f.setCompletedReadStatus(200);
    await f.sync();
    await f.sync();
    assert.deepEqual(f.completedQueries, [365, 365, 15]);
    f.subscription.didaSelectedProjects[0].completedSyncAt = new Date(Date.now() - 60 * 86400000).toISOString();
    await f.sync();
    assert.ok(f.completedQueries.at(-1) >= 60 && f.completedQueries.at(-1) < 62);
    f.subscription.didaSelectedProjects.push({ id: 'another', name: '新清单' });
    await f.sync();
    assert.equal(f.completedQueries.at(-1), 365);
});

test('滴答拒绝长跨度时分段补齐一年，同一任务只保留一份', async () => {
    const f = fixture();
    f.rejectLongQueries();
    f.completed.set('done', { id: 'done', projectId: 'list', title: '历史', status: 2 });
    await f.sync();
    assert.equal(f.completedQueries[0], 365);
    assert.equal(f.completedQueries.slice(1).reduce((sum, days) => sum + days, 0), 365);
    assert.equal(Object.keys(await f.getReminders('project')).length, 1);
    await f.sync();
    assert.equal(f.completedQueries.at(-1), 15);
});

test('滴答分段补查被限流时保留已取得记录，下次继续覆盖未完成的时间范围', async () => {
    const f = fixture();
    f.rejectLongQueries(3);
    f.completed.set('recent', { id: 'recent', projectId: 'list', status: 2 });
    await f.sync();
    assert.deepEqual(f.completedQueries, [365, 15, 15]);
    assert.equal(f.get('recent').completed, true);
    assert.equal(f.subscription.didaSelectedProjects[0].completedSyncAt, undefined);
    f.completed.clear();
    await f.sync();
    assert.equal(f.completedQueries[3], 365);
    assert.equal(f.get('recent').completed, true);
});

test('滴答跨年完成记录保留父子层级和本地位置，重新打开或手动删除后不复活', async () => {
    const f = fixture();
    const done = { projectId: 'list', status: 2, completedTime: '2020-01-01T00:00:00Z' };
    f.completed.set('parent', { ...done, id: 'parent', title: '父任务' });
    f.completed.set('child', { ...done, id: 'child', parentId: 'parent', title: '子任务' });
    await f.sync();
    const parent = f.get('parent');
    const child = f.get('child');
    f.seedStoredTask({ ...parent, didaLocalPlacement: { projectId: 'local-project', customGroupId: 'group' } });
    f.completed.clear();
    f.remote.set('new', { id: 'new', projectId: 'list', title: '新任务' });
    await f.sync();
    assert.equal(f.get('child').parentId, parent.id);
    assert.equal((await f.getReminders('local-project'))[parent.id].customGroupId, 'group');
    f.remote.set('parent', { id: 'parent', projectId: 'list', title: '重新打开', status: 0 });
    f.seedStoredTask({ ...child, manualDelete: true });
    await f.sync();
    assert.equal(f.get('parent').id, parent.id);
    assert.equal(f.get('parent').completed, false);
    assert.equal((await f.getReminders('project'))[child.id], undefined);
    assert.equal(f.get('child').manualDelete, true);
});

test('滴答父任务下新建子任务，使用远端父 ID 和父任务所属清单，重同步后仍是子任务', async () => {
    const f = fixture();
    f.remote.set('remote-parent', { id: 'remote-parent', projectId: 'list', title: '滴答父任务' });
    await f.sync();
    const parent = f.get('remote-parent');
    assert.notEqual(parent.id, parent.didaTaskId);
    const child = { id: 'local-child', parentId: parent.id, title: '新子任务', customGroupId: 'dida-list:other' };
    const created = await f.api.createDidaSubscriptionSubtask(f.plugin, parent, child);
    assert.equal(f.writes.length, 1);
    assert.equal(f.writes[0].parentId, parent.didaTaskId);
    assert.equal(f.writes[0].projectId, parent.didaProjectId);
    assert.equal(created.parentId, parent.id);
    assert.equal(created.didaParentTaskId, parent.didaTaskId);
    assert.equal(created.caldavEditable, true);
    assert.deepEqual(Object.keys(await f.plugin.loadReminderData()), []);

    await f.api.createDidaSubscriptionSubtask(f.plugin, parent, child);
    assert.equal(f.writes.length, 1);
    await f.sync();
    assert.equal(f.get(created.didaTaskId).id, child.id);
    assert.equal(f.get(created.didaTaskId).parentId, parent.id);
});

test('滴答拒绝写入或订阅改为只读时，子任务创建失败且不写本地数据', async () => {
    const f = fixture();
    f.remote.set('remote-parent', { id: 'remote-parent', projectId: 'list', title: '滴答父任务' });
    await f.sync();
    const parent = f.get('remote-parent');
    const child = { id: 'local-child', parentId: parent.id, title: '新子任务' };

    f.rateLimitNextWrite();
    await assert.rejects(f.api.createDidaSubscriptionSubtask(f.plugin, parent, child), { status: 429 });
    assert.equal((await f.getReminders())[child.id], undefined);
    assert.deepEqual(Object.keys(await f.plugin.loadReminderData()), []);
    f.subscription.readonly = true;
    await assert.rejects(f.api.createDidaSubscriptionSubtask(f.plugin, parent, child), /subscription is not editable/);
    assert.equal(f.writes.length, 1);
});

test('父任务从订阅移除后，新建入口不会把子任务误建成顶级任务', async () => {
    const f = fixture();
    f.remote.set('remote-parent', { id: 'remote-parent', projectId: 'list', title: '滴答父任务' });
    await f.sync();
    const parent = f.get('remote-parent');
    f.remote.delete('remote-parent');
    await f.sync();

    await assert.rejects(f.api.createDidaSubscriptionSubtask(f.plugin, parent, {
        id: 'local-child', parentId: parent.id, title: '新子任务',
    }), /parent task is unavailable/);
    assert.equal(f.writes.length, 0);
});

test('滴答订阅换算全天、提前和截止提醒，重新同步可更新和移除远端提醒', async () => {
    const f = fixture();
    const at = localDateTime => new Date(localDateTime).toISOString();
    const allDay = { id: 'all-day', projectId: 'list', title: '全天', isAllDay: true,
        startDate: at('2026-12-08T00:00'), reminders: ['TRIGGER:P0DT9H0M0S', 'TRIGGER:-PT9H', 'TRIGGER:invalid'] };
    const timed = { id: 'timed', projectId: 'list', title: '定时', startDate: at('2026-12-08T00:15'),
        dueDate: at('2026-12-08T10:00'), reminders: ['TRIGGER:-PT30M', 'TRIGGER;RELATED=END:-PT30M', 'TRIGGER:-PT30M'] };
    f.remote.set(allDay.id, allDay);
    f.remote.set(timed.id, timed);
    await f.sync();
    assert.deepEqual(f.get(allDay.id).didaReminderTimes, [
        { time: '2026-12-07T15:00', dayOffset: -1 }, { time: '2026-12-08T09:00', dayOffset: 0 },
    ]);
    assert.deepEqual(f.get(timed.id).didaReminderTimes, [
        { time: '2026-12-07T23:45', dayOffset: -1 }, { time: '2026-12-08T09:30', dayOffset: 0 },
    ]);
    await f.save({ ...f.get(timed.id), reminderTimes: [{ time: '2026-12-08T09:45' }] });
    delete timed.reminders;
    await f.sync();
    assert.deepEqual(f.get(timed.id).didaReminderTimes, []);
    assert.deepEqual(f.get(timed.id).reminderTimes, [{ time: '2026-12-08T09:45' }]);
});

test('调整滴答任务的父任务时使用原任务 ID，同步后保留新层级和任务内容', async () => {
    const f = fixture();
    f.remote.set('parent', { id: 'parent', projectId: 'list', title: '父任务' });
    f.remote.set('old-parent', { id: 'old-parent', projectId: 'list', title: '旧父任务' });
    f.remote.set('child', { id: 'child', projectId: 'list', parentId: 'old-parent', title: '原任务', content: '备注' });
    f.remote.set('grandchild', { id: 'grandchild', projectId: 'list', parentId: 'child', title: '已有子任务' });
    await f.sync();
    const child = f.get('child');
    const parent = f.get('parent');
    const storedChild = { ...child };
    delete storedChild.isSubscribed;
    delete storedChild.subscriptionId;
    delete storedChild.subscriptionType;
    f.seedStoredTask(storedChild);
    await Promise.all([
        f.api.setDidaSubscriptionTaskParent(f.plugin, child, parent),
        f.api.setDidaSubscriptionTaskParent(f.plugin, child, parent),
    ]);
    assert.deepEqual(f.writes, [{ id: 'child', projectId: 'list', parentId: 'parent' }]);
    await f.save({ ...child, title: '更新标题' });
    assert.equal(f.get('child').parentId, parent.id);
    assert.equal(f.get('child').didaParentTaskId, parent.didaTaskId);
    await f.sync();
    assert.equal(f.get('child').id, child.id);
    assert.equal(f.get('child').parentId, parent.id);
    assert.equal(f.get('grandchild').parentId, child.id);
    assert.equal(f.get('child').note, '备注');
    assert.equal(f.get('child').title, '更新标题');
    assert.deepEqual(Object.keys(await f.plugin.loadReminderData()), []);
});

test('拖拽拒绝循环、失效的目标和跨清单关系，远端失败时保留原层级', async () => {
    const f = fixture();
    f.remote.set('parent', { id: 'parent', projectId: 'list', title: '父任务' });
    f.remote.set('target', { id: 'target', projectId: 'list', title: '目标任务' });
    f.remote.set('child', { id: 'child', projectId: 'list', parentId: 'parent', title: '原任务' });
    await f.sync();
    const child = f.get('child');
    const parent = f.get('parent');
    const target = f.get('target');
    const setParent = (source, destination) => f.api.setDidaSubscriptionTaskParent(f.plugin, source, destination);
    await assert.rejects(setParent(parent, child), /descendant/);
    await assert.rejects(setParent(child, { ...target, didaProjectId: 'other' }), /same list/);
    await assert.rejects(setParent(child, { ...target, id: 'missing' }), /unavailable/);
    f.subscription.readonly = true;
    await assert.rejects(setParent(child, target), /subscription is not editable/);
    f.subscription.readonly = false;
    assert.equal(f.writes.length, 0);

    f.rateLimitNextWrite();
    await assert.rejects(setParent(child, target), { status: 429 });
    assert.equal(f.get('child').parentId, parent.id);
    f.ignoreNextParentUpdate();
    await assert.rejects(setParent(child, target), /did not confirm/);
    assert.equal(f.get('child').parentId, parent.id);
});

test('看板右键为可写滴答任务打开子任务编辑，保存后写回父任务所在清单', async () => {
    const f = fixture();
    f.remote.set('remote-parent', { id: 'remote-parent', projectId: 'list', title: '订阅父任务' });
    await f.sync();
    const parent = f.get('remote-parent');
    const relative = '../src/components/dialog/SubtasksDialog.ts';
    const source = ts.createSourceFile(relative, fs.readFileSync(path.join(__dirname, relative), 'utf8'), ts.ScriptTarget.Latest, true);
    const declaration = source.statements.find(node => ts.isClassDeclaration(node) && node.name.text === 'SubtasksDialog');
    const methods = [
        'show', 'loadSubtasks', 'startInlineSubtask', 'getResolvedRootParentTask', 'getResolvedTempParentTask',
        'getRenderedParentId', 'persistInlineTitle', 'buildInlineSubtask', 'parseInstanceParentId', 'getOptimisticParentTask',
    ];
    const code = ts.transpileModule(`class Editor { ${declaration.members.filter(node => methods.includes(node.name?.getText(source)))
        .map(node => node.getText(source)).join('\n')} }`, { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText;
    const i18n = key => key;
    const showMessage = message => assert.fail(message);
    const dialogDependencies = {
        Dialog: class {}, getAllReminders: f.api.getAllReminders,
        canCreateDidaSubtasks: f.api.canCreateDidaSubtasks, createDidaSubscriptionSubtask: f.api.createDidaSubscriptionSubtask,
        window: { addEventListener() {}, dispatchEvent() {} }, CustomEvent: class {},
        i18n, showMessage,
    };
    const Dialog = new Function(...Object.keys(dialogDependencies), `${code}; return Editor;`)(
        ...Object.values(dialogDependencies),
    );
    let dialog;
    class SubtasksDialog extends Dialog {
        constructor(parentId, plugin) {
            super();
            Object.assign(this, { parentId, plugin });
            dialog = this;
        }
        ensureRenderDependencies() {}
        renderDialogTitle() {}
        renderContent() {}
        renderSubtasks() {}
        bindEvents() {}
        updateSortDisplay() {}
        finishPendingChanges() { return true; }
        openSubtaskDraft(parentId) { this.draftParentId = parentId; }
    }
    const boardPath = '../src/components/panel/ProjectKanbanView.ts';
    const boardSource = ts.createSourceFile(boardPath, fs.readFileSync(path.join(__dirname, boardPath), 'utf8'), ts.ScriptTarget.Latest, true);
    const boardClass = boardSource.statements.find(node => ts.isClassDeclaration(node) && node.name.text === 'ProjectKanbanView');
    const menuMethod = boardClass.members.find(node => node.name?.getText(boardSource) === 'showTaskContextMenu');
    const boardCode = ts.transpileModule(`class Board { ${menuMethod.getText(boardSource)} }`, {
        compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
    }).outputText;
    let menuItems;
    const projectManager = { getProjectTags: async () => [], getProjectCustomGroups: async () => [], getDefaultKanbanStatuses: () => [] };
    const boardDependencies = {
        Menu: class {
            constructor() { menuItems = []; }
            addItem(item) { menuItems.push(item); }
            addSeparator() {}
            open() {}
        },
        SubtasksDialog, i18n, canCreateDidaSubtasks: f.api.canCreateDidaSubtasks,
        isWritableSubscriptionType: f.api.isWritableSubscriptionType,
        getLogicalDateString: () => '', getRelativeDateString: () => '', buildQuickDateMenuItems: () => [],
        require: () => ({ ProjectManager: { getInstance: () => projectManager } }),
        showMessage,
    };
    const Board = new Function(...Object.keys(boardDependencies), `${boardCode}; return Board;`)(...Object.values(boardDependencies));
    const board = Object.assign(new Board(), {
        tasks: [], plugin: { ...f.plugin, settings: { pomodoroDirectStart: true } }, projectManager,
        kanbanStatuses: [], getTaskStatus: () => 'doing', getTaskRealProjectId: () => parent.projectId,
        buildTaskTagMenuItems: () => [],
    });
    const point = { clientX: 0, clientY: 0 };
    for (const task of [{ ...parent, caldavEditable: false }, { ...parent, isRepeatInstance: true }, { ...parent, subscriptionType: 'caldav' }]) {
        await board.showTaskContextMenu(point, task);
        assert.ok(!menuItems.some(item => item.label === 'createSubtask'));
    }
    await board.showTaskContextMenu(point, parent);
    await menuItems.find(item => item.label === 'createSubtask').click();
    assert.equal(dialog.draftParentId, parent.id);
    assert.equal(await dialog.persistInlineTitle({ id: 'inline-child', parentId: parent.id, title: '行内子任务' }), true);
    assert.equal(dialog.subtasks[0].isSubscribed, true);
    assert.equal(dialog.subtasks[0].didaParentTaskId, parent.didaTaskId);
    assert.deepEqual(Object.keys(await f.plugin.loadReminderData()), []);
});

test('子任务详情从订阅读取父任务标题，本地任务仍在本地查找', async () => {
    const f = fixture();
    f.remote.set('remote-parent', { id: 'remote-parent', projectId: 'list', title: '订阅父任务' });
    f.remote.set('remote-child', { id: 'remote-child', projectId: 'list', parentId: 'remote-parent', title: '订阅子任务' });
    await f.sync();

    const relative = '../src/components/dialog/QuickReminderDialog.ts';
    const source = ts.createSourceFile(relative, fs.readFileSync(path.join(__dirname, relative), 'utf8'), ts.ScriptTarget.Latest, true);
    const methods = ['loadHierarchyReminders', 'updateParentTaskDisplay'];
    const declaration = source.statements.find(node => ts.isClassDeclaration(node) && node.name.text === 'QuickReminderDialog');
    const code = ts.transpileModule(`class Dialog { ${declaration.members.filter(node => methods.includes(node.name?.getText(source)))
        .map(node => node.getText(source)).join('\n')} }`, { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText;
    const Dialog = new Function('getAllReminders', 'i18n', `${code}; return Dialog;`)(f.api.getAllReminders, key => key);
    const fields = Object.fromEntries(['quickParentTaskGroup', 'quickParentTaskDisplay', 'quickViewParentBtn', 'quickRemoveParentBtn']
        .map(id => [`#${id}`, { style: {}, classList: { add() {} }, setAttribute() {} }]));
    const dialog = Object.assign(new Dialog(), {
        plugin: f.plugin,
        reminder: f.get('remote-child'),
        dialog: { element: { querySelector: selector => fields[selector] } },
        canSelectParentTask: () => false,
    });
    await dialog.updateParentTaskDisplay();
    assert.equal(fields['#quickParentTaskDisplay'].value, '订阅父任务');
    assert.equal(fields['#quickViewParentBtn'].style.display, '');
    assert.equal(fields['#quickRemoveParentBtn'].style.display, 'none');

    await f.plugin.saveReminderData({ native: { id: 'native', title: '本地父任务' } });
    dialog.reminder = { parentId: 'native' };
    await dialog.updateParentTaskDisplay();
    assert.equal(fields['#quickParentTaskDisplay'].value, '本地父任务');
});

async function recurringDidaFixture(repeatFlag = 'RRULE:FREQ=DAILY;COUNT=2') {
    const f = fixture();
    f.remote.set('series', {
        id: 'series', projectId: 'list', title: '重复任务', status: 0, etag: 'initial',
        repeatFlag, isAllDay: true, startDate: '2026-11-22T00:00:00Z', dueDate: '2026-11-22T00:00:00Z',
    });
    await f.sync();
    return f;
}

function markOccurrenceCompleted(task, date = task.date) {
    return { ...task, repeat: { ...task.repeat, instances: {
        ...task.repeat.instances, [date]: { ...task.repeat.instances?.[date], completed: true },
    } } };
}

for (const loadReminders of ['getReminders', 'getEnvironmentSafeReminders']) {
    test(`${loadReminders} 返回的重复任务可原地勾选，订阅缓存仍能检测并写回滴答`, async () => {
        const f = await recurringDidaFixture();
        const current = f.get('series');
        const reminders = await f[loadReminders]();
        const task = reminders[current.id];
        task.repeat.instances ??= {};
        task.repeat.instances[task.date] = { completed: true };

        await f.api.saveReminders(f.plugin, reminders);
        await f.sync();
        assert.deepEqual(f.completions, ['2026-11-22']);
        assert.equal(f.get('series').date, '2026-11-23');
        assert.equal(f.get('completed-2026-11-22').completed, true);
    });
}

test('连续完成滴答重复实例会推进远端日期，重新同步保留独立的完成记录', async () => {
    const f = await recurringDidaFixture();
    const task = f.get('series');
    const checked = markOccurrenceCompleted(task);
    await Promise.all([f.save(checked), f.sync(), f.save(checked)]);
    const next = f.get('series');
    assert.equal(next.id, task.id);
    assert.equal(next.date, '2026-11-23');
    assert.equal(next.repeat.endCount, 1);
    assert.deepEqual(f.completions, ['2026-11-22']);
    assert.equal(f.get('completed-2026-11-22').completed, true);
    assert.equal(next.repeat.instances['2026-11-22'].completed, undefined);

    await f.save(markOccurrenceCompleted(next));
    await f.sync();
    assert.deepEqual(f.completions, ['2026-11-22', '2026-11-23']);
    assert.equal(f.writes.length, 0);
    assert.equal(f.get('series').completed, true);
    assert.equal(f.get('series').repeat, undefined);
});

test('滴答拒绝完成请求时回滚勾选，重试后可以完成', async () => {
    const f = await recurringDidaFixture();
    f.rateLimitNextCompletion();
    await assert.rejects(f.save(markOccurrenceCompleted(f.get('series'))), /429/);
    assert.equal(f.get('series').repeat.instances, undefined);
    await f.save(markOccurrenceCompleted(f.get('series')));
    assert.equal(f.get('series').date, '2026-11-23');
});

test('滴答完成成功但拉取失败时，等待重同步且不重复完成', async () => {
    const f = await recurringDidaFixture();
    const checked = markOccurrenceCompleted(f.get('series'));
    f.failNextProjectRead();
    await f.save(checked);
    assert.equal(f.get('series').repeat.instances['2026-11-22'].completed, true);
    await f.save(checked);
    await f.sync();
    assert.deepEqual(f.completions, ['2026-11-22']);
    assert.equal(f.get('series').date, '2026-11-23');
    assert.equal(f.get('completed-2026-11-22').completed, true);
});

test('滴答已处理但浏览器丢失响应时，不经代理重复提交完成', async () => {
    const f = await recurringDidaFixture();
    f.loseNextCompletionResponse();
    await f.save(markOccurrenceCompleted(f.get('series')));
    assert.deepEqual(f.completions, ['2026-11-22']);
    assert.equal(f.get('series').date, '2026-11-23');
});

test('完成预览中的未来日期时，不会提前完成远端当前实例', async () => {
    const f = await recurringDidaFixture();
    await assert.rejects(f.save(markOccurrenceCompleted(f.get('series'), '2026-11-23')));
    assert.deepEqual(f.completions, []);
    assert.equal(f.get('series').date, '2026-11-22');
    assert.equal(f.get('series').repeat.instances, undefined);
});

test('旧版留下的本地勾选可在同步后重新完成，保留该实例的备注', async () => {
    const f = await recurringDidaFixture();
    const oldTask = markOccurrenceCompleted(f.get('series'));
    oldTask.repeat.instances[oldTask.date].note = '实例备注';
    f.seedStoredTask(oldTask);
    await f.sync();
    const restored = f.get('series');
    assert.deepEqual(restored.repeat.instances[restored.date], { note: '实例备注' });
    await f.save(markOccurrenceCompleted(restored));
    assert.equal(f.get('series').date, '2026-11-23');
    assert.deepEqual(f.completions, ['2026-11-22']);
});

test('绑定任务创建、换绑和解绑只更新滴答详情里的思源链接', async () => {
    const f = fixture();
    await f.save({ id: 'local', projectId: 'project', title: '整理实验记录', notes: true, blockId: blockA, docId });
    assert.equal(f.writes[0].title, '整理实验记录');
    assert.equal(f.writes[0].content, `${blockLink(blockA)}\n\n完整的任务备注`);

    const task = f.get('remote-1');
    await f.save({ ...task, blockId: blockB });
    assert.equal(f.writes[1].content, `${blockLink(blockB)}\n\n完整的任务备注`);
    await f.save({ ...f.get('remote-1'), blockId: null, docId: null });
    assert.equal(f.writes[2].content, '完整的任务备注');
    await f.sync();
    assert.equal(f.get('remote-1').blockId, null);
    assert.equal(f.writes.length, 3);
});

function boardDeleteFixture(f, tasks, selectedIds) {
    const file = fs.readFileSync(path.join(__dirname, '../src/components/panel/ProjectKanbanView.ts'), 'utf8');
    const ast = ts.createSourceFile('kanban.ts', file, ts.ScriptTarget.Latest, true);
    const methods = ast.statements.find(node => ts.isClassDeclaration(node) && node.name?.text === 'ProjectKanbanView')
        .members.filter(method => ['batchDelete', 'deleteTasksByIds'].includes(method.name?.getText(ast)));
    const code = ts.transpileModule(`class Board { ${methods.map(method => method.getText(ast)).join('\n')} }`, {
        compilerOptions: { target: ts.ScriptTarget.ES2020 },
    }).outputText;
    const state = { messages: [], notifications: [], undo: [], confirmations: [] };
    const dependencies = {
        ...f.api,
        collectTaskDeletionIds: f.collectTaskDeletionIds,
        updateBindBlockAtrrs: async () => {},
        i18n: (key, vars) => [key, vars].filter(Boolean),
        showMessage: message => state.messages.push(message),
        confirm: (_title, message, callback) => state.confirmations.push({ message, callback }),
        TaskActionUndo: class {
            constructor(plugin, before) { this.plugin = plugin; this.before = before; }
            async save(after) {
                const deleted = Object.values(this.before).filter(task => !after[task.id]);
                assert.ok(deleted.every(task => !task.isSubscribed));
                await this.plugin.saveReminderData(Object.fromEntries(Object.entries(after).filter(([, task]) => !task.isSubscribed)));
            }
            show(message) { state.undo.push(message); }
        },
    };
    const Board = new Function(...Object.keys(dependencies), `${code}; return Board;`)(...Object.values(dependencies));
    const board = Object.assign(new Board(), {
        plugin: { ...f.plugin, cancelMobileNotification: async id => state.notifications.push(id) },
        tasks,
        selectedTaskIds: new Set(selectedIds),
        updateBatchToolbar() {},
        dispatchReminderUpdate() {},
        queueLoadTasks: async () => {},
    });
    const confirmDelete = async () => {
        board.batchDelete();
        await state.confirmations.at(-1).callback();
    };
    return { board, state, confirmDelete };
}

test('项目看板混合批删本地和滴答任务，未渲染的滴答子任务也走远端删除', async () => {
    const f = fixture();
    await f.plugin.saveReminderData({ native: { id: 'native' }, keep: { id: 'keep' } });
    f.remote.set('parent', { id: 'parent', projectId: 'list', title: '滴答父任务' });
    f.remote.set('child', { id: 'child', projectId: 'list', parentId: 'parent', title: '滴答子任务' });
    f.remote.set('keep', { id: 'keep', projectId: 'list', title: '另一个滴答任务' });
    await f.sync();
    const all = await f.api.getAllReminders(f.plugin);
    const parentId = f.get('parent').id;
    const childId = f.get('child').id;
    const { board, state, confirmDelete } = boardDeleteFixture(f, [all.native, all[parentId]], ['native', parentId]);

    await confirmDelete();

    assert.deepEqual(f.deletes, [['list', 'child'], ['list', 'parent']]);
    assert.deepEqual([...board.selectedTaskIds], []);
    assert.deepEqual(state.notifications, ['native', childId, parentId]);
    assert.equal(state.undo[0][0], 'batchDeleteLocalUndo');
    assert.deepEqual(Object.keys(await f.plugin.loadReminderData()), ['keep']);
    await f.sync();
    assert.equal(f.get('parent'), undefined);
    assert.equal(f.get('child'), undefined);
    assert.ok(f.get('keep'));
});

test('批量滴答删除限流时只移除成功项，保留其余选中项供重试', async () => {
    const f = fixture();
    for (const id of ['first', 'limited', 'last']) f.remote.set(id, { id, projectId: 'list', title: id });
    f.deleteStatuses.set('limited', 429);
    await f.sync();
    const tasks = Object.values(await f.api.getAllReminders(f.plugin));
    const { board, state, confirmDelete } = boardDeleteFixture(f, tasks, tasks.map(task => task.id));

    await confirmDelete();

    assert.deepEqual(f.deletes.map(([, id]) => id), ['first', 'limited']);
    assert.deepEqual([...board.selectedTaskIds], [f.get('limited').id, f.get('last').id]);
    assert.equal(f.get('first'), undefined);
    assert.equal(state.messages.at(-1)[0], 'batchDeletePartial');
    assert.deepEqual(state.undo, []);

    f.deleteStatuses.clear();
    await confirmDelete();
    assert.deepEqual(f.deletes.map(([, id]) => id), ['first', 'limited', 'limited', 'last']);
    assert.equal(board.selectedTaskIds.size, 0);
    assert.equal(f.remote.size, 0);
});

test('滴答重复实例按系列确认删除，订阅禁止删除时保留任务', async () => {
    const f = fixture();
    f.subscription.caldavDeletable = false;
    f.remote.set('series', { id: 'series', projectId: 'list', title: '滴答重复任务' });
    await f.sync();
    const series = (await f.api.getAllReminders(f.plugin))[f.get('series').id];
    const instance = { ...series, id: `${series.id}_2026-11-21`, originalId: series.id, isRepeatInstance: true };
    const { board, state, confirmDelete } = boardDeleteFixture(f, [instance], [instance.id]);

    await confirmDelete();

    assert.match(state.confirmations[0].message, /confirmBatchDeleteDidaSeries/);
    assert.deepEqual(f.deletes, []);
    assert.ok(board.selectedTaskIds.has(instance.id));
    assert.equal(state.messages.at(-1)[0], 'batchDeleteFailed');

    f.subscription.caldavDeletable = true;
    await confirmDelete();
    assert.deepEqual(f.deletes, [['list', 'series']]);
    assert.equal(board.selectedTaskIds.size, 0);
});

test('子任务删除失败时，不删除可能级联移除它的滴答父任务', async () => {
    const f = fixture();
    f.remote.set('parent', { id: 'parent', projectId: 'list', title: '父任务' });
    f.remote.set('child', { id: 'child', projectId: 'list', parentId: 'parent', title: '子任务' });
    f.deleteStatuses.set('child', 403);
    await f.sync();
    const all = Object.values(await f.api.getAllReminders(f.plugin));

    assert.deepEqual(await f.api.deleteDidaSubscriptionTasks(f.plugin, all), new Set());
    assert.deepEqual(f.deletes, [['list', 'child']]);
    assert.ok(f.get('parent'));
    assert.ok(f.get('child'));
});

test('拉回时从详情或整个链接标题恢复绑定，普通的思源链接保留在备注', async () => {
    const f = fixture();
    f.remote.set('details', { id: 'details', projectId: 'list', title: '远端任务', content: `${blockLink(blockA)}\n\n正文` });
    f.remote.set('title', { id: 'title', projectId: 'list', title: `[旧任务 [附录]](${blockUrl(blockB)})` });
    const reference = `[参考资料](${blockUrl(blockA)})`;
    f.remote.set('reference', { id: 'reference', projectId: 'list', title: '普通任务', content: reference });
    await f.sync();
    assert.equal(f.get('details').blockId, blockA);
    assert.equal(f.get('details').docId, docId);
    assert.equal(f.get('details').note, '正文');
    assert.equal(f.get('title').blockId, blockB);
    assert.equal(f.get('title').title, '旧任务 [附录]');
    assert.equal(f.get('reference').blockId, undefined);
    assert.equal(f.get('reference').note, reference);
    assert.deepEqual(f.blockUpdates, [[blockA, [f.get('details').id]], [blockB, [f.get('title').id]]]);

    f.remote.get('title').title = '远端改名';
    await f.sync();
    assert.equal(f.get('title').title, '远端改名');
    assert.equal(f.get('title').blockId, blockB);
    assert.equal(f.blockUpdates.length, 2);
    assert.equal(f.writes.length, 0);
});

test('限流后的解绑保留本地状态，重新保存清除远端链接并保留检查事项', async () => {
    const f = fixture();
    f.remote.set('checklist', {
        id: 'checklist', projectId: 'list', title: '检查清单', content: '正文',
        desc: `${blockLink(blockA)}\n\n原有描述`, items: [{ title: '第一项' }],
    });
    await f.sync();
    assert.equal(f.get('checklist').note, '正文\n\n原有描述\n\n- [ ] 第一项');

    f.rateLimitNextWrite();
    await f.save({ ...f.get('checklist'), blockId: null, docId: null });
    assert.equal(f.get('checklist').didaBlockSyncPending, true);
    await f.sync();
    assert.equal(f.get('checklist').blockId, null);
    assert.equal(f.remote.get('checklist').desc, `${blockLink(blockA)}\n\n原有描述`);

    await f.save(f.get('checklist'));
    assert.equal(f.get('checklist').didaBlockSyncPending, undefined);
    assert.equal(f.remote.get('checklist').content, '正文');
    assert.equal(f.remote.get('checklist').desc, '原有描述');
    assert.deepEqual(f.remote.get('checklist').items, [{ title: '第一项' }]);
    await f.sync();
    assert.equal(f.get('checklist').blockId, null);
});

test('旧版已经放在本地项目中的滴答任务仅改分组时，不会删除远端任务', async () => {
    const f = fixture();
    f.remote.set('task', { id: 'task', projectId: 'list', title: '滴答任务' });
    await f.sync();
    const task = f.get('task');
    assert.equal(task.customGroupId, 'dida_group_list');

    f.seedStoredTask({ ...task, projectId: 'local-project', customGroupId: 'local-group' });

    f.remote.get('task').title = '滴答更新的标题';
    await f.sync();
    const updated = (await f.getReminders())[task.id];
    assert.equal(updated.projectId, 'local-project');
    assert.equal(updated.customGroupId, 'local-group');
    assert.equal(updated.title, '滴答更新的标题');

    delete updated.customGroupId;
    await f.save(updated);
    await f.sync();
    assert.equal((await f.getReminders('local-project'))[task.id].customGroupId, undefined);
    assert.equal((await f.getReminders('project'))[task.id].customGroupId, 'dida_group_list');
    assert.equal(f.writes.length, 0);
    assert.deepEqual(f.deletes, []);
});

test('滴答任务选择双向同步后同时显示于两个项目，更换本地项目复用同一个任务', async () => {
    const f = fixture();
    f.setTransferMode('sync');
    f.remote.set('task', { id: 'task', projectId: 'list', title: '滴答任务' });
    await f.sync();
    const { id } = f.get('task');
    await f.moveToLocal(id);
    assert.deepEqual(f.transfers, [['fromDida', true, true]]);
    assert.deepEqual(f.deletes, []);

    const sourceBoard = await f.getReminders('project');
    const localBoard = await f.getReminders('local-project');
    assert.equal(sourceBoard[id].customGroupId, 'dida_group_list');
    assert.equal(localBoard[id].customGroupId, 'local-group');
    assert.equal(localBoard[id].didaTaskId, sourceBoard[id].didaTaskId);
    assert.deepEqual(Object.keys(await f.getReminders()), [id]);
    localBoard[id].title = '本地改名';
    await f.api.saveReminders(f.plugin, localBoard);
    assert.equal(f.remote.get('task').title, '本地改名');
    assert.equal((await f.getReminders('project'))[id].title, '本地改名');
    sourceBoard[id].date = '2026-12-10';
    await f.api.saveReminders(f.plugin, sourceBoard);
    assert.equal(f.remote.get('task').title, '本地改名');
    assert.equal((await f.getReminders('local-project'))[id].date, '2026-12-10');

    f.remote.get('task').title = '滴答改名';
    await f.sync();
    const move = await f.getReminders('project');
    assert.equal((await f.getReminders('local-project'))[id].title, '滴答改名');
    move[id].projectId = 'other-local';
    move[id].customGroupId = 'other-group';
    await f.api.saveReminders(f.plugin, move);
    assert.equal(f.transfers.length, 1);
    assert.equal((await f.getReminders('local-project'))[id], undefined);
    assert.equal((await f.getReminders('other-local'))[id].customGroupId, 'other-group');
    assert.equal((await f.getReminders('project'))[id].customGroupId, 'dida_group_list');
    assert.equal(f.remote.size, 1);
});

test('双向同步任务从本地项目添加新标签时先登记名称和颜色，重新添加时复用', async () => {
    const f = fixture();
    f.setTransferMode('sync');
    f.setTagCatalog([{ name: 'remote', label: '远端标签' }]);
    const projects = await f.plugin.loadProjectData();
    projects['local-project'].tags = [{ id: 'local-tag', name: '新增标签Mix', color: '#3498db' }];
    await f.plugin.saveProjectData(projects);
    f.remote.set('task', { id: 'task', projectId: 'list', tags: ['remote'] });
    await f.sync();
    const { id } = f.get('task');
    await f.moveToLocal(id);
    const localBoard = await f.getReminders('local-project');
    const localTags = (await f.plugin.loadProjectData())['local-project'].tags;
    assert.equal(localBoard[id].tagIds[0], localTags.find(tag => tag.name === '远端标签').id);
    localBoard[id].tagIds.push('local-tag');
    await f.api.saveReminders(f.plugin, localBoard);
    assert.deepEqual(f.tagCreates, [{ name: '新增标签mix', label: '新增标签Mix', color: '#3498db' }]);
    assert.deepEqual(f.remote.get('task').tags, ['remote', '新增标签mix']);
    const sourceBoard = await f.getReminders('project');
    assert.equal(sourceBoard[id].tagIds.length, 2);
    sourceBoard[id].tagIds = [];
    await f.api.saveReminders(f.plugin, sourceBoard);
    assert.deepEqual(f.remote.get('task').tags, []);
    assert.deepEqual((await f.getReminders('local-project'))[id].tagIds, []);

    const latest = await f.getReminders('local-project');
    latest[id].tagIds = ['local-tag'];
    await f.api.saveReminders(f.plugin, latest);
    assert.equal(f.tagCreates.length, 1);
    assert.deepEqual(f.remote.get('task').tags, ['新增标签mix']);
});

test('滴答新标签登记失败时保留任务原有标签，重试时可复用其他设备已登记的标签', async () => {
    const f = fixture();
    f.setTagCatalog([{ name: 'existing' }]);
    f.remote.set('task', { id: 'task', projectId: 'list', tags: ['existing'] });
    await f.sync();
    const { id, tagIds } = f.get('task');
    const projects = await f.plugin.loadProjectData();
    projects.project.tags.push({ id: 'new-tag', name: '新标签', color: '#123456' });
    await f.plugin.saveProjectData(projects);
    const update = async title => {
        const tasks = await f.getReminders('project');
        tasks[id].tagIds.push('new-tag');
        if (title) tasks[id].title = title;
        await f.api.saveReminders(f.plugin, tasks);
    };
    f.rejectNextTagCreate();
    await assert.rejects(update(), f.api.DidaTagSyncError);
    assert.deepEqual(f.get('task').tagIds, tagIds);
    assert.deepEqual(f.remote.get('task').tags, ['existing']);
    assert.equal(f.writes.length, 0);

    f.rejectNextTagCreate();
    await assert.rejects(update('同时改名'), f.api.DidaTagSyncError);
    assert.equal(f.remote.get('task').title, '同时改名');
    assert.deepEqual(f.remote.get('task').tags, ['existing']);

    f.raceNextTagCreate();
    await update();
    assert.deepEqual(f.remote.get('task').tags, ['existing', '新标签']);
});

test('本地任务编辑选择双向同步后只创建一个滴答任务，并保留本地看板位置', async () => {
    const f = fixture();
    f.setTransferMode('sync');
    const projects = await f.plugin.loadProjectData();
    projects['local-project'].tags = [{ id: 'transfer-tag', name: 'Transfer', color: '#123456' }];
    await f.plugin.saveProjectData(projects);
    await f.save({
        id: 'local', projectId: 'local-project', title: '原本是本地任务', customGroupId: 'local-group', tagIds: ['transfer-tag'],
    });
    assert.deepEqual(f.tagCreates, []);
    const draft = await f.getReminders();
    const mode = await f.api.confirmDidaTaskProjectChange(f.plugin, draft.local, 'project');
    draft.local.projectId = 'project';
    draft.local.customGroupId = 'dida_group_list';
    await f.api.saveReminders(f.plugin, draft, { didaTransferMode: mode });
    assert.deepEqual(f.transfers, [['toDida', true, true]]);
    assert.equal(f.remote.size, 1);
    assert.deepEqual(f.tagCreates, [{ name: 'transfer', label: 'Transfer', color: '#123456' }]);
    assert.deepEqual(f.remote.get('remote-1').tags, ['transfer']);
    assert.equal((await f.plugin.loadReminderData()).local, undefined);
    assert.equal((await f.getReminders('local-project')).local.customGroupId, 'local-group');
    const sourceBoard = await f.getReminders('project');
    sourceBoard.local.title = '在订阅项目中改名';
    await f.api.saveReminders(f.plugin, sourceBoard);
    assert.equal((await f.getReminders('local-project')).local.title, '在订阅项目中改名');
    await f.sync();
    assert.equal(f.remote.size, 1);
    assert.equal((await f.getReminders('project')).local.didaTaskId, 'remote-1');
});

test('双向同步的本地父任务新建子任务后，两个项目立即显示同一个子任务', async () => {
    const f = fixture();
    await f.save({ id: 'parent', projectId: 'local-project', title: '父任务', customGroupId: 'local-group', milestoneId: 'local-milestone' });
    const draft = await f.getReminders();
    draft.parent.projectId = 'project';
    draft.parent.customGroupId = 'dida_group_list';
    delete draft.parent.milestoneId;
    await f.api.saveReminders(f.plugin, draft, { didaTransferMode: 'sync' });

    const parent = (await f.getReminders('local-project')).parent;
    const child = { id: 'child', parentId: parent.id, title: '新子任务', projectId: parent.projectId, sort: 1000 };
    const created = await f.api.createDidaSubscriptionSubtask(f.plugin, parent, child);
    assert.equal(created.projectId, 'local-project');
    assert.equal(created.customGroupId, 'local-group');
    assert.equal(created.milestoneId, 'local-milestone');
    assert.equal(created.sort, 1000);
    const verify = async () => {
        const local = (await f.getReminders('local-project')).child;
        const subscription = (await f.getReminders('project')).child;
        assert.equal(local.parentId, parent.id);
        assert.equal(subscription.parentId, parent.id);
        assert.equal(local.didaTaskId, subscription.didaTaskId);
        assert.equal(local.customGroupId, 'local-group');
        assert.equal(subscription.customGroupId, 'dida_group_list');
        assert.equal(subscription.milestoneId, undefined);
        assert.equal((await f.getEnvironmentSafeReminders()).child.projectId, 'local-project');
    };
    await verify();
    await f.api.createDidaSubscriptionSubtask(f.plugin, parent, child);
    await f.sync();
    await verify();
    assert.equal(f.remote.size, 2);
    assert.equal(f.remote.get(created.didaTaskId).parentId, parent.didaTaskId);
    assert.deepEqual(Object.keys(await f.plugin.loadReminderData()), []);
});

test('滴答重新同步补齐旧子任务的本地位置，并保留显式移回订阅项目的子任务', async () => {
    const f = fixture();
    f.setTransferMode('sync');
    f.remote.set('grandchild', { id: 'grandchild', projectId: 'list', parentId: 'child' });
    f.remote.set('child', { id: 'child', projectId: 'list', parentId: 'parent' });
    f.remote.set('parent', { id: 'parent', projectId: 'list' });
    f.remote.set('former-child', { id: 'former-child', projectId: 'list', parentId: 'parent' });
    await f.sync();
    const parentId = f.get('parent').id;
    const childId = f.get('child').id;
    const grandchildId = f.get('grandchild').id;
    const formerChildId = f.get('former-child').id;
    delete f.remote.get('former-child').parentId;
    await f.moveToLocal(parentId);
    assert.equal((await f.getReminders('local-project'))[childId], undefined);

    await f.sync();
    let local = await f.getReminders('local-project');
    assert.equal(local[childId].parentId, parentId);
    assert.equal(local[grandchildId].parentId, childId);
    assert.equal(local[grandchildId].customGroupId, 'local-group');
    assert.equal(local[formerChildId], undefined);
    assert.equal(f.writes.length, 0);

    local[grandchildId].projectId = 'project';
    local[grandchildId].customGroupId = 'dida_group_list';
    await f.api.saveReminders(f.plugin, local);
    await f.sync();
    local = await f.getReminders('local-project');
    assert.equal(local[grandchildId], undefined);
    assert.equal((await f.getReminders('project'))[grandchildId].parentId, childId);
});

test('本地任务转为滴答任务前可取消，创建失败时保留本地原任务', async () => {
    const f = fixture();
    await f.save({ id: 'local', projectId: 'local-project', title: '原本是本地任务' });
    const attempt = async () => {
        const draft = await f.getReminders();
        draft.local.projectId = 'project';
        await f.api.saveReminders(f.plugin, draft);
    };
    f.setTransferMode(undefined);
    await assert.rejects(attempt(), f.api.DidaTransferCancelled);
    assert.deepEqual(f.writes, []);
    assert.equal((await f.getReminders('local-project')).local.title, '原本是本地任务');

    f.setTransferMode('convert');
    f.rateLimitNextWrite();
    await assert.rejects(attempt(), f.api.DidaLocalMoveError);
    assert.equal((await f.getReminders('local-project')).local.title, '原本是本地任务');
    assert.equal(f.remote.size, 0);

    await attempt();
    assert.equal((await f.getReminders('local-project')).local, undefined);
    assert.equal((await f.getReminders('project')).local.didaTaskId, 'remote-1');
    assert.equal(f.remote.size, 1);
});

test('滴答已创建但订阅文件未写入时，重试复用已创建的远端任务', async () => {
    const f = fixture();
    await f.save({ id: 'local', projectId: 'local-project', title: '原本是本地任务' });
    const attempt = async () => {
        const draft = await f.getReminders('local-project');
        draft.local.projectId = 'project';
        await f.api.saveReminders(f.plugin, draft);
    };
    f.skipNextSubscriptionWrite();
    await assert.rejects(attempt(), f.api.DidaLocalMoveError);
    assert.equal(f.remote.size, 1);
    assert.equal((await f.plugin.loadReminderData()).local.projectId, 'local-project');
    await f.sync();
    await attempt();
    assert.equal(f.remote.size, 1);
    assert.deepEqual(Object.keys(await f.getReminders('project')), ['local']);
    assert.equal((await f.plugin.loadReminderData()).local, undefined);
});

test('移入滴答时发送可转换的重复规则，无法转换的重复任务保留在本地', async () => {
    const f = fixture();
    const move = async (id, type) => {
        const local = await f.plugin.loadReminderData();
        local[id] = { id, projectId: 'local-project', date: '2026-12-10', title: type,
            repeat: { enabled: true, type, interval: 2, endType: 'never' } };
        await f.plugin.saveReminderData(local);
        const draft = await f.getReminders();
        draft[id].projectId = 'project';
        await f.api.saveReminders(f.plugin, draft);
    };
    await move('regular', 'daily');
    assert.equal(f.remote.get('remote-1').repeatFlag, 'RRULE:FREQ=DAILY;INTERVAL=2');
    await f.sync();
    assert.equal((await f.getReminders('project')).regular.repeat.enabled, true);
    await assert.rejects(move('lunar', 'lunar-monthly'), f.api.DidaLocalMoveError);
    assert.equal(f.remote.size, 1);
    assert.equal((await f.getReminders('local-project')).lunar.repeat.type, 'lunar-monthly');
});

test('滴答任务迁移到本地看板后删除远端原任务，后续同步保留本地任务和分组', async () => {
    const f = fixture();
    f.remote.set('parent', { id: 'parent', projectId: 'list', title: '父任务', content: `${blockLink(blockA)}\n\n正文` });
    f.remote.set('child', { id: 'child', projectId: 'list', parentId: 'parent', title: '子任务' });
    await f.sync();
    const parent = f.get('parent');
    const child = f.get('child');
    const staleReminders = await f.getReminders();

    await f.moveToLocal(parent.id);
    assert.deepEqual(f.deletes, [['list', 'child'], ['list', 'parent']]);
    assert.equal(f.remote.size, 0);
    assert.equal(f.get('parent'), undefined);
    assert.equal(f.get('child'), undefined);

    await f.api.saveReminders(f.plugin, staleReminders);
    await f.sync();
    const reminders = await f.getReminders();
    assert.equal(reminders[parent.id].projectId, 'local-project');
    assert.equal(reminders[parent.id].customGroupId, 'local-group');
    assert.equal(reminders[parent.id].note, '正文');
    assert.equal(reminders[parent.id].blockId, blockA);
    assert.equal(reminders[parent.id].subscriptionId, undefined);
    assert.equal(reminders[parent.id].didaTaskId, undefined);
    assert.equal(reminders[child.id].projectId, 'local-project');
    assert.equal(reminders[child.id].parentId, parent.id);
    assert.equal(reminders[child.id].customGroupId, 'local-group');
    assert.deepEqual(f.writes, []);
});

test('禁止删除或本地任务保存失败时，迁移不删除滴答原任务', async () => {
    const f = fixture();
    f.remote.set('task', { id: 'task', projectId: 'list', title: '滴答任务' });
    await f.sync();
    const { id } = f.get('task');

    f.subscription.caldavDeletable = false;
    await assert.rejects(f.moveToLocal(id), f.api.DidaLocalMoveError);
    f.subscription.caldavDeletable = true;
    f.rejectNextLocalMove();
    await assert.rejects(f.moveToLocal(id), /Unable to save local tasks/);
    assert.deepEqual(f.deletes, []);
    assert.equal(f.get('task').projectId, 'project');
    assert.equal((await f.plugin.loadReminderData())[id], undefined);
});

test('子任务删除失败时保留滴答父任务，重试后完成迁移', async () => {
    const f = fixture();
    f.remote.set('parent', { id: 'parent', projectId: 'list' });
    f.remote.set('child', { id: 'child', projectId: 'list', parentId: 'parent' });
    await f.sync();
    const parentId = f.get('parent').id;
    const childId = f.get('child').id;

    f.deleteStatuses.set('child', 429);
    await assert.rejects(f.moveToLocal(parentId), f.api.DidaLocalMoveError);
    assert.deepEqual(f.deletes, [['list', 'child']]);
    assert.equal(f.get('parent').projectId, 'project');
    assert.equal(f.get('child').parentId, parentId);
    const afterFailure = await f.plugin.loadReminderData();
    assert.equal(afterFailure[parentId], undefined);
    assert.equal(afterFailure[childId], undefined);

    f.deleteStatuses.clear();
    await f.moveToLocal(parentId);
    assert.deepEqual(f.deletes, [['list', 'child'], ['list', 'child'], ['list', 'parent']]);
    assert.equal((await f.plugin.loadReminderData())[childId].parentId, parentId);
});

test('远端已删除却未收到成功响应时，重新同步仍保留本地任务', async () => {
    const f = fixture();
    f.remote.set('task', { id: 'task', projectId: 'list', title: '滴答任务' });
    await f.sync();
    const { id } = f.get('task');
    f.lostDeleteResponses.add('task');

    await assert.rejects(f.moveToLocal(id), f.api.DidaLocalMoveError);
    assert.equal(f.get('task').projectId, 'project');
    await f.sync();
    const reminders = await f.getReminders();
    assert.equal(reminders[id].projectId, 'local-project');
    assert.equal(reminders[id].customGroupId, 'local-group');
    assert.equal(reminders[id].isSubscribed, undefined);
});

test('远端删除后订阅文件未写入时，本地任务已保留且下次同步清除旧订阅记录', async () => {
    const f = fixture();
    f.remote.set('task', { id: 'task', projectId: 'list', title: '滴答任务' });
    await f.sync();
    const { id } = f.get('task');
    f.skipNextSubscriptionWrite();

    await assert.rejects(f.moveToLocal(id), f.api.DidaLocalMoveError);
    assert.equal(f.remote.has('task'), false);
    assert.equal((await f.plugin.loadReminderData())[id].projectId, 'local-project');
    await f.sync();
    assert.equal(f.get('task'), undefined);
    assert.equal((await f.getReminders())[id].isSubscribed, undefined);
});

test('滴答订阅项目内的任务随远端清单变动更新分组', async () => {
    const f = fixture();
    f.subscription.didaSelectedProjects.push({ id: 'other-list', name: 'Other List' });
    const task = { id: 'task', projectId: 'list', title: '滴答任务' };
    f.remote.set(task.id, task);
    await f.sync();
    const localId = f.get(task.id).id;
    assert.equal(f.get(task.id).customGroupId, 'dida_group_list');

    task.projectId = 'other-list';
    await f.sync();
    const updated = f.get(task.id);
    assert.equal(updated.id, localId);
    assert.equal(updated.projectId, f.subscription.projectId);
    assert.equal(updated.didaListId, 'other-list');
    assert.equal(updated.customGroupId, 'dida_group_other-list');
    assert.equal(f.writes.length, 0);
});

test('滴答标签同步为项目标签和任务标签，复用同名标签并在目录不可用时从任务读取', async () => {
    const f = fixture();
    const projects = await f.plugin.loadProjectData();
    projects.project.tags = [
        { id: 'existing', name: '重要', color: '#123456' },
        { id: 'default', name: '本地默认', color: '#654321' },
    ];
    f.subscription.tagIds = ['default'];
    await f.plugin.saveProjectData(projects);
    f.setTagCatalog([
        { name: 'important', label: '重要', color: '#FF0000' },
        { name: 'unused', label: '未使用', color: '#00FF00' },
    ]);
    f.remote.set('task', { id: 'task', projectId: 'list', tags: ['important', '临时', 'IMPORTANT'] });
    await f.sync();

    const tags = (await f.plugin.loadProjectData()).project.tags;
    assert.deepEqual(tags.find(tag => tag.id === 'existing'), { id: 'existing', name: '重要', color: '#123456', didaName: 'important' });
    assert.equal(tags.find(tag => tag.name === '未使用').color, '#00FF00');
    const tempTagId = tags.find(tag => tag.name === '临时').id;
    assert.deepEqual(f.get('task').tagIds, ['default', 'existing', tempTagId]);

    f.setTagCatalog(null);
    f.remote.get('task').tags = ['临时', '备用'];
    await f.sync();
    const fallbackTags = (await f.plugin.loadProjectData()).project.tags;
    assert.deepEqual(fallbackTags.slice(0, tags.length), tags);
    assert.deepEqual(f.get('task').tagIds, ['default', tempTagId, fallbackTags.find(tag => tag.name === '备用').id]);
    assert.deepEqual(f.writes, []);
});

test('增删滴答任务标签只写回本次改动，保留远端刚添加的标签并支持清空', async () => {
    const f = fixture();
    f.setTagCatalog([{ name: 'first' }, { name: 'added' }, { name: 'remote' }]);
    f.remote.set('task', { id: 'task', projectId: 'list', title: '滴答任务', tags: ['first'] });
    await f.sync();
    const { id } = f.get('task');
    const reminders = await f.getReminders();
    const stale = await f.getReminders();
    const tags = (await f.plugin.loadProjectData()).project.tags;
    const added = tags.find(tag => tag.didaName === 'added').id;
    const remote = tags.find(tag => tag.didaName === 'remote').id;
    f.remote.get('task').tags.push('remote');
    reminders[id].tagIds.splice(0, 1, added);
    await f.api.saveReminders(f.plugin, reminders);
    assert.deepEqual(f.writes, [{ id: 'task', projectId: 'list', tags: ['remote', 'added'] }]);
    assert.deepEqual(f.get('task').tagIds, [added, remote]);

    await f.api.saveReminders(f.plugin, stale);
    assert.equal(f.writes.length, 1);
    const latest = await f.getReminders();
    latest[id].tagIds = [];
    await f.api.saveReminders(f.plugin, latest);
    assert.deepEqual(f.writes[1], { id: 'task', projectId: 'list', tags: [] });
    await f.sync();
    assert.deepEqual(f.get('task').tagIds, []);
});

test('新建滴答任务可发送标签，服务端未应用标签时保留上次确认的标签和已创建的任务', async () => {
    const f = fixture();
    f.setTagCatalog([{ name: 'first' }, { name: 'added' }]);
    f.remote.set('task', { id: 'task', projectId: 'list', tags: ['first'] });
    await f.sync();
    const { id, tagIds } = f.get('task');
    const added = (await f.plugin.loadProjectData()).project.tags.find(tag => tag.didaName === 'added').id;
    await f.save({ id: 'confirmed', projectId: 'project', title: '新任务', tagIds: [added] });
    assert.deepEqual(f.remote.get('remote-2').tags, ['added']);
    assert.deepEqual(f.get('remote-2').tagIds, [added]);

    const reminders = await f.getReminders();
    reminders[id].tagIds = [added];
    f.ignoreTagWrites();
    await assert.rejects(f.api.saveReminders(f.plugin, reminders), f.api.DidaTagSyncError);
    assert.deepEqual(f.remote.get('task').tags, ['first']);
    assert.deepEqual(f.get('task').tagIds, tagIds);

    await f.save({ id: 'new', projectId: 'project', title: '新任务', tagIds: [added] });
    assert.equal(f.get('remote-3').id, 'new');
    assert.deepEqual(f.get('remote-3').tagIds, []);
    assert.equal(f.errors.length, 1);
    await f.sync();
    assert.equal(f.remote.size, 3);
});

test('滴答任务的 sortOrder 转为看板降序，远端换序时更新原任务', async () => {
    const f = fixture();
    f.remote.set('older', { id: 'older', projectId: 'list', sortOrder: 0 });
    f.remote.set('newer', { id: 'newer', projectId: 'list', sortOrder: -1099511627776 });
    f.remote.set('last', { id: 'last', projectId: 'list', sortOrder: 1099511627776 });
    await f.sync();

    const order = () => [...f.remote.keys()].sort((a, b) => f.get(b).sort - f.get(a).sort);
    assert.deepEqual(order(), ['newer', 'older', 'last']);
    assert.equal(f.get('older').sort, 0);
    const oldTaskId = f.get('older').id;

    f.remote.get('older').sortOrder = -2199023255552;
    delete f.remote.get('newer').sortOrder;
    await f.sync();
    assert.deepEqual(order(), ['older', 'newer', 'last']);
    assert.equal(f.get('older').id, oldTaskId);
    assert.equal(f.get('newer').sort, 1099511627776);
    assert.equal(f.writes.length, 0);
});

test('在思源新建滴答任务时立即保存创建响应中的排序值', async () => {
    const f = fixture();
    f.setCreatedSortOrder(-3298534883328);
    await f.save({ id: 'local', projectId: 'project', title: '新任务', sort: 10 });
    assert.equal(f.get('remote-1').sort, 3298534883328);
    assert.equal(f.writes[0].sortOrder, undefined);

    f.setCreatedSortOrder(undefined);
    await f.save({ id: 'fallback', projectId: 'project', title: '没有远端排序值', sort: 20 });
    assert.equal(f.get('remote-2').sort, 20);
});

test('新建滴答订阅项目默认手动降序，编辑订阅保留项目自己的排序条件', () => {
    const file = fs.readFileSync(path.join(__dirname, '../src/components/settings/icsSubscriptionPanel.svelte'), 'utf8');
    const [, script] = file.match(/<script lang="ts">([\s\S]*?)<\/script>/);
    const ast = ts.createSourceFile('subscription.ts', script, ts.ScriptTarget.Latest, true);
    let expression;
    function visit(node) {
        if (ts.isVariableDeclaration(node) && node.name.getText(ast) === 'project'
            && node.initializer && ts.isObjectLiteralExpression(node.initializer)
            && node.initializer.properties.some(property => property.name?.getText(ast) === 'isSubscription')) {
            expression = node.initializer.getText(ast);
        }
        ts.forEachChild(node, visit);
    }
    visit(ast);
    assert.ok(expression);
    const buildProject = new Function('type', 'isNew', 'existingProj', `
        const displayDefaults = {}, projectId = 'project', folder = { id: 'folder' };
        const name = 'Subscription', subId = 'subscription', sort = 10;
        return (${expression});
    `);
    const project = buildProject('dida', true, {});
    assert.deepEqual(project.sortCriteria, [{ method: 'manual', order: 'desc' }]);
    assert.equal(project.sortRule, 'manual');
    assert.equal(project.sortOrder, 'desc');
    const custom = [{ method: 'priority', order: 'desc' }, { method: 'manual', order: 'asc' }];
    assert.deepEqual(buildProject('dida', false, { sortCriteria: custom }).sortCriteria, custom);
    assert.equal(buildProject('caldav', true, {}).sortCriteria, undefined);
});
