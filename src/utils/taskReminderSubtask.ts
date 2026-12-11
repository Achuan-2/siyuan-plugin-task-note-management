import { i18n } from '../pluginInstance';
import type { ReminderTime } from '../types/reminder';

export interface TaskReminderTime extends ReminderTime {
    everyDay?: boolean;
    overrides?: Record<string, { time?: string; endTime?: string; deleted?: boolean }>;
}

interface ReminderSubtaskSchedule {
    title?: string;
    date: string;
    time: string;
    endDate?: string;
    endTime?: string;
}

export function parseTaskReminderDateTime(value?: string, fallbackDate?: string) {
    const match = value?.trim().match(/^(?:(\d{4}-\d{2}-\d{2})[T ])?(\d{1,2}:\d{2})(?::\d{2})?$/);
    const date = match?.[1] || fallbackDate;
    if (!match || !date) return null;

    const time = match[2].padStart(5, '0');
    if (Number.isNaN(new Date(`${date}T${time}:00`).getTime())) return null;
    return { date, time };
}

export function getReminderSubtaskSchedule(entry: ReminderTime, fallbackDate?: string): ReminderSubtaskSchedule | null {
    const start = parseTaskReminderDateTime(entry.time, fallbackDate);
    if (!start) return null;

    const end = parseTaskReminderDateTime(entry.endTime, start.date);
    if (entry.endTime && (!end || `${end.date}T${end.time}` <= `${start.date}T${start.time}`)) return null;

    const title = typeof entry.note === 'string' ? entry.note.trim() : '';
    return { title: title || undefined, ...start, endDate: end?.date, endTime: end?.time };
}

export function addReminderSubtask(
    data: Record<string, any>, parent: any, parentId: string, schedule: ReminderSubtaskSchedule
) {
    const id = `reminder_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;
    const createdAt = new Date().toISOString();
    const sort = Object.values(data).reduce((max, task) =>
        task?.parentId === parentId ? Math.max(max, Number(task.sort) || 0) : max, 0) + 1000;
    const status = parent.kanbanStatus;
    const subtask = {
        ...schedule,
        id,
        parentId,
        title: schedule.title || parent.title || i18n('unnamedTask'),
        projectId: parent.projectId,
        customGroupId: parent.customGroupId,
        milestoneId: parent.milestoneId,
        categoryId: parent.categoryId,
        priority: parent.priority || 'none',
        treatStartDateAsDeadline: schedule.endDate ? undefined : true,
        kanbanStatus: status && status !== 'completed' && status !== 'abandoned' ? status : 'doing',
        completed: false,
        createdAt,
        createdTime: createdAt,
        sort,
    };
    data[id] = subtask;
    return subtask;
}
