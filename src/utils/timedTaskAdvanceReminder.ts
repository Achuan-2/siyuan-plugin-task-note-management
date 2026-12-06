export const TIMED_TASK_ADVANCE_REMINDER_SETTING_KEY = 'timedTaskAdvanceReminders';

export interface TimedTaskAdvanceReminderPresetDefinition {
    key: TimedTaskAdvanceReminderPreset;
    offsetMinutes: number;
    offsetDays?: number;
    i18nKey: string;
    notifyI18nKey: string;
}

export const TIMED_TASK_ADVANCE_REMINDER_PRESETS = [
    { key: '5m', offsetMinutes: 5, i18nKey: 'advanceReminder5m', notifyI18nKey: 'advanceReminderIn5m' },
    { key: '15m', offsetMinutes: 15, i18nKey: 'advanceReminder15m', notifyI18nKey: 'advanceReminderIn15m' },
    { key: '30m', offsetMinutes: 30, i18nKey: 'advanceReminder30m', notifyI18nKey: 'advanceReminderIn30m' },
    { key: '1h', offsetMinutes: 60, i18nKey: 'advanceReminder1h', notifyI18nKey: 'advanceReminderIn1h' },
    { key: '2h', offsetMinutes: 120, i18nKey: 'advanceReminder2h', notifyI18nKey: 'advanceReminderIn2h' },
    { key: '1d', offsetMinutes: 24 * 60, offsetDays: 1, i18nKey: 'advanceReminder1d', notifyI18nKey: 'advanceReminderIn1d' },
    { key: '2d', offsetMinutes: 2 * 24 * 60, offsetDays: 2, i18nKey: 'advanceReminder2d', notifyI18nKey: 'advanceReminderIn2d' },
    { key: '3d', offsetMinutes: 3 * 24 * 60, offsetDays: 3, i18nKey: 'advanceReminder3d', notifyI18nKey: 'advanceReminderIn3d' },
    { key: '1w', offsetMinutes: 7 * 24 * 60, offsetDays: 7, i18nKey: 'advanceReminder1w', notifyI18nKey: 'advanceReminderIn1w' },
] as const;

export type TimedTaskAdvanceReminderPreset =
    (typeof TIMED_TASK_ADVANCE_REMINDER_PRESETS)[number]['key'];

export interface TimedTaskAdvanceOccurrence {
    preset: TimedTaskAdvanceReminderPreset;
    offsetMinutes: number;
    i18nKey: string;
    notifyI18nKey: string;
    date: string;
    time: string;
    dateTime: string;
}

const PRESET_MAP = new Map<string, (typeof TIMED_TASK_ADVANCE_REMINDER_PRESETS)[number]>(
    TIMED_TASK_ADVANCE_REMINDER_PRESETS.map(item => [item.key, item])
);

const PRESET_ORDER = new Map<string, number>(
    TIMED_TASK_ADVANCE_REMINDER_PRESETS.map((item, index) => [item.key, index])
);

export function normalizeTimedTaskAdvanceReminders(value: unknown): TimedTaskAdvanceReminderPreset[] {
    if (!Array.isArray(value)) return [];
    const unique = new Set<TimedTaskAdvanceReminderPreset>();
    for (const item of value) {
        if (typeof item === 'string' && PRESET_MAP.has(item)) {
            unique.add(item as TimedTaskAdvanceReminderPreset);
        }
    }
    return Array.from(unique).sort((a, b) => (PRESET_ORDER.get(a) ?? 0) - (PRESET_ORDER.get(b) ?? 0));
}

export function getGlobalTimedTaskAdvanceReminders(settings?: any): TimedTaskAdvanceReminderPreset[] {
    return normalizeTimedTaskAdvanceReminders(settings?.[TIMED_TASK_ADVANCE_REMINDER_SETTING_KEY]);
}

export function getTimedTaskAdvanceReminderI18nKey(preset?: string): string | undefined {
    if (!preset) return undefined;
    return PRESET_MAP.get(preset)?.i18nKey;
}

export function getTimedTaskAdvanceNotificationI18nKey(preset?: string): string | undefined {
    if (!preset) return undefined;
    return PRESET_MAP.get(preset)?.notifyI18nKey;
}

export function getTimedTaskAdvanceLookAheadDays(settings?: any): number {
    const presets = getGlobalTimedTaskAdvanceReminders(settings);
    if (presets.length === 0) return 0;
    let maxDays = 1;
    for (const key of presets) {
        const preset = PRESET_MAP.get(key);
        if (!preset) continue;
        const days = 'offsetDays' in preset ? preset.offsetDays : Math.max(1, Math.ceil(preset.offsetMinutes / 1440));
        if (days > maxDays) maxDays = days;
    }
    return maxDays;
}

function parseDateParts(dateStr?: string): { year: number; month: number; day: number } | null {
    if (!dateStr || typeof dateStr !== 'string') return null;
    const match = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (!Number.isFinite(year) || month < 1 || month > 12 || day < 1 || day > 31) return null;
    return { year, month, day };
}

function parseClockParts(timeStr?: string): { hours: number; minutes: number } | null {
    if (!timeStr || typeof timeStr !== 'string') return null;
    const match = timeStr.trim().match(/(?:^|[T ])(\d{1,2}):(\d{2})(?::\d{2})?$/);
    if (!match) return null;
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
    return { hours, minutes };
}

function formatLocalDate(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function formatLocalClock(date: Date): string {
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    return `${hours}:${minutes}`;
}

/** 计算时间段任务基于开始日期时间的全局提前提醒触发点（本地时间）。 */
export function computeTimedTaskAdvanceOccurrences(
    dateStr: string | undefined,
    timeStr: string | undefined,
    settings?: any
): TimedTaskAdvanceOccurrence[] {
    const presets = getGlobalTimedTaskAdvanceReminders(settings);
    if (presets.length === 0) return [];

    const dateParts = parseDateParts(dateStr);
    const clockParts = parseClockParts(timeStr);
    if (!dateParts || !clockParts) return [];

    const occurrences: TimedTaskAdvanceOccurrence[] = [];
    for (const key of presets) {
        const preset = PRESET_MAP.get(key);
        if (!preset) continue;
        const target = new Date(
            dateParts.year,
            dateParts.month - 1,
            dateParts.day,
            clockParts.hours,
            clockParts.minutes,
            0,
            0
        );
        if (Number.isNaN(target.getTime())) continue;

        if ('offsetDays' in preset && preset.offsetDays) {
            target.setDate(target.getDate() - preset.offsetDays);
        } else {
            target.setMinutes(target.getMinutes() - preset.offsetMinutes);
        }

        const date = formatLocalDate(target);
        const time = formatLocalClock(target);
        occurrences.push({
            preset: preset.key,
            offsetMinutes: preset.offsetMinutes,
            i18nKey: preset.i18nKey,
            notifyI18nKey: preset.notifyI18nKey,
            date,
            time,
            dateTime: `${date}T${time}`,
        });
    }
    return occurrences;
}
