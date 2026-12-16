import { pushErrMsg, pushMsg, putFile, getFile, removeFile, forwardProxy, getBlockByID, updateBindBlockAtrrs } from '../api';
import { ParsedIcsEvent, parseIcsFile, isEventPast, resolveDefaultKanbanStatus } from './icsImport';
import { deleteCalDavTask, fetchCalDavEvents, hasCalDavRemoteTaskChanged, putCalDavTask } from './caldavSubscription';
import {
    completeDidaRepeatOccurrence,
    createDidaTask,
    deleteDidaTask,
    fetchDidaTasks,
    hasDidaRemoteTaskChanged,
    syncDidaProjectGroups,
    updateDidaTask,
    updateDidaTaskParent,
    type DidaRemoteTaskEvent,
    type DidaSelectedProject,
} from './didaSubscription';
import { i18n } from "../pluginInstance";
import { getTaskBoundBlockId } from './taskTitleLinks';
import { TaskHierarchyIndex } from './taskHierarchy';
import { cloneTaskData, equalTaskData } from './taskUndoPatch';
import { carryReminderBaseline, getReminderDraftBaseline } from './reminderDraft';
import { withSubscribedReminderTimes } from '../components/dataManager/repeatUtils';
import {
    didaTagKey, getDidaTagsForTagIds, getDidaTagAssignments, mergeDidaProjectTags,
    mergeDidaTaskTagIds, normalizeDidaTagNames, type DidaProjectTag, type DidaTag,
} from './didaTaskTags';
import { type DidaLocalPlacement, normalizeDidaPlacement, projectDidaTask, readDidaLocalPlacement } from './didaTaskPlacement';
import type { DidaTransferDirection, DidaTransferMode } from '../components/dialog/DidaTaskTransferDialog';
import { buildRRuleFromRepeat } from './icsRepeatRule';
import { getLocalDateTimeString } from './dateUtils';

const didaSubscriptionOperations = new WeakMap<object, Map<string, Promise<unknown>>>();
// Track the project seen by the editor without persisting it in the subscription file.
const didaSourceProject = Symbol('didaSourceProject');
const didaSourceTagIds = Symbol('didaSourceTagIds');
const didaSourceTask = Symbol('didaSourceTask');
const didaSharedFields = [
    'title', 'date', 'time', 'endDate', 'endTime', 'note', 'notes', 'noteSummary', 'noteAssets', 'noteId',
    'blockId', 'docId', 'url', 'priority', 'completed', 'completedTime', 'repeat',
] as const;

export class DidaLocalMoveError extends Error {}
export class DidaTagSyncError extends Error {}
export class DidaTransferCancelled extends Error {}

function runDidaSubscriptionOperation<T>(plugin: object, id: string, operation: () => Promise<T>): Promise<T> {
    let operations = didaSubscriptionOperations.get(plugin);
    if (!operations) {
        operations = new Map();
        didaSubscriptionOperations.set(plugin, operations);
    }
    const previous = operations.get(id) || Promise.resolve();
    const pending = previous.then(operation, operation);
    operations.set(id, pending);
    return pending.finally(() => {
        if (operations.get(id) === pending) operations.delete(id);
    });
}

export interface IcsSubscription {
    id: string;
    name: string;
    type?: 'ics' | 'caldav' | 'dida';
    provider?: 'generic' | 'apple' | 'feishu' | 'dingtalk' | 'wecom' | 'qq';
    readonly?: boolean; // Whether CalDAV write-back is disabled (e.g. DingTalk is read-only)
    url: string;
    username?: string;
    password?: string;
    didaToken?: string;
    didaSelectedProjects?: DidaSelectedProject[];
    didaInboxProjectId?: string;
    projectId: string; // Required - must have a project
    categoryId?: string;
    priority?: 'high' | 'medium' | 'low' | 'none';
    syncInterval: 'manual' | '15min' | '30min' | 'hourly' | '4hour' | '12hour' | 'daily' | 'dailyAt';
    dailySyncTime?: string; // 每天同步时间点，格式 HH:MM（当 syncInterval 为 'dailyAt' 时使用）
    enabled: boolean;
    lastSync?: string; // ISO timestamp
    lastSyncStatus?: 'success' | 'error';
    lastSyncError?: string;
    tagIds?: string[];
    showInSidebar?: boolean;
    showInMatrix?: boolean;
    showNoteInCalendar?: boolean;
    caldavEditable?: boolean;
    caldavDeletable?: boolean;
    createdAt: string;
}

export function isWritableSubscriptionType(subscriptionType?: string): boolean {
    return subscriptionType === 'caldav' || subscriptionType === 'dida';
}

export function isSubscriptionEditable(subscription: any): boolean {
    if (!subscription || !isWritableSubscriptionType(subscription.type)) return false;
    if (subscription.readonly === true) return false;
    if (subscription.type === 'dida') {
        return subscription.caldavEditable !== false;
    }
    const provider = subscription.provider || 'generic';
    if (provider === 'wecom') return true;
    if (provider === 'dingtalk') return false;
    if (provider === 'feishu') return false;
    if (provider === 'qq') return false;
    return subscription.caldavEditable !== false;
}

export function isSubscriptionDeletable(subscription: any): boolean {
    if (!subscription || !isWritableSubscriptionType(subscription.type)) return false;
    if (subscription.readonly === true) return false;
    if (subscription.type === 'dida') {
        return subscription.caldavDeletable !== false;
    }
    const provider = subscription.provider || 'generic';
    if (provider === 'wecom') return true;
    if (provider === 'qq') return true;
    if (provider === 'feishu' || provider === 'dingtalk') {
        return subscription.caldavDeletable === true;
    }
    return subscription.caldavDeletable !== false;
}

function getDidaTransferDirection(
    task: any, target: string | undefined, subscriptions: Record<string, IcsSubscription>,
): DidaTransferDirection | undefined {
    if (!task || !target || task.projectId === target) return;
    const destination = Object.values(subscriptions).find(sub => sub.projectId === target);
    if (!task.isSubscribed && destination?.type === 'dida') return 'toDida';
    const source = subscriptions[task.subscriptionId];
    if (source?.type === 'dida' && !destination && !task.didaLocalPlacement && task.projectId === source.projectId) {
        return 'fromDida';
    }
}

async function chooseDidaTransferMode(
    direction: DidaTransferDirection, subscription: IcsSubscription,
): Promise<DidaTransferMode> {
    const writable = subscription.enabled && isSubscriptionEditable(subscription) && !!subscription.didaToken?.trim();
    if (direction === 'toDida' && !writable) throw new DidaLocalMoveError(i18n('didaTransferToDidaReadOnly'));
    const canConvert = direction === 'toDida' ? writable : isSubscriptionDeletable(subscription) && !!subscription.didaToken?.trim();
    if (!canConvert && !writable) throw new DidaLocalMoveError(i18n('didaMoveToLocalReadOnly'));
    const { showDidaTaskTransferDialog } = await import('../components/dialog/DidaTaskTransferDialog');
    const mode = await showDidaTaskTransferDialog(direction, canConvert, writable);
    if (!mode) throw new DidaTransferCancelled();
    return mode;
}

/** Lets the editor ask before saving notes or changing task data. */
export async function confirmDidaTaskProjectChange(plugin: any, task: any, projectId?: string): Promise<DidaTransferMode | undefined> {
    if (!task || !projectId || task.projectId === projectId) return;
    const { subscriptions } = await loadSubscriptions(plugin);
    const direction = getDidaTransferDirection(task, projectId, subscriptions);
    if (!direction) return;
    const subscription = direction === 'toDida'
        ? Object.values(subscriptions).find(sub => sub.projectId === projectId)!
        : subscriptions[task.subscriptionId];
    return chooseDidaTransferMode(direction, subscription);
}

export async function getEditableSubscriptionProjectIds(plugin: any): Promise<Set<string>> {
    const result = new Set<string>();
    try {
        const subData = await loadSubscriptions(plugin);
        for (const sub of Object.values(subData?.subscriptions || {}) as IcsSubscription[]) {
            if (sub && sub.enabled && sub.projectId && isSubscriptionEditable(sub)) {
                result.add(sub.projectId);
            }
        }
    } catch (error) {
        console.warn('Failed to load editable subscription project IDs:', error);
    }
    return result;
}

export async function getEditableSubscriptionByProjectId(
    plugin: any,
    projectId?: string | null
): Promise<IcsSubscription | null> {
    if (!projectId) return null;
    try {
        const subData = await loadSubscriptions(plugin);
        for (const sub of Object.values(subData?.subscriptions || {}) as IcsSubscription[]) {
            if (sub && sub.enabled && sub.projectId === projectId && isSubscriptionEditable(sub)) {
                return sub;
            }
        }
    } catch (error) {
        console.warn('Failed to find editable subscription by projectId:', error);
    }
    return null;
}

export interface IcsSubscriptionData {
    subscriptions: { [id: string]: IcsSubscription };
}

const SUBSCRIPTION_DATA_FILE = 'ics-subscriptions.json';
const SUBSCRIBE_DIR = '/data/storage/petal/siyuan-plugin-task-note-management/Subscribe/';

/**
 * Get subscription file path
 */
function getSubscriptionFilePath(subscriptionId: string): string {
    return `${SUBSCRIBE_DIR}${subscriptionId}.json`;
}
export async function loadSubscriptions(plugin: any): Promise<IcsSubscriptionData> {
    if (plugin && typeof plugin.loadSubscriptionData === 'function') {
        return await plugin.loadSubscriptionData();
    }
    try {
        const data = await plugin.loadData(SUBSCRIPTION_DATA_FILE);
        return data || { subscriptions: {} };
    } catch (error) {
        console.error('Failed to load ICS subscriptions:', error);
        return { subscriptions: {} };
    }
}

/**
 * Save ICS subscriptions metadata
 */
export async function saveSubscriptions(plugin: any, data: IcsSubscriptionData): Promise<void> {
    try {
        await plugin.saveData(SUBSCRIPTION_DATA_FILE, data);
        if (plugin && typeof plugin.loadSubscriptionData === 'function') {
            await plugin.loadSubscriptionData(true);
        }
    } catch (error) {
        console.error('Failed to save ICS subscriptions:', error);
        throw error;
    }
}

/**
 * Load subscription tasks from its dedicated file
 */
export async function loadSubscriptionTasks(plugin: any, subscriptionId: string): Promise<any> {
    if (plugin && typeof plugin.loadSubscriptionTasks === 'function') {
        return await plugin.loadSubscriptionTasks(subscriptionId);
    }
    try {
        const filePath = getSubscriptionFilePath(subscriptionId);
        const response = await getFile(filePath);

        // Handle error objects
        if (response && typeof response.code === 'number' && response.code !== 0) {
            if (response.code !== 404) {
                console.error(`Failed to load subscription tasks for ${subscriptionId}:`, response);
            }
            return {};
        }

        if (!response) return {};

        if (typeof response === 'object') {
            return response;
        }

        if (typeof response === 'string') {
            try {
                return JSON.parse(response);
            } catch (e) {
                console.error(`Failed to parse subscription tasks for ${subscriptionId}:`, e);
                return {};
            }
        }

        return {};
    } catch (error) {
        console.error(`Failed to load subscription tasks for ${subscriptionId}:`, error);
        return {};
    }
}

/**
 * Save subscription tasks to its dedicated file
 */
