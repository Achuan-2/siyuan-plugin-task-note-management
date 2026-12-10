import { showTaskUndoToast } from './taskUndoToast';
import { showMessage } from 'siyuan';
import { updateBindBlockAtrrs } from '../api';
import { i18n } from '../pluginInstance';
import { getAllReminders, getNewDidaRepeatCompletions, saveReminders } from './icsSubscription';
import { cleanReminderItem } from './reminderLoadUtils';
import { carryReminderBaseline } from './reminderDraft';
import { applyTaskUndoPatches, cloneTaskData, createTaskUndoPatches, type TaskUndoPatch } from './taskUndoPatch';
import {
    diffRemovedTasksAndInstances,
    restoreTaskNotesFromSnapshot,
    snapshotTaskNotes,
} from './taskNoteStorage';

export { dismissTaskUndo } from './taskUndoToast';

export function getTaskStatusUndoMessage(status: string): string {
    if (status === 'completed') return i18n('taskCompleted');
    if (status === 'abandoned') return i18n('taskAbandoned');
    return i18n('statusUpdated');
}

function snapshot(data: any): any {
    const copy = cloneTaskData(data);
    Object.values(copy).forEach(cleanReminderItem);
    return copy;
}

/** 单次操作的撤回记录：更改数据前创建，成功保存一次后由视图调用 show。 */
export class TaskActionUndo {
    private before: any;
    private patches: TaskUndoPatch[] = [];
    private touchesSubscription = false;
    private didaViewProjects: string[] = [];
    private completesDidaOccurrence = false;
    private saveInProgress = false;
    private deletedNotesSnapshot = new Map<string, string>();

    constructor(private plugin: any, data: any) {
        this.before = snapshot(data);
    }

    async save(data: any): Promise<void> {
        if (this.before === null || this.saveInProgress) {
            throw new Error('A task undo record can only commit one operation');
        }
        this.saveInProgress = true;
        try {
            const after = snapshot(data);
            const patches = createTaskUndoPatches(this.before, after);
            const changesProject = Object.keys(after).some(id => this.before[id] && this.before[id].projectId !== after[id].projectId);
            this.touchesSubscription = patches.some(({ path }) =>
                [this.before[path[0]], after[path[0]]].some(task => task?.isSubscribed && task.subscriptionId));
            this.didaViewProjects = [...new Set<string>(patches.flatMap(({ path }) => {
                const task = this.before[path[0]];
                return task?.didaLocalPlacement && task.projectId ? [task.projectId] : [];
            }))];
            this.completesDidaOccurrence = Object.keys(after).some(id =>
                after[id]?.subscriptionType === 'dida' && getNewDidaRepeatCompletions(this.before[id], after[id]).length > 0);
            // 删除任务前拍摄待删除备注快照，便于点击撤回时恢复 notes/<任务ID>.md 及 assets-cleanup-ignore。
            const { removedTasks } = diffRemovedTasksAndInstances(this.before, after);
            if (removedTasks.length > 0) {
                this.deletedNotesSnapshot = await snapshotTaskNotes(this.plugin, removedTasks);
            }
            await this.saveChanges(data, changesProject);
            // A project transfer can create or delete a remote task and cannot use a local undo patch.
            const movedDida = changesProject && Object.keys(after).some(id => this.before[id]?.projectId !== after[id].projectId &&
                (after[id]?.subscriptionType === 'dida' || data[id]?.subscriptionType === 'dida'));
            this.patches = this.completesDidaOccurrence || movedDida ? [] : patches;
            this.before = null;
        } finally {
            this.saveInProgress = false;
        }
    }

    private async saveChanges(data: any, changesProject = false): Promise<void> {
        if (this.touchesSubscription || changesProject) {
            await saveReminders(this.plugin, data);
            return;
        }
        // 本地操作只写完整的本地任务，避免为撤回一个任务重读、同步所有订阅。
        const localTasks = Object.fromEntries(Object.entries(data).filter(
            ([, task]: [string, any]) => !(task?.isSubscribed && task.subscriptionId)));
        await this.plugin.saveReminderData(localTasks, data);
    }

    async undo(): Promise<boolean> {
        if (this.patches.length === 0 || this.plugin.storageDisposed) return false;
        // 插件缓存是最新的完整本地数据，不使用可能过期的视图快照。
        // 涉及订阅时仍走严格的全量读取和订阅持久化流程。
        const latest = this.touchesSubscription
            ? await getAllReminders(this.plugin, undefined, true, undefined, {
                strict: true,
                ...(this.didaViewProjects.length ? { didaViewProjects: this.didaViewProjects } : {}),
            })
            : await this.plugin.loadReminderData();
        const current = snapshot(latest);
        if (this.plugin.storageDisposed) return false;
        const restored = applyTaskUndoPatches(current, this.patches);
        if (!restored) {
            showMessage(i18n('taskUndoConflict'), 3000, 'error');
            return false;
        }
        await this.saveChanges(carryReminderBaseline(restored, latest));
        if (this.deletedNotesSnapshot.size > 0) {
            await restoreTaskNotesFromSnapshot(this.plugin, this.deletedNotesSnapshot).catch(err => {
                console.warn('Failed to restore task notes after undo:', err);
            });
            this.deletedNotesSnapshot.clear();
        }
        const taskIds = new Set(this.patches.map(patch => patch.path[0]));
        this.patches = [];
        const blockIds = new Set<string>();
        for (const id of taskIds) {
            for (const task of [current[id], restored[id]]) {
                if (task?.blockId || task?.docId) blockIds.add(task.blockId || task.docId);
                Object.values(task?.repeat?.instances || {}).forEach((state: any) => {
                    if (state?.blockId || state?.docId) blockIds.add(state.blockId || state.docId);
                });
            }
        }
        window.dispatchEvent(new CustomEvent('reminderUpdated', {
            detail: { taskUndo: true, refreshDelayMs: 0 }
        }));
        const effects = [
            () => this.plugin.updateBadges?.(),
            ...Array.from(blockIds, id => () => updateBindBlockAtrrs(id, this.plugin)),
            ...Array.from(taskIds, id => () => restored[id]
                ? this.plugin.updateMobileNotification?.(restored[id])
                : this.plugin.cancelMobileNotification?.(id)),
        ];
        // 数据已落盘，界面和成功提示不必等待这些附带更新。
        void Promise.allSettled(effects.map(effect => Promise.resolve().then(effect))).then(results => {
            results.forEach(result => {
                if (result.status === 'rejected') console.warn('Failed to refresh task after undo:', result.reason);
            });
        });
        return true;
    }

    show(message: string): void {
        if (this.completesDidaOccurrence && !this.plugin.storageDisposed) {
            showMessage(message);
            return;
        }
        if (this.patches.length === 0 || this.plugin.storageDisposed) return;
        showTaskUndoToast(this.plugin, message, () => this.undo());
    }
}
