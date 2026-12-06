<script lang="ts">
    import { renderTaskMetadataIcon, renderTaskMetadataText } from "../render/taskMetadataIcons";

import { onMount, tick } from "svelte";
import type { Habit } from "../../utils/habitUtils";
import { HabitDayDialog } from "../dialog/HabitDayDialog";
import { HabitStatsDialog } from "./HabitStatsDialog";
import { HabitEditDialog } from "../dialog/HabitEditDialog";
import { DEFAULT_SETTINGS } from "../../index";
import { PomodoroRecordManager } from "../dataManager/pomodoroRecord";
import { getLogicalDateString, getLocaleTag } from "../../utils/dateUtils";
import { HabitGroupManager, type HabitGroup } from "../dataManager/habitGroupManager";
import { i18n } from "../../pluginInstance";
import {
    buildLinkedHabitPomodoroData,
    getLinkedTaskPomodoroStatsByDate as getLinkedTaskPomodoroStatsByDateUtil,
    getLinkedTaskPomodoroTotalStats as getLinkedTaskPomodoroTotalStatsUtil,
    type LinkedTaskPomodoroDayStats
} from "../../utils/linkedHabitPomodoro";
import {
    getHabitGoalType as getHabitGoalTypeUtil,
    getHabitCompletedDaysCount,
    getHabitDayVisualState,
    type HabitDayVisualState,
    getHabitPomodoroTargetMinutes as getHabitPomodoroTargetMinutesUtil,
    getHabitStreakDays,
    isHabitActiveOnDate,
    isHabitCheckInDayComplete,
    isHabitEndedOnDate,
    formatHabitReminderTimeDisplay,
    shouldCheckInOnDate as shouldCheckInOnDateUtil,
    getHabitReminderTimes
} from "../../utils/habitUtils";
import type { HolidayData } from "../../utils/reminderSkipDate";

export let plugin: any;

type TabKey = "overview" | "week" | "month" | "year" | "logs";
type OverviewSubTab = "active" | "ended" | "abandoned"; // 概览页的子Tab

type HabitOverviewStats = {
    totalCheckIns: number;
    checkInDays: number;
    streak: number;
    todayPomodoro: number;
    totalPomodoro: number;
    todayPomodoroMinutes: number;
    totalPomodoroMinutes: number;
};

type HabitGroupSection = {
    groupId: string;
    groupName: string;
    habits: Habit[];
};

type HabitCheckInLogItem = {
    id: string;
    habit: Habit;
    habitTitle: string;
    habitIcon: string;
    groupName: string;
    dateStr: string;
    timeText: string;
    timestampMs: number;
    emoji: string;
    note: string;
    hasNote: boolean;
};

const WEEKDAY_NAMES = Array.from({ length: 7 }, (_, day) =>
    new Date(2026, 0, 4 + day).toLocaleDateString(getLocaleTag(), { weekday: 'short' })
);
const COLOR_POOL = [
    "#7bc96f", "#6ccff6", "#f7a8b8", "#c49bff", "#f4b183",
    "#82c4c3", "#89b4fa", "#f9c97f", "#a3d9a5", "#e8a8ff",
    "#ff9e80", "#9ad0f5", "#ffd166", "#90be6d", "#ffadad"
];

let activeTab: TabKey = "overview";
let overviewSubTab: OverviewSubTab = "active"; // 概览页子Tab：active进行中, ended已结束, abandoned已放弃
let habits: Habit[] = [];
let groupList: HabitGroup[] = [];
let groupedSections: HabitGroupSection[] = [];
let loading = true;
let errorMessage = "";
let weekStartDay = DEFAULT_SETTINGS.weekStartDay ?? 1;
let weekOffset = 0;
let monthOffset = 0;
let yearOffset = 0;
let pomodoroRecordManager: PomodoroRecordManager | null = null;
let pomodoroReady = false;
let holidayData: HolidayData = {};
let pomodoroStatsRevision = 0;
let linkedTaskPomodoroStats: Map<string, Map<string, LinkedTaskPomodoroDayStats>> = new Map();
let overviewListEl: HTMLDivElement | null = null;
let weekListEl: HTMLDivElement | null = null;
let monthPanelEl: HTMLDivElement | null = null;
let yearListEl: HTMLDivElement | null = null;
let logsListEl: HTMLDivElement | null = null;
const LOG_PAGE_SIZE = 30;
let logStartDate = "";
let logEndDate = "";
let logOnlyWithNote = false;
let logPage = 1;
let logFilterKey = "";

onMount(async () => {
    await Promise.all([loadWeekStartDay(), initPomodoro(), loadGroups(), loadHabits()]);
});

async function initPomodoro() {
    try {
        pomodoroRecordManager = PomodoroRecordManager.getInstance(plugin);
        await pomodoroRecordManager.initialize();
        await pomodoroRecordManager.refreshData(true);
        pomodoroReady = true;
        pomodoroStatsRevision += 1;
    } catch (error) {
        console.warn("Failed to initialize pomodoro statistics; overview will omit pomodoro statistics", error);
        pomodoroReady = false;
    }
}

async function loadGroups() {
    try {
        const manager = HabitGroupManager.getInstance();
        await manager.initialize();
        groupList = manager.getAllGroups();
    } catch (error) {
        console.warn("Failed to load habit groups", error);
        groupList = [];
    }
}

async function loadWeekStartDay() {
    try {
        if (plugin && typeof plugin.loadSettings === "function") {
            const settings = await plugin.loadSettings();
            if (settings && typeof settings.weekStartDay === "number") {
                weekStartDay = settings.weekStartDay;
            }
        }
    } catch (error) {
        console.warn("Failed to read weekStartDay; using default", error);
    }
}

async function loadHabits() {
    loading = true;
    errorMessage = "";
    try {
        let reminderData: Record<string, any> = {};
        if (plugin && typeof plugin.loadReminderData === "function") {
            reminderData = (await plugin.loadReminderData()) || {};
        }

        if (pomodoroRecordManager) {
            await pomodoroRecordManager.refreshData();
            pomodoroStatsRevision += 1;
            const records = pomodoroRecordManager.getDailySummaries() || {};
            const linkedData = buildLinkedHabitPomodoroData(
                reminderData,
                records,
                (session) => pomodoroRecordManager!.calculateSessionCount(session)
            );
            linkedTaskPomodoroStats = linkedData.statsByHabit;
        } else {
            linkedTaskPomodoroStats = new Map();
        }
        const [habitData, loadedHolidays] = await Promise.all([
            plugin.loadHabitData(),
            plugin.loadHolidayData ? plugin.loadHolidayData() : Promise.resolve({})
        ]);
        holidayData = loadedHolidays || {};
        habits = Object.values(habitData || {}) as Habit[];
    } catch (error) {
        console.error("Failed to load habit data:", error);
        errorMessage = i18n("loadHabitsFailed");
        habits = [];
        linkedTaskPomodoroStats = new Map();
    } finally {
        loading = false;
    }
}

function getDateKey(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
}

function getTodayDateKey(): string {
    return getLogicalDateString();
}

function formatFullDateLabel(day: Date): string {
    const dateStr = getDateKey(day);
    const dayName = day.toLocaleDateString(getLocaleTag(), { weekday: 'long' });
    return `${dateStr} ${dayName}`;
}

function addDays(date: Date, days: number): Date {
    const next = new Date(date);
    next.setDate(next.getDate() + days);
    return next;
}

function getWeekStart(date: Date): Date {
    const start = new Date(date);
    const offset = (start.getDay() - weekStartDay + 7) % 7;
    start.setDate(start.getDate() - offset + weekOffset * 7);
    start.setHours(0, 0, 0, 0);
    return start;
}

