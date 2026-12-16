import ICAL from 'ical.js';
import { forwardProxy } from '../api';
import { i18n } from '../pluginInstance';
import { formatDate, formatTime, parseIcalRRule } from './icsImport';
import type { IcsSubscription } from './icsSubscription';
import { getTaskNotePreviewText, loadTaskNote } from './taskNoteStorage';
import { getTaskBoundBlockId, parseSiyuanTaskTitle } from './taskTitleLinks';
import type { RepeatConfig } from '../components/dialog/RepeatSettingsDialog';
import type { ReminderTimeConfig } from '../components/dataManager/repeatUtils';
import { didaTagKey, mergeDidaProjectTags, normalizeDidaTagNames, sameDidaTagNames, type DidaProjectTag, type DidaTag } from './didaTaskTags';
import { DIDA_GROUP_ID_PREFIX, getDidaGroupId } from './didaTaskPlacement';
export { DIDA_GROUP_ID_PREFIX, getDidaGroupId } from './didaTaskPlacement';

const DIDA_API_BASE_URL = 'https://api.dida365.com/open/v1';
const DIDA_REQUEST_TIMEOUT_MS = 30000;
const DAY_MS = 86400000;
const COMPLETED_LOOKBACK_MS = 365 * DAY_MS;
const COMPLETED_OVERLAP_MS = 15 * DAY_MS;

export const DIDA_INBOX_LIST_ID = 'inbox';

const GROUP_PRESET_COLORS = [
    '#4f46e5',
    '#3498db',
    '#2ecc71',
    '#f39c12',
    '#e74c3c',
    '#9b59b6',
    '#1abc9c',
    '#e67e22',
    '#16a085',
    '#2980b9',
];

export interface DidaProjectItem {
    id: string;
    name: string;
    color?: string;
    sortOrder?: number;
    closed?: boolean;
    groupId?: string;
    viewMode?: string;
    permission?: string;
    kind?: string;
    isInbox?: boolean;
}

export interface DidaSelectedProject {
    id: string;
    name: string;
    color?: string;
    kind?: string;
    completedSyncAt?: string;
}

interface DidaChecklistItem {
    id?: string;
    title: string;
    status?: number;
    sortOrder?: number;
    startDate?: string;
    isAllDay?: boolean;
    timeZone?: string;
    completedTime?: string;
}

interface DidaApiTask {
    id: string;
    projectId: string;
    title?: string;
    content?: string;
    desc?: string;
    isAllDay?: boolean;
    startDate?: string;
    dueDate?: string;
    timeZone?: string;
    reminders?: string[];
    repeatFlag?: string;
    priority?: number;
    status?: number;
    completedTime?: string;
    sortOrder?: number;
    items?: DidaChecklistItem[];
    tags?: string[];
    etag?: string;
    kind?: string;
    parentId?: string;
    childIds?: string[];
    createdTime?: string;
    modifiedTime?: string;
}

interface DidaProjectDataResponse {
    project?: DidaProjectItem;
    tasks?: DidaApiTask[];
    columns?: Array<{ id?: string; projectId?: string; name?: string }>;
}

export interface DidaRemoteTaskEvent {
    uid: string;
    title: string;
    blockId?: string;
    description?: string;
    date?: string;
    time?: string;
    endDate?: string;
    endTime?: string;
    completed: boolean;
    completedAt?: string;
    priority?: 'high' | 'medium' | 'low' | 'none';
    repeat?: RepeatConfig;
    createdAt?: string;
    sort?: number;
    customGroupId: string;
    didaTaskId: string;
    didaProjectId: string;
    didaListId: string;
    didaParentTaskId?: string;
    didaReminderTimes?: ReminderTimeConfig[];
    didaEtag?: string;
    didaKind?: string;
    didaItems?: DidaChecklistItem[];
    didaTags?: string[];
    didaNoteFields?: { content: string; desc: string };
    url?: string;
}

export function extractDidaListIdFromGroupId(groupId?: string): string | null {
    if (!groupId || !groupId.startsWith(DIDA_GROUP_ID_PREFIX)) return null;
    const listId = groupId.slice(DIDA_GROUP_ID_PREFIX.length).trim();
    return listId || null;
}

function isLikelyCorsOrNetworkError(err: any): boolean {
    const msg = String(err?.message || err || '').toLowerCase();
    const name = String(err?.name || '').toLowerCase();
    return (
        name === 'typeerror' ||
        msg.includes('failed to fetch') ||
        msg.includes('networkerror') ||
        msg.includes('cors') ||
        msg.includes('preflight') ||
        msg.includes('access-control-allow-origin') ||
        msg.includes('err_failed') ||
        msg.includes('load failed')
    );
}

function parseDidaErrorMessage(status: number, bodyText: string, fallback: string): string {
    if (bodyText) {
        try {
            const parsed = JSON.parse(bodyText);
            const message = parsed?.errorMessage || parsed?.message || parsed?.errorCode;
            if (message) return `HTTP ${status}: ${message}`;
        } catch {
            // Non-JSON error body
        }
        return `HTTP ${status}: ${bodyText.slice(0, 200)}`;
    }
    return `HTTP ${status}${fallback ? `: ${fallback}` : ''}`;
}