export async function saveSubscriptionTasks(plugin: any, subscriptionId: string, tasks: any): Promise<void> {
    try {
        const filePath = getSubscriptionFilePath(subscriptionId);
        const content = JSON.stringify(tasks, null, 2);
        // 与宿主 saveData 一样标记写入前端，避免本窗口收到自己的覆盖通知。
        await putFile(filePath, false, new Blob([content]), plugin?.app?.appId);

        // Refresh cache
        if (plugin && typeof plugin.loadSubscriptionTasks === 'function') {
            await plugin.loadSubscriptionTasks(subscriptionId, true);
        }
    } catch (error) {
        console.error(`Failed to save subscription tasks for ${subscriptionId}:`, error);
        throw error;
    }
}

/**
 * Get all reminders including subscriptions.
 * This merges reminder.json with all subscription files.
 * @param plugin The plugin instance
 * @param projectId Optional project ID to filter by
 * @param force Whether to force reload data from disk/network
 */
export async function getAllReminders(
    plugin: any,
    projectId?: string,
    force: boolean = false,
    filterType?: 'sidebar' | 'matrix' | 'none',
    options?: { strict?: boolean; didaViewProjects?: readonly string[] }
): Promise<any> {
    try {
        // 并行加载主任务数据与订阅元数据
        const [rawMainReminders, subscriptionData] = await Promise.all([
            plugin.loadReminderData(force),
            loadSubscriptions(plugin),
        ]);
        const mainReminders = rawMainReminders || {};

        let filteredMainReminders = mainReminders;
        if (projectId) {
            filteredMainReminders = {};
            Object.keys(mainReminders).forEach(key => {
                const reminder = mainReminders[key];
                if (reminder && reminder.projectId === projectId) {
                    filteredMainReminders[key] = reminder;
                }
            });
        }

        let subscriptions = Object.values(subscriptionData?.subscriptions || {}) as IcsSubscription[];

        if (projectId) {
            subscriptions = subscriptions.filter(sub => sub.projectId === projectId || sub.type === 'dida');
        }

        const activeSubscriptions = subscriptions.filter(subscription => {
            if (!subscription?.enabled) return false;
            if (filterType === 'sidebar' && !subscription.showInSidebar) return false;
            if (filterType === 'matrix' && !subscription.showInMatrix) return false;
            return true;
        });

        // Load and merge all subscription tasks
        let allReminders = { ...filteredMainReminders };

        if (activeSubscriptions.length > 0) {
            const loadedSubTasks = await Promise.all(
                activeSubscriptions.map(subscription => loadSubscriptionTasks(plugin, subscription.id))
            );
            const saveSubTasksPromises: Promise<void>[] = [];

            activeSubscriptions.forEach((subscription, idx) => {
                const subTasks = loadedSubTasks[idx] || {};
                const updatedSubTasks: any = {};
                let subTasksUpdated = false;

                // Merge subscription tasks, marking them as read-only
                Object.keys(subTasks).forEach(key => {
                    const task = subTasks[key];

                    // Skip manually deleted tasks — they exist in the file to prevent
                    // re-appearing after sync, but should never be shown in the UI
                    if (task.manualDelete) {
                        updatedSubTasks[key] = task;
                        return;
                    }

                    const viewTask = subscription.type === 'dida'
                        ? projectDidaTask(task, subscription.projectId, options?.didaViewProjects || (projectId ? [projectId] : undefined))
                        : task;
                    if (projectId && viewTask.projectId !== projectId) {
                        updatedSubTasks[key] = task;
                        return;
                    }
                    const sourceProject = subscription.type === 'dida'
                        ? {
                            [didaSourceProject]: viewTask.projectId,
                            [didaSourceTagIds]: [...(viewTask.tagIds || [])],
                            [didaSourceTask]: task,
                            tagIds: viewTask.tagIds ? [...viewTask.tagIds] : undefined,
                        }
                        : {};
                    // 处理重复事件 - 无需生成实例，直接透传
                    if (task.repeat && task.repeat.enabled) {
                        updatedSubTasks[key] = task;

                        allReminders[key] = {
                            ...viewTask,
                            ...sourceProject,
                            // Instance edits must not mutate the cached baseline used for write-back.
                            repeat: cloneTaskData(task.repeat),
                            isSubscribed: true,
                            subscriptionId: subscription.id,
                            subscriptionType: subscription.type || task.subscriptionType || 'ics',
                            showNoteInCalendar: subscription.showNoteInCalendar,
                            caldavEditable: isSubscriptionEditable(subscription),
                            caldavDeletable: isSubscriptionDeletable(subscription),
                        };
                    } else {
                        // 非重复事件的处理逻辑（滴答清单为待办任务，不因日期过期自动标为已完成）
                        const isDida = (subscription.type || task.subscriptionType) === 'dida';
                        const isPast = isDida ? false : isEventPast(task);
                        const completed = task.completed || isPast;

                        // If event is past and not already marked as completed, update the JSON file
                        if (isPast && !task.completed) {
                            updatedSubTasks[key] = { ...task, completed: true };
                            subTasksUpdated = true;
                        } else {
                            updatedSubTasks[key] = task;
                        }

                        allReminders[key] = {
                            ...viewTask,
                            ...sourceProject,
                            completed,
                            isSubscribed: true,
                            subscriptionId: subscription.id,
                            subscriptionType: subscription.type || task.subscriptionType || 'ics',
                            showNoteInCalendar: subscription.showNoteInCalendar,
                            caldavEditable: isSubscriptionEditable(subscription),
                            caldavDeletable: isSubscriptionDeletable(subscription),
                        };
                    }
                });

                // Save updated subscription tasks if any were auto-completed
                if (subTasksUpdated) {
                    saveSubTasksPromises.push(saveSubscriptionTasks(plugin, subscription.id, updatedSubTasks));
                }
            });

            if (saveSubTasksPromises.length > 0) {
                await Promise.all(saveSubTasksPromises);
            }
        }

        return carryReminderBaseline(allReminders, mainReminders, projectId);
    } catch (error) {
        console.error('Failed to get all reminders:', error);
        // 撤回等写入操作不能把读取失败当成任务已被删除。
        if (options?.strict) throw error;
        // Fallback to main reminders only
        return (await plugin.loadReminderData()) || {};
    }
}

/**
 * Save reminders back to their respective sources
 * This handles splitting local reminders from subscription tasks
 */
function normalizeForCompare(value: any): any {
    if (Array.isArray(value)) {
        return value.map(item => normalizeForCompare(item));
    }
    if (value && typeof value === 'object') {
        const normalized: any = {};
        Object.keys(value)
            .sort()
            .forEach(key => {
                normalized[key] = normalizeForCompare(value[key]);
            });
        return normalized;
    }
    return value;
}

function isSameReminderPayload(a: any, b: any): boolean {
    return JSON.stringify(normalizeForCompare(a || {})) === JSON.stringify(normalizeForCompare(b || {}));
}

function isCalDavSubscription(subscription: IcsSubscription | undefined): boolean {
    return subscription?.type === 'caldav';
}

function isDidaSubscription(subscription: IcsSubscription | undefined): boolean {
    return subscription?.type === 'dida';
}

interface CalDavCapabilities {
    canCreate: boolean;   // Can PUT new events to server
    canUpdate: boolean;   // Can PUT updates to existing events
    canDelete: boolean;   // Can DELETE events from server
}

/**
 * Returns the write capabilities for a CalDAV subscription.
 */
function getProviderCapabilities(subscription: IcsSubscription): CalDavCapabilities {
    const editable = isSubscriptionEditable(subscription);
    const provider = subscription.provider || 'generic';
    const serverCanDelete = (
        provider === 'wecom' ||
        provider === 'qq' ||
        ((provider === 'generic' || provider === 'apple') && subscription.caldavDeletable !== false)
    );
    return {
        canCreate: editable,
        canUpdate: editable,
        canDelete: serverCanDelete
    };
}

function stripRuntimeSubscriptionFields(reminder: any): any {
    const { isSubscribed, subscriptionId, subscriptionType, showNoteInCalendar, caldavEditable, caldavDeletable, ...cleanReminder } = reminder;
    return cleanReminder;
}

function normalizeSubscriptionTasksForCompare(tasks: any): any {
    const normalized: any = {};
    Object.entries(tasks || {}).forEach(([id, task]) => {
        normalized[id] = stripRuntimeSubscriptionFields(task);
    });
    return normalized;
}

async function syncCalDavTaskChanges(
    subscription: IcsSubscription,
    currentTasks: any,
    nextTasks: any,
    touchedIds?: Set<string>
): Promise<any> {
    const caps = getProviderCapabilities(subscription);
    const syncedTasks = { ...(nextTasks || {}) };

    // Preserve any existing manualDelete markers (don't lose them on save)
    for (const [id, task] of Object.entries(currentTasks || {}) as [string, any][]) {
        if (task.manualDelete && !syncedTasks[id]) {
            syncedTasks[id] = task;
        }
    }

    // Handle deletions: tasks in currentTasks but removed from nextTasks
    for (const [id, currentTask] of Object.entries(currentTasks || {}) as [string, any][]) {
        if (currentTask.manualDelete) continue; // already handled above
        if (syncedTasks[id] && !syncedTasks[id].manualDelete) continue; // still exists
        // Task was deleted locally
        if (caps.canDelete) {
            try {
                await deleteCalDavTask(subscription, currentTask);
            } catch (e: any) {
                console.warn(`[CalDAV] DELETE failed for task ${id}, skipping:`, e?.message || e);
            }
            // Let it be removed (not re-added to syncedTasks)
        } else {
            // Cannot delete from server — mark locally so it won't reappear after sync
            console.warn(`[CalDAV] Provider "${subscription.provider}" does not support DELETE. Marking task ${id} as manualDelete.`);
            syncedTasks[id] = { ...currentTask, manualDelete: true };
        }
    }

    // Handle creates and updates (only inspect tasks present in the incoming change payload)
    const candidateEntries = (Object.entries(syncedTasks) as [string, any][])
        .filter(([id, nextTask]) => !nextTask?.manualDelete && (!touchedIds || touchedIds.has(id)));
    candidateEntries.sort(([, a], [, b]) => Number(Boolean(a.caldavHref)) - Number(Boolean(b.caldavHref)));

    for (const [id, nextTask] of candidateEntries) {
        const currentTask = currentTasks?.[id];
        const isNew = !nextTask.caldavHref; // no href means not yet on server

        if (!isNew && currentTask && !hasCalDavRemoteTaskChanged(currentTask, nextTask)) {
            continue; // no remote-relevant changes
        }

        const shouldPut = isNew ? caps.canCreate : caps.canUpdate;
        if (!shouldPut) {
            console.warn(`[CalDAV] Provider "${subscription.provider}" does not support ${isNew ? 'CREATE' : 'UPDATE'}. Skipping task ${id}.`);
            continue;
        }

        try {
            const result = await putCalDavTask(subscription, nextTask);
            syncedTasks[id] = {
                ...nextTask,
                caldavHref: result.href,
                caldavEtag: result.etag,
                caldavRawIcs: result.rawIcs,
                subscriptionType: 'caldav'
            };
        } catch (e: any) {
            console.warn(`[CalDAV] PUT failed for task ${id}, keeping local state:`, e?.message || e);
            if (e?.status === 429) {
                console.warn('[CalDAV] Rate limited (HTTP 429), aborting remaining remote writes in this batch.');
                break;
            }
        }
    }

    return syncedTasks;
}

