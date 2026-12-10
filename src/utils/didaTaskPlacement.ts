export const DIDA_GROUP_ID_PREFIX = 'dida_group_';

export function getDidaGroupId(listId: string): string {
    return `${DIDA_GROUP_ID_PREFIX}${listId}`;
}

export interface DidaLocalPlacement {
    projectId?: string;
    customGroupId?: string;
    tagIds?: string[];
    didaTagIds?: string[];
    milestoneId?: string;
    kanbanStatus?: string;
    sort?: number;
}

export function readDidaLocalPlacement(task: any): DidaLocalPlacement {
    return {
        projectId: task.projectId,
        customGroupId: task.customGroupId,
        tagIds: task.tagIds ? [...task.tagIds] : undefined,
        milestoneId: task.milestoneId,
        kanbanStatus: task.kanbanStatus,
        sort: task.sort,
    };
}

/** Legacy linked tasks have their local placement directly in the subscription file. */
export function normalizeDidaPlacement(task: any, subscriptionProjectId: string): any {
    if (!task?.projectId || task.projectId === subscriptionProjectId) return task;
    return {
        ...task,
        projectId: subscriptionProjectId,
        customGroupId: task.didaListId ? getDidaGroupId(task.didaListId) : undefined,
        tagIds: task.didaTagIds,
        milestoneId: undefined,
        kanbanStatus: task.completed ? 'completed' : undefined,
        didaLocalPlacement: task.didaLocalPlacement || readDidaLocalPlacement(task),
    };
}

export function projectDidaTask(task: any, subscriptionProjectId: string, viewProjects?: readonly string[]): any {
    const stored = normalizeDidaPlacement(task, subscriptionProjectId);
    const local = stored.didaLocalPlacement as DidaLocalPlacement | undefined;
    if (!local || (viewProjects?.includes(subscriptionProjectId) &&
        (!local.projectId || !viewProjects.includes(local.projectId)))) return stored;
    return {
        ...stored,
        // Assign every placement key, including empty keys omitted by JSON.
        ...readDidaLocalPlacement(local),
        didaTagIds: local.didaTagIds,
        kanbanStatus: stored.completed ? 'completed' : local.kanbanStatus === 'completed' ? 'doing' : local.kanbanStatus,
    };
}