async function didaRequest<T>(
    token: string,
    endpoint: string,
    options: { method?: string; body?: any; shouldRetryViaProxy?: () => Promise<boolean> } = {}
): Promise<T> {
    const cleanToken = String(token || '').trim();
    if (!cleanToken) {
        throw new Error(i18n('didaTokenRequired') || 'Please enter Dida365 API token');
    }

    const method = options.method || 'GET';
    const url = `${DIDA_API_BASE_URL}${endpoint}`;
    const bodyText = options.body !== undefined ? JSON.stringify(options.body) : undefined;
    const headers: Record<string, string> = {
        Authorization: `Bearer ${cleanToken}`,
        'Content-Type': 'application/json',
    };

    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
    }, DIDA_REQUEST_TIMEOUT_MS);

    try {
        let status: number;
        let statusText = '';
        let responseText = '';

        try {
            const response = await fetch(url, {
                method,
                headers,
                body: bodyText,
                signal: controller.signal,
            });
            status = response.status;
            statusText = response.statusText || '';
            responseText = await response.text();
        } catch (directError: any) {
            if (controller.signal.aborted) {
                throw new Error(
                    timedOut
                        ? `Dida365 API request timed out (${DIDA_REQUEST_TIMEOUT_MS}ms): ${endpoint}`
                        : `Dida365 API request aborted: ${endpoint}`
                );
            }
            if (!isLikelyCorsOrNetworkError(directError)) {
                throw directError;
            }
            if (options.shouldRetryViaProxy && !await options.shouldRetryViaProxy()) {
                return null as T;
            }

            console.warn('Direct Dida365 fetch failed, falling back to forwardProxy:', endpoint, directError);
            const proxied = await forwardProxy(
                url,
                method,
                bodyText ?? '',
                Object.entries(headers).map(([key, value]) => ({ [key]: value })),
                DIDA_REQUEST_TIMEOUT_MS,
                'application/json'
            );
            if (!proxied || typeof proxied.status !== 'number') {
                throw new Error(`Dida365 proxy ${method} failed: invalid response`);
            }
            status = proxied.status;
            responseText = typeof proxied.body === 'string' ? proxied.body : String(proxied.body ?? '');
        }

        if (status < 200 || status >= 300) {
            const err = new Error(parseDidaErrorMessage(status, responseText, statusText));
            (err as any).status = status;
            throw err;
        }

        if (!responseText.trim()) {
            return null as T;
        }
        return JSON.parse(responseText) as T;
    } finally {
        clearTimeout(timer);
    }
}

export async function fetchDidaProjects(token: string): Promise<DidaProjectItem[]> {
    const remoteProjects = await didaRequest<DidaProjectItem[]>(token, '/project', { method: 'GET' });
    const activeProjects = (Array.isArray(remoteProjects) ? remoteProjects : [])
        .filter(project => project && project.id && !project.closed)
        .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));

    const inboxItem: DidaProjectItem = {
        id: DIDA_INBOX_LIST_ID,
        name: i18n('didaInbox') || '收集箱',
        color: '#4f46e5',
        kind: 'TASK',
        isInbox: true,
    };

    return [inboxItem, ...activeProjects];
}

function mapDidaPriorityToLocal(priority?: number): 'high' | 'medium' | 'low' | 'none' {
    if (priority === 5) return 'high';
    if (priority === 3) return 'medium';
    if (priority === 1) return 'low';
    return 'none';
}

function mapLocalPriorityToDida(priority?: string): 0 | 1 | 3 | 5 {
    if (priority === 'high') return 5;
    if (priority === 'medium') return 3;
    if (priority === 'low') return 1;
    return 0;
}

function getLocalDidaTaskSort(sortOrder?: number): number | undefined {
    // Dida puts smaller values first. The kanban's default manual descending order needs larger values first.
    return Number.isFinite(sortOrder) ? 0 - sortOrder : undefined;
}

function parseDidaTimestamp(value?: string): Date | null {
    if (!value) return null;
    const normalized = value.replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
    const dt = new Date(normalized);
    if (!Number.isNaN(dt.getTime())) return dt;
    const fallback = new Date(value);
    return Number.isNaN(fallback.getTime()) ? null : fallback;
}

function parseDidaRepeatFlag(repeatFlag?: string): RepeatConfig | undefined {
    if (!repeatFlag || typeof repeatFlag !== 'string') return undefined;
    const cleaned = repeatFlag.trim().replace(/^RRULE:/i, '');
    if (!cleaned) return undefined;
    try {
        const recur = ICAL.Recur.fromString(cleaned);
        return parseIcalRRule(recur) || undefined;
    } catch (error) {
        console.warn('Failed to parse Dida365 repeatFlag:', repeatFlag, error);
        return undefined;
    }
}

function splitDidaBlockLink(value?: string | null): { text: string; blockId?: string } {
    const body = (value || '').trim();
    const lineEnd = body.indexOf('\n');
    const firstLine = lineEnd === -1 ? body : body.slice(0, lineEnd);
    const link = parseSiyuanTaskTitle(firstLine);
    if (link && ['打开思源块', '打开绑定块', 'Open SiYuan Block', 'Open Linked Block'].includes(link.title)) {
        return { blockId: link.blockId, text: lineEnd === -1 ? '' : body.slice(lineEnd + 1).trimStart() };
    }
    return { text: body };
}

function buildTaskDescription(task: DidaApiTask, content: string, desc: string): string | undefined {
    const parts: string[] = [];
    if (content) parts.push(content);
    if (desc && desc !== content) parts.push(desc);

    if (Array.isArray(task.items) && task.items.length > 0) {
        const checklist = task.items
            .slice()
            .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
            .map(item => `- [${item.status === 1 || item.status === 2 ? 'x' : ' '}] ${item.title || ''}`.trimEnd())
            .join('\n');
        if (checklist) parts.push(checklist);
    }

    const joined = parts.join('\n\n').trim();
    return joined || undefined;
}