export function getNewDidaRepeatCompletions(currentTask: any, nextTask: any): string[] {
    if (!currentTask?.didaTaskId || !currentTask.repeat?.enabled) return [];
    const instances: NonNullable<DidaRemoteTaskEvent['repeat']>['instances'] = nextTask?.repeat?.instances;
    return Object.keys(instances || {}).filter(date =>
        instances?.[date]?.completed === true && currentTask.repeat.instances?.[date]?.completed !== true
    );
}

export function canCreateDidaSubtasks(parent: any): boolean {
    return parent?.isSubscribed === true && parent.subscriptionType === 'dida' &&
        !parent.isInstance && !parent.isRepeatInstance &&
        parent.caldavEditable === true && Boolean(parent.subscriptionId && parent.didaTaskId && parent.didaProjectId);
}

export function canSetDidaTaskParent(child: any, parent: any): boolean {
    return canCreateDidaSubtasks(child) && canCreateDidaSubtasks(parent) &&
        child.didaTaskId !== parent.didaTaskId && child.subscriptionId === parent.subscriptionId &&
        child.didaProjectId === parent.didaProjectId;
}

export async function setDidaSubscriptionTaskParent(plugin: any, child: any, parent: any): Promise<void> {
    if (!canSetDidaTaskParent(child, parent)) {
        throw new Error('Dida365 tasks must be editable and belong to the same list');
    }
    await runDidaSubscriptionOperation(plugin, child.subscriptionId, async () => {
        const { subscriptions } = await loadSubscriptions(plugin);
        const subscription = subscriptions[child.subscriptionId];
        if (!subscription?.enabled || !isDidaSubscription(subscription) || !isSubscriptionEditable(subscription)) {
            throw new Error('The Dida365 subscription is not editable');
        }

        const tasks = await loadSubscriptionTasks(plugin, subscription.id);
        const currentChild = tasks[child.id];
        const currentParent = tasks[parent.id];
        const subscriptionFields = {
            isSubscribed: true, subscriptionType: 'dida', subscriptionId: subscription.id, caldavEditable: true,
        };
        if (!currentChild || currentChild.manualDelete || currentChild.didaTaskId !== child.didaTaskId ||
            !currentParent || currentParent.manualDelete || currentParent.didaTaskId !== parent.didaTaskId ||
            !canSetDidaTaskParent({ ...currentChild, ...subscriptionFields }, { ...currentParent, ...subscriptionFields })) {
            throw new Error('The Dida365 task or parent is unavailable in this list');
        }

        const hierarchy = new TaskHierarchyIndex<any>(Object.values(tasks));
        if (hierarchy.descendantIds(child.id).includes(parent.id)) {
            throw new Error('Cannot move a Dida365 task under its descendant');
        }
        const parentId = currentParent.didaTaskId;
        if (currentChild.parentId === parent.id && currentChild.didaParentTaskId === parentId) return;

        const remoteFields = currentChild.didaParentTaskId === parentId
            ? {} : await updateDidaTaskParent(subscription, currentChild, parentId);
        await saveSubscriptionTasks(plugin, subscription.id, {
            ...tasks,
            [child.id]: { ...currentChild, ...remoteFields, parentId: parent.id, didaParentTaskId: parentId },
        });
    });
}

function getDidaSubtaskPlacement(parentPlacement: DidaLocalPlacement, sort?: number): DidaLocalPlacement {
    const status = parentPlacement.kanbanStatus;
    return {
        projectId: parentPlacement.projectId,
        customGroupId: parentPlacement.customGroupId,
        milestoneId: parentPlacement.milestoneId,
        kanbanStatus: status && status !== 'completed' && status !== 'abandoned' ? status : 'doing',
        sort,
    };
}

async function createSubscribedDidaTask(
    plugin: any, subscription: IcsSubscription, task: any, parent: any,
    transfer: { inheritedTags?: DidaTag[]; repeatFlag?: string } = {},
) {
    const projectTags = task.tagIds?.length ? await loadDidaProjectTags(plugin, subscription.projectId) : [];
    const tags = [...getDidaTagsForTagIds(projectTags, task.tagIds || []), ...(transfer.inheritedTags || [])];
    const { tagWriteFailed, ...created } = await createDidaTask(subscription, task, parent, plugin, {
        tags, repeatFlag: transfer.repeatFlag,
    });
    const selected = getDidaTagAssignments({}, tags.map(tag => tag.name), projectTags);
    const tagAssignments = tags.length > 0
        ? getDidaTagAssignments({ ...task, didaTagIds: selected.didaTagIds }, created.didaTags, projectTags)
        : {};
    // The task already has a remote ID. A failed tag verification must not retry the CREATE.
    if (tagWriteFailed) {
        void pushErrMsg(i18n('didaTaskTagSyncFailed')).catch(error => console.warn('Failed to show tag sync error:', error));
    }
    const parentPlacement = task.parentId
        ? normalizeDidaPlacement(parent, subscription.projectId)?.didaLocalPlacement
        : undefined;
    return {
        ...task,
        ...created,
        ...tagAssignments,
        ...(parentPlacement ? { didaLocalPlacement: getDidaSubtaskPlacement(parentPlacement, task.sort) } : {}),
        sort: created.sort ?? task.sort,
        customGroupId: task.parentId ? created.customGroupId : task.customGroupId || created.customGroupId,
        url: task.url || created.url,
        subscriptionType: 'dida',
    };
}

async function loadDidaProjectTags(plugin: any, projectId: string): Promise<DidaProjectTag[]> {
    const projects = await plugin.loadProjectData();
    const tags = projects?.[projectId]?.tags;
    return Array.isArray(tags) ? tags.filter(tag => tag?.id && typeof tag.name === 'string') : [];
}

function getDidaTagChanges(projectTags: DidaProjectTag[], before: string[], after: string[]) {
    const oldIds = new Set(before);
    const newIds = new Set(after);
    return {
        add: getDidaTagsForTagIds(projectTags, [...newIds].filter(id => !oldIds.has(id))),
        remove: getDidaTagsForTagIds(projectTags, [...oldIds].filter(id => !newIds.has(id))).map(tag => tag.name),
    };
}

async function syncLinkedDidaTags(plugin: any, projectId: string, tasks: Record<string, any>): Promise<void> {
    const byProject = new Map<string, any[]>();
    for (const task of Object.values(tasks)) {
        const local = task?.didaLocalPlacement;
        if (task?.manualDelete || !local?.projectId || (!task.didaTags?.length && !local.didaTagIds?.length)) continue;
        const linked = byProject.get(local.projectId) || [];
        linked.push(task);
        byProject.set(local.projectId, linked);
    }
    if (byProject.size === 0) return;
    const projects = await plugin.loadProjectData();
    const changed = new Set<string>();
    const applyTags = (id: string, linked: any[], catalog: DidaProjectTag[]) => {
        const project = projects?.[id];
        if (!project) return [];
        const existing = project.tags || [];
        const names = normalizeDidaTagNames(linked.flatMap(task => task.didaTags || []));
        const byName = new Map(catalog.filter(tag => tag.didaName).map(tag => [didaTagKey(tag.didaName!), tag]));
        const tags = names.length === 0 ? existing : mergeDidaProjectTags(existing, names.map(name => {
            const definition = byName.get(didaTagKey(name));
            return { name, label: definition?.name, color: definition?.color };
        }));
        if (!isSameReminderPayload(existing, tags)) {
            project.tags = tags;
            changed.add(id);
        }
        return tags;
    };
    const linked = [...byProject.values()].flat();
    const sourceTags = applyTags(projectId, linked, projects?.[projectId]?.tags || []);
    for (const [localProjectId, localTasks] of byProject) {
        const localTags = applyTags(localProjectId, localTasks, sourceTags);
        for (const task of localTasks) {
            const names = task.didaTags || [];
            tasks[task.id] = {
                ...task,
                ...getDidaTagAssignments(task, names, sourceTags),
                didaLocalPlacement: { ...task.didaLocalPlacement, ...getDidaTagAssignments(task.didaLocalPlacement, names, localTags) },
            };
        }
    }
    if (changed.size > 0) {
        await plugin.saveProjectData(projects);
        for (const id of changed) window.dispatchEvent(new CustomEvent('projectUpdated', { detail: { projectId: id } }));
    }
}

/** Persist only the new child in its parent's subscription, with errors propagated to the editor. */
export async function createDidaSubscriptionSubtask(plugin: any, parent: any, task: any): Promise<any> {
    if (!canCreateDidaSubtasks(parent) || task.parentId !== parent.id) {
        throw new Error('The Dida365 parent task is not editable');
    }
    return runDidaSubscriptionOperation(plugin, parent.subscriptionId, async () => {
        const { subscriptions } = await loadSubscriptions(plugin);
        const subscription = subscriptions[parent.subscriptionId];
        if (!subscription?.enabled || !isDidaSubscription(subscription) || !isSubscriptionEditable(subscription)) {
            throw new Error('The Dida365 subscription is not editable');
        }
        const tasks = await loadSubscriptionTasks(plugin, subscription.id);
        const currentParent = tasks[parent.id];
        if (!currentParent || currentParent.manualDelete || currentParent.didaTaskId !== parent.didaTaskId) {
            throw new Error('The Dida365 parent task is unavailable');
        }
        const subscriptionParent = normalizeDidaPlacement(currentParent, subscription.projectId);
        const saved = tasks[task.id]?.didaTaskId ? tasks[task.id] : await createSubscribedDidaTask(plugin, subscription, {
            ...task,
            ...getDidaSubtaskPlacement(subscriptionParent, task.sort),
            projectId: subscription.projectId,
            subscriptionId: subscription.id,
            isSubscribed: true,
        }, subscriptionParent);
        if (saved !== tasks[task.id]) {
            await saveSubscriptionTasks(plugin, subscription.id, { ...tasks, [task.id]: saved });
        }
        return {
            ...projectDidaTask(saved, subscription.projectId, parent.projectId ? [parent.projectId] : undefined),
            caldavEditable: true,
            caldavDeletable: isSubscriptionDeletable(subscription),
            showNoteInCalendar: subscription.showNoteInCalendar,
        };
    });
}