function getCurrentWeekDates(): Date[] {
    const start = getWeekStart(new Date());
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

function getPriorityValue(priority?: string): number {
    switch (priority) {
        case "high": return 3;
        case "medium": return 2;
        case "low": return 1;
        default: return 0;
    }
}

function sortHabitsLikePanel(source: Habit[]): Habit[] {
    const copy = [...source];
    copy.sort((a, b) => {
        const pa = getPriorityValue(a.priority);
        const pb = getPriorityValue(b.priority);
        if (pa !== pb) return pb - pa;

        const sa = (a as any).sort || 0;
        const sb = (b as any).sort || 0;
        if (sa !== sb) return sa - sb;

        return (a.title || "").localeCompare(b.title || "", "zh-CN", { sensitivity: "base" });
    });
    return copy;
}

function buildGroupedSections(input: Habit[]): HabitGroupSection[] {
    const grouped = new Map<string, Habit[]>();
    input.forEach(habit => {
        const groupId = habit.groupId || "none";
        if (!grouped.has(groupId)) grouped.set(groupId, []);
        grouped.get(groupId)!.push(habit);
    });

    const sections: HabitGroupSection[] = [];
    const rendered = new Set<string>();

    groupList.forEach(group => {
        if (!grouped.has(group.id)) return;
        sections.push({
            groupId: group.id,
            groupName: group.name,
            habits: sortHabitsLikePanel(grouped.get(group.id)!)
        });
        rendered.add(group.id);
    });

    if (grouped.has("none")) {
        sections.push({
            groupId: "none",
            groupName: i18n("noneGroupName") || "未分组",
            habits: sortHabitsLikePanel(grouped.get("none")!)
        });
        rendered.add("none");
    }

    grouped.forEach((list, groupId) => {
        if (rendered.has(groupId)) return;
        sections.push({
            groupId,
            groupName: groupId,
            habits: sortHabitsLikePanel(list)
        });
    });

    return sections;
}

function getHabitGoalType(habit: Habit) {
    return getHabitGoalTypeUtil(habit);
}

function getHabitPomodoroTargetMinutes(habit: Habit): number {
    return getHabitPomodoroTargetMinutesUtil(habit);
}

function getHabitPomodoroFocusMinutes(habit: Habit, dateStr: string): number {
    if (!pomodoroReady || !pomodoroRecordManager) return 0;
    const direct = pomodoroRecordManager.getEventFocusTime(habit.id, dateStr) || 0;
    const fromInstances = Object.entries(pomodoroRecordManager.getDaySummary(dateStr)?.workByEvent || {})
        .filter(([id]) => id.startsWith(`${habit.id}_`))
        .reduce((sum, [, stats]) => sum + stats.duration, 0);
    const linked = getLinkedTaskPomodoroStatsByDateUtil(linkedTaskPomodoroStats, habit.id, dateStr).focusMinutes;
    return Math.max(direct, fromInstances) + linked;
}

function getCheckInEmojis(habit: Habit, dateStr: string): string[] {
    const checkIn = habit.checkIns?.[dateStr];
    if (!checkIn) return [];

    if (checkIn.entries && checkIn.entries.length > 0) {
        return checkIn.entries.map(entry => entry.emoji).filter(Boolean);
    }
    if (checkIn.status && checkIn.status.length > 0) {
        return checkIn.status.filter(Boolean);
    }
    // 兼容旧数据：只有 count 时，用自动打卡emoji或🍅兜底显示
    if (typeof checkIn.count === "number" && checkIn.count > 0) {
        const fallback = habit.autoCheckInEmoji || "🍅";
        return Array.from({ length: Math.min(checkIn.count, 8) }, () => fallback);
    }
    return [];
}

// 获取打卡详情，返回时间和备注的格式化字符串数组
function getCheckInDetails(habit: Habit, dateStr: string): string[] {
    const checkIn = habit.checkIns?.[dateStr];
    if (!checkIn) return [];

    if (checkIn.entries && checkIn.entries.length > 0) {
        return checkIn.entries.map(entry => {
            const timeText = entry.timestamp ? entry.timestamp.slice(11, 16) : ''; // HH:MM 格式
            const noteText = entry.note?.trim();
            if (timeText && noteText) {
                return `${entry.emoji || '📝'} ${timeText} ${noteText}`;
            } else if (timeText) {
                return `${entry.emoji || '📝'} ${timeText}`;
            } else if (noteText) {
                return `${entry.emoji || '📝'} ${noteText}`;
            }
            return entry.emoji || '📝';
        });
    }
    return [];
}

function getTimeTextFromTimestamp(timestamp?: string): string {
    if (!timestamp) return "";
    const match = timestamp.match(/(\d{2}):(\d{2})/);
    if (match) return `${match[1]}:${match[2]}`;
    return "";
}

function getTimestampMs(dateStr: string, timestamp?: string): number {
    if (timestamp) {
        const normalized = timestamp.includes("T") ? timestamp : timestamp.replace(" ", "T");
        const parsed = new Date(normalized).getTime();
        if (!Number.isNaN(parsed)) return parsed;
    }
    const fallback = new Date(`${dateStr}T00:00:00`).getTime();
    return Number.isNaN(fallback) ? 0 : fallback;
}

function getGroupNameById(groupId?: string): string {
    const safeGroupId = groupId || "none";
    if (safeGroupId === "none") return i18n("noneGroupName") || "未分组";
    const found = groupList.find(group => group.id === safeGroupId);
    return found?.name || safeGroupId;
}

function buildCheckInLogsForHabit(habit: Habit): HabitCheckInLogItem[] {
    const logs: HabitCheckInLogItem[] = [];

    Object.entries(habit.checkIns || {}).forEach(([dateStr, checkIn]) => {
        const groupName = getGroupNameById(habit.groupId);

        if (checkIn.entries && checkIn.entries.length > 0) {
            checkIn.entries.forEach((entry, index) => {
                const note = entry.note?.trim() || "";
                const timeText = getTimeTextFromTimestamp(entry.timestamp);
                logs.push({
                    id: `${habit.id}-${dateStr}-entry-${index}-${entry.timestamp || ""}`,
                    habit,
                    habitTitle: habit.title || i18n("unnamedHabit"),
                    habitIcon: habit.icon || "🌱",
                    groupName,
                    dateStr,
                    timeText,
                    timestampMs: getTimestampMs(dateStr, entry.timestamp),
                    emoji: entry.emoji || habit.autoCheckInEmoji || "✅",
                    note,
                    hasNote: note.length > 0
                });
            });
            return;
        }

        if (checkIn.status && checkIn.status.length > 0) {
            checkIn.status.forEach((emoji, index) => {
                logs.push({
                    id: `${habit.id}-${dateStr}-status-${index}-${checkIn.timestamp || ""}`,
                    habit,
                    habitTitle: habit.title || i18n("unnamedHabit"),
                    habitIcon: habit.icon || "🌱",
                    groupName,
                    dateStr,
                    timeText: getTimeTextFromTimestamp(checkIn.timestamp),
                    timestampMs: getTimestampMs(dateStr, checkIn.timestamp),
                    emoji: emoji || habit.autoCheckInEmoji || "✅",
                    note: "",
                    hasNote: false
                });
            });
            return;
        }

        const fallbackCount = Math.max(0, Number(checkIn.count) || 0);
        for (let i = 0; i < fallbackCount; i++) {
            logs.push({
                id: `${habit.id}-${dateStr}-count-${i}-${checkIn.timestamp || ""}`,
                habit,
                habitTitle: habit.title || i18n("unnamedHabit"),
                habitIcon: habit.icon || "🌱",
                groupName,
                dateStr,
                timeText: getTimeTextFromTimestamp(checkIn.timestamp),
                timestampMs: getTimestampMs(dateStr, checkIn.timestamp),
                emoji: habit.autoCheckInEmoji || "🍅",
                note: "",
                hasNote: false
            });
        }
    });

    return logs;
}

function isLogInDateRange(log: HabitCheckInLogItem): boolean {
    if (logStartDate && log.dateStr < logStartDate) return false;
    if (logEndDate && log.dateStr > logEndDate) return false;
    return true;
}

function resetLogFilters() {
    logStartDate = "";
    logEndDate = "";
    logOnlyWithNote = false;
}

function prevLogPage() {
    if (logPage > 1) logPage -= 1;
}

function nextLogPage(totalPages: number) {
    if (logPage < totalPages) logPage += 1;
}

function shouldCheckInOnDate(habit: Habit, dateStr: string): boolean {
    const scheduleOptions = { holidayData };
    return isHabitActiveOnDate(habit, dateStr, scheduleOptions) && shouldCheckInOnDateUtil(habit, dateStr, scheduleOptions);
}

function getDayVisualState(habit: Habit, dateStr: string, _revision: number): HabitDayVisualState {
    return getHabitDayVisualState(habit, dateStr, getTodayDateKey(), {
        getPomodoroFocusMinutes: (habitId, logicalDate) =>
            habitId === habit.id ? getHabitPomodoroFocusMinutes(habit, logicalDate) : 0,
        holidayData
    });
}

function getDayCellAriaLabel(habit: Habit, day: Date, dateStr: string, dayState: HabitDayVisualState): string {
    const checkInDetails = getCheckInDetails(habit, dateStr);
    const stateLabel = dayState.done
        ? i18n("habitWeekCompleted")
        : dayState.isPartial
            ? `${i18n("habitWeekIncomplete")}${dayState.percentage > 0 ? ` · ${dayState.percentage}%` : ""}`
            : dayState.required
                ? i18n("habitWeekMissing")
                : i18n("habitWeekNotRequired");
    const lines = [formatFullDateLabel(day), stateLabel];
    if (checkInDetails.length > 0) {
        lines.push(...checkInDetails);
    }
    return lines.join("\n");
}

function hasRequiredDateInRange(habit: Habit, dates: Date[]): boolean {
    // 自由记录的习惯也保留在统计日历中，方便查看和补录。
    if (habit.frequency.type === "none") return true;
    return dates.some(day => shouldCheckInOnDate(habit, getDateKey(day)));
}

function getFrequencyText(frequency: Habit["frequency"]): string {
    const { type, interval, weekdays, monthDays, months } = frequency;
    switch (type) {
        case "none":
            return i18n("freqNone");
        case "daily":
            return interval ? i18n("freqEveryNDays", { n: String(interval) }) : i18n("freqEveryDay");
        case "weekly":
            if (weekdays && weekdays.length > 0) {
                const weekdayNamesArr = i18n("weekdayNames").split(",");
                const days = weekdays.map((d: number) => weekdayNamesArr[d] || String(d)).join(",");
                return i18n("freqWeekdays", { days });
            }
            return interval ? i18n("freqEveryNWeeks", { n: String(interval) }) : i18n("freqEveryWeek");
        case "monthly":
            if (monthDays && monthDays.length > 0) {
                return i18n("freqMonthDays", { days: monthDays.join(",") });
            }
            return interval ? i18n("freqEveryNMonths", { n: String(interval) }) : i18n("freqEveryMonth");
        case "yearly":
            if (months && months.length > 0) {
                const monthStr = months.join(",");
                if (monthDays && monthDays.length > 0) {
                    return i18n("freqYearMonthDays", { months: monthStr, days: monthDays.join(",") });
                }
                return i18n("freqYearMonths", { months: monthStr });
            }
            return interval ? i18n("freqEveryNYears", { n: String(interval) }) : i18n("freqEveryYear");
        case "ebbinghaus":
            return i18n("ebbinghausRepeat");
        default:
            return i18n("freqEveryDay");
    }
}

function isHabitEnded(habit: Habit): boolean {
    if (habit.abandoned) return false; // 已放弃的习惯不归为已结束
    if (!habit.endDate) return false;
    const today = getTodayDateKey();
    return isHabitEndedOnDate(habit, today, { holidayData });
}

function isHabitAbandoned(habit: Habit): boolean {
    return habit.abandoned === true;
}

function getHabitDateRangeText(habit: Habit): string {
    if (habit.endDate) {
        return `${habit.startDate} ~ ${habit.endDate}`;
    }
    return `${habit.startDate} ${i18n("timeStart") || "起"}`;
}

function isCheckInComplete(habit: Habit, dateStr: string): boolean {
    return isHabitCheckInDayComplete(habit, dateStr, {
        getPomodoroFocusMinutes: (habitId, logicalDate) =>
            habitId === habit.id ? getHabitPomodoroFocusMinutes(habit, logicalDate) : 0
    });
}

function countTotalCheckIns(habit: Habit): number {
    let total = 0;
    Object.values(habit.checkIns || {}).forEach(checkIn => {
        if (checkIn.entries && checkIn.entries.length > 0) {
            total += checkIn.entries.length;
        } else if (checkIn.status && checkIn.status.length > 0) {
            total += checkIn.status.length;
        } else if (typeof checkIn.count === "number") {
            total += checkIn.count;
        }
    });

    if (total === 0 && typeof habit.totalCheckIns === "number") {
        return habit.totalCheckIns;
    }
    return total;
}

function calculateStreak(habit: Habit): number {
    return getHabitStreakDays(habit, getLogicalDateString(), {
        getPomodoroFocusMinutes: (habitId, logicalDate) =>
            habitId === habit.id ? getHabitPomodoroFocusMinutes(habit, logicalDate) : 0,
        holidayData
    });
}

function getOverviewStats(habit: Habit, _revision: number): HabitOverviewStats {
    const checkInDays = getHabitCompletedDaysCount(habit, {
        getPomodoroFocusMinutes: (habitId, logicalDate) =>
            habitId === habit.id ? getHabitPomodoroFocusMinutes(habit, logicalDate) : 0
    });
    const today = getLogicalDateString();
    let todayPomodoro = 0;
    let totalPomodoro = 0;
    let todayPomodoroMinutes = 0;
    let totalPomodoroMinutes = 0;

    if (pomodoroReady && pomodoroRecordManager) {
        for (const [id, stats] of Object.entries(pomodoroRecordManager.getDaySummary(today)?.workByEvent || {})) {
            if (id === habit.id || id.startsWith(`${habit.id}_`)) {
                todayPomodoro += stats.count;
                todayPomodoroMinutes += stats.duration;
            }
        }

        const directTotalCount = pomodoroRecordManager.getEventTotalPomodoroCount(habit.id) || 0;
        const repeatTotalCount = pomodoroRecordManager.getRepeatingEventTotalPomodoroCount(habit.id) || 0;
        totalPomodoro = Math.max(directTotalCount, repeatTotalCount);

        const directTotalMinutes = pomodoroRecordManager.getEventTotalFocusTime(habit.id) || 0;
        const repeatTotalMinutes = pomodoroRecordManager.getRepeatingEventTotalFocusTime(habit.id) || 0;
        totalPomodoroMinutes = Math.max(directTotalMinutes, repeatTotalMinutes);

        // 兼容旧数据索引，避免今日数据显示为 0
        todayPomodoro = Math.max(todayPomodoro, pomodoroRecordManager.getEventPomodoroCount(habit.id, today) || 0);
        todayPomodoroMinutes = Math.max(todayPomodoroMinutes, pomodoroRecordManager.getEventFocusTime(habit.id, today) || 0);
    }

    const linkedToday = getLinkedTaskPomodoroStatsByDateUtil(linkedTaskPomodoroStats, habit.id, today);
    const linkedTotal = getLinkedTaskPomodoroTotalStatsUtil(linkedTaskPomodoroStats, habit.id);
    todayPomodoro += linkedToday.count;
    todayPomodoroMinutes += linkedToday.focusMinutes;
    totalPomodoro += linkedTotal.count;
    totalPomodoroMinutes += linkedTotal.focusMinutes;

    return {
        totalCheckIns: countTotalCheckIns(habit),
        checkInDays,
        streak: calculateStreak(habit),
        todayPomodoro,
        totalPomodoro,
        todayPomodoroMinutes,
        totalPomodoroMinutes
    };
}

function formatMinutes(minutes: number): string {
    const safe = Math.max(0, Math.floor(minutes || 0));
    const hours = Math.floor(safe / 60);
    const mins = safe % 60;
    if (hours > 0) {
        return mins > 0 ? `${hours}h${mins}m` : `${hours}h`;
    }
    return `${mins}m`;
}



// 根据 emoji 数量获取对应的字体大小类名
function getEmojiCountClass(count: number): string {
    if (count === 1) return 'emoji-count-1';
    if (count <= 4) return 'emoji-count-2-4';
    if (count <= 8) return 'emoji-count-5-8';
    if (count <= 12) return 'emoji-count-9-12';
    return 'emoji-count-12plus';
}

function applyAlphaToColor(color: string, alpha: number): string {
    const safeAlpha = Math.min(1, Math.max(0, alpha));
    if (/^#[0-9a-fA-F]{6}$/.test(color)) {
        const r = parseInt(color.slice(1, 3), 16);
        const g = parseInt(color.slice(3, 5), 16);
        const b = parseInt(color.slice(5, 7), 16);
        return `rgba(${r}, ${g}, ${b}, ${safeAlpha})`;
    }
    return color;
}

function getHabitSolidColor(habit: Habit): string {
    const defaultColor = '#69bf77';
    if (habit.color && /^#[0-9a-fA-F]{6}$/.test(habit.color)) {
        return habit.color;
    }
    return defaultColor;
}

function getHabitColor(habit: Habit): string {
    return applyAlphaToColor(getHabitSolidColor(habit), 0.75);
}

function getWeekRangeText(): string {
    const weekDates = getCurrentWeekDates();
    if (weekDates.length === 0) return "";
    const start = weekDates[0];
    const end = weekDates[weekDates.length - 1];
    const options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' };
    return `${start.toLocaleDateString(getLocaleTag(), options)} - ${end.toLocaleDateString(getLocaleTag(), options)}`;
}

function getMonthDate(): Date {
    const today = new Date();
    return new Date(today.getFullYear(), today.getMonth() + monthOffset, 1);
}

function getMonthTitle(): string {
    const monthDate = getMonthDate();
    return monthDate.toLocaleDateString(getLocaleTag(), { year: 'numeric', month: 'long' });
}

function getCurrentYear(): number {
    return new Date().getFullYear() + yearOffset;
}

function getYearTitle(): string {
    return new Date(getCurrentYear(), 0, 1).toLocaleDateString(getLocaleTag(), { year: 'numeric' });
}

function getYearMonthRows(year: number): Array<{ month: number; cells: Array<Date | null> }> {
    const rows: Array<{ month: number; cells: Array<Date | null> }> = [];
    for (let month = 0; month < 12; month++) {
        const daysInMonth = new Date(year, month + 1, 0).getDate();
        const cells: Array<Date | null> = [];
        for (let day = 1; day <= 31; day++) {
            if (day <= daysInMonth) {
                cells.push(new Date(year, month, day));
            } else {
                cells.push(null);
            }
        }
        rows.push({ month, cells });
    }
    return rows;
}

function getYearHabitStats(habit: Habit, year: number): {
    yearCheckInCount: number;
    yearCheckInDays: number;
    completionRate: number;
} {
    const yearPrefix = `${year}-`;
    let yearCheckInCount = 0;
    let yearCheckInDays = 0;

    Object.entries(habit.checkIns || {}).forEach(([dateStr]) => {
        if (!dateStr.startsWith(yearPrefix)) return;

        const emojis = getCheckInEmojis(habit, dateStr);
        yearCheckInCount += emojis.length;
        if (isCheckInComplete(habit, dateStr)) {
            yearCheckInDays += 1;
        }
    });

    const daysInYear = new Date(year, 11, 31).getDate() === 31
        ? (new Date(year, 1, 29).getMonth() === 1 ? 366 : 365)
        : 365;
    const completionRate = daysInYear > 0 ? (yearCheckInDays / daysInYear) * 100 : 0;

    return {
        yearCheckInCount,
        yearCheckInDays,
        completionRate
    };
}

function getWeekdayOrder(): number[] {
    return Array.from({ length: 7 }, (_, i) => (weekStartDay + i) % 7);
}

function getMonthCells(): Array<Date | null> {
    const monthDate = getMonthDate();
    const year = monthDate.getFullYear();
    const month = monthDate.getMonth();
    const firstDay = new Date(year, month, 1);
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const leadBlanks = (firstDay.getDay() - weekStartDay + 7) % 7;
    const cells: Array<Date | null> = [];

    for (let i = 0; i < leadBlanks; i++) cells.push(null);
    for (let day = 1; day <= daysInMonth; day++) {
        cells.push(new Date(year, month, day));
    }
    return cells;
}

async function openHabitEdit(habit: Habit) {
    const habitCopy: Habit = JSON.parse(JSON.stringify(habit));
    const dialog = new HabitEditDialog(habitCopy, async (updatedHabit) => {
        try {
            const habitData = await plugin.loadHabitData();
            habitData[updatedHabit.id] = updatedHabit;
            await plugin.saveHabitData(habitData);
            window.dispatchEvent(new CustomEvent("habitUpdated"));
            await loadHabits();
        } catch (error) {
            console.error("Failed to save habit edits:", error);
        }
    }, plugin);
    dialog.show();
}

async function openHabitStats(habit: Habit) {
    const habitCopy: Habit = JSON.parse(JSON.stringify(habit));
    // 对于已结束的习惯，默认显示最后一次打卡的月份和年份视图
    const defaultToLastCheckIn = isHabitEnded(habit);
    const dialog = new HabitStatsDialog(habitCopy, async (updatedHabit) => {
        try {
            const habitData = await plugin.loadHabitData();
            habitData[updatedHabit.id] = updatedHabit;
            await plugin.saveHabitData(habitData);
            window.dispatchEvent(new CustomEvent("habitUpdated"));
            await loadHabits();
        } catch (error) {
            console.error("Failed to save habit statistics changes:", error);
        }
    }, plugin, defaultToLastCheckIn);
    dialog.show();
}

async function openHabitDayEditor(habit: Habit, dateStr: string) {
    const habitCopy: Habit = JSON.parse(JSON.stringify(habit));
    const dayDialog = new HabitDayDialog(habitCopy, dateStr, async (updatedHabit: Habit) => {
            const scrollTop = getActiveScrollTop();
            const habitData = await plugin.loadHabitData();
            habitData[updatedHabit.id] = updatedHabit;
            await plugin.saveHabitData(habitData);
            window.dispatchEvent(new CustomEvent("habitUpdated"));
            await loadHabits();
            await tick();
            setActiveScrollTop(scrollTop);
        }, plugin);
    dayDialog.show();
}

function getActiveScrollTop(): number {
    switch (activeTab) {
        case "overview":
            return overviewListEl?.scrollTop || 0;
        case "week":
            return weekListEl?.scrollTop || 0;
        case "month":
            return monthPanelEl?.scrollTop || 0;
        case "year":
            return yearListEl?.scrollTop || 0;
        case "logs":
            return logsListEl?.scrollTop || 0;
        default:
            return 0;
    }
}

function setActiveScrollTop(top: number) {
    switch (activeTab) {
        case "overview":
            if (overviewListEl) overviewListEl.scrollTop = top;
            break;
        case "week":
            if (weekListEl) weekListEl.scrollTop = top;
            break;
        case "month":
            if (monthPanelEl) monthPanelEl.scrollTop = top;
            break;
        case "year":
            if (yearListEl) yearListEl.scrollTop = top;
            break;
        case "logs":
            if (logsListEl) logsListEl.scrollTop = top;
            break;
    }
}

function prevWeek() {
    weekOffset = weekOffset - 1;
}

function nextWeek() {
    weekOffset = weekOffset + 1;
}

function resetWeek() {
    weekOffset = 0;
}

function prevMonth() {
    monthOffset = monthOffset - 1;
}

function nextMonth() {
    monthOffset = monthOffset + 1;
}

function resetMonth() {
    monthOffset = 0;
}

function prevYear() {
    yearOffset = yearOffset - 1;
}

function nextYear() {
    yearOffset = yearOffset + 1;
}

function resetYear() {
    yearOffset = 0;
}

$: groupedSections = buildGroupedSections(habits);
$: currentWeekDates = (() => {
    weekOffset;
    weekStartDay;
    return getCurrentWeekDates();
})();

$: weekRangeText = (() => {
    weekOffset;
    weekStartDay;
    return getWeekRangeText();
})();

$: monthTitle = (() => {
    monthOffset;
    return getMonthTitle();
})();

$: weekdayOrder = (() => {
    weekStartDay;
    return getWeekdayOrder();
})();

$: monthCells = (() => {
    monthOffset;
    weekStartDay;
    return getMonthCells();
})();

$: currentYear = (() => {
    yearOffset;
    return getCurrentYear();
})();

$: yearTitle = (() => {
    yearOffset;
    return getYearTitle();
})();

$: yearMonthRows = (() => {
    currentYear;
    return getYearMonthRows(currentYear);
})();

$: weekVisibleSections = groupedSections
    .map(section => ({
        ...section,
        habits: section.habits.filter(habit => !isHabitEnded(habit) && !isHabitAbandoned(habit) && hasRequiredDateInRange(habit, currentWeekDates))
    }))
    .filter(section => section.habits.length > 0);

$: monthVisibleDates = monthCells.filter((day): day is Date => day instanceof Date);

$: monthVisibleSections = groupedSections
    .map(section => ({
        ...section,
        habits: section.habits.filter(habit => !isHabitEnded(habit) && !isHabitAbandoned(habit) && hasRequiredDateInRange(habit, monthVisibleDates))
    }))
    .filter(section => section.habits.length > 0);

$: yearVisibleDates = yearMonthRows.flatMap(row => row.cells.filter((day): day is Date => day instanceof Date));

$: yearVisibleSections = groupedSections
    .map(section => ({
        ...section,
        habits: section.habits.filter(habit => !isHabitEnded(habit) && hasRequiredDateInRange(habit, yearVisibleDates))
    }))
    .filter(section => section.habits.length > 0);

$: allCheckInLogs = habits
    .flatMap(habit => buildCheckInLogsForHabit(habit))
    .sort((a, b) => {
        if (b.timestampMs !== a.timestampMs) return b.timestampMs - a.timestampMs;
        if (b.dateStr !== a.dateStr) return b.dateStr.localeCompare(a.dateStr);
        return a.habitTitle.localeCompare(b.habitTitle, "zh-CN", { sensitivity: "base" });
    });

$: filteredCheckInLogs = allCheckInLogs.filter(log => isLogInDateRange(log) && (!logOnlyWithNote || log.hasNote));

$: totalLogPages = Math.max(1, Math.ceil(filteredCheckInLogs.length / LOG_PAGE_SIZE));

$: pagedCheckInLogs = filteredCheckInLogs.slice(
    (logPage - 1) * LOG_PAGE_SIZE,
    logPage * LOG_PAGE_SIZE
);

$: {
    const nextKey = `${logStartDate}|${logEndDate}|${logOnlyWithNote}`;
    if (nextKey !== logFilterKey) {
        logFilterKey = nextKey;
        logPage = 1;
    }
}

$: if (logPage > totalLogPages) logPage = totalLogPages;
$: if (logPage < 1) logPage = 1;
</script>

<div class="habit-stats-root">
    <div class="stats-nav">
        <button class:active={activeTab === "overview"} on:click={() => activeTab = "overview"}>{i18n('overview')}</button>
        <button class:active={activeTab === "logs"} on:click={() => activeTab = "logs"}>{i18n('habitLogTitle')}</button>
        <button class:active={activeTab === "week"} on:click={() => activeTab = "week"}>{i18n('habitWeeklyCheckInView')}</button>
        <button class:active={activeTab === "month"} on:click={() => activeTab = "month"}>{i18n('habitMonthlyCheckInView')}</button>
        <button class:active={activeTab === "year"} on:click={() => activeTab = "year"}>{i18n('habitTimeYearView')}</button>
    </div>

    {#if loading}
        <div class="state-block">{i18n('loading')}</div>
    {:else if errorMessage}
        <div class="state-block error">{errorMessage}</div>
    {:else if habits.length === 0}
        <div class="state-block">{i18n('noHabitStatsData')}</div>
    {:else if activeTab === "overview"}
        <div class="overview-sub-nav">
            <button class:active={overviewSubTab === "active"} on:click={() => overviewSubTab = "active"}>
                {i18n("habitStatusActive") || "进行中"}
            </button>
            <button class:active={overviewSubTab === "ended"} on:click={() => overviewSubTab = "ended"}>
                {i18n("habitStatusEnded") || "已结束"}
            </button>
            <button class:active={overviewSubTab === "abandoned"} on:click={() => overviewSubTab = "abandoned"}>
                {i18n("habitStatusAbandoned") || "已放弃"}
            </button>
        </div>
        <div class="overview-list" bind:this={overviewListEl}>
            {#each groupedSections.map(section => ({
                ...section,
                habits: section.habits.filter(h => {
                    if (overviewSubTab === "active") return !isHabitEnded(h) && !isHabitAbandoned(h);
                    if (overviewSubTab === "ended") return isHabitEnded(h);
                    if (overviewSubTab === "abandoned") return isHabitAbandoned(h);
                    return true;
                })
            })).filter(section => section.habits.length > 0) as section}
                <div class="hs-overview-group-block">
                    <div class="hs-overview-group-header">
                        <span class="group-name">{section.groupName} ({section.habits.length})</span>
                    </div>

                    <div class="hs-overview-group-content">
                        {#each section.habits as habit}
                            {@const stats = getOverviewStats(habit, pomodoroStatsRevision)}
                            {@const reminderTimes = getHabitReminderTimes(habit)}
                            <div class="overview-card">
                                <div class="overview-main">
                                    <div class="habit-title-row">
                                        <div class="habit-title">{habit.icon || "🌱"} {habit.title}</div>
                                        <button class="view-btn" on:click={() => openHabitStats(habit)}>{i18n('viewStatsMenuItem')}</button>
                                        <button class="edit-btn" on:click={() => openHabitEdit(habit)}>{i18n('editHabitMenuItem')}</button>
                                    </div>
                                    <div class="habit-meta-row">
                                        <span class="habit-meta-item">
                                            <span class="habit-meta-icon">{@html renderTaskMetadataIcon('repeat')}</span>
                                            <span>{getFrequencyText(habit.frequency)}</span>
                                        </span>
                                        <span class="habit-meta-item">
                                            <span class="habit-meta-icon">{@html renderTaskMetadataIcon('calendar')}</span>
                                            <span>{getHabitDateRangeText(habit)}</span>
                                        </span>
                                        {#if reminderTimes.length > 0}
                                            <span class="habit-meta-item">
                                                <span class="habit-meta-icon">{@html renderTaskMetadataIcon('alarm')}</span>
                                                <span>{reminderTimes.map(t => formatHabitReminderTimeDisplay(t, i18n("habitReminderNextDayPrefix") || "次日")).join(', ')}</span>
                                            </span>
                                        {/if}
                                    </div>
                                    <div class="stat-grid">
                                        <div class="stat-item">
                                            <div class="stat-value">{stats.totalCheckIns}</div>
                                            <div class="stat-label">{i18n('statsTotalCheckIns')}</div>
                                        </div>
                                        <div class="stat-item">
                                            <div class="stat-value">{stats.checkInDays}</div>
                                            <div class="stat-label">{i18n('statsCheckInDays')}</div>
                                        </div>
                                        <div class="stat-item">
                                            <div class="stat-value">{stats.streak}</div>
                                            <div class="stat-label">{i18n('statsStreak')}</div>
                                        </div>
                                    </div>
                                    {#if stats.totalPomodoro > 0 || stats.totalPomodoroMinutes > 0}
                                        <div class="pomodoro-row">
                                            <div class="pomodoro-item">
                                                <span class="pomodoro-label">{@html renderTaskMetadataText(i18n('habitTodayPomodoroLabel'))}</span>
                                                <span class="pomodoro-value">{stats.todayPomodoro}（{formatMinutes(stats.todayPomodoroMinutes)}）</span>
                                            </div>
                                            <div class="pomodoro-item">
                                                <span class="pomodoro-label">{@html renderTaskMetadataText(i18n('habitTotalPomodoroLabel'))}</span>
                                                <span class="pomodoro-value">{stats.totalPomodoro}（{formatMinutes(stats.totalPomodoroMinutes)}）</span>
                                            </div>
                                        </div>
                                    {/if}
                                </div>
                            </div>
                        {/each}
                    </div>
                </div>
            {/each}
        </div>
    {:else if activeTab === "week"}
        <div class="week-panel">
            <div class="panel-toolbar">
                <button class="nav-btn" on:click={prevWeek}><svg aria-hidden="true"><use xlink:href="#iconTNChevronLeft"></use></svg></button>
                <div class="date-range">{weekRangeText}</div>
                <div class="toolbar-right">
                    <button class="today-btn" on:click={resetWeek}>{i18n('thisWeek')}</button>
                    <button class="nav-btn" on:click={nextWeek}><svg aria-hidden="true"><use xlink:href="#iconTNChevronRight"></use></svg></button>
                </div>
            </div>

            <div class="week-list" bind:this={weekListEl}>
                {#if weekVisibleSections.length === 0}
                    <div class="state-block">{i18n('noHabitsToCheckInThisWeek')}</div>
                {:else}
                    {#each weekVisibleSections as section}
                        <div class="group-mini-header">{section.groupName} ({section.habits.length})</div>
                        {#each section.habits as habit}
                            <div class="week-row">
                                <div class="week-habit-name ariaLabel" aria-label={habit.title}>{habit.icon || "🌱"} {habit.title}</div>
                                <div class="week-cells">
                                    {#each currentWeekDates as day}
                                    {@const dateStr = getDateKey(day)}
                                    {@const isToday = dateStr === getTodayDateKey()}
                                    {@const dayState = getDayVisualState(habit, dateStr, pomodoroStatsRevision)}
                                    <div
                                        class="week-cell {dayState.done ? 'done' : ''} {dayState.isPartial ? 'partial' : ''} {!dayState.required ? 'not-required' : ''} {isToday && dayState.required ? 'today' : ''} ariaLabel"
                                        style={`--habit-color: ${getHabitColor(habit)}; --habit-solid-color: ${getHabitSolidColor(habit)}; --habit-progress: ${dayState.percentage};`}
                                        aria-label={getDayCellAriaLabel(habit, day, dateStr, dayState)}
                                        on:click={() => openHabitDayEditor(habit, dateStr)}
                                    >
                                            {#if dayState.displayEmojis.length > 0}
                                                <div class="week-cell-emojis {getEmojiCountClass(dayState.displayEmojis.length)} {dayState.displayEmojis.length >= 6 ? 'wrap-bottom' : ''}">
                                                    {#each dayState.displayEmojis as emoji}
                                                        <span class="week-cell-emoji-item">{emoji}</span>
                                                    {/each}
                                                </div>
                                            {:else if dayState.fallbackSymbol}
                                                <span class="week-cell-status" class:missed={dayState.fallbackSymbol === '×'}>{dayState.fallbackSymbol}</span>
                                            {/if}
                                        </div>
                                    {/each}
                                </div>
                            </div>
                        {/each}
                    {/each}
                {/if}
            </div>
        </div>
    {:else if activeTab === "month"}
        <div class="month-panel" bind:this={monthPanelEl}>
            <div class="panel-toolbar">
                <button class="nav-btn" on:click={prevMonth}><svg aria-hidden="true"><use xlink:href="#iconTNChevronLeft"></use></svg></button>
                <div class="date-range">{monthTitle}</div>
                <div class="toolbar-right">
                    <button class="today-btn" on:click={resetMonth}>{i18n('thisMonth')}</button>
                    <button class="nav-btn" on:click={nextMonth}><svg aria-hidden="true"><use xlink:href="#iconTNChevronRight"></use></svg></button>
                </div>
            </div>

            {#if monthVisibleSections.length === 0}
                <div class="state-block">{i18n('noHabitsToCheckInThisMonth')}</div>
            {:else}
                {#each monthVisibleSections as section}
                    <div class="group-mini-header">{section.groupName} ({section.habits.length})</div>
                    <div class="month-card-grid">
                        {#each section.habits as habit}
                            <div class="month-card">
                                <div class="month-card-title">{habit.icon || "🌱"} {habit.title}</div>
                                <div class="month-weekdays">
                                    {#each weekdayOrder as weekday}
                                        <span>{WEEKDAY_NAMES[weekday]}</span>
                                    {/each}
                                </div>
                                <div class="month-days">
                                    {#each monthCells as day}
                                        {#if !day}
                                            <div class="month-day empty"></div>
                                        {:else}
                                            {@const dateStr = getDateKey(day)}
                                            {@const isToday = dateStr === getTodayDateKey()}
                                            {@const dayState = getDayVisualState(habit, dateStr, pomodoroStatsRevision)}
                                            <div
                                                class="month-day {dayState.done ? 'done' : ''} {dayState.isPartial ? 'partial' : ''} {!dayState.required ? 'not-required' : ''} {isToday && dayState.required ? 'today' : ''} ariaLabel"
                                                style={`--habit-color: ${getHabitColor(habit)}; --habit-solid-color: ${getHabitSolidColor(habit)}; --habit-progress: ${dayState.percentage};`}
                                                aria-label={getDayCellAriaLabel(habit, day, dateStr, dayState)}
                                                on:click={() => openHabitDayEditor(habit, dateStr)}
                                            >
                                                <div class="month-day-content">
                                                    <div class="month-day-date">{day.getDate()}</div>
                                                    {#if dayState.displayEmojis.length > 0}
                                                        <div class="month-day-emojis {getEmojiCountClass(dayState.displayEmojis.length)} {dayState.displayEmojis.length >= 6 ? 'wrap-bottom' : ''}">
                                                            {#each dayState.displayEmojis as emoji}
                                                                <span>{emoji}</span>
                                                            {/each}
                                                        </div>
                                                    {:else if dayState.fallbackSymbol}
                                                        <div class="month-day-status" class:missed={dayState.fallbackSymbol === '×'}>{dayState.fallbackSymbol}</div>
                                                    {/if}
                                                </div>
                                            </div>
                                        {/if}
                                    {/each}
                                </div>
                            </div>
                        {/each}
                    </div>
                {/each}
            {/if}
        </div>
    {:else if activeTab === "year"}
        <div class="year-panel">
            <div class="panel-toolbar">
                <button class="nav-btn" on:click={prevYear}><svg aria-hidden="true"><use xlink:href="#iconTNChevronLeft"></use></svg></button>
                <div class="date-range">{yearTitle}</div>
                <div class="toolbar-right">
                    <button class="today-btn" on:click={resetYear}>{i18n('icsDateFilterThisYear')}</button>
                    <button class="nav-btn" on:click={nextYear}><svg aria-hidden="true"><use xlink:href="#iconTNChevronRight"></use></svg></button>
                </div>
            </div>

            <div class="year-list" bind:this={yearListEl}>
                {#if yearVisibleSections.length === 0}
                    <div class="state-block">{i18n('noHabitsToCheckInThisYear')}</div>
                {:else}
                    {#each yearVisibleSections as section}
                        <div class="group-mini-header">{section.groupName} ({section.habits.length})</div>
                        {#each section.habits as habit}
                            {@const yStats = getYearHabitStats(habit, currentYear)}
                            <div class="year-card" style={`--habit-color: ${getHabitColor(habit)};`}>
                                <div class="year-card-header">
                                    <div class="year-card-title">{habit.icon || "🌱"} {habit.title}</div>
                                    <div class="year-card-meta">
                                        <span>{yStats.completionRate.toFixed(0)}%</span>
                                        <span>{i18n('habitCheckInDayCount', { count: String(yStats.yearCheckInDays) })}</span>
                                    </div>
                                </div>

                                <div class="year-grid">
                                    {#each yearMonthRows as monthRow}
                                        <div class="year-month-row">
                                            <div class="year-month-label">{new Date(currentYear, monthRow.month, 1).toLocaleDateString(getLocaleTag(), { month: 'short' })}</div>
                                            <div class="year-month-cells">
                                                {#each monthRow.cells as day}
                                                    {#if !day}
                                                        <div class="year-day empty"></div>
                                                    {:else}
                                                        {@const dateStr = getDateKey(day)}
                                                        {@const isToday = dateStr === getTodayDateKey()}
                                                        {@const required = shouldCheckInOnDate(habit, dateStr)}
                                                        {@const done = isCheckInComplete(habit, dateStr)}
                                                        {@const dayEmojis = getCheckInEmojis(habit, dateStr)}
                                                        {@const dayCheckInDetails = getCheckInDetails(habit, dateStr)}
                                                        <div
                                                            class="year-day {done ? 'done' : ''} {!required ? 'not-required' : ''} {isToday && required ? 'today' : ''} ariaLabel"
                                                            aria-label={`${formatFullDateLabel(day)}\n${dayCheckInDetails.length > 0 ? dayCheckInDetails.join('\n') : i18n(done ? 'habitCheckedInState' : 'habitNotCheckedInState')}`}
                                                            on:click={() => openHabitDayEditor(habit, dateStr)}
                                                        >
                                                            {#if dayEmojis.length > 0}
                                                                <div class="year-day-emojis {getEmojiCountClass(dayEmojis.length)} {dayEmojis.length >= 4 ? 'dense' : ''} {dayEmojis.length >= 7 ? 'tiny' : ''}">
                                                                    {#each dayEmojis as emoji}
                                                                        <span>{emoji}</span>
                                                                    {/each}
                                                                </div>
                                                            {/if}
                                                        </div>
                                                    {/if}
                                                {/each}
                                            </div>
                                        </div>
                                    {/each}
                                </div>
                            </div>
                        {/each}
                    {/each}
                {/if}
            </div>
        </div>
    {:else}
        <div class="logs-panel">
            <div class="logs-toolbar">
                <div class="log-filter-item">
                    <span>{i18n('startDate')}</span>
                    <input type="date" bind:value={logStartDate} />
                </div>
                <div class="log-filter-item">
                    <span>{i18n('endDate')}</span>
                    <input type="date" bind:value={logEndDate} />
                </div>
                <label class="log-note-filter">
                    <input type="checkbox" bind:checked={logOnlyWithNote} />
                    {i18n('onlyWithNotes')}
                </label>
                <button class="b3-button b3-button--outline" on:click={resetLogFilters}>{i18n('resetFilters')}</button>
            </div>

            <div class="logs-summary">
                {i18n('habitLogTotal', { count: String(filteredCheckInLogs.length), pageSize: String(LOG_PAGE_SIZE) })}
            </div>

            <div class="logs-list" bind:this={logsListEl}>
                {#if pagedCheckInLogs.length === 0}
                    <div class="state-block">{i18n('noCheckInLogsMatching')}</div>
                {:else}
                    {#each pagedCheckInLogs as log}
                        <div class="log-card">
                            <div class="log-main">
                                <div class="log-title-row">
                                    <div class="log-title">{log.habitIcon} {log.habitTitle}</div>
                                    <span class="log-group-tag">{log.groupName}</span>
                                </div>
                                <div class="log-meta">
                                    <span>{log.dateStr}{log.timeText ? ` ${log.timeText}` : ""}</span>
                                </div>
                                <div class="log-content">
                                    <span class="log-emoji">{log.emoji}</span>
                                    <span class:log-note-empty={!log.hasNote}>
                                        {log.hasNote ? log.note : i18n('noNoteText')}
                                    </span>
                                </div>
                            </div>
                            <div class="log-actions">
                                <button class="view-btn" on:click={() => openHabitDayEditor(log.habit, log.dateStr)}>{i18n('viewThisDay')}</button>
                            </div>
                        </div>
                    {/each}
                {/if}
            </div>

            <div class="logs-pagination">
                <button class="nav-btn" on:click={prevLogPage} disabled={logPage <= 1}><svg aria-hidden="true"><use xlink:href="#iconTNChevronLeft"></use></svg></button>
                <div class="log-page-info">{i18n('pageOfPages', { page: String(logPage), pages: String(totalLogPages) })}</div>
                <button class="nav-btn" on:click={() => nextLogPage(totalLogPages)} disabled={logPage >= totalLogPages}><svg aria-hidden="true"><use xlink:href="#iconTNChevronRight"></use></svg></button>
            </div>
        </div>
    {/if}
</div>

<style>
    .habit-stats-root {
        height: 100%;
        display: flex;
        flex-direction: column;
        gap: 14px;
    }

    .stats-nav {
        display: flex;
        flex: 0 0 auto;
        align-items: center;
        gap: 8px;
        border-bottom: 1px solid var(--b3-border-color);
        padding-bottom: 10px;
        flex-wrap: nowrap;
        overflow-x: auto;
        overflow-y: hidden;
        scrollbar-width: thin;
        -webkit-overflow-scrolling: touch;
    }

    .stats-nav::-webkit-scrollbar {
        height: 6px;
    }

    .stats-nav::-webkit-scrollbar-track {
        background: var(--b3-theme-surface-lighter);
        border-radius: 3px;
    }

    .stats-nav::-webkit-scrollbar-thumb {
        background: var(--b3-theme-primary-lighter);
        border-radius: 3px;
    }

    .stats-nav button {
        flex: 0 0 auto;
        border: 1px solid var(--b3-border-color);
        background: var(--b3-theme-surface);
        color: var(--b3-theme-on-surface);
        border-radius: 8px;
        padding: 6px 12px;
        cursor: pointer;
    }

    .stats-nav button.active {
        border-color: var(--b3-theme-primary);
        color: #fff;
        background: var(--b3-theme-primary);
    }

    .overview-sub-nav {
        display: flex;
        gap: 8px;
        margin-bottom: 10px;
        padding: 0 2px;
    }

    .overview-sub-nav button {
        border: 1px solid var(--b3-border-color);
        background: var(--b3-theme-surface);
        color: var(--b3-theme-on-surface);
        border-radius: 6px;
        padding: 4px 12px;
        cursor: pointer;
        font-size: 13px;
    }

    .overview-sub-nav button.active {
        border-color: var(--b3-theme-primary);
        color: var(--b3-theme-primary);
        background: color-mix(in srgb, var(--b3-theme-primary) 10%, transparent);
        font-weight: 600;
    }

    .state-block {
        padding: 26px 12px;
        text-align: center;
        color: var(--b3-theme-on-surface-light);
    }

    .state-block.error {
        color: var(--b3-theme-error);
    }

    .overview-list {
        display: flex;
        flex-direction: column;
        gap: 6px;
        overflow: auto;
        padding-right: 4px;
    }

    .hs-overview-group-block {
        border: 0;
        border-radius: 0;
        background: transparent;
        overflow: visible;
        margin-bottom: 6px;
    }

    .hs-overview-group-header {
        width: 100%;
        border: 0 !important;
        background: transparent;
        color: var(--b3-theme-on-surface);
        text-align: left;
        padding: 2px 2px 4px;
        display: flex;
        align-items: center;
        gap: 8px;
        font-weight: 600;
        appearance: none;
        box-shadow: none;
    }

    .hs-overview-group-content {
        padding: 0;
        display: flex;
        flex-direction: column;
        gap: 6px;
        overflow: visible;
        max-height: none;
    }

    .group-mini-header {
        font-weight: 700;
        font-size: 13px;
        color: var(--b3-theme-on-surface-light);
        margin: 8px 2px 6px;
    }

    .overview-card {
        border: 0;
        background: color-mix(in srgb, var(--b3-theme-surface) 86%, transparent 14%);
        border-radius: 12px;
        padding: 10px 12px;
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 10px;
        min-height: 92px;
        overflow: visible;
        box-shadow: none;
    }

    .overview-main {
        flex: 1;
        min-width: 0;
    }

    .habit-title {
        font-size: 16px;
        font-weight: 600;
        word-break: break-word;
        white-space: normal;
        flex: 0 1 auto;
    }

    .habit-title-row {
        display: flex;
        align-items: center;
        justify-content: flex-start;
        gap: 8px;
        margin-bottom: 4px;
        width: fit-content;
        max-width: 100%;
    }

    .habit-meta-row {
        display: flex;
        flex-wrap: wrap;
        gap: 8px 12px;
        margin-bottom: 8px;
        font-size: 12px;
        color: var(--b3-theme-on-surface-light);
    }

    .habit-meta-item {
        display: inline-flex;
        align-items: center;
        gap: 4px;
    }

    .habit-meta-icon {
        font-size: 11px;
    }

    .stat-grid {
        display: grid;
        grid-template-columns: repeat(3, minmax(90px, 1fr));
        gap: 6px;
    }

    .stat-item {
        border-radius: 8px;
        background: var(--b3-theme-background);
        padding: 6px 8px;
        text-align: center;
    }

    .stat-value {
        font-size: 18px;
        font-weight: 700;
        color: var(--b3-theme-primary);
    }

    .stat-label {
        font-size: 12px;
        margin-top: 4px;
        color: var(--b3-theme-on-surface-light);
    }

    .pomodoro-row {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        margin-top: 8px;
    }

    .pomodoro-item {
        display: flex;
        align-items: center;
        gap: 6px;
        font-size: 12px;
        color: var(--b3-theme-on-surface-light);
        background: var(--b3-theme-background);
        border-radius: 999px;
        padding: 4px 8px;
    }

    .pomodoro-value {
        color: var(--b3-theme-primary);
        font-weight: 600;
    }

    .view-btn {
        border: 1px solid var(--b3-theme-primary);
        color: var(--b3-theme-primary);
        background: transparent;
        border-radius: 8px;
        padding: 6px 10px;
        cursor: pointer;
        white-space: nowrap;
    }

    .edit-btn {
        border: 1px solid var(--b3-border-color);
        color: var(--b3-theme-on-surface);
        background: var(--b3-theme-surface);
        border-radius: 8px;
        padding: 6px 10px;
        cursor: pointer;
        white-space: nowrap;
        font-size: 13px;
    }

    .edit-btn:hover {
        border-color: var(--b3-theme-primary);
        color: var(--b3-theme-primary);
    }

    .panel-toolbar {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 12px;
        margin-bottom: 10px;
    }

    .nav-btn {
        border: 1px solid var(--b3-border-color);
        background: var(--b3-theme-surface);
        color: var(--b3-theme-on-surface);
        border-radius: 8px;
        width: 34px;
        height: 30px;
        padding: 0;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
    }

    .nav-btn svg {
        width: 16px;
        height: 16px;
        display: block;
    }

    .date-range {
        min-width: 180px;
        text-align: center;
        font-weight: 600;
    }

    .toolbar-right {
        display: flex;
        align-items: center;
        gap: 8px;
    }

    .today-btn {
        border: 1px solid var(--b3-border-color);
        background: var(--b3-theme-surface);
        color: var(--b3-theme-on-surface);
        border-radius: 8px;
        height: 30px;
        padding: 0 10px;
        cursor: pointer;
    }

    .week-panel {
        display: flex;
        flex-direction: column;
        overflow: hidden;
    }

    .week-list {
        overflow: auto;
        display: flex;
        flex-direction: column;
        gap: 10px;
        padding-right: 4px;
    }

    .week-row {
        border: 1px solid var(--b3-border-color);
        border-radius: 12px;
        padding: 10px 12px;
        display: grid;
        grid-template-columns: minmax(140px, 1fr) auto;
        align-items: center;
        gap: 12px;
    }

    .week-habit-name {
        font-size: 15px;
        font-weight: 600;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    .week-cells {
        display: grid;
        grid-template-columns: repeat(7, 28px);
        gap: 6px;
    }

    .week-cell {
        width: 28px;
        height: 28px;
        border-radius: 9px;
        background: var(--b3-theme-surface-lighter);
        border: 1px solid transparent;
        display: flex;
        align-items: center;
        justify-content: center;
        overflow: hidden;
        padding: 1px;
        box-sizing: border-box;
        contain: layout style;
    }

    .week-cell.done {
        background: color-mix(in srgb, var(--habit-color) 70%, white 30%);
    }
    .week-cell.partial {
        border: 2px solid transparent;
        background:
            linear-gradient(
                color-mix(in srgb, var(--habit-solid-color) 12%, var(--b3-theme-surface-lighter)),
                color-mix(in srgb, var(--habit-solid-color) 12%, var(--b3-theme-surface-lighter))
            ) padding-box,
            conic-gradient(
                from 0deg,
                var(--habit-solid-color) calc(var(--habit-progress, 0) * 1%),
                var(--b3-border-color) 0
            ) border-box;
    }
    .week-cell.today:not(.partial) {
        border-color: var(--b3-theme-primary) !important;
    }
    .week-cell.today {
        box-shadow: 0 0 0 1px color-mix(in srgb, var(--b3-theme-primary) 45%, transparent 55%);
    }

    .week-cell.not-required {
        opacity: 0.45;
    }

    .week-cell.not-required.partial {
        opacity: 0.78;
    }

    .week-cell.not-required.done {
        opacity: 0.65;
    }

    .week-cell-status {
        font-size: 13px;
        line-height: 1;
        color: var(--b3-theme-on-surface-light);
        user-select: none;
    }

    .week-cell-status.missed {
        font-size: 14px;
    }

    .week-cell-emojis {
        width: 100%;
        height: 100%;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: center;
        align-content: center;
        gap: 0 1px;
        line-height: 1;
        text-align: center;
        font-size: clamp(8px, 40%, 12px);
    }

    .week-cell-emojis.emoji-count-1 {
        font-size: clamp(12px, 60%, 18px);
    }
    .week-cell-emojis.emoji-count-2-4 {
        font-size: clamp(10px, 50%, 14px);
    }
    .week-cell-emojis.emoji-count-5-8 {
        font-size: clamp(8px, 40%, 11px);
    }
    .week-cell-emojis.emoji-count-9-12 {
        font-size: clamp(6px, 30%, 9px);
    }
    .week-cell-emojis.emoji-count-12plus {
        font-size: clamp(5px, 25%, 7px);
    }

    .week-cell-emojis.wrap-bottom {
        justify-content: center;
        padding-bottom: 1px;
        font-size: clamp(6px, 30%, 9px);
    }

    .week-cell-emoji-item {
        font-size: inherit;
        line-height: 1;
        transform: none;
    }

    .month-panel {
        display: flex;
        flex-direction: column;
        overflow: auto;
        padding-right: 4px;
    }

    .month-card-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
        gap: 12px;
        margin-bottom: 8px;
    }

    .month-card {
        border: 1px solid var(--b3-border-color);
        background: var(--b3-theme-surface);
        border-radius: 14px;
        padding: 12px;
        container-type: inline-size;
        min-width: 280px;
    }

    .month-card-title {
        font-size: 15px;
        font-weight: 600;
        margin-bottom: 8px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    .month-weekdays {
        display: grid;
        grid-template-columns: repeat(7, 1fr);
        gap: 4px;
        margin-bottom: 6px;
        color: var(--b3-theme-on-surface-light);
        font-size: 12px;
        text-align: center;
    }

    .month-days {
        display: grid;
        grid-template-columns: repeat(7, 1fr);
        gap: 4px;
    }

    .month-day {
        aspect-ratio: 1;
        border-radius: 8px;
        display: flex;
        align-items: center;
        justify-content: center;
        background: var(--b3-theme-background);
        color: var(--b3-theme-on-surface);
        border: 1px solid transparent;
        padding: 2px;
        box-sizing: border-box;
        min-height: 32px;
        contain: layout style;
    }

    .month-day.done {
        background: color-mix(in srgb, var(--habit-color) 65%, white 35%);
        font-weight: 600;
    }
    .month-day.partial {
        border: 2px solid transparent;
        background:
            linear-gradient(
                color-mix(in srgb, var(--habit-solid-color) 10%, var(--b3-theme-background)),
                color-mix(in srgb, var(--habit-solid-color) 10%, var(--b3-theme-background))
            ) padding-box,
            conic-gradient(
                from 0deg,
                var(--habit-solid-color) calc(var(--habit-progress, 0) * 1%),
                var(--b3-border-color) 0
            ) border-box;
    }
    .month-day.today:not(.partial) {
        border-color: var(--b3-theme-primary) !important;
    }
    .month-day.today {
        box-shadow: 0 0 0 1px color-mix(in srgb, var(--b3-theme-primary) 45%, transparent 55%);
    }
    .month-day.today .month-day-date {
        color: var(--b3-theme-primary);
        font-weight: 700;
    }

    .month-day.not-required {
        opacity: 0.45;
    }

    .month-day.not-required.partial {
        opacity: 0.78;
    }

    .month-day.not-required.done {
        opacity: 0.65;
    }

    .month-day-status {
        display: flex;
        align-items: center;
        justify-content: center;
        flex: 1;
        width: 100%;
        font-size: clamp(11px, 3.2cqw, 16px);
        line-height: 1;
        color: var(--b3-theme-on-surface-light);
        user-select: none;
    }

    .month-day-status.missed {
        font-size: clamp(12px, 3.6cqw, 18px);
    }

    .month-day.empty {
        background: transparent;
    }

    .month-day-content {
        width: 100%;
        height: 100%;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: flex-start;
        gap: 1px;
        overflow: hidden;
    }

    .month-day-date {
        font-size: 10px;
        line-height: 1;
        color: var(--b3-theme-on-surface-light);
        margin-top: 1px;
        flex-shrink: 0;
        z-index: 1;
        background: inherit;
        border-radius: 2px;
        padding: 0 2px;
    }

    .month-day-emojis {
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        align-content: center;
        gap: 0 1px;
        line-height: 1;
        flex: 1;
        width: 100%;
        min-height: 0;
        overflow: hidden;
    }

    .month-day-emojis.wrap-bottom {
        align-content: flex-end;
        justify-content: center;
        padding-bottom: 1px;
        mask-image: none;
        -webkit-mask-image: none;
    }



    /* 月视图 emoji 字体大小 - 基于 month-card 容器查询 */
    .month-card .month-day-emojis {
        font-size: clamp(6px, 4cqw, 12px);
    }
    .month-card .month-day-emojis.emoji-count-1 {
        font-size: clamp(10px, 4cqw, 18px);
    }
    .month-card .month-day-emojis.emoji-count-2-4 {
        font-size: clamp(8px, 2.5cqw, 14px);
    }
    .month-card .month-day-emojis.emoji-count-5-8 {
        font-size: clamp(6px, 2cqw, 11px);
    }
    .month-card .month-day-emojis.emoji-count-9-12 {
        font-size: clamp(5px, 2cqw, 9px);
    }
    .month-card .month-day-emojis.emoji-count-12plus {
        font-size: clamp(4px, 1.5cqw, 7px);
    }


    .year-panel {
        display: flex;
        flex-direction: column;
        overflow: hidden;
    }

    .year-list {
        overflow: auto;
        display: flex;
        flex-direction: column;
        gap: 10px;
        padding-right: 4px;
    }

    .year-card {
        border-radius: 16px;
        background: var(--b3-theme-surface);
        border: 1px solid var(--b3-border-color);
        padding: 12px;
    }

    .year-card-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-bottom: 10px;
    }

    .year-card-title {
        font-size: 15px;
        font-weight: 700;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    .year-card-meta {
        display: flex;
        align-items: center;
        gap: 10px;
        font-size: 12px;
        color: color-mix(in srgb, var(--habit-color) 70%, var(--b3-theme-on-surface-light) 30%);
        font-weight: 600;
        white-space: nowrap;
    }

    .year-grid {
        display: flex;
        flex-direction: column;
        gap: 4px;
    }

    .year-month-row {
        display: grid;
        grid-template-columns: 34px 1fr;
        align-items: center;
        gap: 4px;
    }

    .year-month-label {
        font-size: 11px;
        color: var(--b3-theme-on-surface-light);
        text-align: right;
    }

    .year-month-cells {
        display: grid;
        grid-template-columns: repeat(31, minmax(0, 1fr));
        gap: 2px;
        container-type: inline-size;
    }

    .year-day {
        width: 100%;
        aspect-ratio: 1;
        border-radius: 3px;
        background: color-mix(in srgb, var(--b3-theme-surface-lighter) 85%, white 15%);
        display: flex;
        align-items: center;
        justify-content: center;
        overflow: hidden;
        padding: 1px;
        box-sizing: border-box;
        min-height: 16px;
        contain: layout style;
    }

    .year-day.done {
        background: color-mix(in srgb, var(--habit-color) 78%, white 22%);
    }
    .year-day.today {
        border: 1px solid var(--b3-theme-primary);
        box-shadow: 0 0 0 1px color-mix(in srgb, var(--b3-theme-primary) 35%, transparent 65%);
    }

    .year-day.not-required {
        opacity: 0.34;
    }

    .year-day.not-required.done {
        opacity: 0.6;
    }

    .year-day.empty {
        background: transparent;
    }

    .year-day-emojis {
        width: 100%;
        height: 100%;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: center;
        align-content: center;
        gap: 0 1px;
        font-size: clamp(4px, 2.5cqw, 10px);
        line-height: 1;
    }

    .year-day-emojis.emoji-count-1 {
        font-size: clamp(6px, 4cqw, 12px);
    }
    .year-day-emojis.emoji-count-2-4 {
        font-size: clamp(5px, 3cqw, 9px);
    }
    .year-day-emojis.emoji-count-5-8 {
        font-size: clamp(4px, 2.5cqw, 8px);
    }
    .year-day-emojis.emoji-count-9-12 {
        font-size: clamp(3px, 2cqw, 6px);
    }
    .year-day-emojis.emoji-count-12plus {
        font-size: clamp(2px, 1.5cqw, 5px);
    }

    .year-day-emojis span {
        font-size: inherit;
        line-height: 1;
        transform: none;
    }

    .year-day-emojis.dense {
        font-size: clamp(3px, 2cqw, 8px);
    }

    .year-day-emojis.tiny {
        font-size: clamp(2px, 1.5cqw, 6px);
    }

    .logs-panel {
        display: flex;
        flex-direction: column;
        min-height: 0;
        gap: 10px;
    }

    .logs-toolbar {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 10px 12px;
    }

    .log-filter-item {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 13px;
        color: var(--b3-theme-on-surface-light);
    }

    .log-filter-item input[type="date"] {
        border: 1px solid var(--b3-theme-surface-lighter);
        border-radius: 8px;
        padding: 4px 8px;
        min-height: 30px;
        background: var(--b3-theme-surface);
        color: var(--b3-theme-on-surface);
    }

    .log-note-filter {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 13px;
        color: var(--b3-theme-on-surface);
    }

    .logs-summary {
        font-size: 12px;
        color: var(--b3-theme-on-surface-light);
        padding: 0 2px;
    }

    .logs-list {
        overflow: auto;
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding-right: 4px;
    }

    .log-card {
        border: 1px solid var(--b3-border-color);
        background: var(--b3-theme-surface);
        border-radius: 12px;
        padding: 10px 12px;
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 10px;
    }

    .log-main {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 4px;
    }

    .log-title-row {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
    }

    .log-title {
        font-size: 14px;
        font-weight: 600;
        color: var(--b3-theme-on-surface);
    }

    .log-group-tag {
        font-size: 12px;
        color: var(--b3-theme-on-surface-light);
        background: var(--b3-theme-background);
        border-radius: 999px;
        padding: 2px 8px;
    }

    .log-meta {
        font-size: 12px;
        color: var(--b3-theme-on-surface-light);
    }

    .log-content {
        display: flex;
        align-items: flex-start;
        gap: 8px;
        font-size: 13px;
        color: var(--b3-theme-on-surface);
        word-break: break-word;
    }

    .log-emoji {
        font-size: 16px;
        line-height: 1;
    }

    .log-note-empty {
        color: var(--b3-theme-on-surface-light);
    }

    .log-actions {
        flex-shrink: 0;
    }

    .logs-pagination {
        display: flex;
        justify-content: center;
        align-items: center;
        gap: 10px;
        margin-top: 2px;
    }

    .log-page-info {
        min-width: 120px;
        text-align: center;
        font-size: 13px;
        color: var(--b3-theme-on-surface);
    }
</style>