function parseDidaReminderTimes(task: DidaApiTask, start: Date | null, due: Date | null): ReminderTimeConfig[] {
    const taskDate = start || due;
    if (!taskDate || !Array.isArray(task.reminders)) return [];

    const reminders = new Map<string, ReminderTimeConfig>();
    for (const value of task.reminders) {
        if (typeof value !== 'string') continue;
        const trigger = /^TRIGGER(?:;RELATED=(START|END))?:([+-]?P(?:\d+W|(?:\d+D)?(?:T(?:\d+H)?(?:\d+M)?(?:\d+S)?)?))$/i.exec(value.trim());
        if (!trigger || !/\d/.test(trigger[2])) continue;
        const anchor = new Date((trigger[1]?.toUpperCase() === 'END' ? due || taskDate : taskDate).getTime());
        if (task.isAllDay) anchor.setHours(0, 0, 0, 0);
        const seconds = ICAL.Duration.fromString(trigger[2].toUpperCase()).toSeconds();
        const notifyAt = new Date(anchor.getTime() + seconds * 1000);
        if (!Number.isFinite(notifyAt.getTime())) continue;
        const notifyDate = formatDate(notifyAt);
        const time = `${notifyDate}T${formatTime(notifyAt)}`;
        const offset = (Date.parse(notifyDate) - Date.parse(formatDate(taskDate))) / 86400000;
        // The repeat editor uses day 1 for the first in-range day and negative offsets before it.
        reminders.set(time, { time, dayOffset: offset > 0 ? offset + 1 : offset });
    }
    return [...reminders.values()].sort((a, b) => a.time.localeCompare(b.time));
}

function convertDidaTaskToEvent(
    task: DidaApiTask,
    listId: string,
    defaultPriority?: 'high' | 'medium' | 'low' | 'none'
): DidaRemoteTaskEvent | null {
    if (!task || !task.id) return null;

    const startDt = parseDidaTimestamp(task.startDate);
    const dueDt = parseDidaTimestamp(task.dueDate);
    const isAllDay = task.isAllDay === true;

    let date: string | undefined;
    let time: string | undefined;
    let endDate: string | undefined;
    let endTime: string | undefined;

    if (startDt && dueDt) {
        date = formatDate(startDt);
        const dueDateStr = formatDate(dueDt);
        if (isAllDay) {
            if (dueDateStr > date) {
                endDate = dueDateStr;
            }
        } else {
            time = formatTime(startDt);
            const dueTimeStr = formatTime(dueDt);
            if (dueDt.getTime() > startDt.getTime()) {
                endDate = dueDateStr;
                endTime = dueTimeStr;
            }
        }
    } else if (startDt) {
        date = formatDate(startDt);
        if (!isAllDay) {
            time = formatTime(startDt);
        }
    } else if (dueDt) {
        date = formatDate(dueDt);
        if (!isAllDay) {
            time = formatTime(dueDt);
        }
    }

    const mappedPriority = mapDidaPriorityToLocal(task.priority);
    const priority = mappedPriority !== 'none' ? mappedPriority : (defaultPriority || 'none');
    const createdDt = parseDidaTimestamp(task.createdTime);
    const completedDt = parseDidaTimestamp(task.completedTime);
    const completed = task.status === 2;
    const title = (task.title || '').trim();
    const titleLink = parseSiyuanTaskTitle(title);
    const content = splitDidaBlockLink(task.content);
    const desc = splitDidaBlockLink(task.desc);
    const description = buildTaskDescription(task, content.text, desc.text);

    return {
        uid: `dida:${task.id}`,
        title: (titleLink?.title || title) || i18n('unnamedCalendarEvent') || 'Untitled',
        blockId: content.blockId || desc.blockId || titleLink?.blockId,
        description,
        date,
        time,
        endDate,
        endTime,
        completed,
        completedAt: completed ? (completedDt?.toISOString() || task.completedTime) : undefined,
        priority,
        repeat: completed ? undefined : parseDidaRepeatFlag(task.repeatFlag),
        createdAt: createdDt?.toISOString(),
        sort: getLocalDidaTaskSort(task.sortOrder),
        customGroupId: getDidaGroupId(listId),
        didaTaskId: task.id,
        didaProjectId: task.projectId,
        didaListId: listId,
        didaParentTaskId: task.parentId || undefined,
        didaReminderTimes: parseDidaReminderTimes(task, startDt, dueDt),
        didaEtag: task.etag,
        didaKind: task.kind,
        didaItems: Array.isArray(task.items) ? task.items : undefined,
        didaTags: normalizeDidaTagNames(task.tags),
        didaNoteFields: content.text !== (description || '') || desc.blockId
            ? { content: task.content || '', desc: task.desc || '' }
            : undefined,
        url: `https://dida365.com/webapp/#p/${task.projectId}/tasks/${task.id}`,
    };
}

function formatDidaQueryTimestamp(date: Date): string {
    return date.toISOString().replace('Z', '+0000');
}

function formatLocalDateTimeToDidaIso(dateStr: string, timeStr?: string): string | undefined {
    const [yearStr, monthStr, dayStr] = String(dateStr || '').split('-');
    const [hourStr, minuteStr] = String(timeStr || '00:00').split(':');
    const year = Number(yearStr);
    const month = Number(monthStr);
    const day = Number(dayStr);
    const hour = Number(hourStr || 0);
    const minute = Number(minuteStr || 0);
    if (
        !Number.isFinite(year) ||
        !Number.isFinite(month) ||
        !Number.isFinite(day) ||
        !Number.isFinite(hour) ||
        !Number.isFinite(minute)
    ) {
        return undefined;
    }
    const dt = new Date(year, month - 1, day, hour, minute, 0, 0);
    if (Number.isNaN(dt.getTime())) return undefined;
    return dt.toISOString().replace('Z', '+0000');
}