async function syncDidaTaskChanges(
    plugin: any,
    subscription: IcsSubscription,
    currentTasks: any,
    nextTasks: any,
    touchedIds: Set<string>,
    tagEdits: Set<string>,
    localTagEdits: Map<string, ReturnType<typeof getDidaTagChanges>>,
): Promise<{ tasks: any; refresh: boolean; completionError?: unknown; tagSyncFailed: boolean }> {
    const canEdit = isSubscriptionEditable(subscription);
    const canDelete = isSubscriptionDeletable(subscription);
    const syncedTasks = { ...(nextTasks || {}) };
    let refresh = false;
    let completionError: unknown;
    let rateLimited = false;
    const projectTags = tagEdits.size ? await loadDidaProjectTags(plugin, subscription.projectId) : [];

    // Preserve any existing manualDelete markers
    for (const [id, task] of Object.entries(currentTasks || {}) as [string, any][]) {
        if (task.manualDelete && !syncedTasks[id]) {
            syncedTasks[id] = task;
        }
    }

    // Handle deletions
    for (const [id, currentTask] of Object.entries(currentTasks || {}) as [string, any][]) {
        if (currentTask.manualDelete) continue;
        if (syncedTasks[id] && !syncedTasks[id].manualDelete) continue;

        if (canDelete && currentTask.didaTaskId && currentTask.didaProjectId) {
            try {
                await deleteDidaTask(subscription, currentTask);
            } catch (e: any) {
                console.warn(`[Dida365] DELETE failed for task ${id}, skipping:`, e?.message || e);
                if (e?.status === 429) {
                    console.warn('[Dida365] Rate limited (HTTP 429), aborting remaining remote deletes in this batch.');
                    break;
                }
            }
        } else {
            syncedTasks[id] = { ...currentTask, manualDelete: true };
        }
    }

    // Handle occurrence completions first, then create new tasks before ordinary updates.
    const candidateEntries = (Object.entries(syncedTasks) as [string, any][])
        .filter(([id, nextTask]) => !nextTask?.manualDelete && (!touchedIds || touchedIds.has(id)))
        .map(([id, task]) => ({ id, task, completionDates: getNewDidaRepeatCompletions(currentTasks?.[id], task) }));
    candidateEntries.sort((a, b) => Number(Boolean(b.completionDates.length)) - Number(Boolean(a.completionDates.length)) ||
        Number(Boolean(a.task.didaTaskId)) - Number(Boolean(b.task.didaTaskId)));

    // A rate-limited batch can stop before it reaches a changed binding. Keep it pending in that case too.
    for (const { id, task } of candidateEntries) {
        const currentTask = currentTasks?.[id];
        if (canEdit && currentTask?.didaTaskId && (
            currentTask.didaBlockSyncPending || getTaskBoundBlockId(currentTask) !== getTaskBoundBlockId(task)
        )) {
            syncedTasks[id] = { ...task, didaBlockSyncPending: true };
        }
    }

    for (const { id, completionDates } of candidateEntries) {
        const nextTask = syncedTasks[id];
        const currentTask = currentTasks?.[id];
        const isNew = !nextTask.didaTaskId;

        // A save can contain a full view snapshot taken before another completion advanced the series.
        if (currentTask?.didaTaskId && nextTask.didaTaskId === currentTask.didaTaskId &&
            (currentTask.repeat?.enabled || nextTask.repeat?.enabled) &&
            (currentTask.date !== nextTask.date || currentTask.completed !== nextTask.completed) &&
            currentTask.didaEtag !== nextTask.didaEtag) {
            syncedTasks[id] = currentTask;
            continue;
        }

        if (currentTask?.didaCompletedOccurrence) {
            syncedTasks[id] = currentTask;
            refresh = true;
            if (nextTask.repeat?.instances?.[currentTask.didaCompletedOccurrence]?.completed === false) {
                completionError ??= new Error(i18n('didaRepeatCompletionPending'));
            }
            continue;
        }

        if (completionDates.length > 0 && canEdit) {
            if (rateLimited) {
                syncedTasks[id] = currentTask;
                continue;
            }
            refresh = true;
            try {
                if (completionDates.length !== 1 || completionDates[0] !== currentTask.date) {
                    throw new Error(i18n('didaRepeatCompleteCurrentOnly'));
                }
                await completeDidaRepeatOccurrence(subscription, currentTask, currentTask.date);
                syncedTasks[id] = { ...nextTask, didaCompletedOccurrence: currentTask.date };
            } catch (error) {
                syncedTasks[id] = currentTask;
                completionError ??= error;
                rateLimited = (error as { status?: number })?.status === 429;
            }
            continue;
        }

        if (rateLimited) break;

        let tagChanges: ReturnType<typeof getDidaTagChanges> | undefined;
        if (canEdit && tagEdits.has(id)) {
            const { add, remove } = localTagEdits.get(id) || getDidaTagChanges(projectTags, currentTask.tagIds || [], nextTask.tagIds || []);
            if (add.length || remove.length) tagChanges = { add, remove };
            else tagEdits.delete(id);
        }

        if (!isNew && currentTask && !tagChanges && !nextTask.didaBlockSyncPending && !hasDidaRemoteTaskChanged(currentTask, nextTask)) {
            continue;
        }

        if (!canEdit) {
            continue;
        }

        if (isNew) {
            try {
                const parentTask = nextTask.parentId ? (syncedTasks[nextTask.parentId] || currentTasks?.[nextTask.parentId]) : undefined;
                syncedTasks[id] = await createSubscribedDidaTask(plugin, subscription, nextTask, parentTask);
            } catch (e: any) {
                console.warn(`[Dida365] CREATE failed for task ${id}, keeping local state:`, e?.message || e);
                if (e?.status === 429) {
                    console.warn('[Dida365] Rate limited (HTTP 429), aborting remaining remote writes in this batch.');
                    break;
                }
            }
            continue;
        }

        try {
            const result = await updateDidaTask(subscription, currentTask || nextTask, nextTask, plugin, tagChanges);
            syncedTasks[id] = {
                ...nextTask,
                didaProjectId: result.didaProjectId,
                didaListId: result.didaListId,
                didaEtag: result.didaEtag,
                didaNoteFields: result.didaNoteFields,
                subscriptionType: 'dida',
            };
            if (tagChanges && !result.tagWriteFailed && result.didaTags) {
                Object.assign(syncedTasks[id], getDidaTagAssignments(nextTask, result.didaTags, projectTags), {
                    didaTags: result.didaTags,
                });
                tagEdits.delete(id);
            }
            delete syncedTasks[id].didaBlockSyncPending;
        } catch (e: any) {
            console.warn(`[Dida365] UPDATE failed for task ${id}, keeping local state:`, e?.message || e);
            if (e?.status === 429) {
                console.warn('[Dida365] Rate limited (HTTP 429), aborting remaining remote writes in this batch.');
                break;
            }
        }
    }

    // Keep the last confirmed assignments for failed and rate-limited updates.
    for (const id of tagEdits) {
        syncedTasks[id] = { ...syncedTasks[id], tagIds: currentTasks[id].tagIds, didaTagIds: currentTasks[id].didaTagIds };
        if (localTagEdits.has(id)) syncedTasks[id].didaLocalPlacement = currentTasks[id].didaLocalPlacement;
    }
    return { tasks: syncedTasks, refresh, completionError, tagSyncFailed: tagEdits.size > 0 };
}

async function refreshDidaBlockBindings(plugin: any, before: any, after: any): Promise<void> {
    const blocksToRefresh = new Set<string>();
    const taskIds = new Set([...Object.keys(before), ...Object.keys(after)]);
    for (const id of taskIds) {
        const previous = before[id];
        const current = after[id];
        const previousBlockId = previous?.manualDelete ? undefined : previous?.blockId;
        const currentBlockId = current?.manualDelete ? undefined : current?.blockId;
        if (previousBlockId !== currentBlockId || previous?.docId !== current?.docId || previous?.completed !== current?.completed) {
            if (previousBlockId) blocksToRefresh.add(previousBlockId);
            if (currentBlockId) blocksToRefresh.add(currentBlockId);
        }
    }
    if (blocksToRefresh.size === 0) return;

    try {
        const allReminders = await getAllReminders(plugin, undefined, false, 'none', { strict: true });
        for (const blockId of blocksToRefresh) {
            await updateBindBlockAtrrs(blockId, plugin, allReminders);
        }
    } catch (error) {
        console.warn('Failed to refresh Dida task block bindings:', error);
    }
}

async function saveSubscriptionReminderTasks(
    plugin: any,
    subscription: IcsSubscription,
    nextTasks: any
): Promise<void> {
    if (isDidaSubscription(subscription)) {
        return runDidaSubscriptionOperation(plugin, subscription.id, () =>
            saveSubscriptionReminderTasksInternal(plugin, subscription, nextTasks));
    }
    return saveSubscriptionReminderTasksInternal(plugin, subscription, nextTasks);
}

async function saveSubscriptionReminderTasksInternal(
    plugin: any,
    subscription: IcsSubscription,
    nextTasks: any
): Promise<void> {
    const storedTasks = await loadSubscriptionTasks(plugin, subscription.id);
    const isDida = isDidaSubscription(subscription);
    const currentTasks = isDida ? Object.fromEntries(Object.entries(storedTasks || {}).map(([id, task]) => [
        id, normalizeDidaPlacement(task, subscription.projectId),
    ])) : storedTasks;
    const touchedIds = new Set<string>(Object.keys(nextTasks || {}));
    const tagEdits = new Set<string>();
    const localTagRequests = new Map<string, { projectId: string; before: string[]; after: string[] }>();
    
    // Merge the incoming updates (nextTasks) into the full list of current tasks
    const mergedTasks = { ...(currentTasks || {}) };
    Object.keys(nextTasks || {}).forEach(id => {
        const current = currentTasks?.[id];
        let next = nextTasks[id];
        // A stale view can still contain a task that has already been moved out of the subscription.
        if (isDida && !current && next?.didaTaskId) {
            touchedIds.delete(id);
            return;
        }
        if (isDida && current?.didaTaskId === next?.didaTaskId && current?.didaTaskId) {
            const local = current.didaLocalPlacement;
            if (local?.projectId && next.projectId === local.projectId && next[didaSourceProject] === local.projectId) {
                const before = local.tagIds || [];
                const after = mergeDidaTaskTagIds(next[didaSourceTagIds] || before, next.tagIds || [], before);
                if (!equalTaskData(before, after)) localTagRequests.set(id, { projectId: local.projectId, before, after });
            }
            next = mergeDidaViewChanges(current, next, subscription.projectId);
            const localTagRequest = localTagRequests.get(id);
            if (localTagRequest) next.didaLocalPlacement.tagIds = localTagRequest.after;
        }
        // 已同步任务的父子关系由滴答写回路径维护，普通任务保存可能携带拖拽前的快照。
        mergedTasks[id] = isDida && current?.didaTaskId && current.didaTaskId === next?.didaTaskId
            ? { ...next, parentId: current.parentId, didaParentTaskId: current.didaParentTaskId, didaReminderTimes: current.didaReminderTimes }
            : next;
        if (isDida && current?.didaTaskId && current.didaTaskId === next?.didaTaskId &&
            next.projectId === subscription.projectId) {
            const latest: string[] = current.tagIds || [];
            const merged = mergeDidaTaskTagIds(next[didaSourceTagIds] || latest, next.tagIds || [], latest);
            if (JSON.stringify(merged) !== JSON.stringify(latest)) tagEdits.add(id);
            Object.assign(mergedTasks[id], {
                tagIds: tagEdits.has(id) ? merged : current.tagIds,
                didaTagIds: current.didaTagIds,
                didaTags: current.didaTags,
            });
        }
    });

    let tasksToSave = mergedTasks;
    let didaResult: Awaited<ReturnType<typeof syncDidaTaskChanges>> | undefined;

    if (isCalDavSubscription(subscription)) {
        tasksToSave = await syncCalDavTaskChanges(subscription, currentTasks, tasksToSave, touchedIds);
    } else if (isDida) {
        const localTagEdits = new Map<string, ReturnType<typeof getDidaTagChanges>>();
        for (const [id, request] of localTagRequests) {
            const tags = await loadDidaProjectTags(plugin, request.projectId);
            localTagEdits.set(id, getDidaTagChanges(tags, request.before, request.after));
            tagEdits.add(id);
        }
        didaResult = await syncDidaTaskChanges(plugin, subscription, currentTasks, tasksToSave, touchedIds, tagEdits, localTagEdits);
        tasksToSave = didaResult.tasks;
        await syncLinkedDidaTags(plugin, subscription.projectId, tasksToSave);
    }

    if (
        !isSameReminderPayload(
            normalizeSubscriptionTasksForCompare(storedTasks),
            normalizeSubscriptionTasksForCompare(tasksToSave)
        )
    ) {
        await saveSubscriptionTasks(plugin, subscription.id, tasksToSave);
        if (isDida) await refreshDidaBlockBindings(plugin, currentTasks, tasksToSave);
        if (isDida && [...touchedIds].some(id => (currentTasks?.[id]?.didaLocalPlacement || tasksToSave[id]?.didaLocalPlacement) &&
            !isSameReminderPayload(currentTasks?.[id], tasksToSave[id]))) {
            window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'icsSubscription' } }));
        }
    }
    if (didaResult?.refresh) await syncSubscriptionInternal(plugin, subscription);
    if (didaResult?.completionError) throw didaResult.completionError;
    if (didaResult?.tagSyncFailed) {
        window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'icsSubscription' } }));
        throw new DidaTagSyncError(i18n('didaTaskTagSyncFailed'));
    }
}

