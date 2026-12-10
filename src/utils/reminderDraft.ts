import { cleanReminderItem } from './reminderLoadUtils';
import { applyTaskSavePatches, cloneTaskData, createTaskUndoPatches, equalTaskData } from './taskUndoPatch';

type Reminders = Record<string, any>;

// 对象展开时保留基线，序列化时 Symbol 不会写入 reminder.json。
const reminderBaseline = Symbol('reminderBaseline');
type ReminderDraft = Reminders & { [reminderBaseline]?: Reminders };

export function getReminderDraftBaseline(draft: ReminderDraft): Readonly<Reminders> | undefined {
    return draft[reminderBaseline];
}

export class ReminderSaveConflict extends Error {
    constructor() {
        super('Task data changed while being edited. Refresh before saving again.');
    }
}

export function createReminderDraft(data: Reminders): ReminderDraft {
    return setReminderBaseline(cloneTaskData(data), data);
}

export function setReminderBaseline<T extends Reminders>(draft: T, baseline: Reminders): T {
    (draft as ReminderDraft)[reminderBaseline] = baseline;
    return draft;
}

export function carryReminderBaseline<T extends Reminders>(draft: T, source: ReminderDraft, projectId?: string): T {
    const baseline = source[reminderBaseline];
    if (!baseline) return draft;
    return setReminderBaseline(draft, projectId
        ? Object.fromEntries(Object.entries(baseline).filter(([, task]) => task?.projectId === projectId))
        : baseline);
}

function normalizedReminder(task: any): any {
    return cleanReminderItem(cloneTaskData(task));
}

export function prepareReminderSave(draft: ReminderDraft, source: ReminderDraft = draft) {
    const baseline = source[reminderBaseline];
    if (!baseline) throw new ReminderSaveConflict();
    const proposed = cloneTaskData(draft);
    const before: Reminders = Object.create(null);
    const after: Reminders = Object.create(null);
    for (const id of new Set([...Object.keys(baseline), ...Object.keys(proposed)])) {
        if (equalTaskData(baseline[id], proposed[id])) continue;
        if (Object.prototype.hasOwnProperty.call(baseline, id)) before[id] = normalizedReminder(baseline[id]);
        if (Object.prototype.hasOwnProperty.call(proposed, id)) after[id] = normalizedReminder(proposed[id]);
    }
    const patches = createTaskUndoPatches(before, after);
    const taskIds = new Set(patches.map(patch => patch.path[0]));
    return {
        apply(latest: Reminders): Reminders | undefined {
            if (taskIds.size === 0) return;
            const current: Reminders = Object.create(null);
            for (const id of taskIds) {
                if (Object.prototype.hasOwnProperty.call(latest, id)) current[id] = normalizedReminder(latest[id]);
            }
            const merged = applyTaskSavePatches(current, patches);
            if (!merged) throw new ReminderSaveConflict();
            if (merged === current) return;
            const next = { ...latest, ...merged };
            for (const id of taskIds) {
                if (!Object.prototype.hasOwnProperty.call(merged, id)) delete next[id];
            }
            return next;
        },
        committed() {
            // 草稿仍保存调用者看到的值，下一次编辑只比较该草稿中的变化。
            setReminderBaseline(draft, proposed);
            if (source !== draft) setReminderBaseline(source, proposed);
        },
    };
}