export function isValidHexColor(color?: string): boolean {
    return typeof color === 'string' && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(color.trim());
}

/**
 * Sync selected Dida365 lists into the subscription project's customGroups.
 */
export async function syncDidaProjectGroups(
    plugin: any,
    projectId: string,
    selectedProjects: DidaSelectedProject[],
    options: { preferCustomMode?: boolean; tags?: DidaTag[] } = {}
): Promise<DidaProjectTag[]> {
    if (!plugin || !projectId) return [];

    const projectData = await plugin.loadProjectData();
    const project = projectData?.[projectId];
    if (!project) return [];

    const existingGroups: any[] = Array.isArray(project.customGroups) ? project.customGroups : [];
    const existingGroupById = new Map<string, any>();
    const manualGroups: any[] = [];

    for (const group of existingGroups) {
        if (!group?.id) continue;
        if (String(group.id).startsWith(DIDA_GROUP_ID_PREFIX)) {
            existingGroupById.set(group.id, group);
        } else {
            manualGroups.push(group);
        }
    }

    const syncedDidaGroups = (selectedProjects || []).map((list, index) => {
        const groupId = getDidaGroupId(list.id);
        const existing = existingGroupById.get(groupId);
        const fallbackColor = GROUP_PRESET_COLORS[index % GROUP_PRESET_COLORS.length];
        const color = isValidHexColor(list.color)
            ? list.color!.trim()
            : (isValidHexColor(existing?.color) ? existing.color : fallbackColor);

        return {
            ...(existing || {}),
            id: groupId,
            name: list.name || existing?.name || list.id,
            color,
            sort: index * 10,
        };
    });

    const nextGroups = [
        ...syncedDidaGroups,
        ...manualGroups.map((group, idx) => ({
            ...group,
            sort: (syncedDidaGroups.length + idx) * 10,
        })),
    ];

    const groupsChanged = JSON.stringify(existingGroups) !== JSON.stringify(nextGroups);
    const existingTags = Array.isArray(project.tags) ? project.tags : [];
    const projectTags = options.tags?.length ? mergeDidaProjectTags(existingTags, options.tags) : existingTags;
    const tagsChanged = JSON.stringify(existingTags) !== JSON.stringify(projectTags);
    const shouldSwitchMode =
        options.preferCustomMode === true &&
        syncedDidaGroups.length > 0 &&
        (!project.kanbanMode || project.kanbanMode === 'status');

    if (!groupsChanged && !shouldSwitchMode && !tagsChanged) return projectTags;

    project.customGroups = nextGroups;
    if (tagsChanged) project.tags = projectTags;
    if (shouldSwitchMode) {
        project.kanbanMode = 'custom';
    }
    project.updatedTime = new Date().toISOString();
    projectData[projectId] = project;

    await plugin.saveProjectData(projectData);
    window.dispatchEvent(new CustomEvent('projectUpdated', {
        detail: { projectId, project },
    }));
    return projectTags;
}

// 先查整个时间段。接口拒绝长跨度时从近到远分段，保留中途失败前已取得的结果。
async function* fetchCompletedBatches(token: string, projectIds: string[], start: number, end: number) {
    const query = async (from: number, to: number) => {
        const tasks = await didaRequest<DidaApiTask[]>(token, '/task/completed', {
            method: 'POST',
            body: {
                projectIds,
                startDate: formatDidaQueryTimestamp(new Date(from)),
                endDate: formatDidaQueryTimestamp(new Date(to)),
            },
        });
        if (!Array.isArray(tasks) || tasks.some(task => !task?.id)) {
            throw new Error('Invalid Dida365 completed tasks response');
        }
        return tasks;
    };
    try {
        yield await query(start, end);
    } catch (error) {
        const status = (error as { status?: number }).status;
        if (end - start <= COMPLETED_OVERLAP_MS || (status !== 400 && status !== 422)) throw error;
        for (let to = end; to > start; to -= COMPLETED_OVERLAP_MS) {
            yield await query(Math.max(start, to - COMPLETED_OVERLAP_MS), to);
        }
    }
}