function mergeDidaViewChanges(current: any, next: any, subscriptionProjectId: string): any {
    const before = next[didaSourceTask];
    if (before) {
        const edited = { ...next, didaListId: current.didaListId, didaProjectId: current.didaProjectId,
            didaNoteFields: current.didaNoteFields, didaBlockSyncPending: current.didaBlockSyncPending };
        for (const field of didaSharedFields) {
            if (equalTaskData(before[field], next[field])) edited[field] = current[field];
        }
        next = edited;
    }
    const hadView = Object.prototype.hasOwnProperty.call(next, didaSourceProject);
    const viewProject = next[didaSourceProject];
    const currentLocal = current.didaLocalPlacement;
    if (next.projectId === subscriptionProjectId) {
        const returningToSubscription = hadView && viewProject !== subscriptionProjectId;
        return returningToSubscription ? {
            ...next,
            customGroupId: next.customGroupId || current.customGroupId,
            tagIds: next.tagIds || current.tagIds,
            // null records an explicit unlink, so future pulls do not inherit the parent's placement.
            didaLocalPlacement: null,
            [didaSourceTagIds]: current.tagIds || [],
        } : { ...next, didaLocalPlacement: currentLocal };
    }
    // A board may still have a snapshot of a local link that moved to a different project.
    const stalePlacement = hadView && viewProject === next.projectId && (!currentLocal || currentLocal.projectId !== viewProject);
    return {
        ...next,
        ...readDidaLocalPlacement(current),
        didaLocalPlacement: stalePlacement ? currentLocal : {
            ...readDidaLocalPlacement(next),
            didaTagIds: currentLocal?.projectId === next.projectId ? currentLocal?.didaTagIds : undefined,
        },
        [didaSourceTagIds]: current.tagIds || [],
    };
}

export async function deleteSubscriptionReminderTask(plugin: any, reminder: any): Promise<void> {
    if (!reminder?.subscriptionId) return;

    const subscriptionData = await loadSubscriptions(plugin);
    const subscription = subscriptionData.subscriptions?.[reminder.subscriptionId];
    if (!subscription) return;

    const currentTasks = await loadSubscriptionTasks(plugin, reminder.subscriptionId);

    if (isCalDavSubscription(subscription)) {
        const caps = getProviderCapabilities(subscription);
        if (caps.canDelete) {
            // Delete from server (ignore errors — file will be cleaned up anyway)
            try {
                await deleteCalDavTask(subscription, reminder);
            } catch (e: any) {
                console.warn('[CalDAV] DELETE failed, removing locally anyway:', e?.message || e);
            }
            // Remove from local file
            if (currentTasks && currentTasks[reminder.id]) {
                delete currentTasks[reminder.id];
                await saveSubscriptionTasks(plugin, reminder.subscriptionId, currentTasks);
            }
        } else {
            // Provider does not support DELETE — mark locally so it won't reappear after sync
            console.warn(`[CalDAV] Provider "${subscription.provider}" does not support DELETE. Marking task as manualDelete.`);
            if (currentTasks && currentTasks[reminder.id]) {
                currentTasks[reminder.id] = { ...currentTasks[reminder.id], manualDelete: true };
                await saveSubscriptionTasks(plugin, reminder.subscriptionId, currentTasks);
            }
        }
        return;
    }

    if (isDidaSubscription(subscription)) {
        if (isSubscriptionDeletable(subscription)) {
            try {
                await deleteDidaTask(subscription, reminder);
            } catch (e: any) {
                console.warn('[Dida365] DELETE failed, removing locally anyway:', e?.message || e);
            }
            if (currentTasks && currentTasks[reminder.id]) {
                delete currentTasks[reminder.id];
                await saveSubscriptionTasks(plugin, reminder.subscriptionId, currentTasks);
            }
        } else {
            if (currentTasks && currentTasks[reminder.id]) {
                currentTasks[reminder.id] = { ...currentTasks[reminder.id], manualDelete: true };
                await saveSubscriptionTasks(plugin, reminder.subscriptionId, currentTasks);
            }
        }
        return;
    }

    // Non-CalDAV/Dida (plain ICS): just remove from local file
    if (currentTasks && currentTasks[reminder.id]) {
        delete currentTasks[reminder.id];
        await saveSubscriptionTasks(plugin, reminder.subscriptionId, currentTasks);
    }
}

/** Delete the selected Dida tasks and persist only the confirmed removals. */
export async function deleteDidaSubscriptionTasks(plugin: any, reminders: readonly { id: string; subscriptionId?: string }[]): Promise<Set<string>> {
    const deletedIds = new Set<string>();
    if (reminders.length === 0) return deletedIds;

    const { subscriptions } = await loadSubscriptions(plugin);
    const idsBySubscription = new Map<string, Set<string>>();
    for (const { id, subscriptionId } of reminders) {
        if (!subscriptionId) continue;
        const subscription = subscriptions?.[subscriptionId];
        if (subscription?.type !== 'dida' || !isSubscriptionDeletable(subscription)) continue;
        if (!idsBySubscription.has(subscriptionId)) idsBySubscription.set(subscriptionId, new Set());
        idsBySubscription.get(subscriptionId)!.add(id);
    }

    for (const [subscriptionId, ids] of idsBySubscription) {
        const subscription = subscriptions[subscriptionId];
        const removed = new Set<string>();
        let rateLimited = false;
        try {
            const current = await loadSubscriptionTasks(plugin, subscriptionId);
            const hierarchy = new TaskHierarchyIndex(Array.from(ids, id => current?.[id]).filter(task => task && !task.manualDelete));
            const orderedTasks = hierarchy.tasks.sort((a, b) => hierarchy.maxDescendantDepth(a.id) - hierarchy.maxDescendantDepth(b.id));
            for (const task of orderedTasks) {
                const id = task.id;
                // Keep a selected parent if removing it could also remove a child whose request failed.
                if (hierarchy.children(id).some(child => !removed.has(child.id))) continue;
                try {
                    if (task.didaTaskId) {
                        if (!task.didaProjectId || !subscription.didaToken?.trim()) {
                            throw new Error('Missing Dida365 task metadata for deletion');
                        }
                        await deleteDidaTask(subscription, task);
                    }
                    removed.add(id);
                } catch (error: any) {
                    console.warn('Failed to delete Dida365 task:', id, error);
                    if (error?.status === 429) {
                        rateLimited = true;
                        break;
                    }
                }
            }
            if (removed.size > 0) {
                // A task in this subscription may have changed while the remote requests were in flight.
                const latest = { ...await loadSubscriptionTasks(plugin, subscriptionId) };
                for (const id of removed) delete latest[id];
                await saveSubscriptionTasks(plugin, subscriptionId, latest);
                for (const id of removed) deletedIds.add(id);
            }
        } catch (error) {
            console.warn('Failed to save Dida365 task deletions:', subscriptionId, error);
        }
        if (rateLimited) break;
    }
    return deletedIds;
}

function toLocalDidaTask(task: any, source: any): any {
    const local = stripRuntimeSubscriptionFields(withSubscribedReminderTimes(task));
    for (const key of Object.keys(local)) {
        if (key.startsWith('dida')) delete local[key];
    }
    delete local[didaSourceProject];
    delete local[didaSourceTagIds];
    delete local[didaSourceTask];
    delete local.uid;
    if (local.note === undefined && !local.notes) local.note = local.description;
    delete local.description;
    if (local.url === source.url && local.url?.startsWith('https://dida365.com/webapp/#p/')) delete local.url;
    if (local.completed && !local.completedTime && local.completedAt) local.completedTime = local.completedAt;
    delete local.completedAt;
    return local;
}

async function moveDidaTasksToLocal(
    plugin: any,
    subscription: IcsSubscription,
    movedFromProjects: ReadonlyMap<string, string>,
    nextTasks: Record<string, any>,
    allReminders: Record<string, any>,
): Promise<void> {
    if (!isSubscriptionDeletable(subscription) || !subscription.didaToken?.trim()) {
        throw new DidaLocalMoveError(i18n('didaMoveToLocalReadOnly'));
    }

    const failure = () => new DidaLocalMoveError(i18n('didaMoveToLocalFailed'));
    const currentTasks = await loadSubscriptionTasks(plugin, subscription.id) || {};
    const projects = await plugin.loadProjectData() || {};
    const sources = Object.values(currentTasks) as any[];
    const idsByRemoteId = new Map(sources.filter(task => task.didaTaskId).map(task => [task.didaTaskId, task.id]));
    const hierarchy = new TaskHierarchyIndex(sources.map(task => ({
        id: task.id,
        parentId: idsByRemoteId.get(task.didaParentTaskId) || task.parentId,
    })));
    const destinations = new Map<string, any>();
    for (const [id, sourceProjectId] of movedFromProjects) {
        const source = currentTasks[id];
        const next = nextTasks[id];
        const destination = projects[next.projectId];
        if (!source || source.didaLocalPlacement || source.didaTaskId !== next.didaTaskId || source.didaEtag !== next.didaEtag ||
            source.didaProjectId !== next.didaProjectId ||
            (source.projectId || subscription.projectId) !== sourceProjectId ||
            !destination || destination.isSubscription) throw failure();
        const defaultStatus = await resolveDefaultKanbanStatus(plugin, next.projectId);
        for (const childId of [id, ...hierarchy.descendantIds(id)]) {
            const child = currentTasks[childId];
            const childDestination = movedFromProjects.has(childId) ? nextTasks[childId] : destinations.get(childId);
            if (child.manualDelete || !child.didaTaskId || !child.didaProjectId ||
                (childDestination && childDestination.projectId !== next.projectId)) throw failure();
            destinations.set(childId, childDestination || {
                ...child,
                projectId: next.projectId,
                customGroupId: next.customGroupId,
                milestoneId: undefined,
                tagIds: undefined,
                kanbanStatus: child.completed ? 'completed' : defaultStatus,
            });
        }
    }

    // Write the actual local tasks before deleting any remote data. Both copies have the same local ID.
    const localDraft = await plugin.loadReminderData();
    const previousLocal = new Map<string, any>();
    for (const [id, destination] of destinations) {
        const local = toLocalDidaTask(destination, currentTasks[id]);
        const parentId = hierarchy.byId.get(id)?.parentId;
        const parentProjectId = parentId && (destinations.get(parentId) || localDraft[parentId])?.projectId;
        if (parentId && parentProjectId === local.projectId) local.parentId = parentId;
        else delete local.parentId;
        previousLocal.set(id, localDraft[id]);
        localDraft[id] = local;
    }
    await plugin.saveReminderData(localDraft);

    const deleted = new Set<string>();
    const uncertain = new Set<string>();
    const orderedIds = [...destinations.keys()].sort((a, b) => hierarchy.maxDescendantDepth(a) - hierarchy.maxDescendantDepth(b));
    for (const id of orderedIds) {
        if (hierarchy.children(id).some(child => !deleted.has(child.id))) continue;
        try {
            await deleteDidaTask(subscription, currentTasks[id]);
            deleted.add(id);
        } catch (error) {
            console.warn('Failed to delete the Dida365 source task during a local move:', id, error);
            const status = (error as { status?: number })?.status;
            // A lost response can follow a successful DELETE. Keep its local copy until the next sync.
            if (!status || status === 404 || status >= 500) uncertain.add(id);
            if (status === 429) break;
        }
    }

    let localChanged = false;
    for (const id of orderedIds) {
        const local = localDraft[id];
        if (deleted.has(id) || uncertain.has(id)) {
            if (destinations.has(local.parentId) && !deleted.has(local.parentId) && !uncertain.has(local.parentId)) {
                delete local.parentId;
                localChanged = true;
            }
        } else {
            const previous = previousLocal.get(id);
            if (previous) localDraft[id] = previous;
            else delete localDraft[id];
            localChanged = true;
        }
    }

    try {
        if (localChanged) await plugin.saveReminderData(localDraft, localDraft, { preserveTaskNotes: true });
    } finally {
        if (deleted.size > 0) {
            const latest = { ...await loadSubscriptionTasks(plugin, subscription.id) };
            for (const id of deleted) delete latest[id];
            await saveSubscriptionTasks(plugin, subscription.id, latest);
            const remaining = await loadSubscriptionTasks(plugin, subscription.id);
            if ([...deleted].some(id => remaining?.[id])) throw failure();
            for (const id of deleted) {
                allReminders[id] = localDraft[id];
                delete nextTasks[id];
            }
            await refreshDidaBlockBindings(plugin, currentTasks, latest);
            window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'icsSubscription' } }));
        }
    }
    if (deleted.size !== destinations.size) throw failure();
}

