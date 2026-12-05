export interface TaskUndoPatch {
    path: string[];
    before: any;
    after: any;
}

export function cloneTaskData<T>(value: T): T {
    return value === undefined ? value : JSON.parse(JSON.stringify(value));
}

function isObject(value: any): boolean {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function equalTaskData(a: any, b: any): boolean {
    if (a === b) return true;
    if (Array.isArray(a) && Array.isArray(b)) {
        return a.length === b.length && a.every((value, index) => equalTaskData(value, b[index]));
    }
    if (!isObject(a) || !isObject(b)) return false;
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every(key =>
        Object.prototype.hasOwnProperty.call(b, key) && equalTaskData(a[key], b[key]));
}

function ownValue(record: any, key: string): any {
    return record && Object.prototype.hasOwnProperty.call(record, key) ? record[key] : undefined;
}

/** 任务的创建/删除作为整体记录；已有任务仅记录改变的字段和实例。 */
export function createTaskUndoPatches(before: any, after: any): TaskUndoPatch[] {
    const patches: TaskUndoPatch[] = [];
    const visit = (oldValue: any, newValue: any, path: string[]) => {
        if (equalTaskData(oldValue, newValue)) return;
        if (isObject(oldValue) && isObject(newValue)) {
            for (const key of new Set([...Object.keys(oldValue), ...Object.keys(newValue)])) {
                visit(ownValue(oldValue, key), ownValue(newValue, key), [...path, key]);
            }
        } else {
            patches.push({ path, before: cloneTaskData(oldValue), after: cloneTaskData(newValue) });
        }
    };
    for (const id of new Set([...Object.keys(before), ...Object.keys(after)])) {
        visit(ownValue(before, id), ownValue(after, id), [id]);
    }
    return patches;
}

/** 出现后续冲突时整体拒绝撤回，避免恢复一半的父子任务状态。 */
export function applyTaskUndoPatches(current: any, patches: TaskUndoPatch[]): any | null {
    return applyTaskPatches(current, patches, 'undo');
}

export function applyTaskSavePatches(current: any, patches: TaskUndoPatch[]): any | null {
    return applyTaskPatches(current, patches, 'save');
}

function applyTaskPatches(current: any, patches: TaskUndoPatch[], mode: 'undo' | 'save'): any | null {
    const expected = mode === 'undo' ? 'after' : 'before';
    const target = mode === 'undo' ? 'before' : 'after';
    const applicable: TaskUndoPatch[] = [];
    for (const patch of patches) {
        const parents = patch.path.slice(0, -1);
        const parent = parents.reduce(ownValue, current);
        if (!isObject(parent)) return null;
        const value = ownValue(parent, patch.path[patch.path.length - 1]);
        if (mode === 'save' && equalTaskData(value, patch[target])) continue;
        // updatedAt 描述修改时间，并不代表用户和另一端修改了同一个字段。
        if (mode === 'save' && patch.path.length === 2 && patch.path[1] === 'updatedAt' &&
            typeof value === 'string' && typeof patch.after === 'string') {
            if (value >= patch.after) continue;
        } else if (!equalTaskData(value, patch[expected])) {
            return null;
        }
        applicable.push(patch);
    }
    if (applicable.length === 0) return current;
    const restored = cloneTaskData(current);
    for (const patch of applicable) {
        const parent = patch.path.slice(0, -1).reduce((item, key) => item[key], restored);
        const key = patch.path[patch.path.length - 1];
        if (patch[target] === undefined) delete parent[key];
        else Object.defineProperty(parent, key, {
            value: cloneTaskData(patch[target]), enumerable: true, writable: true, configurable: true,
        });
    }
    return restored;
}