export async function fetchDidaTasks(
    subscription: IcsSubscription
): Promise<{
    events: DidaRemoteTaskEvent[];
    updatedSelectedProjects: DidaSelectedProject[];
    inboxRealProjectId?: string;
    tags: DidaTag[];
}> {
    const token = (subscription.didaToken || '').trim();
    if (!token) {
        throw new Error(i18n('didaTokenRequired') || 'Please enter Dida365 API token');
    }

    const selected = Array.isArray(subscription.didaSelectedProjects)
        ? subscription.didaSelectedProjects.filter(item => item && item.id)
        : [];
    if (selected.length === 0) {
        throw new Error(i18n('didaSelectListsRequired') || 'Please select at least one Dida365 list');
    }

    const tagCatalog = didaRequest<DidaTag[]>(token, '/tag').catch(() => undefined);

    // Refresh project metadata (names & colors) when possible.
    let remoteProjectMap = new Map<string, DidaProjectItem>();
    try {
        const allProjects = await fetchDidaProjects(token);
        allProjects.forEach(p => remoteProjectMap.set(p.id, p));
    } catch (error) {
        console.warn('Failed to refresh Dida365 project metadata, using saved selection:', error);
    }

    const updatedSelectedProjects: DidaSelectedProject[] = selected.map(item => {
        const fresh = remoteProjectMap.get(item.id);
        return {
            id: item.id,
            name: fresh?.name || item.name,
            color: fresh?.color || item.color,
            kind: fresh?.kind || item.kind,
            completedSyncAt: item.completedSyncAt,
        };
    });

    const eventsByTaskId = new Map<string, DidaRemoteTaskEvent>();
    let inboxRealProjectId = subscription.didaInboxProjectId;
    const realProjectIdToListId = new Map<string, string>();

    const projectDataResults = await Promise.all(
        updatedSelectedProjects.map(async list => {
            const data = await didaRequest<DidaProjectDataResponse>(
                token,
                `/project/${encodeURIComponent(list.id)}/data`,
                { method: 'GET' }
            );
            return { list, data };
        })
    );

    for (const { list, data } of projectDataResults) {
        if (list.id !== DIDA_INBOX_LIST_ID) {
            realProjectIdToListId.set(list.id, list.id);
        } else if (!inboxRealProjectId) {
            const columnProjectId = Array.isArray(data?.columns)
                ? data.columns.find(col => col?.projectId)?.projectId
                : undefined;
            if (columnProjectId) {
                inboxRealProjectId = columnProjectId;
                realProjectIdToListId.set(columnProjectId, list.id);
            }
        }
        const tasks = Array.isArray(data?.tasks) ? data.tasks : [];
        for (const task of tasks) {
            if (list.id === DIDA_INBOX_LIST_ID && task.projectId && !inboxRealProjectId) {
                inboxRealProjectId = task.projectId;
            }
            if (task.projectId) {
                realProjectIdToListId.set(task.projectId, list.id);
            }
            const converted = convertDidaTaskToEvent(task, list.id, subscription.priority);
            if (converted) {
                eventsByTaskId.set(converted.didaTaskId, converted);
            }
        }
    }

    const queriedLists = updatedSelectedProjects.filter(list => list.id !== DIDA_INBOX_LIST_ID || inboxRealProjectId);
    if (queriedLists.length > 0) {
        const projectIds = queriedLists.map(list => list.id === DIDA_INBOX_LIST_ID ? inboxRealProjectId! : list.id);
        const end = Date.now();
        // 新清单回溯一年，日常重查近 15 天，离线较久时从上次成功位置往前多查一天。
        let start = end - COMPLETED_OVERLAP_MS;
        for (const list of queriedLists) {
            const last = Date.parse(list.completedSyncAt || '');
            if (!Number.isFinite(last) || last > end) {
                start = end - COMPLETED_LOOKBACK_MS;
                break;
            }
            start = Math.min(start, Math.max(end - COMPLETED_LOOKBACK_MS, last - DAY_MS));
        }
        try {
            for await (const batch of fetchCompletedBatches(token, projectIds, start, end)) {
                for (const task of batch) {
                    if (eventsByTaskId.has(task.id)) continue;
                    const listId = realProjectIdToListId.get(task.projectId)
                        || (task.projectId === inboxRealProjectId ? DIDA_INBOX_LIST_ID : task.projectId);
                    const converted = convertDidaTaskToEvent(task, listId, subscription.priority);
                    if (converted) eventsByTaskId.set(converted.didaTaskId, converted);
                }
            }
            for (const list of queriedLists) list.completedSyncAt = new Date(end).toISOString();
        } catch (error) {
            console.warn('Failed to fetch recently completed Dida365 tasks (continuing with active tasks):', error);
        }
    }

    const events = Array.from(eventsByTaskId.values());
    const remoteTags = await tagCatalog;
    const tags = new Map<string, DidaTag>();
    for (const name of normalizeDidaTagNames(events.flatMap(event => event.didaTags || []))) {
        tags.set(didaTagKey(name), { name });
    }
    if (Array.isArray(remoteTags)) {
        for (const tag of remoteTags) {
            if (typeof tag?.name === 'string' && tag.name.trim()) tags.set(didaTagKey(tag.name), tag);
        }
    }
    return {
        events,
        updatedSelectedProjects,
        inboxRealProjectId,
        tags: [...tags.values()],
    };
}

function resolveTargetDidaProjectId(
    subscription: IcsSubscription,
    listId: string
): string | null {
    if (listId === DIDA_INBOX_LIST_ID) {
        return subscription.didaInboxProjectId || null;
    }
    return listId;
}

async function ensureInboxRealProjectId(subscription: IcsSubscription): Promise<string | null> {
    if (subscription.didaInboxProjectId) {
        return subscription.didaInboxProjectId;
    }
    const token = (subscription.didaToken || '').trim();
    if (!token) return null;
    try {
        const data = await didaRequest<DidaProjectDataResponse>(
            token,
            `/project/${DIDA_INBOX_LIST_ID}/data`,
            { method: 'GET' }
        );
        const fromTask = Array.isArray(data?.tasks) ? data.tasks.find(t => t?.projectId)?.projectId : undefined;
        const fromCol = Array.isArray(data?.columns) ? data.columns.find(c => c?.projectId)?.projectId : undefined;
        const resolved = fromTask || fromCol || null;
        if (resolved) {
            subscription.didaInboxProjectId = resolved;
        }
        return resolved;
    } catch (error) {
        console.warn('Failed to resolve Dida365 inbox projectId:', error);
        return null;
    }
}

function formatDidaTaskContent(note: string, blockId?: string): string {
    if (!blockId) return note;
    const label = i18n('openBoundBlock') || 'Open Linked Block';
    const link = `[${label}](siyuan://blocks/${blockId})`;
    return note ? `${link}\n\n${note}` : link;
}

function getDidaNoteText(task: any): string {
    return typeof task.note === 'string' ? task.note : getTaskNotePreviewText(task);
}