async function moveLocalTasksToDida(
    plugin: any,
    subscription: IcsSubscription,
    transfers: ReadonlyMap<string, { source: any; mode: DidaTransferMode }>,
    nextTasks: Record<string, any>,
    allReminders: Record<string, any>,
): Promise<void> {
    if (!subscription.enabled || !isSubscriptionEditable(subscription) || !subscription.didaToken?.trim()) {
        throw new DidaLocalMoveError(i18n('didaTransferToDidaReadOnly'));
    }
    const local = await plugin.loadReminderData();
    const current = await loadSubscriptionTasks(plugin, subscription.id) || {};
    const updated = { ...current };
    const storedByRemoteId = new Map((Object.values(current) as any[]).filter(task => task?.didaTaskId)
        .map(task => [task.didaTaskId, task]));
    const confirmed = new Set<string>();
    let unsupportedRepeat = false;
    const hierarchy = new TaskHierarchyIndex([...transfers.keys()].map(id => nextTasks[id]));
    const ordered = [...hierarchy.tasks].sort((a, b) => hierarchy.maxDescendantDepth(b.id) - hierarchy.maxDescendantDepth(a.id));
    for (const task of ordered) {
        const move = transfers.get(task.id)!;
        if (!local[task.id] || local[task.id].projectId !== move.source.projectId) continue;
        if (transfers.has(task.parentId) && !confirmed.has(task.parentId)) continue;
        const rule = task.repeat?.enabled && task.date && ['daily', 'weekly', 'monthly', 'yearly', 'custom'].includes(task.repeat.type || 'daily')
            ? buildRRuleFromRepeat(task.repeat) : undefined;
        if (task.repeat?.enabled && !rule) {
            unsupportedRepeat = true;
            continue;
        }
        const parent = task.parentId ? updated[task.parentId] : undefined;
        const receipt = local[task.id].didaTransferReceipt;
        if (receipt && receipt.subscriptionId !== subscription.id) continue;
        try {
            const inheritedTags = move.source.projectId && move.source.tagIds?.length
                ? getDidaTagsForTagIds(await loadDidaProjectTags(plugin, move.source.projectId), move.source.tagIds)
                : [];
            const previouslyCreated = receipt?.task?.didaTaskId &&
                (storedByRemoteId.get(receipt.task.didaTaskId) || receipt.task);
            const stored = (current[task.id]?.didaTaskId && current[task.id]) || previouslyCreated || await createSubscribedDidaTask(plugin, subscription, {
                ...task,
                parentId: parent?.didaTaskId ? task.parentId : undefined,
                didaTransferReceipt: undefined,
            }, parent, { inheritedTags, repeatFlag: rule ? `RRULE:${rule}` : undefined });
            if (stored.id !== task.id) delete updated[stored.id];
            updated[task.id] = {
                ...stored,
                id: task.id,
                didaLocalPlacement: move.mode === 'sync' ? readDidaLocalPlacement(move.source) : null,
            };
            local[task.id] = { ...local[task.id], didaTransferReceipt: { subscriptionId: subscription.id, task: updated[task.id] } };
            confirmed.add(task.id);
        } catch (error) {
            console.warn('Failed to create Dida365 task during project transfer:', task.id, error);
            if ((error as { status?: number })?.status === 429) break;
        }
    }
    if (confirmed.size > 0) {
        // Keep the source tasks and their notes until the subscription file contains the remote IDs.
        try {
            await plugin.saveReminderData(local);
        } catch (error) {
            console.warn('Failed to save Dida365 transfer receipts:', error);
        }
        try {
            await syncLinkedDidaTags(plugin, subscription.projectId, updated);
        } catch (error) {
            console.warn('Failed to update linked Dida365 project tags during transfer:', error);
        }
        await saveSubscriptionTasks(plugin, subscription.id, updated);
        const persisted = await loadSubscriptionTasks(plugin, subscription.id);
        if ([...confirmed].some(id => persisted?.[id]?.didaTaskId !== updated[id].didaTaskId)) {
            throw new DidaLocalMoveError(i18n('didaTransferToDidaFailed'));
        }
        for (const id of confirmed) delete local[id];
        await plugin.saveReminderData(local, local, { preserveTaskNotes: true });
        for (const id of confirmed) {
            allReminders[id] = {
                ...updated[id],
                isSubscribed: true,
                subscriptionId: subscription.id,
                caldavEditable: isSubscriptionEditable(subscription),
                caldavDeletable: isSubscriptionDeletable(subscription),
            };
            delete nextTasks[id];
        }
        await refreshDidaBlockBindings(plugin, current, updated);
        window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'icsSubscription' } }));
    }
    if (confirmed.size !== transfers.size) {
        throw new DidaLocalMoveError(i18n(unsupportedRepeat ? 'didaTransferUnsupportedRepeat' : 'didaTransferToDidaFailed'));
    }
}

export async function saveReminders(
    plugin: any, allReminders: any, options?: { didaTransferMode?: DidaTransferMode },
): Promise<void> {
    try {
        const localReminders: any = {};
        const subRemindersBySubId: { [subId: string]: any } = {};
        const didaMovesBySubId = new Map<string, Map<string, string>>();
        const localMovesBySubId = new Map<string, Map<string, { source: any; mode: DidaTransferMode }>>();
        const transferModes = new Map<string, DidaTransferMode>();
        const localBaseline = getReminderDraftBaseline(allReminders);

        // Load subscription data to know which subscriptions exist
        const subscriptionData = await loadSubscriptions(plugin);
        const editableSubByProjectId = new Map<string, IcsSubscription>();
        const didaSubByProjectId = new Map<string, IcsSubscription>();
        const subscriptionProjects = new Set<string>();
        Object.values(subscriptionData?.subscriptions || {}).forEach((sub: any) => {
            if (sub?.projectId) subscriptionProjects.add(sub.projectId);
            if (sub?.type === 'dida' && sub.projectId) didaSubByProjectId.set(sub.projectId, sub);
            if (sub && sub.enabled && sub.projectId && isSubscriptionEditable(sub)) {
                editableSubByProjectId.set(sub.projectId, sub);
            }
        });

        const getMode = async (direction: DidaTransferDirection, subscription: IcsSubscription) => {
            const key = `${direction}:${subscription.id}`;
            let mode = options?.didaTransferMode || transferModes.get(key);
            if (!mode) {
                mode = await chooseDidaTransferMode(direction, subscription);
                transferModes.set(key, mode);
            }
            return mode;
        };

        for (const id of Object.keys(allReminders)) {
            const reminder = allReminders[id];
            if (!reminder) continue;
            if (reminder.isSubscribed && reminder.subscriptionId) {
                const fromProject = reminder[didaSourceProject];
                const origin = subscriptionData.subscriptions[reminder.subscriptionId];
                const changingProject = Object.prototype.hasOwnProperty.call(reminder, didaSourceProject) &&
                    reminder.projectId !== fromProject;
                if (origin?.type === 'dida' && changingProject && subscriptionProjects.has(reminder.projectId) &&
                    reminder.projectId !== origin.projectId) {
                    throw new DidaLocalMoveError(i18n('didaTransferDifferentSubscription'));
                }
                if (origin?.type === 'dida' && changingProject && fromProject === origin.projectId && reminder.projectId &&
                    !subscriptionProjects.has(reminder.projectId) && !reminder.didaLocalPlacement &&
                    await getMode('fromDida', origin) === 'convert') {
                    let moves = didaMovesBySubId.get(reminder.subscriptionId);
                    if (!moves) {
                        moves = new Map<string, string>();
                        didaMovesBySubId.set(reminder.subscriptionId, moves);
                    }
                    moves.set(id, fromProject);
                }
                if (!subRemindersBySubId[reminder.subscriptionId]) {
                    subRemindersBySubId[reminder.subscriptionId] = {};
                }
                // Don't save the extra fields we added during merge
                subRemindersBySubId[reminder.subscriptionId][id] = stripRuntimeSubscriptionFields(reminder);
            } else if (localBaseline?.[id] && localBaseline[id].projectId !== reminder.projectId && didaSubByProjectId.has(reminder.projectId)) {
                const target = didaSubByProjectId.get(reminder.projectId)!;
                const mode = await getMode('toDida', target);
                let moves = localMovesBySubId.get(target.id);
                if (!moves) {
                    moves = new Map();
                    localMovesBySubId.set(target.id, moves);
                }
                moves.set(id, { source: localBaseline[id], mode });
                (subRemindersBySubId[target.id] ??= {})[id] = stripRuntimeSubscriptionFields(reminder);
                localReminders[id] = localBaseline[id];
            } else if (reminder.projectId && editableSubByProjectId.has(reminder.projectId)) {
                // Newly created task (or local task moved into a writable subscription project)
                // -> route into that subscription so it syncs remotely to Dida365 / CalDAV.
                const targetSub = editableSubByProjectId.get(reminder.projectId)!;
                if (!subRemindersBySubId[targetSub.id]) {
                    subRemindersBySubId[targetSub.id] = {};
                }
                subRemindersBySubId[targetSub.id][id] = stripRuntimeSubscriptionFields(reminder);
            } else {
                localReminders[id] = reminder;
            }
        }

        // Save local reminders
        await plugin.saveReminderData(localReminders, allReminders);

        // Save each subscription's tasks
        let subscriptionMetaChanged = false;
        for (const subId of Object.keys(subRemindersBySubId)) {
            const subscription = subscriptionData.subscriptions[subId];
            if (subscription) {
                const prevInboxId = subscription.didaInboxProjectId;
                const outgoing = localMovesBySubId.get(subId);
                if (outgoing?.size) {
                    await runDidaSubscriptionOperation(plugin, subId, () =>
                        moveLocalTasksToDida(plugin, subscription, outgoing, subRemindersBySubId[subId], allReminders));
                }
                const moves = didaMovesBySubId.get(subId);
                if (moves?.size) {
                    await runDidaSubscriptionOperation(plugin, subId, () =>
                        moveDidaTasksToLocal(plugin, subscription, moves, subRemindersBySubId[subId], allReminders));
                }
                await saveSubscriptionReminderTasks(plugin, subscription, subRemindersBySubId[subId]);
                if (subscription.didaInboxProjectId !== prevInboxId) {
                    subscriptionMetaChanged = true;
                }
            }
        }
        if (subscriptionMetaChanged) {
            await saveSubscriptions(plugin, subscriptionData);
        }
    } catch (error) {
        if (!(error instanceof DidaTransferCancelled)) console.error('Failed to save reminders:', error);
        throw error;
    }
}