async function buildDidaTaskPayloadFields(task: any, plugin: any, currentTask?: any): Promise<Record<string, any>> {
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai';
    const payload: Record<string, any> = {
        title: task.title || i18n('unnamedCalendarEvent') || 'Untitled',
        priority: mapLocalPriorityToDida(task.priority),
        timeZone,
    };

    const blockId = getTaskBoundBlockId(task);
    const oldNoteFields = currentTask?.didaNoteFields;
    const noteChanged = currentTask && getDidaNoteText(currentTask) !== getDidaNoteText(task);
    const noteText = oldNoteFields && !noteChanged
        ? splitDidaBlockLink(oldNoteFields.content).text
        : task.notes === true ? await loadTaskNote(plugin, task) : getDidaNoteText(task);
    payload.content = formatDidaTaskContent(noteText, blockId);
    if (oldNoteFields) {
        const desc = splitDidaBlockLink(oldNoteFields.desc);
        if (desc.blockId) payload.desc = desc.text;
    }

    if (task.date) {
        if (!task.time) {
            const startIso = formatLocalDateTimeToDidaIso(task.date, '00:00');
            const endIso = formatLocalDateTimeToDidaIso(task.endDate || task.date, '00:00');
            payload.isAllDay = true;
            if (startIso) payload.startDate = startIso;
            if (endIso) payload.dueDate = endIso;
        } else {
            const startIso = formatLocalDateTimeToDidaIso(task.date, task.time);
            const endIso = formatLocalDateTimeToDidaIso(
                task.endDate || task.date,
                task.endTime || task.time
            );
            payload.isAllDay = false;
            if (startIso) payload.startDate = startIso;
            if (endIso) payload.dueDate = endIso;
        }
    } else {
        payload.startDate = null;
        payload.dueDate = null;
        payload.isAllDay = false;
    }

    return payload;
}

export function hasDidaRemoteTaskChanged(currentTask: any, nextTask: any): boolean {
    if (!currentTask || !nextTask) return true;
    const normStr = (v: any) => String(v ?? '');
    const currentNote = normStr(getDidaNoteText(currentTask));
    const nextNote = normStr(getDidaNoteText(nextTask));
    if (normStr(currentTask.title) !== normStr(nextTask.title)) return true;
    if (currentNote !== nextNote) return true;
    if (getTaskBoundBlockId(currentTask) !== getTaskBoundBlockId(nextTask)) return true;
    if (normStr(currentTask.date) !== normStr(nextTask.date)) return true;
    if (normStr(currentTask.time) !== normStr(nextTask.time)) return true;
    if (normStr(currentTask.endDate) !== normStr(nextTask.endDate)) return true;
    if (normStr(currentTask.endTime) !== normStr(nextTask.endTime)) return true;
    if (normStr(currentTask.priority || 'none') !== normStr(nextTask.priority || 'none')) return true;
    if (Boolean(currentTask.completed) !== Boolean(nextTask.completed)) return true;

    const currentListId = extractDidaListIdFromGroupId(currentTask.customGroupId) || currentTask.didaListId || '';
    const nextListId = extractDidaListIdFromGroupId(nextTask.customGroupId) || nextTask.didaListId || '';
    if (currentListId !== nextListId) return true;

    return false;
}

export async function completeDidaRepeatOccurrence(
    subscription: IcsSubscription,
    task: { didaProjectId: string; didaTaskId: string; didaListId: string },
    date: string
): Promise<void> {
    const token = subscription.didaToken || '';
    const endpoint = `/project/${encodeURIComponent(task.didaProjectId)}/task/${encodeURIComponent(task.didaTaskId)}`;
    const readCurrent = async () => convertDidaTaskToEvent(
        await didaRequest<DidaApiTask>(token, endpoint), task.didaListId
    );
    const current = await readCurrent();
    if (!current?.repeat?.enabled || current.date !== date) {
        throw new Error(i18n('didaRepeatCompleteCurrentOnly'));
    }
    await didaRequest(token, `${endpoint}/complete`, {
        method: 'POST',
        // A failed browser request may have reached Dida365. Never retry a completion against the next occurrence.
        shouldRetryViaProxy: async () => {
            const latest = await readCurrent();
            if (latest?.completed || (latest?.date && latest.date !== date)) return false;
            if (!latest?.repeat?.enabled || latest.didaEtag !== current.didaEtag) {
                throw new Error(i18n('didaRepeatCompleteCurrentOnly'));
            }
            return true;
        },
    });
}

async function ensureDidaTaskTags(token: string, tags: DidaTag[]): Promise<string[]> {
    if (!tags.length) return [];
    const loadCatalog = async () => {
        const entries = await didaRequest<DidaTag[]>(token, '/tag');
        if (!Array.isArray(entries)) throw new Error('Invalid Dida365 tag catalog');
        return entries;
    };
    const catalog = new Map((await loadCatalog()).filter(tag => typeof tag?.name === 'string')
        .map(tag => [didaTagKey(tag.name), tag.name]));
    const names: string[] = [];
    for (const [name, tag] of new Map(tags.map(tag => [didaTagKey(tag.name), tag]))) {
        let registered = catalog.get(name);
        if (!registered) {
            const label = tag.label && didaTagKey(tag.label) === name ? tag.label.trim() : tag.name.trim();
            const color = typeof tag.color === 'string' ? tag.color.trim() : '';
            const body = { name, label, ...(/^#[0-9a-f]{6}$/i.test(color) ? { color } : {}) };
            const findRegistered = async () => (await loadCatalog())
                .find(entry => typeof entry?.name === 'string' && didaTagKey(entry.name) === name)?.name;
            try {
                const created = await didaRequest<DidaTag>(token, '/tag', {
                    method: 'POST',
                    body,
                    shouldRetryViaProxy: async () => {
                        registered = await findRegistered();
                        return !registered;
                    },
                });
                if (typeof created?.name === 'string' && didaTagKey(created.name) === name) registered = created.name;
            } catch (error) {
                if ((error as { status?: number })?.status === 429) throw error;
                // Another device may have created the tag, or the create response may have been lost.
                registered = await findRegistered().catch(() => undefined);
                if (!registered) throw error;
            }
            registered ??= await findRegistered();
            if (!registered) throw new Error('Dida365 did not confirm the new tag');
        }
        names.push(registered);
    }
    return names;
}

export async function createDidaTask(
    subscription: IcsSubscription,
    task: any,
    parentTask: any,
    plugin: any,
    transfer: { tags?: DidaTag[]; repeatFlag?: string } = {},
): Promise<{
    uid: string;
    didaTaskId: string;
    didaProjectId: string;
    didaListId: string;
    didaParentTaskId?: string;
    didaEtag?: string;
    didaTags: string[];
    tagWriteFailed?: boolean;
    sort?: number;
    customGroupId: string;
    url: string;
}> {
    const token = (subscription.didaToken || '').trim();
    if (!token) {
        throw new Error(i18n('didaTokenRequired') || 'Please enter Dida365 API token');
    }

    const remoteParentId = task?.parentId ? parentTask?.didaTaskId : undefined;
    if (task?.parentId && (!remoteParentId || !parentTask.didaProjectId || parentTask.manualDelete)) {
        throw new Error('The Dida365 parent task is unavailable');
    }

    const listId =
        (remoteParentId ? parentTask.didaListId || parentTask.didaProjectId : undefined) ||
        extractDidaListIdFromGroupId(task?.customGroupId) ||
        subscription.didaSelectedProjects?.[0]?.id ||
        DIDA_INBOX_LIST_ID;

    let targetProjectId: string | null = null;
    if (remoteParentId) {
        targetProjectId = parentTask.didaProjectId;
    } else if (listId === DIDA_INBOX_LIST_ID) {
        targetProjectId = await ensureInboxRealProjectId(subscription);
    } else {
        targetProjectId = listId;
    }

    const { tags = [], repeatFlag } = transfer;
    const payload = await buildDidaTaskPayloadFields(task, plugin);
    let tagNames = normalizeDidaTagNames(tags.map(tag => tag.name));
    let tagCatalogWriteFailed = false;
    if (tagNames.length > 0) {
        try {
            tagNames = await ensureDidaTaskTags(token, tags);
        } catch (error) {
            if ((error as { status?: number })?.status === 429) throw error;
            // Preserve task creation and report the catalog failure even if the task accepts the names.
            tagCatalogWriteFailed = true;
            console.warn('Failed to register Dida365 task tags:', error);
        }
        payload.tags = tagNames;
    }
    if (repeatFlag) payload.repeatFlag = repeatFlag;
    if (targetProjectId) {
        payload.projectId = targetProjectId;
    }
    if (remoteParentId) payload.parentId = remoteParentId;
    // Dida365 POST /open/v1/task rejects null date values on create; omit unset dates.
    if (!task.date) {
        delete payload.startDate;
        delete payload.dueDate;
    }

    const created = await didaRequest<DidaApiTask>(token, '/task', {
        method: 'POST',
        body: payload,
    });

    if (!created?.id) {
        throw new Error('Dida365 create task returned empty task id');
    }

    const resolvedProjectId = created.projectId || targetProjectId || listId;
    const confirmedTags = tagNames.length > 0
        ? await confirmDidaTaskTags(token, resolvedProjectId, created.id, created, tagNames)
        : { didaTags: normalizeDidaTagNames(created.tags) };
    if (listId === DIDA_INBOX_LIST_ID && created.projectId) {
        subscription.didaInboxProjectId = created.projectId;
    }

    if (task.completed) {
        try {
            await didaRequest(
                token,
                `/project/${encodeURIComponent(resolvedProjectId)}/task/${encodeURIComponent(created.id)}/complete`,
                { method: 'POST' }
            );
        } catch (error) {
            console.warn('Failed to mark newly created Dida365 task as completed:', created.id, error);
        }
    }

    return {
        uid: `dida:${created.id}`,
        didaTaskId: created.id,
        didaProjectId: resolvedProjectId,
        didaListId: listId,
        didaParentTaskId: created.parentId || remoteParentId,
        didaEtag: created.etag,
        ...confirmedTags,
        ...(tagCatalogWriteFailed ? { tagWriteFailed: true } : {}),
        sort: getLocalDidaTaskSort(created.sortOrder),
        customGroupId: getDidaGroupId(listId),
        url: `https://dida365.com/webapp/#p/${resolvedProjectId}/tasks/${created.id}`,
    };
}

export async function updateDidaTaskParent(
    subscription: IcsSubscription,
    task: { didaTaskId: string; didaProjectId: string; didaEtag?: string; sort?: number },
    parentId: string,
): Promise<{ didaEtag?: string; sort?: number }> {
    const token = subscription.didaToken || '';
    const taskId = encodeURIComponent(task.didaTaskId);
    let updated = await didaRequest<DidaApiTask | null>(token, `/task/${taskId}`, {
        method: 'POST',
        body: { id: task.didaTaskId, projectId: task.didaProjectId, parentId },
    });
    if (updated?.parentId !== parentId) {
        const projectId = encodeURIComponent(task.didaProjectId);
        updated = await didaRequest<DidaApiTask | null>(token, `/project/${projectId}/task/${taskId}`);
    }
    if (updated?.parentId !== parentId) {
        throw new Error('Dida365 did not confirm the parent task');
    }
    return {
        didaEtag: updated.etag ?? task.didaEtag,
        sort: getLocalDidaTaskSort(updated.sortOrder) ?? task.sort,
    };
}

async function confirmDidaTaskTags(
    token: string, projectId: string, taskId: string, response: DidaApiTask | null, expected: string[],
): Promise<{ didaTags: string[]; tagWriteFailed?: boolean }> {
    const reported = normalizeDidaTagNames(response?.tags);
    if (Array.isArray(response?.tags) && sameDidaTagNames(reported, expected)) return { didaTags: reported };
    try {
        const task = await didaRequest<DidaApiTask | null>(token,
            `/project/${encodeURIComponent(projectId)}/task/${encodeURIComponent(taskId)}`);
        if (task?.id) {
            const didaTags = normalizeDidaTagNames(task.tags);
            return { didaTags, tagWriteFailed: !sameDidaTagNames(didaTags, expected) };
        }
    } catch (error) {
        console.warn('Failed to verify Dida365 task tags:', error);
    }
    return { didaTags: reported, tagWriteFailed: true };
}

export async function updateDidaTask(
    subscription: IcsSubscription,
    currentTask: any,
    nextTask: any,
    plugin: any,
    tagChanges?: { add: DidaTag[]; remove: string[] },
): Promise<{
    didaProjectId: string;
    didaListId: string;
    didaEtag?: string;
    didaNoteFields?: DidaRemoteTaskEvent['didaNoteFields'];
    didaTags?: string[];
    tagWriteFailed?: boolean;
}> {
    const token = (subscription.didaToken || '').trim();
    const taskId = nextTask?.didaTaskId || currentTask?.didaTaskId;
    let projectId = nextTask?.didaProjectId || currentTask?.didaProjectId;
    let listId = nextTask?.didaListId || currentTask?.didaListId || '';

    if (!token || !taskId || !projectId) {
        throw new Error('Missing Dida365 task metadata for update');
    }

    // Tag-only updates use the API's partial update request.
    const updateTaskFields = !tagChanges || nextTask.didaBlockSyncPending || hasDidaRemoteTaskChanged(currentTask, nextTask);
    let addedTags: string[] = [];
    let tagCatalogWriteFailed = false;
    if (tagChanges) {
        try {
            addedTags = await ensureDidaTaskTags(token, tagChanges.add);
        } catch (error) {
            if (!updateTaskFields || (error as { status?: number })?.status === 429) throw error;
            tagCatalogWriteFailed = true;
            console.warn('Failed to register Dida365 task tags:', error);
        }
    }

    // 1. Handle cross-group move when user drags task into another Dida list group
    const nextGroupListId = extractDidaListIdFromGroupId(nextTask?.customGroupId);
    if (nextGroupListId && nextGroupListId !== listId) {
        const targetProjectId = nextGroupListId === DIDA_INBOX_LIST_ID
            ? await ensureInboxRealProjectId(subscription)
            : resolveTargetDidaProjectId(subscription, nextGroupListId);
        if (targetProjectId && targetProjectId !== projectId) {
            await didaRequest(token, '/task/move', {
                method: 'POST',
                body: [{
                    fromProjectId: projectId,
                    toProjectId: targetProjectId,
                    taskId,
                }],
            });
            projectId = targetProjectId;
            listId = nextGroupListId;
        }
    }

    let expectedTags: string[] | undefined;
    if (tagChanges && !tagCatalogWriteFailed) {
        const remote = await didaRequest<DidaApiTask>(token,
            `/project/${encodeURIComponent(projectId)}/task/${encodeURIComponent(taskId)}`);
        if (!remote?.id) throw new Error('Unable to read current Dida365 task tags');
        const removed = new Set(tagChanges.remove.map(didaTagKey));
        expectedTags = normalizeDidaTagNames([
            ...normalizeDidaTagNames(remote.tags).filter(name => !removed.has(didaTagKey(name))),
            ...addedTags,
        ]);
    }

    const payload: Record<string, any> = {
        id: taskId,
        projectId,
        ...(updateTaskFields ? await buildDidaTaskPayloadFields(nextTask, plugin, currentTask) : {}),
        ...(expectedTags ? { tags: expectedTags } : {}),
    };

    const wasCompleted = Boolean(currentTask?.completed);
    const isCompleted = Boolean(nextTask?.completed);
    if (wasCompleted && !isCompleted) {
        payload.status = 0;
    }

    const updated = await didaRequest<DidaApiTask | null>(
        token,
        `/task/${encodeURIComponent(taskId)}`,
        {
            method: 'POST',
            body: payload,
        }
    );
    const confirmedTags = expectedTags ? await confirmDidaTaskTags(token, projectId, taskId, updated, expectedTags) : {};

    // 3. Complete task via dedicated endpoint when transitioned to completed
    if (!wasCompleted && isCompleted) {
        await didaRequest(
            token,
            `/project/${encodeURIComponent(projectId)}/task/${encodeURIComponent(taskId)}/complete`,
            { method: 'POST' }
        );
    }

    return {
        didaProjectId: projectId,
        didaListId: listId,
        didaEtag: updated?.etag || nextTask?.didaEtag,
        ...confirmedTags,
        ...(tagCatalogWriteFailed ? { tagWriteFailed: true } : {}),
        didaNoteFields: updateTaskFields && currentTask?.didaNoteFields ? {
            content: payload.content,
            desc: payload.desc ?? currentTask.didaNoteFields.desc,
        } : currentTask?.didaNoteFields,
    };
}

export async function deleteDidaTask(
    subscription: IcsSubscription,
    task: any
): Promise<void> {
    const token = (subscription.didaToken || '').trim();
    const taskId = task?.didaTaskId;
    const projectId = task?.didaProjectId;
    if (!token || !taskId || !projectId) return;

    await didaRequest(
        token,
        `/project/${encodeURIComponent(projectId)}/task/${encodeURIComponent(taskId)}`,
        { method: 'DELETE' }
    );
}