/**
 * Fetch ICS content from URL.
 * Falls back to SiYuan kernel forwardProxy (same-origin) when direct
 * browser fetch fails, e.g. the ICS host omits the
 * `Access-Control-Allow-Origin` header (CORS failure).
 */
async function fetchIcsContent(url: string): Promise<string> {
    // Convert webcal:// and webcals:// protocols to http:// and https://
    // webcal:// is just an alias for http://
    // webcals:// is just an alias for https://
    let fetchUrl = url;
    if (url.startsWith('webcal://')) {
        fetchUrl = 'http://' + url.substring(9);
    } else if (url.startsWith('webcals://')) {
        fetchUrl = 'https://' + url.substring(10);
    }

    try {
        const response = await fetch(fetchUrl, {
            method: 'GET',
            headers: {
                'Accept': 'text/calendar, text/plain, */*',
            },
        });

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }

        return await response.text();
    } catch (directError) {
        console.warn('Direct ICS fetch failed, fallback to forwardProxy:', fetchUrl, directError);
        try {
            const proxied = await forwardProxy(
                fetchUrl,
                'GET',
                {},
                [],
                15000,
                'text/calendar; charset=utf-8'
            );
            if (!proxied || typeof proxied.status !== 'number' || proxied.status < 200 || proxied.status >= 300) {
                throw new Error(`Proxy HTTP ${proxied?.status}: ${fetchUrl}`);
            }
            if (typeof proxied.body !== 'string' || !proxied.body) {
                throw new Error(`Proxy empty body: ${fetchUrl}`);
            }
            return proxied.body;
        } catch (proxyError) {
            console.error('Failed to fetch ICS from URL:', url, proxyError);
            throw proxyError;
        }
    }
}

function mergeDidaRepeatState(event: DidaRemoteTaskEvent, existingTask: any): DidaRemoteTaskEvent['repeat'] {
    if (!event.repeat) return undefined;
    const storedInstances: NonNullable<DidaRemoteTaskEvent['repeat']>['instances'] = existingTask.repeat?.instances;
    if (!storedInstances) return event.repeat;

    const instances = { ...storedInstances };
    for (const [date, state] of Object.entries(storedInstances)) {
        if (!state.completed || (date === event.date && date === existingTask.didaCompletedOccurrence)) continue;
        // Dida365 returns past completions as separate tasks. Reset unsynced checkmarks from older plugin versions.
        const instance = { ...state };
        delete instance.completed;
        delete instance.completedTime;
        if (instance.kanbanStatus === 'completed') delete instance.kanbanStatus;
        instances[date] = instance;
    }
    return { ...event.repeat, instances };
}

async function buildTasksFromSubscriptionEvents(
    plugin: any,
    subscription: IcsSubscription,
    events: Array<ParsedIcsEvent & Record<string, any>>,
    existingTasks: any,
    projectTags: DidaProjectTag[],
    missingCompletedListIds?: ReadonlySet<string>,
): Promise<any> {
    // Build set of manually-deleted UIDs so they don't reappear after sync
    const manuallyDeletedUids = new Set<string>();
    const manuallyDeletedTasks: any = {};
    for (const [id, task] of Object.entries(existingTasks) as [string, any][]) {
        if (task.manualDelete) {
            manuallyDeletedTasks[id] = task;
            if (task.uid) manuallyDeletedUids.add(task.uid);
        }
    }

    if (events.length === 0 && !missingCompletedListIds?.size) {
        // Preserve manualDelete entries even when server returns no events
        return { ...manuallyDeletedTasks };
    }

    const existingTasksByUid = new Map<string, any>();
    for (const task of Object.values(existingTasks) as any[]) {
        if (task.uid && !task.manualDelete) {
            existingTasksByUid.set(task.uid, task);
        }
    }

    const defaultKanbanStatus = await resolveDefaultKanbanStatus(plugin, subscription.projectId);
    const tasks: any = {};
    const subscriptionType = subscription.type || 'ics';
    const isDida = subscriptionType === 'dida';
    const didaTaskIdToLocalId = new Map<string, string>();
    const fetchedDidaChildIds = new Set<string>();
    const documentIdsByBlock = new Map<string, string | undefined>();

    for (const event of events) {
        // Skip events the user has manually deleted locally
        if (event.uid && manuallyDeletedUids.has(event.uid)) continue;

        const storedTask = event.uid ? existingTasksByUid.get(event.uid) : undefined;
        const existingTask = isDida ? normalizeDidaPlacement(storedTask, subscription.projectId) : storedTask;
        const preserveCompleted = !isDida && existingTask?.completed === true;

        const id =
            existingTask?.id ||
            window.Lute?.NewNodeID?.() ||
            `${subscription.id}-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

        if (isDida && event.didaTaskId) {
            didaTaskIdToLocalId.set(event.didaTaskId, id);
            if (event.didaParentTaskId) fetchedDidaChildIds.add(id);
        }

        const isPast = isDida ? false : isEventPast(event);
        const isCompleted = isDida
            ? Boolean(event.completed)
            : (preserveCompleted ? existingTask.completed : event.completed || isPast);
        const didaTagAssignments = isDida && (!existingTask || existingTask.projectId === subscription.projectId)
            ? getDidaTagAssignments(existingTask || { tagIds: subscription.tagIds }, event.didaTags || [], projectTags)
            : {};

        let restoredBinding: { blockId: string; docId?: string } | undefined;
        if (isDida && event.blockId && !existingTask?.didaBlockSyncPending) {
            const blockId = event.blockId;
            if (existingTask?.blockId === blockId && existingTask.docId) {
                restoredBinding = { blockId, docId: existingTask.docId };
            } else {
                if (!documentIdsByBlock.has(blockId)) {
                    const block = await getBlockByID(blockId).catch(() => undefined);
                    documentIdsByBlock.set(blockId, block?.root_id || (block?.type === 'd' ? block.id : undefined));
                }
                restoredBinding = { blockId, docId: documentIdsByBlock.get(blockId) };
            }
        }

        if (existingTask) {
            const shouldSyncRemoteNote =
                (subscriptionType === 'caldav' || subscriptionType === 'dida') &&
                existingTask.notes !== true &&
                (event.description !== undefined || subscriptionType === 'dida');
            // 滴答清单仅映射到订阅项目内的分组，移出后保留任务在本地项目的分组。
            const shouldSyncRemoteGroup = event.customGroupId && (!isDida || existingTask.projectId === subscription.projectId);
            tasks[id] = {
                ...existingTask,
                title: event.title,
                ...restoredBinding,
                date: event.date,
                time: event.time,
                endDate: event.endDate,
                endTime: event.endTime,
                repeat: isDida ? mergeDidaRepeatState(event as DidaRemoteTaskEvent, existingTask) : event.repeat,
                ...(shouldSyncRemoteNote ? { note: event.description || '' } : {}),
                ...(event.priority ? { priority: event.priority } : {}),
                ...(shouldSyncRemoteGroup ? { customGroupId: event.customGroupId } : {}),
                ...(event.url ? { url: event.url } : {}),
                ...(event.caldavHref ? { caldavHref: event.caldavHref } : {}),
                ...(event.caldavEtag !== undefined ? { caldavEtag: event.caldavEtag } : {}),
                ...(event.caldavRawIcs ? { caldavRawIcs: event.caldavRawIcs } : {}),
                ...(event.didaTaskId ? { didaTaskId: event.didaTaskId } : {}),
                ...(event.didaProjectId ? { didaProjectId: event.didaProjectId } : {}),
                ...(event.didaListId ? { didaListId: event.didaListId } : {}),
                ...(event.didaParentTaskId !== undefined ? { didaParentTaskId: event.didaParentTaskId } : {}),
                ...(event.didaEtag !== undefined ? { didaEtag: event.didaEtag } : {}),
                ...(event.didaKind !== undefined ? { didaKind: event.didaKind } : {}),
                ...(event.didaItems !== undefined ? { didaItems: event.didaItems } : {}),
                ...(event.didaTags !== undefined ? { didaTags: event.didaTags } : {}),
                ...didaTagAssignments,
                ...(isDida && event.sort !== undefined ? { sort: event.sort } : {}),
                ...(isDida ? {
                    didaNoteFields: event.didaNoteFields,
                    didaReminderTimes: event.didaReminderTimes,
                    didaCompletedOccurrence: event.repeat?.enabled && event.date === existingTask.didaCompletedOccurrence
                        ? existingTask.didaCompletedOccurrence : undefined,
                } : {}),
                completed: isCompleted,
                completedAt: isDida
                    ? (isCompleted ? (event.completedAt || existingTask.completedAt) : undefined)
                    : (preserveCompleted ? existingTask.completedAt : undefined),
                kanbanStatus: isCompleted ? 'completed' : (existingTask.kanbanStatus === 'completed' ? defaultKanbanStatus : existingTask.kanbanStatus),
                subscriptionId: subscription.id,
                subscriptionType,
                isSubscribed: true,
                showNoteInCalendar: subscription.showNoteInCalendar,
                caldavEditable: isSubscriptionEditable(subscription),
                caldavDeletable: isSubscriptionDeletable(subscription),
            };
        } else {
            tasks[id] = {
                id,
                ...event,
                ...restoredBinding,
                note: event.description,
                projectId: subscription.projectId,
                categoryId: subscription.categoryId,
                priority: event.priority || subscription.priority || 'none',
                tagIds: subscription.tagIds || [],
                ...didaTagAssignments,
                completed: isCompleted,
                completedAt: isDida && isCompleted ? event.completedAt : undefined,
                kanbanStatus: isCompleted ? 'completed' : defaultKanbanStatus,
                createdAt: event.createdAt || new Date().toISOString(),
                subscriptionId: subscription.id,
                subscriptionType,
                isSubscribed: true,
                showNoteInCalendar: subscription.showNoteInCalendar,
                caldavEditable: isSubscriptionEditable(subscription),
                caldavDeletable: isSubscriptionDeletable(subscription),
            };
        }

        if (isDida) {
            // 看板按本地 completedTime 筛选“今日完成”，保留远端的 ISO completedAt。
            const task = tasks[id];
            const timestamp = Date.parse(task.completedAt);
            if (!isCompleted) delete task.completedTime;
            else if (Number.isFinite(timestamp)) task.completedTime = getLocalDateTimeString(new Date(timestamp));
        }
    }

    // 查询失败或收集箱尚无真实 ID 时，缺失不代表删除。远端已重新打开的任务优先。
    if (isDida && missingCompletedListIds?.size) {
        for (const task of existingTasksByUid.values()) {
            if (!task.completed || !missingCompletedListIds.has(task.didaListId) ||
                didaTaskIdToLocalId.has(task.didaTaskId) || manuallyDeletedUids.has(task.uid)) continue;
            tasks[task.id] = { ...task };
            didaTaskIdToLocalId.set(task.didaTaskId, task.id);
        }
    }

    // Link Dida365 subtasks to their parent tasks within the same subscription
    if (isDida && didaTaskIdToLocalId.size > 0) {
        const didaTasks = Object.values(tasks) as any[];
        didaTasks.forEach(task => {
            if (!task || task.manualDelete) return;
            if (task.didaParentTaskId) {
                const mappedParentId = didaTaskIdToLocalId.get(task.didaParentTaskId);
                if (mappedParentId && mappedParentId !== task.id) {
                    task.parentId = mappedParentId;
                } else {
                    delete task.parentId;
                }
            } else if (task.parentId && !tasks[task.parentId]) {
                delete task.parentId;
            }
        });

        // Backfill children created before their parent's local placement was inherited.
        const linkedParents = didaTasks.filter(task => task.didaLocalPlacement);
        if (linkedParents.length > 0) {
            const hierarchy = new TaskHierarchyIndex(didaTasks);
            while (linkedParents.length > 0) {
                const parent = linkedParents.pop()!;
                for (const child of hierarchy.children(parent.id)) {
                    if (child.didaLocalPlacement !== undefined || !fetchedDidaChildIds.has(child.id)) continue;
                    child.didaLocalPlacement = getDidaSubtaskPlacement(parent.didaLocalPlacement, child.sort);
                    linkedParents.push(child);
                }
            }
        }
    }

    // Re-attach manually deleted tasks so the markers persist across syncs
    Object.assign(tasks, manuallyDeletedTasks);

    return tasks;
}

/**
 * Sync a single ICS subscription
 */
export async function syncSubscription(
    plugin: any,
    subscription: IcsSubscription
): Promise<{ success: boolean; error?: string; eventsCount?: number }> {
    if (isDidaSubscription(subscription)) {
        return runDidaSubscriptionOperation(plugin, subscription.id, () => syncSubscriptionInternal(plugin, subscription));
    }
    return syncSubscriptionInternal(plugin, subscription);
}

async function syncSubscriptionInternal(
    plugin: any,
    subscription: IcsSubscription
): Promise<{ success: boolean; error?: string; eventsCount?: number }> {
    if (!subscription) {
        console.error('syncSubscription: subscription is undefined');
        return { success: false, error: 'Subscription is undefined' };
    }
    try {
        const subscriptionType = subscription.type || 'ics';
        let events: Array<ParsedIcsEvent & Record<string, any>>;
        let projectTags: DidaProjectTag[] = [];
        let missingCompletedListIds: ReadonlySet<string> | undefined;

        if (subscriptionType === 'caldav') {
            const remoteEvents = await fetchCalDavEvents(subscription);
            events = remoteEvents.map(remoteEvent => ({
                ...remoteEvent.event,
                caldavHref: remoteEvent.href,
                caldavEtag: remoteEvent.etag,
                caldavRawIcs: remoteEvent.rawIcs
            }));
        } else if (subscriptionType === 'dida') {
            const didaResult = await fetchDidaTasks(subscription);
            events = didaResult.events;
            missingCompletedListIds = didaResult.missingCompletedListIds;
            subscription.didaSelectedProjects = didaResult.updatedSelectedProjects;
            if (didaResult.inboxRealProjectId) {
                subscription.didaInboxProjectId = didaResult.inboxRealProjectId;
            }
            if (subscription.projectId) {
                projectTags = await syncDidaProjectGroups(
                    plugin,
                    subscription.projectId,
                    didaResult.updatedSelectedProjects,
                    { preferCustomMode: true, tags: didaResult.tags }
                );
            }
        } else {
            const icsContent = await fetchIcsContent(subscription.url);
            events = await parseIcsFile(icsContent);
        }

        const existingTasks = await loadSubscriptionTasks(plugin, subscription.id);
        const tasks = await buildTasksFromSubscriptionEvents(
            plugin, subscription, events, existingTasks, projectTags, missingCompletedListIds
        );
        if (subscriptionType === 'dida') await syncLinkedDidaTags(plugin, subscription.projectId, tasks);

        // 无变化时不重写文件或刷新视图；空订阅也要保留手动删除标记。
        if (!isSameReminderPayload(existingTasks, tasks)) {
            await saveSubscriptionTasks(plugin, subscription.id, tasks);
            if (subscriptionType === 'dida') {
                await refreshDidaBlockBindings(plugin, existingTasks, tasks);
            }
            window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'icsSubscription' } }));
        }

        return { success: true, eventsCount: events.length };
    } catch (error) {
        console.error('Failed to sync subscription:', subscription?.name || 'unknown', error);
        return {
            success: false,
            error: error.message || String(error),
        };
    }
}

/**
 * Sync all enabled subscriptions
 */
export async function syncAllSubscriptions(plugin: any): Promise<void> {
    try {
        const data = await loadSubscriptions(plugin);
        const subscriptions = Object.values(data.subscriptions).filter(sub => sub.enabled);

        if (subscriptions.length === 0) {
            return;
        }

        let successCount = 0;
        let errorCount = 0;

        for (const subscription of subscriptions) {
            const result = await syncSubscription(plugin, subscription);

            // Update subscription status
            subscription.lastSync = new Date().toISOString();
            subscription.lastSyncStatus = result.success ? 'success' : 'error';
            if (!result.success) {
                subscription.lastSyncError = result.error;
                errorCount++;
            } else {
                subscription.lastSyncError = undefined;
                successCount++;
            }

            data.subscriptions[subscription.id] = subscription;
        }

        // Save updated subscription data
        await saveSubscriptions(plugin, data);

        // Show notification
        if (errorCount > 0) {
            await pushErrMsg(i18n("calendarSyncPartial", { success: String(successCount), failed: String(errorCount) }));
        } else {
            await pushMsg(i18n("calendarSyncSuccess", { count: String(successCount) }));
        }
    } catch (error) {
        console.error('Failed to sync all subscriptions:', error);
        await pushErrMsg(i18n("calendarSyncFailedPrefix") + (error.message || error));
    }
}

/**
 * Get sync interval in milliseconds
 * 注意：dailyAt 模式也返回 24小时，实际同步时间由 calculateNextDailySyncTime 计算
 */
export function getSyncIntervalMs(interval: IcsSubscription['syncInterval']): number {
    const intervals = {
        'manual': Infinity, // 手动模式，永不自动同步
        '15min': 15 * 60 * 1000,
        '30min': 30 * 60 * 1000,
        'hourly': 60 * 60 * 1000,
        '4hour': 4 * 60 * 60 * 1000,
        '12hour': 12 * 60 * 60 * 1000,
        'daily': 24 * 60 * 60 * 1000,
        'dailyAt': 24 * 60 * 60 * 1000, // 每天一次，按指定时间点
    };
    return intervals[interval] || intervals['daily'];
}

/**
 * 计算 dailyAt 模式的下次同步时间
 * @param syncTime 同步时间点，格式 HH:MM
 * @returns 下次同步时间的毫秒时间戳
 */
export function calculateNextDailySyncTime(syncTime: string): number {
    const [hours, minutes] = syncTime.split(':').map(Number);
    const now = new Date();
    const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hours, minutes, 0, 0);

    // 如果今天的时间已过，设置为明天
    if (target.getTime() < now.getTime()) {
        target.setDate(target.getDate() + 1);
    }
    return target.getTime();
}

/**
 * Remove subscription and its tasks file
 */
export async function removeSubscription(plugin: any, subscriptionId: string): Promise<void> {
    try {
        // Delete subscription tasks file
        const filePath = getSubscriptionFilePath(subscriptionId);
        await removeFile(filePath);
        await plugin.loadSubscriptionTasks?.(subscriptionId, true);

        // Trigger update event
        window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'icsSubscription' } }));
    } catch (error) {
        console.error('Failed to remove subscription:', error);
        throw error;
    }
}
/**
 * Update metadata for all tasks in a subscription
 */
export async function updateSubscriptionTaskMetadata(
    plugin: any,
    subscription: IcsSubscription
): Promise<void> {
    try {
        const tasks = await loadSubscriptionTasks(plugin, subscription.id);
        const taskIds = Object.keys(tasks);

        if (taskIds.length === 0) return;

        for (const id of taskIds) {
            const task = isDidaSubscription(subscription) ? normalizeDidaPlacement(tasks[id], subscription.projectId) : tasks[id];
            tasks[id] = {
                ...task,
                projectId: subscription.projectId,
                categoryId: subscription.categoryId,
                priority: subscription.priority || 'none',
                tagIds: subscription.type === 'dida'
                    ? [...new Set([...(subscription.tagIds || []), ...(tasks[id].didaTagIds || [])])]
                    : subscription.tagIds || [],
            };
        }

        await saveSubscriptionTasks(plugin, subscription.id, tasks);
        // Trigger update event
        window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'icsSubscription' } }));
    } catch (error) {
        console.error('Failed to update subscription task metadata:', error);
        throw error;
    }
}

/**
 * Sync holidays from ICS URL
 */
export async function syncHolidays(plugin: any, url: string): Promise<boolean> {
    try {
        const icsContent = await fetchIcsContent(url);
        const events = await parseIcsFile(icsContent);

        const holidayData: { [date: string]: { title: string, type: 'holiday' | 'workday' } } = {};
        for (const event of events) {
            if (event.date) {
                const title = event.title || '';
                let type: 'holiday' | 'workday' = 'holiday';
                // 这是外部日历内容的解析规则，不使用界面显示的 W/H 等本地化标记。
                if (title.includes('班') || title.toLowerCase().includes('work')) {
                    type = 'workday';
                } else if (title.includes('休') || title.toLowerCase().includes('holiday') || title.toLowerCase().includes('off')) {
                    type = 'holiday';
                }
                // 默认如果什么都没匹配到，也可以认为是holiday，因为这是节假日日历

                holidayData[event.date] = { title, type };
            }
        }

        await plugin.saveHolidayData(holidayData);
        return true;
    } catch (error) {
        console.error('Failed to sync holidays:', error);
        return false;
    }
}

/**
 * Load holidays
 */
export async function loadHolidays(plugin: any): Promise<{ [date: string]: { title: string, type: 'holiday' | 'workday' } }> {
    try {
        let data = await plugin.loadHolidayData();
        if (!data || Object.keys(data).length === 0) {
            // 如果数据不存在，检查设置，如果开启了节假日显示且有 URL，则自动同步
            const settings = await plugin.loadSettings();
            if (settings.calendarShowHoliday && settings.calendarHolidayIcsUrl) {
                pushMsg(i18n('downloadingHolidays'));
                const success = await syncHolidays(plugin, settings.calendarHolidayIcsUrl);
                if (success) {
                    data = await plugin.loadHolidayData();
                }
            }
        }
        return data || {};
    } catch (error) {
        return {};
    }
}
