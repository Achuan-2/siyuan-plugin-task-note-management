import { dismissTaskUndo } from './utils/taskActionUndo';
import {
    Plugin,
    Constants,
    getActiveEditor,
    showMessage,
    confirm,
    Dialog,
    openTab,
    getFrontend,
    getBackend,
    fetchSyncPost,
    type IMenu,
} from "siyuan";
import { VipManager } from "./components/vip/vip";
import "./index.scss";

import { QuickReminderDialog } from "./components/dialog/QuickReminderDialog";
import { ReminderPanel } from "./components/panel/ReminderPanel";
import { MobileTaskShortcut } from "./components/render/MobileTaskShortcut";
import { registerCustomIcons } from "./components/render/registerIcons";
import { HabitPanel } from "./components/panel/HabitPanel";
import { BatchReminderDialog, ListItemNode } from "./components/dialog/BatchReminderDialog";
import { CalendarView } from "./components/panel/CalendarView";
import { EisenhowerMatrixView } from "./components/panel/EisenhowerMatrixView";
import { CategoryManager } from "./components/dataManager/categoryManager";
import { ProjectManager } from "./components/dataManager/projectManager";
import { readDir } from "./api";
import { getLocalTimeString, getLocalDateString, getLocalDateTimeString, compareDateStrings, getLogicalDateString, setDayStartTime, setSingleDateDefaultRole } from "./utils/dateUtils";
import { i18n, setPluginInstance } from "./pluginInstance";
import { SettingUtils } from "./libs/setting-utils";
import { PomodoroRecordManager } from "./components/dataManager/pomodoroRecord";
import { HabitGroupManager } from "./components/dataManager/habitGroupManager";
import { DocumentReminderDialog } from "./components/dialog/DocumentReminderDialog";
import { ProjectDialog } from "./components/dialog/ProjectDialog";
import { ProjectPanel } from "./components/panel/ProjectPanel";
import { ProjectKanbanView } from "./components/panel/ProjectKanbanView";
import { PomodoroManager } from "./components/dataManager/pomodoroManager";
import type { PomodoroTimer } from "./components/panel/PomodoroTimer";
import SettingPanelComponent from "./SettingPanel.svelte";
import { exportIcsFile } from "./utils/icsExport";
import { getIcsReminderVisibility, type IcsReminderVisibility } from "./utils/icsReminderVisibility";
import { getFile, cancelNotification, pushErrMsg, pushMsg, isInMobileApp } from "./api";
import { resolveAudioPath, playTaskCompleteSound as playTaskCompleteSoundUtil, playNotificationSound as playNotificationSoundUtil, getNotificationSound as getNotificationSoundUtil } from "./utils/audioUtils";
import { showVipDialog } from "./components/vip/VipDialog";
import { performDataMigration } from "./components/dataManager/dataMigration";
import { initIcsSync, initIcsSubscriptionSync, handleIcsSyncSettingsChange, cleanupIcsSync } from "./utils/icsSync";
import { createReminderDraft, prepareReminderSave, ReminderSaveConflict } from "./utils/reminderDraft";
import { TaskSyncGate } from "./utils/taskSyncGate";
import {
    buildTaskNoteIndex,
    cleanupDeletedTaskNotes,
    diffTaskNoteIndex,
    getTaskNotePreviewText,
    invalidateTaskNoteCache,
} from "./utils/taskNoteStorage";
import { createPomodoroCache } from './utils/pomodoroCache';
import type { PomodoroStoreAdapter } from './utils/pomodoroStore';
import { PomodoroWriteCoordinator } from './utils/pomodoroWriteCoordinator';
import { ProtectedJsonStorage, type JsonShape } from "./utils/protectedJsonStorage";
import { TaskNoteDOMManager } from "./components/render/taskNoteDOM";
import { addDaysToDate, generateRepeatInstances, getDaysDifference, getRelativeReminderWindow, resolveRepeatReminderTimes, withSubscribedReminderTimes } from "./components/dataManager/repeatUtils";
import { getAllReminders } from "./utils/icsSubscription";
import { ReminderNotificationService, type ReminderNotificationInfo } from "./services/ReminderNotificationService";
import { FrontendReminderService } from "./services/FrontendReminderService";
import { ReminderEventPresenter } from "./services/ReminderEventPresenter";
import { DesktopEmailService } from "./services/DesktopEmailService";
import { WEBHOOK_JSON_TEMPLATES, DEFAULT_WEBHOOK_JSON_TYPE, normalizeReminderWebhookJsonType, inferReminderWebhookJsonType } from "./services/webhookPayload";
import { DEFAULT_EMAIL_SETTINGS, normalizeEmailSettings, type EmailSettings } from "./services/emailNotification";
export { WEBHOOK_JSON_TYPES, WEBHOOK_JSON_TEMPLATES } from "./services/webhookPayload";
export type { ReminderWebhookJsonType } from "./services/webhookPayload";
import { getDockItemSelector, setDockBadgeByType as applyDockBadgeByType } from "./utils/addDockBadge";
import {
    Habit,
    HabitEmojiConfig,
    hasHabitPomodoroGoal,
    getHabitPomodoroTargetMinutes,
    getHabitReminderTimesForDate,
    getTodayHabitBuckets,
    isHabitActiveOnDate,
    isHabitCompletedOnDate as isHabitCompletedOnDateUtil,
    shouldCheckInOnDate,
    POMODORO_TARGET_AUTO_CHECKIN_MEANING,
    POMODORO_PER_SESSION_AUTO_CHECKIN_MEANING
} from "./utils/habitUtils";
import {
    buildLinkedHabitPomodoroData,
    getLinkedTaskPomodoroStatsByDate as getLinkedTaskPomodoroStatsByDateUtil,
    type LinkedTaskPomodoroDayStats
} from "./utils/linkedHabitPomodoro";
import { ChangelogUtils } from "./utils/changelogNotify";
import { createPomodoroStartSubmenu as createSharedPomodoroStartSubmenu } from "./utils/pomodoroPresets";
import { normalizeReminderSkipWeekendMode, shouldSkipReminderOnDate, type HolidayData } from "./utils/reminderSkipDate";
import {
    computeTimedTaskAdvanceOccurrences,
    getTimedTaskAdvanceLookAheadDays,
    normalizeTimedTaskAdvanceReminders,
    type TimedTaskAdvanceReminderPreset,
} from "./utils/timedTaskAdvanceReminder";
import { DEFAULT_HABIT_MEMO_SYNC_TEMPLATE } from "./utils/habitMemoTemplate";
import { getDatabaseSelectedIds, readDatabaseTaskSources, buildDatabasePomodoroReminder, type DatabaseMenuContext } from "./utils/databaseTaskSource";
import { getTaskListSortTargets, sortTaskLists } from "./utils/taskListSort";
import { TaskListAutoSorter } from "./utils/taskListAutoSort";
import { TaskListAutoCompleter } from "./utils/taskListAutoComplete";
import { ElementWaiter } from "./utils/elementWaiter";
import { PluginDataChanges, type PluginDataGroup } from "./utils/pluginDataChanges";


export const SETTINGS_FILE = "reminder-settings.json";
export const PROJECT_DATA_FILE = "project.json";
export const CATEGORIES_DATA_FILE = "categories.json";
export const REMINDER_DATA_FILE = "reminder.json";
export const HABIT_DATA_FILE = "habit.json";
export const HABIT_CHECKIN_DIR = "habitCheckin";
export const NOTIFY_DATA_FILE = "notify.json";
export const POMODORO_RECORD_DATA_FILE = "pomodoro_record.json";
export const POMODORO_RECORD_DIR = "pomodoroRecords";
export const HABIT_GROUP_DATA_FILE = "habitGroup.json";
export const STATUSES_DATA_FILE = "statuses.json";
export const HOLIDAY_DATA_FILE = "holiday.json";
export const LICENSE_DATA_FILE = "license.json";

const HABIT_CHECKIN_DATA_KEYS = ["checkIns", "hasNotify", "totalCheckIns"] as const;

const PROTECTED_DATA_FILES = new Map<string, JsonShape>([
    [SETTINGS_FILE, 'object'], [REMINDER_DATA_FILE, 'object'],
    [PROJECT_DATA_FILE, 'object'], [HABIT_DATA_FILE, 'object'],
    [HOLIDAY_DATA_FILE, 'object'], [STATUSES_DATA_FILE, 'array'],
    [CATEGORIES_DATA_FILE, 'array'], [HABIT_GROUP_DATA_FILE, 'array'],
    ['filter-settings.json', 'object'], ['settings.json', 'object'],
]);

export interface AudioFileItem {
    path: string;
    removed?: boolean;
    replaces?: string; // 记录此项替换了哪个原始路径（用于保持排序）
}

export { exportIcsFile };



const TAB_TYPE = "TN_reminder_calendar_tab";
const HABIT_TAB_TYPE = "TN_reminder_habit_calendar_tab";
const EISENHOWER_TAB_TYPE = "TN_reminder_eisenhower_tab";
export const PROJECT_KANBAN_TAB_TYPE = "TN_project_kanban_tab";
const POMODORO_TAB_TYPE = "TN_pomodoro_timer_tab";
export const STORAGE_NAME = "siyuan-plugin-task-note-management";

export interface BoundReminderDateDisplayInfo {
    reminderId: string;
    displayText: string;
    displayType: "schedule" | "completed";
}


// 默认设置
export const DEFAULT_SETTINGS = {
    // 任务笔记设置
    autoDetectDateTime: false, // 新增：是否自动识别日期时间
    removeDateAfterDetection: 'all', // 从bool改为option：'none' | 'date' | 'all'
    singleDateDefaultRole: 'deadline', // 单日期无明确开始/截止关键词时，默认识别为截止日期
    quickReminderTitlePasteAutoDetect: true, // 任务编辑弹窗标题粘贴时默认自动识别日期时间
    newDocNotebook: '', // 新增：新建文档的笔记本ID
    newDocPath: '/{{now | date "2006/200601"}}/', // 新增：新建文档的路径模板，支持sprig语法
    groupDefaultHeadingLevel: 1, // 新增：新建标题分组的默认层级（1-6），默认为1级标题
    milestoneDefaultHeadingLevel: 2, // 新增：新建标题里程碑的默认层级（1-6），默认为2级标题
    defaultHeadingLevel: 3, // 新增：新建标题的默认层级（1-6），默认为3级标题
    defaultHeadingPosition: 'prepend', // 新增：新建标题的默认位置（'prepend' | 'append'），默认为最前
    enableOutlinePrefix: true, // 是否在大纲中为绑定标题添加任务状态前缀
    enableTaskListStatusSync: false, // 任务列表状态与任务进行中/放弃状态联动
    autoCompleteTaskListChildren: false, // 完成文档中的父任务列表项时，自动勾选全部子任务列表项
    enableTaskListSort: true, // 在任务列表块菜单中显示手动排序
    enableGlobalTaskListAutoSort: false, // 未单独设置的任务列表默认是否自动排序
    showTaskListAutoSortMenu: true, // 在任务列表块菜单中显示自动排序开关
    taskListSortMenuMode: 'bottom', // 已完成任务排序方向：bottom | top
    taskPriorityDisplayStyle: 'checkboxBorder', // 任务卡片优先级显示样式：background | checkboxBorder
    showTaskCardDocumentTitle: true, // 任务卡片是否显示绑定块所属文档标题
    unassignedTasksProjectId: 'inbox', // 无项目的任务归属项目ID，默认'inbox'

    // 控制侧边栏显示
    enableReminderDock: true, // 侧边栏：提醒（任务管理）
    enableProjectDock: true, // 侧边栏：项目管理
    enableHabitDock: true, // 侧边栏：习惯管理
    enableCalendarDock: true, // 侧边栏：日历视图
    enableCalendarTopBar: false, // 顶栏：日历视图
    enablePomodoroTopBar: true, // 桌面顶栏/移动端菜单：番茄钟快捷入口
    enableMobileTaskShortcut: true, // 手机端显示任务快捷按钮（不包含平板端）
    mobileTaskShortcutBadgeMode: 'separate', // 手机端快捷按钮徽标：merged | separate
    mobileTaskShortcutPosition: 'right', // 手机端快捷按钮默认停靠位置：right | left
    // 停靠栏徽章显示控制
    enableDockBadge: true, // 是否在停靠栏显示数字徽章
    // 单独控制每个侧栏是否显示徽章（优先级高于 enableDockBadge）
    enableReminderDockBadge: true,
    enableProjectDockBadge: true,
    enableHabitDockBadge: true,
    treatStartDateOnlyAsOverdue: true, // 只有开始日期且无截止日期的任务，开始日期已过时是否视为过期

    // 日历配置
    calendarShowCategoryAndProject: false, // 是否显示分类图标和项目信息
    calendarColorBy: 'priority',
    calendarViewMode: 'timeGridWeek',
    dayStartTime: '08:00', // 日历视图一天的起始时间
    todayStartTime: '03:00', // 日常任务/习惯的一天起始时间
    calendarCollapseTimeRange: false, // 是否折叠非工作时间段
    calendarCollapseStartTime: '03:00', // 折叠时段开始时间
    calendarCollapseEndTime: '08:00', // 折叠时段结束时间
    calendarShowLunar: ((window as any).siyuan?.config?.lang === 'zh_CN' || (window as any).siyuan?.config?.lang === 'zh-CN') ? true : false, // 日历显示农历
    calendarShowHoliday: true, // 是否显示节假日
    calendarShowPomodoro: true, // 是否显示番茄专注时间
    calendarShowPomodoroDuration: false, // 是否在全天区域置顶显示每日总专注时长
    calendarAlwaysShowHabitReminderTime: false, // 日历视图是否始终显示习惯提醒时间
    calendarShowHabitsOnlyInTimeline: false, // 日历视图是否仅在时间轴显示习惯
    calendarShowHabitCheckInTime: false, // 日历视图是否显示习惯打卡时间
    showCalendarEventCheckbox: true, // 是否显示日历事件前的复选框
    calendarHolidayIcsUrl: 'https://www.shuyz.com/githubfiles/china-holiday-calender/master/holidayCal.ics?token=cb429c2a-81a6-4c26-8f35-4f4bf0c84b2c&compStart=*&compEnd=*', // 节假日ICS URL
    calendarMultiDaysCount: 3, // 多天视图默认显示天数
    calendarEventMaxStack: 3, // 同一时段最多显示任务数，默认为3
    weekStartDay: 1, // 新增：周视图的一周开始日 (0=周日, 1=周一，默认周一)
    // 日历摘要设置
    showPomodoroInSummary: true,
    showHabitInSummary: true,
    showTaskNotesInSummary: false,
    showHabitNotesInSummary: false,
    habitMemoSyncTemplate: DEFAULT_HABIT_MEMO_SYNC_TEMPLATE,
    // 任务管理侧栏排序配置
    sortMethod: "priority",
    sortOrder: "desc",
    // 四象限设置
    eisenhowerImportanceThreshold: 'medium',
    eisenhowerUrgencyDays: 3,
    eisenhowerStatusFilters: [] as string[],
    eisenhowerProjectFilters: [] as string[],
    eisenhowerKanbanStatusFilter: 'doing',
    // 项目排序配置
    projectSortOrder: [],
    projectSortMode: 'custom',
    // 全局项目默认看板状态配置（为空时使用内置默认状态）
    globalKanbanStatuses: [] as Array<{
        id: string;
        name: string;
        color: string;
        icon?: string;
        isFixed: boolean;
        sort: number;
    }>,
    // 项目看板全局显示设置。项目自身字段优先；新建项目会写入这些默认值。
    projectKanbanShowCompletedSubtasks: true,
    projectKanbanShowTaskCategories: true,
    projectKanbanClipTitleToOneLine: false,
    // 项目面板筛选与排序
    projectPanelSort: 'priority',
    projectPanelSortOrder: 'desc',
    projectPanelSelectedCategories: [] as string[],
    projectPanelStatusFilter: 'all',
    projectPanelShowDates: true,
    projectPanelShowTaskCounts: false,
    projectPanelShowPomodoro: false,
    projectPanelShowProgress: true,
    reminderPanelSelectedCategories: [] as string[],
    reminderPanelShowProjectKanbanStatus: true,
    reminderPanelViewMode: 'standard' as 'standard' | 'mini',
    // 习惯面板筛选与排序
    habitPanelSortKey: 'priority',
    habitPanelSortOrder: 'desc',
    habitPanelSelectedGroups: [] as string[],
    habitPanelCheckInDaysMode: 'total' as 'total' | 'streak',
    habitPanelShowNoFixedFrequencyInTodayPending: false,
    habitPanelShowLastSevenDays: false,
    habitPanelWeekLabelMode: 'date' as 'date' | 'weekday',
    habitPanelViewMode: 'standard' as 'standard' | 'mini',
    // 日历上传：ICS云端同步配置
    icsSyncInterval: 'daily', // 'manual' | '15min' | 'hourly' | '4hour' | '12hour' | 'daily' | 'dailyAt'
    icsDailySyncTime: '08:00', // 每天同步时间点（当 syncInterval 为 'dailyAt' 时使用），格式 HH:MM
    icsCloudUrl: '',
    icsLastSyncAt: '', // 上一次上传时间
    icsSyncEnabled: false, // 是否启用ICS云端同步
    icsShowUploadInTaskMenu: false,
    icsFileName: '', // ICS文件名，默认为空时自动生成
    icsSilentUpload: false, // 是否静默上传ICS文件，不显示成功提示
    icsTaskFilter: 'all', // 'all' | 'completed' | 'uncompleted' - 任务筛选
    icsDateFilter: 'thisYear', // 'all' | 'thisYear' | 'lastWeek' | 'lastMonth' | 'lastHalfYear'
    icsReminderVisibility: 'hideCompleted' as IcsReminderVisibility,
    icsReminderFilterChangedAt: 0,
    // ICS 同步方式配置
    icsSyncMethod: 'siyuan', // 'siyuan' | 's3' | 'webdav' - 同步方式
    // WebDAV 配置
    webdavUrl: '',
    webdavUsername: '',
    webdavPassword: '',
    // S3 配置
    s3UseSiyuanConfig: false, // 是否使用思源的S3配置
    s3Bucket: '',
    s3Endpoint: '',
    s3Region: 'auto', // S3 区域，默认为 auto
    s3AccessKeyId: '',
    s3AccessKeySecret: '',
    s3StoragePath: '/calendar/', // S3存储路径，例如: /calendar/
    s3ForcePathStyle: false, // S3 Addressing风格，true为Path-style，false为Virtual hosted style（默认）
    s3TlsVerify: true, // S3 TLS证书验证，true为启用验证（默认），false为禁用验证
    s3CustomDomain: '', // S3 自定义域名，用于生成外链


    // 番茄钟
    dailyFocusGoal: 6,
    workVolume: 0.5,
    breakVolume: 0.5,
    longBreakVolume: 0.5,
    workEndVolume: 0.5,
    breakEndVolume: 0.5,
    randomRestVolume: 0.5,
    randomRestEndVolume: 0.5,
    pomodoroWorkDuration: 45,
    pomodoroDurationPresets: [5, 10, 15, 25],
    pomodoroBreakDuration: 10,
    pomodoroLongBreakDuration: 30,
    pomodoroLongBreakInterval: 4,
    pomodoroAutoMode: false,
    pomodoroDirectStart: true, // 直接开始番茄钟，不显示预设子菜单
    pomodoroGlobalWindow: true, // 新增：桌面端启用全局独立番茄钟窗口
    pomodoroSystemNotification: true, // 新增：番茄结束后系统弹窗
    pomodoroEndPopupWindow: true, // 新增：番茄钟结束弹窗提醒，默认关闭
    pomodoroShortBreakPopupWindow: false,
    pomodoroLongBreakPopupWindow: false,
    pomodoroEndSoundLoop: false,
    pomodoroCompletionNotePopup: false, // 番茄钟完成后弹出备注记录窗口
    pomodoroDefaultWindowMode: 'full', // 独立窗口默认模式 'full' | 'mini' | 'docked'
    pomodoroDockPosition: 'right', // 新增：番茄钟吸附位置 'right' | 'left' | 'top'
    pomodoroMiniWindowStyle: 'horizontal', // mini窗口样式 'ring' | 'horizontal' | 'minimal'
    reminderSystemNotification: true, // 新增：事件到期提醒系统弹窗
    reminderSkipWeekendMode: 'none', // 任务提醒跳过周末模式：none | saturdaySunday | saturday | sunday
    reminderSkipHolidays: false, // 任务提醒是否跳过节假日
    timedTaskAdvanceReminders: [] as TimedTaskAdvanceReminderPreset[], // 时间段任务全局提前提醒
    checkboxActionForSpanningAndDessert: 'global', // 跨天/每日可做任务复选框行为：'global'=整体完成 | 'today'=今日已完成
    showInternalNotification: false, // 新增：是否显示内部通知框
    reminderWebhookEnabled: false, // 是否启用 Webhook 通知
    reminderWebhookUrl: '', // Webhook 通知 URL
    reminderWebhookJsonType: DEFAULT_WEBHOOK_JSON_TYPE, // Webhook JSON 格式类型：feishu | wecom | custom
    reminderWebhookJsonTemplate: WEBHOOK_JSON_TEMPLATES.feishu, // Webhook 自定义 JSON 请求体模板
    ...DEFAULT_EMAIL_SETTINGS,
    dailyNotificationTime: '08:00', // 新增：每日通知时间，默认08:00
    dailyNotificationEnabled: false, // 新增：是否启用每日统一通知
    randomRestEnabled: false,
    randomRestMinInterval: 3,
    randomRestMaxInterval: 5,
    randomRestBreakDuration: 10,
    randomRestSystemNotification: true, // 新增：随机微休息系统通知
    randomRestPopupWindow: true, // 新增：随机微休息弹窗提醒，默认关闭
    randomRestShowCloseButton: true,
    taskCompleteSoundEnabled: true, // 新增：任务完成音效默认开启
    taskCompleteVolume: 0.8, // 新增：任务完成音效默认音量
    // 每个声音设置项各自的音频文件列表 { settingKey: [{path: url, removed: false}, ...] }
    audioFileLists: {
        notificationSound: [{ path: '/plugins/siyuan-plugin-task-note-management/audios/notify.mp3' }],
        taskCompleteSound: [{ path: '/plugins/siyuan-plugin-task-note-management/audios/task_complete.mp3' }],
        pomodoroWorkSound: [
            { path: '/plugins/siyuan-plugin-task-note-management/audios/background_music.mp3' },
            { path: 'https://cdn.jsdelivr.net/gh/remvze/moodist@main/public/sounds/nature/campfire.mp3' },
            { path: 'https://cdn.jsdelivr.net/gh/remvze/moodist@main/public/sounds/nature/river.mp3' },
            { path: 'https://cdn.jsdelivr.net/gh/remvze/moodist@main/public/sounds/animals/crickets.mp3' },
            { path: 'https://cdn.jsdelivr.net/gh/remvze/moodist@main/public/sounds/animals/birds.mp3' },
            { path: 'https://cdn.jsdelivr.net/gh/remvze/moodist@main/public/sounds/places/library.mp3' },
            { path: 'https://cdn.jsdelivr.net/gh/remvze/moodist@main/public/sounds/places/office.mp3' }

        ],
        pomodoroBreakSound: [
            { path: '/plugins/siyuan-plugin-task-note-management/audios/relax_background.mp3' },
            { path: 'https://cdn.jsdelivr.net/gh/remvze/moodist@main/public/sounds/nature/droplets.mp3' }
        ],
        pomodoroLongBreakSound: [
            { path: '/plugins/siyuan-plugin-task-note-management/audios/relax_background.mp3' },
            { path: 'https://cdn.jsdelivr.net/gh/remvze/moodist@main/public/sounds/nature/droplets.mp3' }
        ],
        pomodoroWorkEndSound: [{ path: '/plugins/siyuan-plugin-task-note-management/audios/work_end.mp3' }],
        pomodoroBreakEndSound: [{ path: '/plugins/siyuan-plugin-task-note-management/audios/end_music.mp3' }],
        randomRestSounds: [{ path: '/plugins/siyuan-plugin-task-note-management/audios/random_start.mp3' }],
        randomRestEndSound: [{ path: '/plugins/siyuan-plugin-task-note-management/audios/random_end.mp3' }],
    } as Record<string, AudioFileItem[]>,
    // 每个声音设置项当前的选中项 { settingKey: url }
    audioSelected: {
        notificationSound: '/plugins/siyuan-plugin-task-note-management/audios/notify.mp3',
        taskCompleteSound: '/plugins/siyuan-plugin-task-note-management/audios/task_complete.mp3',
        pomodoroWorkSound: '/plugins/siyuan-plugin-task-note-management/audios/background_music.mp3',
        pomodoroBreakSound: '/plugins/siyuan-plugin-task-note-management/audios/relax_background.mp3',
        pomodoroLongBreakSound: '/plugins/siyuan-plugin-task-note-management/audios/relax_background.mp3',
        pomodoroWorkEndSound: '/plugins/siyuan-plugin-task-note-management/audios/work_end.mp3',
        pomodoroBreakEndSound: '/plugins/siyuan-plugin-task-note-management/audios/end_music.mp3',
        randomRestSounds: '/plugins/siyuan-plugin-task-note-management/audios/random_start.mp3',
        randomRestEndSound: '/plugins/siyuan-plugin-task-note-management/audios/random_end.mp3',
    } as Record<string, string>,
    // 数据迁移标记
    datatransfer: {
        bindblockAddAttr: false, // 是否已迁移绑定块的 custom-bind-reminders 属性
        termTypeTransfer: false, // 是否已迁移 termType -> kanbanStatus 的转换
        audioFileTransfer: false, // 是否已迁移音频文件列表
        habitCheckinTransfer: false,
        pomodoroRecordTransfer: false,
        reminderSkipWeekendModeTransfer: false, // 是否已迁移 reminderSkipWeekends -> reminderSkipWeekendMode
        filterSettingsFileTransfer: false, // 是否已迁移筛选器配置文件 settings.json -> filter-settings.json
    },
};

export default class ReminderPlugin extends Plugin {
    private reminderPanel: ReminderPanel;
    private reminderNotifications = new ReminderNotificationService(
        this,
        reminder => this.startPomodoroForReminder(reminder),
        () => this.updateBadges()
    );
    private tabViews: Map<string, any> = new Map(); // 存储所有Tab视图实例（日历、四象限、项目看板、番茄钟等）
    private calendarDockView?: CalendarView;
    private mobileViewDialogs = new Set<Dialog>();
    private registeredDockKeys: Set<string> = new Set(); // 记录已注册的 Dock，避免对未注册项执行可见性切换
    private categoryManager: CategoryManager;
    private settingUtils: SettingUtils;
    private chronoParser: any;
    private batchReminderDialog: BatchReminderDialog;
    private audioEnabled: boolean = false;
    private preloadedAudio: HTMLAudioElement | null = null;
    // Guard to prevent overlapping notification sounds
    private isPlayingNotificationSound: boolean = false;
    private projectPanel: ProjectPanel;
    private habitPanel?: HabitPanel;
    private readonly elementWaiter = new ElementWaiter();
    private projectDockElement: HTMLElement;
    private taskNoteDOM: TaskNoteDOMManager;
    private mobileTaskShortcut: MobileTaskShortcut | null = null;
    private calendarTopBarEl: HTMLElement | null = null; // 日历视图顶栏按钮
    private pomodoroTopBarEl: HTMLElement | null = null;
    private pomodoroWindowToggleBusy = false;

    // ICS 云端同步相关
    // ICS 订阅同步相关
    private frontendReminders: FrontendReminderService | null = null;
    private desktopEmails: DesktopEmailService | null = null;
    private desktopSmtpSender: { send(settings: EmailSettings, title: string, message: string): Promise<void>; close(): void } | null = null;
    private currentLogicalDate: string = '';

    // 缓存上一次的番茄钟设置，用于比较变更
    private lastPomodoroSettings: any = null;
    // 思源会在插件代码变更后先广播 reloadPlugin，再调用旧实例 onunload。
    // 仅这种重载保留独立番茄钟；用户禁用/卸载时仍正常关闭。
    private preserveStandalonePomodoroOnUnload: boolean = false;

    private reminderDataCache: any = null;
    private readonly taskSync = new TaskSyncGate();
    private projectDataCache: any = null;
    private statusDataCache: any = null;
    private categoriesDataCache: any = null;
    private habitDataCache: any = null;
    private habitSaveQueue: Promise<void> = Promise.resolve();
    private taskListSortQueue: Promise<void> = Promise.resolve();
    private taskListAutoSorter: TaskListAutoSorter | null = null;
    private habitGroupDataCache: any = null;
    private subscriptionCache: any = null;
    private subscriptionTasksCache: { [id: string]: any } = {};
    private readonly pluginDataChanges = new PluginDataChanges(readDir, () => `/data/storage/petal/${this.name}`);
    private pluginDataBaselineReady = false;
    private holidayDataCache: any = null;
    private pomodoroRecordsCache: any = null;
    private readonly inFlightDataLoads = new Map<string, Promise<any>>();
    private vipDataLoaded = false;
    private legacyHabitDirChecked = false;
    private legacyHabitFileIds: Set<string> | null = null;
    private readonly badgeUpdateTimers = new Map<'reminder' | 'project' | 'habit', ReturnType<typeof setTimeout>>();
    private readonly pendingPomodoroDates = new Set<string>();
    private pomodoroRefreshTimer?: ReturnType<typeof setTimeout>;

    private queuePomodoroRefresh(date: string): void {
        this.pendingPomodoroDates.add(date);
        clearTimeout(this.pomodoroRefreshTimer);
        this.pomodoroRefreshTimer = setTimeout(() => {
            const dates = [...this.pendingPomodoroDates];
            this.pendingPomodoroDates.clear();
            void PomodoroRecordManager.getInstance(this).reloadRecords(dates).then(() => {
                if (!this.storageDisposed) window.dispatchEvent(new CustomEvent('reminderUpdated'));
            }).catch(error => console.error('Failed to refresh pomodoro dates:', error));
        }, 100);
    }
    private notifyDataCache: {
        lastNotified?: string,
        notifiedKeys?: Record<string, boolean>,
        // 废弃，保留用于兼容迁移
        mobileNotifications?: Record<string, Record<string, number[]>>,
        // 习惯系统通知ID（按设备隔离）
        habit?: Record<string, Record<string, number[]>>
    } | null = null;
    private mobileNotifyDataCacheForCurrentDevice: Record<string, number[]> | null = null;
    // 仅内存缓存（当前设备实例）：任务id -> 未来提醒时间(ISO)数组
    private mobileNotificationPlansCache: Record<string, string[]> | null = null;
    private mobileHabitNotificationPlansCache: Record<string, string[]> | null = null;
    private mobileNotificationRebuild = Promise.resolve();
    private cleanupFunctions: (() => void)[] = [];

    private habitPomodoroAutoSyncTimer: number | null = null;

    private instanceId: string = Math.random().toString(36).substring(2, 11);
    private coordinatorChannel: BroadcastChannel;

    public settings: any;
    public vip: any = { vipKeys: [], isVip: false, expireDate: '', freeTrialUsed: false };
    public isInMobileApp: boolean = false; // 是否在移动端（手机或平板）运行

    private storageDisposed = false;
    private readonly protectedStorage = new ProtectedJsonStorage({
        pluginName: () => this.name,
        appId: () => Constants.SIYUAN_APPID,
        canWrite: () => !this.storageDisposed && !window.siyuan.config.readonly && !(window.siyuan as any).isPublish,
    });

    private getProtectedDataShape(file: string): JsonShape | undefined {
        return PROTECTED_DATA_FILES.get(file)
            ?? (/^(habitCheckin|habit|pomodoroRecords)\/[^/]+\.json$/.test(file) ? 'object' : undefined);
    }

    public async loadData(storageName: string): Promise<any> {
        const shape = this.getProtectedDataShape(storageName);
        if (!shape) return super.loadData(storageName);
        if (this.storageDisposed) throw new Error('插件已卸载，无法读取数据');
        const data = await this.protectedStorage.load(storageName, shape);
        this.data[storageName] = data;
        return data;
    }

    public async saveData(storageName: string, data: any): Promise<any> {
        const shape = this.getProtectedDataShape(storageName);
        if (!shape) return super.saveData(storageName, data);
        const result = await this.protectedStorage.save(storageName, data, shape);
        this.data[storageName] = data;
        return result;
    }

    public getWorkspaceDir(): string {
        return (window as any).siyuan?.config?.system?.workspaceDir || "";
    }

    private getWorkspaceScopedChannelName(baseName: string): string {
        const workspaceDir = this.getWorkspaceDir();
        if (!workspaceDir) {
            return baseName;
        }

        let hash = 0;
        for (let i = 0; i < workspaceDir.length; i++) {
            hash = ((hash << 5) - hash) + workspaceDir.charCodeAt(i);
            hash |= 0;
        }

        return `${baseName}-${Math.abs(hash).toString(36)}`;
    }

    private dedupeDataLoad<T>(key: string, update: boolean, loader: () => Promise<T>): Promise<T> {
        if (!update) {
            const existing = this.inFlightDataLoads.get(key);
            if (existing) return existing as Promise<T>;
        }
        const pending = loader();
        this.inFlightDataLoads.set(key, pending);
        const clear = () => {
            if (this.inFlightDataLoads.get(key) === pending) {
                this.inFlightDataLoads.delete(key);
            }
        };
        void pending.then(clear, clear);
        return pending;
    }

    private async getLegacyHabitFileIds(force: boolean = false): Promise<Set<string>> {
        if (!force && this.legacyHabitDirChecked && this.legacyHabitFileIds) {
            return this.legacyHabitFileIds;
        }
        return this.dedupeDataLoad('legacy-habit-dir', force, async () => {
            const ids = new Set<string>();
            try {
                const entries = await readDir(`/data/storage/petal/${this.name}/habit`);
                if (Array.isArray(entries)) {
                    for (const entry of entries) {
                        if (!entry?.isDir && typeof entry?.name === 'string' && entry.name.endsWith('.json')) {
                            ids.add(entry.name.slice(0, -5));
                        }
                    }
                }
            } catch {
                // 旧目录不存在属于正常状态
            }
            this.legacyHabitFileIds = ids;
            this.legacyHabitDirChecked = true;
            return ids;
        });
    }

    /**
     * 加载提醒数据，支持缓存与并发去重
     * @param update 是否强制更新（从文件读取）
     */
    public async loadReminderData(update: boolean = false): Promise<any> {
        if (!update && this.reminderDataCache) {
            return createReminderDraft(this.reminderDataCache);
        }
        const snapshot = await this.dedupeDataLoad('reminder', update, async () => {
            try {
                const data = await this.taskSync.read(() => this.loadData(REMINDER_DATA_FILE));
                this.reminderDataCache = data || {};
                return this.reminderDataCache;
            } catch (error) {
                console.error('Failed to load reminder data:', error);
                throw error;
            }
        });
        return createReminderDraft(snapshot);
    }
    /**
     * 保存提醒数据，并更新缓存
     * @param data 提醒数据
     */
    public async saveReminderData(data: any, source = data): Promise<void> {
        try {
            const changes = prepareReminderSave(data, source);
            const { before, after } = await this.protectedStorage.update<Record<string, any>>(
                REMINDER_DATA_FILE, 'object', latest => changes.apply(latest || {}),
                read => this.taskSync.read(read),
            );
            changes.committed();
            this.reminderDataCache = after || {};
            this.data[REMINDER_DATA_FILE] = after;
            if (before && before !== after) {
                const { removedTasks, keepNoteIds } = diffTaskNoteIndex(buildTaskNoteIndex(before), after);
                if (removedTasks.length > 0) {
                    void cleanupDeletedTaskNotes(this, removedTasks, after, { keepNoteIds }).catch(err => {
                        console.warn('Failed to cleanup deleted reminder notes:', err);
                    });
                }
            }
        } catch (error) {
            if (error instanceof ReminderSaveConflict) {
                showMessage(i18n('taskSaveConflict'), 4000, 'error');
            }
            throw error;
        }
    }

    /**
     * 加载项目数据，支持缓存与并发去重
     * @param update 是否强制更新（从文件读取）
     */
    public async loadProjectData(update: boolean = false): Promise<any> {
        if (!update && this.projectDataCache) {
            return this.projectDataCache;
        }
        return this.dedupeDataLoad('project', update, async () => {
            try {
                const data = await this.loadData(PROJECT_DATA_FILE);
                this.projectDataCache = data || {};
                return this.projectDataCache;
            } catch (error) {
                console.error('Failed to load project data:', error);
                throw error;
            }
        });
    }

    /**
     * 保存项目数据，并更新缓存
     * @param data 项目数据
     */
    public async saveProjectData(data: any): Promise<void> {
        await this.saveData(PROJECT_DATA_FILE, data);
        this.projectDataCache = data;
    }

    /**
     * 加载项目状态数据，支持缓存与并发去重
     * @param update 是否强制更新（从文件读取）
     */
    public async loadProjectStatus(update: boolean = false): Promise<any> {
        if (!update && this.statusDataCache) {
            return this.statusDataCache;
        }
        return this.dedupeDataLoad('status', update, async () => {
            try {
                const data = await this.loadData(STATUSES_DATA_FILE);
                this.statusDataCache = data && Array.isArray(data) ? data : null;
                return this.statusDataCache;
            } catch (error) {
                console.error('Failed to load status data:', error);
                throw error;
            }
        });
    }

    /**
     * 保存项目状态数据，并更新缓存
     * @param data 项目状态数据
     */
    public async saveProjectStatus(data: any): Promise<void> {
        await this.saveData(STATUSES_DATA_FILE, data);
        this.statusDataCache = data;
    }

    /**
     * 加载分类数据，支持缓存与并发去重
     * @param update 是否强制更新（从文件读取）
     */
    public async loadCategories(update: boolean = false): Promise<any> {
        if (!update && this.categoriesDataCache) {
            return this.categoriesDataCache;
        }
        return this.dedupeDataLoad('categories', update, async () => {
            try {
                const data = await this.loadData(CATEGORIES_DATA_FILE);
                this.categoriesDataCache = data && Array.isArray(data) ? data : null;
                return this.categoriesDataCache;
            } catch (error) {
                console.error('Failed to load categories data:', error);
                throw error;
            }
        });
    }

    /**
     * 保存分类数据，并更新缓存
     * @param data 分类数据
     */
    public async saveCategories(data: any): Promise<void> {
        await this.saveData(CATEGORIES_DATA_FILE, data);
        this.categoriesDataCache = data;
    }

    /**
     * 加载习惯数据，支持缓存与并发去重
     * @param update 是否强制更新（从文件读取）
     */
    public async loadHabitData(update: boolean = false): Promise<any> {
        if (!update && this.habitDataCache) {
            return this.habitDataCache;
        }
        return this.dedupeDataLoad('habit', update, async () => {
            try {
                const data = await this.loadData(HABIT_DATA_FILE);
                const baseData = (data && typeof data === 'object') ? data : {};
                const mergedData: Record<string, any> = {};
                const emptyCheckinHabits: Array<[string, Record<string, any>]> = [];

                await Promise.all(Object.entries(baseData).map(async ([habitId, habit]) => {
                    if (!habit || typeof habit !== 'object') {
                        mergedData[habitId] = habit;
                        return;
                    }

                    try {
                        const checkinData = await this.loadData(this.getHabitCheckinFileName(habitId));
                        if (!checkinData || Object.keys(checkinData).length === 0) {
                            emptyCheckinHabits.push([habitId, habit as Record<string, any>]);
                        }
                        mergedData[habitId] = this.mergeHabitWithCheckinData(habit as Record<string, any>, checkinData);
                    } catch (error) {
                        console.warn(`Failed to load habit checkin data for ${habitId}:`, error);
                        throw error;
                    }
                }));

                // 仅当存在空打卡习惯且旧目录确实存在对应文件时，才迁移旧目录数据，避免为每个未打卡习惯盲发 404 请求
                if (emptyCheckinHabits.length > 0) {
                    const legacyIds = await this.getLegacyHabitFileIds(update);
                    const toMigrate = emptyCheckinHabits.filter(([habitId]) => legacyIds.has(habitId));
                    if (toMigrate.length > 0) {
                        await Promise.all(toMigrate.map(async ([habitId, habit]) => {
                            try {
                                const oldPathData = await this.loadData(`habit/${habitId}.json`);
                                if (oldPathData && Object.keys(oldPathData).length > 0) {
                                    await this.saveData(this.getHabitCheckinFileName(habitId), oldPathData);
                                    await this.removeData(`habit/${habitId}.json`);
                                    legacyIds.delete(habitId);
                                    mergedData[habitId] = this.mergeHabitWithCheckinData(habit, oldPathData);
                                }
                            } catch (error) {
                                console.warn(`Failed to migrate legacy habit checkin data for ${habitId}:`, error);
                                throw error;
                            }
                        }));
                    }
                }

                this.habitDataCache = mergedData;
                return this.habitDataCache;
            } catch (error) {
                console.error('Failed to load habit data:', error);
                this.protectedStorage.block(HABIT_DATA_FILE);
                throw error;
            }
        });
    }

    /**
     * 保存习惯数据，并更新缓存
     * @param data 习惯数据
     */
    public async saveHabitData(data: any): Promise<void> {
        return this.enqueueHabitSave(() => this.persistHabitData(data));
    }

    private enqueueHabitSave(operation: () => Promise<void>): Promise<void> {
        const pending = this.habitSaveQueue.then(operation);
        this.habitSaveQueue = pending.catch(() => {});
        return pending;
    }

    private async persistHabitData(data: any): Promise<void> {
        if (!data || typeof data !== 'object' || Array.isArray(data)) {
            throw new Error('习惯数据格式无效，已取消保存');
        }
        const fullData = data;
        const baseData: Record<string, any> = {};
        const saveTasks: (() => Promise<unknown>)[] = [];
        this.protectedStorage.assertWritable(HABIT_DATA_FILE);

        Object.entries(fullData).forEach(([habitId, habit]) => {
            if (!habit || typeof habit !== 'object') {
                baseData[habitId] = habit;
                return;
            }

            baseData[habitId] = this.stripHabitCheckinData(habit as Record<string, any>);
            this.protectedStorage.assertWritable(this.getHabitCheckinFileName(habitId));
            saveTasks.push(() => this.saveData(
                this.getHabitCheckinFileName(habitId),
                this.extractHabitCheckinData(habit as Record<string, any>)
            ));
        });

        const staleHabitIds = Object.keys(this.habitDataCache || {}).filter((habitId) => !(habitId in fullData));

        // 明细完整保存后再更新索引；失败时不删除旧明细，也不发布不完整缓存。
        await Promise.all(saveTasks.map(save => save()));
        await this.saveData(HABIT_DATA_FILE, baseData);
        this.habitDataCache = fullData;
        await Promise.all(staleHabitIds.map((habitId) => this.removeData(this.getHabitCheckinFileName(habitId))));
    }

    /**
     * 仅保存单个习惯的数据（包括其打卡文件），并更新基础索引。
     * 用于避免打卡时重刷所有习惯的打卡文件。
     */
    public async saveHabitPartial(habitId: string, habit: any): Promise<void> {
        return this.enqueueHabitSave(() => this.persistHabitPartial(habitId, habit));
    }

    private async persistHabitPartial(habitId: string, habit: any): Promise<void> {
        if (!this.habitDataCache) {
            await this.loadHabitData();
        }

        this.protectedStorage.assertWritable(HABIT_DATA_FILE);
        this.protectedStorage.assertWritable(this.getHabitCheckinFileName(habitId));
        const fullData = { ...this.habitDataCache, [habitId]: habit };

        // 保存明细后再提交索引和缓存。
        await this.saveData(
            this.getHabitCheckinFileName(habitId),
            this.extractHabitCheckinData(habit)
        );

        // 更新主索引文件 habit.json（不含打卡明细）。
        const baseData: Record<string, any> = {};
        Object.entries(fullData).forEach(([hid, h]) => {
            if (h) {
                baseData[hid] = this.stripHabitCheckinData(h as Record<string, any>);
            }
        });
        await this.saveData(HABIT_DATA_FILE, baseData);
        this.habitDataCache = fullData;
    }

    private getHabitCheckinFileName(habitId: string): string {
        return `${HABIT_CHECKIN_DIR}/${habitId}.json`;
    }

    private stripHabitCheckinData(habit: Record<string, any>): Record<string, any> {
        const baseHabit = { ...habit };
        for (const key of HABIT_CHECKIN_DATA_KEYS) {
            delete baseHabit[key];
        }
        return baseHabit;
    }

    private extractHabitCheckinData(habit: Record<string, any>): Record<string, any> {
        return {
            checkIns: habit.checkIns || {},
            hasNotify: habit.hasNotify || {},
            totalCheckIns: habit.totalCheckIns ?? 0,
        };
    }

    private mergeHabitWithCheckinData(habit: Record<string, any>, checkinData: any): Record<string, any> {
        const normalizedCheckinData = (checkinData && typeof checkinData === 'object') ? checkinData : {};
        return {
            ...habit,
            checkIns: normalizedCheckinData.checkIns || habit.checkIns || {},
            hasNotify: normalizedCheckinData.hasNotify || habit.hasNotify || {},
            totalCheckIns: normalizedCheckinData.totalCheckIns ?? habit.totalCheckIns ?? 0,
        };
    }

    /**
     * 加载习惯分组数据，支持缓存与并发去重
     * @param update 是否强制更新（从文件读取）
     */
    public async loadHabitGroupData(update: boolean = false): Promise<any[]> {
        if (!update && this.habitGroupDataCache) {
            return this.habitGroupDataCache;
        }
        return this.dedupeDataLoad('habitGroup', update, async () => {
            try {
                const data = await this.loadData(HABIT_GROUP_DATA_FILE);
                this.habitGroupDataCache = Array.isArray(data) ? data : [];
                return this.habitGroupDataCache;
            } catch (error) {
                console.error('Failed to load habit group data:', error);
                throw error;
            }
        });
    }

    /**
     * 保存习惯分组数据，并更新缓存
     * @param data 习惯分组数据
     */
    public async saveHabitGroupData(data: any[]): Promise<void> {
        await this.saveData(HABIT_GROUP_DATA_FILE, data);
        this.habitGroupDataCache = data;
    }

    /**
     * 加载节假日数据，支持缓存与并发去重
     * @param update 是否强制更新
     */
    public async loadHolidayData(update: boolean = false): Promise<any> {
        if (!update && this.holidayDataCache) {
            return this.holidayDataCache;
        }
        return this.dedupeDataLoad('holiday', update, async () => {
            try {
                const data = await this.loadData(HOLIDAY_DATA_FILE);
                this.holidayDataCache = data || {};
                return this.holidayDataCache;
            } catch (error) {
                console.error('Failed to load holiday data:', error);
                throw error;
            }
        });
    }

    /**
     * 保存节假日数据，并更新缓存
     * @param data 节假日数据
     */
    public async saveHolidayData(data: any): Promise<void> {
        await this.saveData(HOLIDAY_DATA_FILE, data);
        this.holidayDataCache = data;
        void this.kernel.rpc.call['refresh-reminder-schedule']().catch(() => {});
    }

    /**
     * 加载番茄钟历史记录数据，支持缓存
     * @param update 是否强制更新（从文件读取）
     */
    public createPomodoroStoreAdapter(): PomodoroStoreAdapter {
        const list = async () => {
            const entries: unknown = await readDir(`/data/storage/petal/${this.name}/pomodoroRecords`, true);
            if (!Array.isArray(entries)) throw new Error('读取番茄钟记录目录失败');
            return entries;
        };
        const fallback = new PomodoroWriteCoordinator({
            read: date => this.protectedStorage.load(`pomodoroRecords/${date}.json`, 'object'),
            write: (date, record) => this.saveData(`pomodoroRecords/${date}.json`, record),
            remove: async date => { await this.removeData(`pomodoroRecords/${date}.json`); },
            listDates: async () => (await list())
                .filter(entry => !entry.isDir && /^\d{4}-\d{2}-\d{2}\.json$/.test(entry.name)).map(entry => entry.name.slice(0, -5)),
            locateSession: async id => {
                const manager = PomodoroRecordManager.getInstance(this);
                return manager.locateSessionForWrite(id);
            },
        });
        return {
            list,
            read: date => this.protectedStorage.load(`pomodoroRecords/${date}.json`, 'object'),
            commit: async input => {
                if (this.storageDisposed || window.siyuan.config.readonly || (window.siyuan as any).isPublish) throw new Error('当前插件不可写');
                if (this.kernel?.rpc) {
                    try {
                        // 宿主的 kernel.rpc.call 会对未运行的插件重试约 5 秒。
                        // 写入只发一次原始 RPC，明确未执行时才能立即切换到共享锁回退。
                        const response = await fetchSyncPost(
                            `/api/plugin/rpc?name=${encodeURIComponent(this.name)}&appId=${encodeURIComponent(Constants.SIYUAN_APPID)}`,
                            { jsonrpc: '2.0', id: `pomodoro-${Date.now()}-${Math.random().toString(36).slice(2)}`,
                                method: 'commit-pomodoro-records', params: [input] },
                            undefined, false
                        ) as any;
                        if (response?.error) {
                            throw Object.assign(new Error(response.error.message), response.error);
                        }
                        if (!response?.result || typeof response.result !== 'object' || Array.isArray(response.result)) {
                            throw new Error('番茄钟写入服务返回无效响应');
                        }
                        return response.result;
                    } catch (error) {
                        // 仅在宿主明确拒绝执行时回退。超时、断连或业务错误可能已写入，不能另起写入队列。
                        if (error?.code !== -32001 && error?.code !== -32002) throw error;
                    }
                }
                // RPC 对象存在不代表内核已运行；未加载/未运行时也通过共享锁完成读取、合并和写入。
                if (!navigator.locks) throw new Error('番茄钟写入服务尚未就绪，请稍后重试');
                return navigator.locks.request(this.getWorkspaceScopedChannelName('pomodoro-records-write'), () => {
                    // 等待锁期间可能已卸载插件或切换为只读。
                    if (this.storageDisposed || window.siyuan.config.readonly || (window.siyuan as any).isPublish) throw new Error('当前插件不可写');
                    return fallback.commit(input);
                });
            },
            readLegacy: () => this.loadData(POMODORO_RECORD_DATA_FILE),
            ...createPomodoroCache(this.name, 'frontend', (path, init) => fetch(path, init)),
        };
    }

    public async loadPomodoroRecords(update: boolean = false): Promise<any> {
        const manager = PomodoroRecordManager.getInstance(this);
        await manager.initialize();
        if (update) await manager.reloadRecords(undefined, true);
        await manager.ensureAllRecordsLoaded();
        this.pomodoroRecordsCache = { ...manager.getSaveData() };
        manager.releaseDetails();
        return this.pomodoroRecordsCache;
    }

    /**
     * 保存番茄钟历史记录数据，并更新缓存（已弃用，建议各个日期分别保存）
     * @param data 记录数据
     */
    public async savePomodoroRecords(data: any): Promise<void> {
        this.pomodoroRecordsCache = data;
    }

    /**
     * 加载订阅数据，支持缓存与并发去重
     * @param update 是否强制更新（从文件读取）
     */
    public async loadSubscriptionData(update: boolean = false): Promise<any> {
        if (!update && this.subscriptionCache) {
            return this.subscriptionCache;
        }
        return this.dedupeDataLoad('subscription', update, async () => {
            try {
                // 硬编码文件名以避免循环依赖 "ics-subscriptions.json"
                const data = await this.loadData("ics-subscriptions.json");
                this.subscriptionCache = data || { subscriptions: {} };
            } catch (error) {
                console.error('Failed to load subscription data:', error);
                this.subscriptionCache = { subscriptions: {} };
            }
            return this.subscriptionCache;
        });
    }

    /**
     * 加载订阅任务数据，支持缓存与并发去重
     * @param id 订阅ID
     * @param update 是否强制更新
     */
    public async loadSubscriptionTasks(id: string, update: boolean = false): Promise<any> {
        if (!update && this.subscriptionTasksCache[id]) {
            return this.subscriptionTasksCache[id];
        }
        return this.dedupeDataLoad(`subscription-tasks:${id}`, update, async () => {
            try {
                // Subscribe/ is a relative directory in the plugin's data folder
                const filePath = `/data/storage/petal/siyuan-plugin-task-note-management/Subscribe/${id}.json`;
                // loadData 不支持子目录，使用 getFile 读取
                const response = await getFile(filePath);

                let data = {};
                if (response) {
                    if (typeof response === 'object' && response !== null) {
                        if ('code' in response && response.code !== 0) {
                            // error
                            console.warn(`Failed to load subscription file: ${filePath}`, response);
                        } else {
                            // success, response might be the object itself
                            data = response;
                        }
                    } else if (typeof response === 'string') {
                        try {
                            data = JSON.parse(response);
                        } catch (e) {
                            console.warn(`Failed to parse subscription file: ${filePath}`, e);
                        }
                    }
                }

                this.subscriptionTasksCache[id] = data || {};
            } catch (error) {
                console.error(`Failed to load subscription tasks for ${id}:`, error);
                this.subscriptionTasksCache[id] = {};
            }
            return this.subscriptionTasksCache[id];
        });
    }

    /**
     * 加载 VIP 授权数据，支持缓存与并发去重
     * @param update 是否强制更新
     */
    public async loadVipData(update: boolean = false): Promise<any> {
        if (!update && this.vipDataLoaded && this.vip) {
            return this.vip;
        }
        return this.dedupeDataLoad('vip', update, async () => {
            try {
                const data = await this.loadData(LICENSE_DATA_FILE);
                if (data && data.vipKeys && data.vipKeys.length > 0) {
                    this.vip = data;
                    // 仅在存在激活码时才做云端用户校验与签名验证
                    const status = await VipManager.checkAndUpdateVipStatus(this);
                    this.vip.isVip = status.isVip;
                    this.vip.expireDate = status.expireDate;
                } else {
                    this.vip = { vipKeys: [], isVip: false, expireDate: '', freeTrialUsed: data?.freeTrialUsed || false };
                }
                this.vipDataLoaded = true;
            } catch (error) {
                console.error('Failed to load VIP data:', error);
                this.vip = { vipKeys: [], isVip: false, expireDate: '', freeTrialUsed: false };
            }
            return this.vip;
        });
    }

    /**
     * 保存 VIP 授权数据
     * @param data VIP 数据
     */
    public async saveVipData(data: any): Promise<void> {
        this.vip = data;
        this.vipDataLoaded = true;
        await this.saveData(LICENSE_DATA_FILE, data);
    }



    /**
     * 获取当前设备名称（格式: os/name/id）
     */
    private getDeviceName(): string {
        try {
            const system = (window as any).siyuan?.config?.system;
            if (system) {
                const os = system.os || 'unknown';
                const name = system.name || 'device';
                const id = system.id || '0';
                return `${os}/${name}/${id}`;
            }
            return 'unknown/device/0';
        } catch (e) {
            return 'unknown/device/0';
        }
    }

    private getNotifyDeviceKey(): string {
        const id = (window as any).siyuan?.config?.system?.id;
        return id ? String(id) : this.getDeviceName();
    }

    /**
     * 加载通知数据，支持缓存
     * @param update 是否强制更新（从文件读取）
     */
    public async loadNotifyData(update: boolean = false): Promise<{
        lastNotified?: string,
        notifiedKeys?: Record<string, boolean>,
        mobileNotifications?: Record<string, Record<string, number[]>>,
        habit?: Record<string, Record<string, number[]>>
    }> {
        if (update || !this.notifyDataCache) {
            try {
                const data = await this.loadData(NOTIFY_DATA_FILE);
                if (!data || typeof data !== 'object') {
                    this.notifyDataCache = {};
                } else if (data.mobileNotifications || data.habit || typeof data.lastNotified === 'string' || data.notifiedKeys) {
                    // 新格式（多端版本）
                    this.notifyDataCache = {
                        lastNotified: data.lastNotified,
                        notifiedKeys: data.notifiedKeys || {},
                        // 确保 mobileNotifications 是多端格式（设备 -> 任务 -> ID数组）
                        mobileNotifications: data.mobileNotifications || {},
                        habit: data.habit || {}
                    };
                } else {
                    // 旧数据格式迁移 (date -> boolean)
                    const dateKeys = Object.keys(data).filter(k => /\d{4}-\d{2}-\d{2}/.test(k));
                    if (dateKeys.length > 0) {
                        const validDates = dateKeys.filter(k => !!data[k]);
                        if (validDates.length > 0) {
                            const latest = validDates.sort().pop();
                            this.notifyDataCache = { lastNotified: latest, notifiedKeys: {}, mobileNotifications: {}, habit: {} };
                            try {
                                await this.saveNotifyData(this.notifyDataCache);
                            } catch (err) {
                                console.warn("Failed to migrate notification record file to new structure:", err);
                            }
                        } else {
                            this.notifyDataCache = {};
                        }
                    } else {
                        this.notifyDataCache = {};
                    }
                }
            } catch (error) {
                console.warn("Failed to read notification record file:", error);
                this.notifyDataCache = {};
            }
        }
        return this.notifyDataCache;
    }

    /**
     * 保存通知数据，并更新缓存
     * @param data 通知数据
     */
    public async saveNotifyData(data: {
        lastNotified?: string,
        notifiedKeys?: Record<string, boolean>,
        mobileNotifications?: Record<string, Record<string, number[]>>,
        habit?: Record<string, Record<string, number[]>>
    }): Promise<void> {
        this.notifyDataCache = data;
        try {
            await this.saveData(NOTIFY_DATA_FILE, data);
        } catch (error) {
            console.error("Failed to write notification record file:", error);
            throw error;
        }
    }

    private getMobileNotifyFileName(): string {
        const id = (window as any).siyuan?.config?.system?.id || 'default';
        return `mobileNotify/${id}.json`;
    }

    /**
     * 加载当前设备的移动通知数据
     */
    public async loadMobileNotifyData(update: boolean = false): Promise<Record<string, number[]>> {
        if (update || !this.mobileNotifyDataCacheForCurrentDevice) {
            try {
                const fileName = this.getMobileNotifyFileName();
                const data = await this.loadData(fileName);
                this.mobileNotifyDataCacheForCurrentDevice = (data && typeof data === 'object') ? data : {};
            } catch (error) {
                console.warn("Failed to read mobile notification record file:", error);
                this.mobileNotifyDataCacheForCurrentDevice = {};
            }
        }
        return this.mobileNotifyDataCacheForCurrentDevice;
    }

    /**
     * 保存当前设备的移动通知数据
     */
    public async saveMobileNotifyData(data: Record<string, number[]>): Promise<void> {
        this.mobileNotifyDataCacheForCurrentDevice = data;
        try {
            const fileName = this.getMobileNotifyFileName();
            await this.saveData(fileName, data);
        } catch (error) {
            console.error("Failed to write mobile notification record file:", error);
            throw error;
        }
    }

    public async loadMobileHabitNotifyData(update: boolean = false): Promise<Record<string, number[]>> {
        try {
            const notifyData = await this.loadNotifyData(update);
            if (!notifyData.habit || typeof notifyData.habit !== 'object') {
                notifyData.habit = {};
            }
            const deviceKey = this.getNotifyDeviceKey();
            if (!notifyData.habit[deviceKey] || typeof notifyData.habit[deviceKey] !== 'object') {
                notifyData.habit[deviceKey] = {};
            }
            return notifyData.habit[deviceKey];
        } catch (error) {
            console.warn("Failed to read habit mobile notification records:", error);
            return {};
        }
    }

    public async saveMobileHabitNotifyData(data: Record<string, number[]>): Promise<void> {
        try {
            const notifyData = await this.loadNotifyData();
            if (!notifyData.habit || typeof notifyData.habit !== 'object') {
                notifyData.habit = {};
            }
            const deviceKey = this.getNotifyDeviceKey();
            notifyData.habit[deviceKey] = data || {};
            await this.saveNotifyData(notifyData);
        } catch (error) {
            console.error("Failed to write habit mobile notification records:", error);
            throw error;
        }
    }

    public async getMobileHabitNotificationIds(habitId: string): Promise<number[]> {
        try {
            const data = await this.loadMobileHabitNotifyData();
            return data[habitId] || [];
        } catch (error) {
            console.warn("Failed to get habit mobile notification ID:", error);
            return [];
        }
    }

    public async saveMobileHabitNotificationId(habitId: string, notificationId: number): Promise<void> {
        try {
            const data = await this.loadMobileHabitNotifyData();
            if (!data[habitId]) {
                data[habitId] = [];
            }
            if (!data[habitId].includes(notificationId)) {
                data[habitId].push(notificationId);
            }
            await this.saveMobileHabitNotifyData(data);
            console.log(`[MobileHabitNotification] Saved notification ID: habitId=${habitId}, notificationId=${notificationId}`);
        } catch (error) {
            console.warn("Failed to save habit mobile notification ID:", error);
        }
    }

    public async removeMobileHabitNotificationId(habitId: string, notificationId?: number): Promise<boolean> {
        try {
            const data = await this.loadMobileHabitNotifyData();
            if (!(habitId in data)) {
                return false;
            }

            if (notificationId !== undefined) {
                const ids = data[habitId];
                const index = ids.indexOf(notificationId);
                if (index > -1) {
                    ids.splice(index, 1);
                    if (ids.length === 0) {
                        delete data[habitId];
                    }
                    await this.saveMobileHabitNotifyData(data);
                    console.log(`[MobileHabitNotification] Removed notification ID record: habitId=${habitId}, notificationId=${notificationId}`);
                    return true;
                }
            } else {
                delete data[habitId];
                await this.saveMobileHabitNotifyData(data);
                console.log(`[MobileHabitNotification] Removed all notification ID records: habitId=${habitId}`);
                return true;
            }
            return false;
        } catch (error) {
            console.warn("Failed to remove habit mobile notification ID:", error);
            return false;
        }
    }

    public async clearAllMobileHabitNotificationIds(): Promise<void> {
        try {
            const data = await this.loadMobileHabitNotifyData();
            const hasNotificationIds = Object.keys(data || {}).length > 0;
            const hasPlanSnapshot = !!this.mobileHabitNotificationPlansCache && Object.keys(this.mobileHabitNotificationPlansCache).length > 0;
            if (hasNotificationIds || hasPlanSnapshot) {
                this.mobileHabitNotificationPlansCache = {};
                await this.saveMobileHabitNotifyData({});
                console.log("[MobileHabitNotification] Cleared all notification ID records for current device");
            }
        } catch (error) {
            console.warn("Failed to clear habit mobile notification ID records:", error);
        }
    }

    public async getAllMobileHabitNotificationIds(): Promise<Record<string, number[]>> {
        try {
            return await this.loadMobileHabitNotifyData();
        } catch (error) {
            console.warn("Failed to get habit mobile notification ID:", error);
            return {};
        }
    }

    /**
     * 获取当前设备的移动端通知ID列表
     * @param reminderId 提醒ID
     * @returns 通知ID数组，如果不存在则返回空数组
     */
    public async getMobileNotificationIds(reminderId: string): Promise<number[]> {
        try {
            const data = await this.loadMobileNotifyData();
            return data[reminderId] || [];
        } catch (error) {
            console.warn("Failed to get mobile notification ID:", error);
            return [];
        }
    }

    /**
     * 获取移动端通知ID（兼容旧接口，返回第一个通知ID）
     * @param reminderId 提醒ID
     * @returns 通知ID，如果不存在则返回 undefined
     * @deprecated 建议使用 getMobileNotificationIds
     */
    public async getMobileNotificationId(reminderId: string): Promise<number | undefined> {
        const ids = await this.getMobileNotificationIds(reminderId);
        return ids.length > 0 ? ids[0] : undefined;
    }

    /**
     * 保存移动端通知ID（添加到列表）
     * @param reminderId 提醒ID
     * @param notificationId 通知ID
     */
    public async saveMobileNotificationId(reminderId: string, notificationId: number): Promise<void> {
        try {
            const data = await this.loadMobileNotifyData();
            if (!data[reminderId]) {
                data[reminderId] = [];
            }
            // 避免重复添加
            if (!data[reminderId].includes(notificationId)) {
                data[reminderId].push(notificationId);
            }
            await this.saveMobileNotifyData(data);
            console.log(`[MobileNotification] Saved notification ID: reminderId=${reminderId}, notificationId=${notificationId}`);
        } catch (error) {
            console.warn("Failed to save mobile notification ID:", error);
        }
    }

    /**
     * 移除移动端通知ID记录（指定ID或全部）
     * @param reminderId 提醒ID
     * @param notificationId 可选，指定要移除的通知ID。如果不提供，则移除该提醒的所有通知ID
     * @returns 是否成功移除
     */
    public async removeMobileNotificationId(reminderId: string, notificationId?: number): Promise<boolean> {
        try {
            const data = await this.loadMobileNotifyData();
            if (!(reminderId in data)) {
                return false;
            }

            if (notificationId !== undefined) {
                // 移除指定的通知ID
                const ids = data[reminderId];
                const index = ids.indexOf(notificationId);
                if (index > -1) {
                    ids.splice(index, 1);
                    // 如果数组为空，删除该提醒的键
                    if (ids.length === 0) {
                        delete data[reminderId];
                    }
                    await this.saveMobileNotifyData(data);
                    console.log(`[MobileNotification] Removed notification ID record: reminderId=${reminderId}, notificationId=${notificationId}`);
                    return true;
                }
            } else {
                // 移除该提醒的所有通知ID
                delete data[reminderId];
                await this.saveMobileNotifyData(data);
                console.log(`[MobileNotification] Removed all notification ID records: reminderId=${reminderId}`);
                return true;
            }
            return false;
        } catch (error) {
            console.warn("Failed to remove mobile notification ID:", error);
            return false;
        }
    }

    /**
     * 清理当前设备的所有移动端通知ID记录
     */
    public async clearAllMobileNotificationIds(): Promise<void> {
        try {
            const data = await this.loadMobileNotifyData();
            const hasNotificationIds = Object.keys(data).length > 0;
            const hasPlanSnapshot = !!this.mobileNotificationPlansCache && Object.keys(this.mobileNotificationPlansCache).length > 0;
            if (hasNotificationIds || hasPlanSnapshot) {
                this.mobileNotificationPlansCache = {};
                await this.saveMobileNotifyData({});
                console.log("[MobileNotification] Cleared all notification ID records for current device");
            }
        } catch (error) {
            console.warn("Failed to clear mobile notification ID records:", error);
        }
    }

    /**
     * 清理指定设备的所有移动端通知ID记录（用于重置其他设备的数据）
     * @param deviceName 设备名称，如果不提供则使用当前设备
     */
    public async clearDeviceMobileNotificationIds(deviceName?: string): Promise<void> {
        // 由于改为单文件存储，仅支持清理当前设备
        if (!deviceName || deviceName === this.getDeviceName()) {
            await this.clearAllMobileNotificationIds();
            await this.clearAllMobileHabitNotificationIds();
        } else {
            console.warn("Directly clearing notification records for other devices is no longer supported");
        }
    }

    /**
     * 获取当前设备的所有移动端通知记录
     * @returns 所有通知记录 { reminderId: number[] }
     */
    public async getAllMobileNotificationIds(): Promise<Record<string, number[]>> {
        try {
            return await this.loadMobileNotifyData();
        } catch (error) {
            console.warn("Failed to get all mobile notification IDs:", error);
            return {};
        }
    }

    /**
     * 获取所有设备的移动端通知记录（用于管理多设备）
     * @returns 所有设备的通知记录 { deviceName: { reminderId: number[] } }
     */
    public async getAllDevicesMobileNotificationIds(): Promise<Record<string, Record<string, number[]>>> {
        try {
            const currentData = await this.loadMobileNotifyData();
            return { [this.getDeviceName()]: currentData };
        } catch (error) {
            console.warn("Failed to get mobile notification IDs for all devices:", error);
            return {};
        }
    }

    /**
     * 检查某日期是否已提醒过全天事件
     */
    public async hasNotifiedToday(date: string): Promise<boolean> {
        try {
            const notifyData = await this.loadNotifyData();
            return notifyData.lastNotified === date;
        } catch (error) {
            console.warn("Failed to check notification records:", error);
            return false;
        }
    }

    /**
     * 标记某日期已提醒全天事件
     */
    public async markNotifiedToday(date: string): Promise<void> {
        try {
            const data = await this.loadNotifyData();
            data.lastNotified = date;
            await this.saveNotifyData(data);
        } catch (error) {
            console.error("Failed to mark notification record:", error);
        }
    }

    /**
     * 检查特定的提醒Key是否已通知 (用于多窗口同步)
     */
    public async hasReminderNotified(key: string): Promise<boolean> {
        try {
            const data = await this.loadNotifyData();
            // 桌面端仅将当前分钟视为有效去重范围。
            if (!this.isInMobileApp) {
                const currentMinute = this.getCurrentLogicalMinute();
                const keyMinute = this.extractMinuteBucketFromNotifyKey(key);
                if (!keyMinute || keyMinute !== currentMinute) {
                    return false;
                }
            }
            return !!data.notifiedKeys?.[key];
        } catch (error) {
            return false;
        }
    }

    /**
     * 标记特定的提醒Key已通知
     */
    public async markReminderNotified(key: string): Promise<void> {
        try {
            const data = await this.loadNotifyData();
            if (!data.notifiedKeys) data.notifiedKeys = {};

            if (!this.isInMobileApp) {
                // 桌面端：notifiedKeys 只保存当前分钟的通知；进入下一分钟即过滤旧记录。
                const currentMinute = this.getCurrentLogicalMinute();
                const filtered: Record<string, boolean> = {};
                for (const k of Object.keys(data.notifiedKeys)) {
                    if (this.extractMinuteBucketFromNotifyKey(k) === currentMinute) {
                        filtered[k] = true;
                    }
                }
                data.notifiedKeys = filtered;
                data.notifiedKeys[key] = true;
                await this.saveNotifyData(data);
                return;
            }

            data.notifiedKeys[key] = true;

            // 清理旧日期 (只保留当天的通知记录，减少文件大小)
            const dateMatch = key.match(/\d{4}-\d{2}-\d{2}/);
            if (dateMatch) {
                const today = dateMatch[0];
                const keys = Object.keys(data.notifiedKeys);
                if (keys.length > 100) {
                    for (const k of keys) {
                        if (!k.includes(today)) {
                            delete data.notifiedKeys[k];
                        }
                    }
                }
            }

            await this.saveNotifyData(data);
        } catch (error) {
            console.error("Failed to mark reminder record:", error);
        }
    }

    /**
     * 获取当前逻辑分钟（YYYY-MM-DD_HH:MM）
     */
    private getCurrentLogicalMinute(): string {
        const today = getLogicalDateString();
        const localTime = getLocalTimeString() || '';
        const minuteMatch = localTime.match(/^(\d{2}:\d{2})/);
        const minute = minuteMatch ? minuteMatch[1] : '00:00';
        return `${today}_${minute}`;
    }

    /**
     * 从通知 key 中提取分钟桶（YYYY-MM-DD_HH:MM）
     */
    private extractMinuteBucketFromNotifyKey(key: string): string | null {
        if (!key || typeof key !== 'string') return null;
        const dateMatch = key.match(/\d{4}-\d{2}-\d{2}/);
        const timeMatch = key.match(/\d{2}:\d{2}/);
        if (!dateMatch || !timeMatch) return null;
        return `${dateMatch[0]}_${timeMatch[0]}`;
    }

    /**
     * 清理过期的移动端通知ID记录（删除不存在的提醒对应的通知ID）
     * @param validReminderIds 有效的提醒ID列表
     * @param deviceName 可选，指定设备名称，默认当前设备
     */
    public async cleanupMobileNotifications(validReminderIds: string[], deviceName?: string): Promise<void> {
        // 由于改为单文件存储，仅支持清理当前设备
        if (deviceName && deviceName !== this.getDeviceName()) {
            return;
        }

        try {
            const data = await this.loadMobileNotifyData();
            const validIdSet = new Set(validReminderIds);
            const keysToDelete: string[] = [];

            for (const reminderId of Object.keys(data)) {
                if (!validIdSet.has(reminderId)) {
                    keysToDelete.push(reminderId);
                }
            }

            if (keysToDelete.length > 0) {
                for (const key of keysToDelete) {
                    delete data[key];
                }
                await this.saveMobileNotifyData(data);
                console.log(`[MobileNotification] Cleared ${keysToDelete.length} expired notification ID records for current device`);
            }
        } catch (error) {
            console.warn("Failed to clear expired mobile notification IDs:", error);
        }
    }

    async onload() {
        const trackSync = (event: CustomEvent) => {
            if (event.detail?.cmd === 'syncing') this.taskSync.onSyncing(event.detail.code);
        };
        this.eventBus.on('ws-main', trackSync);
        this.addCleanup(() => {
            this.eventBus.off('ws-main', trackSync);
            this.taskSync.release();
        });
        // 初始化移动端（手机+平板）检测
        this.isInMobileApp = isInMobileApp();


        // 添加自定义图标
        registerCustomIcons(this);
        // 先初始化 UI，避免加载数据记录异常/耗时影响 Dock 注册
        setPluginInstance(this);
        // UI 注册期间就可能收到更新事件，先准备文档按钮管理器。
        this.taskNoteDOM = new TaskNoteDOMManager(this);
        await this.initializeUI();
        if (this.storageDisposed) return;
        // 目录快照仅用于后续 onDataChanged 增量比对，后台初始化不阻塞插件启动与侧栏首屏。
        void this.pluginDataChanges?.scan().then(snapshot => {
            if (!this.storageDisposed && !this.pluginDataBaselineReady) {
                this.pluginDataChanges.commit(snapshot);
                this.pluginDataBaselineReady = true;
            }
        }).catch(error => {
            console.warn('Failed to initialize plugin data snapshot:', error);
        });
        // 数据加载
        await this.loadSettings();
        if (this.storageDisposed) return;
        const taskNoteWarmupTimer = window.setTimeout(() => {
            if (this.storageDisposed) return;
            void Promise.allSettled([
                this.loadReminderData(),
                this.loadProjectData(),
                this.loadHabitData(),
                this.loadHabitGroupData(),
                this.loadHolidayData(),
            ]);
        }, 800);
        this.addCleanup(() => clearTimeout(taskNoteWarmupTimer));
        // 延迟检查版本更新提醒，避免启动瞬间争抢首屏数据连接
        const changelogTimer = window.setTimeout(() => {
            if (this.storageDisposed) return;
            ChangelogUtils.checkAndNotify(this);
        }, 1500);
        this.addCleanup(() => clearTimeout(changelogTimer));

        // 后台初始化番茄钟记录管理器，失败也不阻断插件主流程
        const pomodoroRecordManager = PomodoroRecordManager.getInstance(this);
        pomodoroRecordManager.initialize().catch((error: any) => {
            console.warn("Failed to initialize pomodoro records (task panels remain available):", error);
        });

        this.categoryManager = CategoryManager.getInstance(this);
        // 初始化上次番茄钟设置缓存与核心分类/项目并行执行
        const [pomodoroSettings] = await Promise.all([
            this.getPomodoroSettings(),
            this.categoryManager.initialize(),
            ProjectManager.getInstance(this).initialize(),
        ]);
        if (this.storageDisposed) return;
        this.lastPomodoroSettings = pomodoroSettings;

        // 处理文档中的项目看板链接：siyuan://plugins/<插件名>/project-kanban?projectId=<项目ID>
        const handleOpenSiYuanUrlPlugin = (event: CustomEvent<{ url: string }>) => {
            try {
                const url = new URL(event.detail?.url || '');
                const pathSegments = url.pathname
                    .split('/')
                    .filter(Boolean)
                    .map(segment => decodeURIComponent(segment));
                if (pathSegments[0] !== this.name || pathSegments[1] !== 'project-kanban') {
                    return;
                }

                const projectId = (url.searchParams.get('projectId') || '').trim();
                const project = projectId
                    ? ProjectManager.getInstance(this).getProjectById(projectId)
                    : undefined;
                if (!project) {
                    showMessage(i18n('projectNotExist') || '项目记录不存在');
                    return;
                }

                this.openProjectKanbanTab(project.id, project.name || i18n('unnamedProject') || '未命名项目');
            } catch (error) {
                console.error("Failed to open project kanban link:", error);
                showMessage(i18n('openProjectKanbanFailed') || '打开项目看板失败');
            }
        };
        this.eventBus.on('open-siyuan-url-plugin', handleOpenSiYuanUrlPlugin);
        this.addCleanup(() => this.eventBus.off('open-siyuan-url-plugin', handleOpenSiYuanUrlPlugin));

        // 监听来自内核的更新通知以触发前端数据重载及UI更新
        if (this.kernel?.rpc) {
            const onDataUpdated = async (params: any) => {
                const path = params?.path;
                console.log('[plugin] data updated from kernel:', path);
                const normalizedPath = typeof path === 'string' ? path.replace(/\\/g, '/') : '';
                
                try {
                    if (normalizedPath === 'categories.json') {
                        await this.loadCategories(true);
                        await CategoryManager.getInstance(this).loadCategories();
                        window.dispatchEvent(new CustomEvent('projectUpdated'));
                    } else if (normalizedPath === 'project.json') {
                        await this.loadProjectData(true);
                        await ProjectManager.getInstance(this).loadProjects();
                        window.dispatchEvent(new CustomEvent('projectUpdated'));
                    } else if (normalizedPath === 'project_folders.json') {
                        await ProjectFolderManager.getInstance(this).loadFolders();
                        window.dispatchEvent(new CustomEvent('projectUpdated'));
                    } else if (normalizedPath === STATUSES_DATA_FILE) {
                        await StatusManager.getInstance(this).loadStatuses();
                        window.dispatchEvent(new CustomEvent('projectUpdated'));
                    } else if (normalizedPath === 'reminder.json') {
                        await this.loadReminderData(true);
                        window.dispatchEvent(new CustomEvent('reminderUpdated'));
                    } else if (normalizedPath.startsWith('notes/')) {
                        const noteId = normalizedPath.match(/^notes\/(.+)\.md$/)?.[1];
                        invalidateTaskNoteCache(noteId || undefined);
                        window.dispatchEvent(new CustomEvent('reminderUpdated'));
                    } else if (normalizedPath === 'habit.json' || normalizedPath.startsWith('habitCheckin/')) {
                        await this.loadHabitData(true);
                        await this.loadHabitGroupData(true);
                        await HabitGroupManager.getInstance().initialize(true);
                        window.dispatchEvent(new CustomEvent('habitUpdated'));
                        window.dispatchEvent(new CustomEvent('reminderUpdated'));
                    } else if (normalizedPath.startsWith('pomodoroRecords/')) {
                        const date = normalizedPath.match(/^pomodoroRecords\/(\d{4}-\d{2}-\d{2})\.json$/)?.[1];
                        if (date) this.queuePomodoroRefresh(date);
                    }
                } catch (e) {
                    console.error('[plugin] failed to process data update from kernel:', e);
                }
            };
            this.kernel.rpc.bind('data-updated', onDataUpdated);
            this.addCleanup(() => {
                if (this.kernel?.rpc) {
                    this.kernel.rpc.unbind('data-updated', onDataUpdated);
                }
            });
        }


        // 添加用户交互监听器来启用音频
        this.enableAudioOnUserInteraction();


        // 监听设置变更，动态显示/隐藏侧边停靠栏
        const onSettingsUpdated = async (event?: Event) => {
            try {
                if ((event as CustomEvent)?.detail?.fromPomodoroRandomRestToggle) {
                    const pomodoroSettings = await this.getPomodoroSettings();
                    if (this.storageDisposed) return;
                    this.lastPomodoroSettings = pomodoroSettings;
                    const currentPomodoro = PomodoroManager.getInstance().getCurrentPomodoroTimer();
                    if (currentPomodoro && typeof currentPomodoro.applyRestSettings === 'function') {
                        if (typeof currentPomodoro.isWindowActive === 'function' && !currentPomodoro.isWindowActive()) {
                            PomodoroManager.getInstance().cleanupInactiveTimer();
                        } else {
                            try {
                                currentPomodoro.applyRestSettings(pomodoroSettings, { syncEnabled: true });
                            } catch (e) {
                                console.warn("Failed to sync random microbreak setting to standalone pomodoro window:", e);
                            }
                        }
                    }
                    for (const [, view] of this.tabViews) {
                        if (view && typeof view.applyRestSettings === 'function') {
                            try {
                                if (typeof view.isWindowActive === 'function' && !view.isWindowActive()) continue;
                                view.applyRestSettings(pomodoroSettings, { syncEnabled: true });
                            } catch (e) {
                                console.warn("Failed to sync random microbreak setting to tab pomodoro:", e);
                            }
                        }
                    }
                    return;
                }
                const settings = await this.loadSettings();
                if (this.storageDisposed) return;
                const isMobile = getFrontend().endsWith('mobile');
                if (!isMobile || settings.enableProjectDock !== false) this.ensureProjectDockRegistered();
                if (!isMobile || settings.enableReminderDock !== false) this.ensureReminderDockRegistered();
                if (!isMobile || settings.enableHabitDock !== false) this.ensureHabitDockRegistered();
                if (!isMobile || settings.enableCalendarDock !== false) this.ensureCalendarDockRegistered();
                this.toggleDockVisibility('TN_project_dock', settings.enableProjectDock !== false);
                this.toggleDockVisibility('TN_reminder_dock', settings.enableReminderDock !== false);
                this.toggleDockVisibility('TN_habit_dock', settings.enableHabitDock !== false);
                this.toggleDockVisibility('TN_calendar_dock', settings.enableCalendarDock !== false);

                // 根据设置动态显示/隐藏日历视图顶栏按钮（桌面端）
                if (!isMobile) {
                    if (settings.enableCalendarTopBar !== false) {
                        if (!this.calendarTopBarEl) {
                            this.calendarTopBarEl = this.addTopBar({
                                icon: 'iconTNCalendar',
                                title: i18n('calendarView'),
                                callback: () => this.openCalendarTab(),
                                position: 'left'
                            });
                        } else {
                            this.calendarTopBarEl.style.display = '';
                        }
                    } else if (this.calendarTopBarEl) {
                        this.calendarTopBarEl.style.display = 'none';
                    }
                }

                this.syncPomodoroTopBar(settings);
                await this.mobileTaskShortcut?.sync(settings);
                // 同步刷新徽章（显示/隐藏数字）
                this.updateBadges();
                this.updateProjectBadges();
                this.updateHabitBadges();
                this.taskNoteDOM.updateOutlinePrefixes();
                try {
                    window.dispatchEvent(new CustomEvent('reminderUpdated'));
                    window.dispatchEvent(new CustomEvent('habitUpdated'));
                } catch (err) {
                    console.warn('Dispatch reminder/habit update event failed:', err);
                }
                // 更新所有打开的番茄钟实例，使其应用新的番茄钟设置
                try {
                    const pomodoroSettings = await this.getPomodoroSettings();
                    const prev = this.lastPomodoroSettings || {};
                    const next = pomodoroSettings || {};
                    const restFields = [
                        'randomRestEnabled', 'randomRestMinInterval', 'randomRestMaxInterval', 'randomRestBreakDuration',
                        'randomRestSounds', 'randomRestEndSound', 'randomRestSystemNotification', 'randomRestPopupWindow',
                        'randomRestVolume', 'randomRestEndVolume', 'randomRestShowCloseButton',
                        'pomodoroShortBreakPopupWindow', 'pomodoroLongBreakPopupWindow'
                    ];
                    const corePomodoroFields = [
                        'workDuration', 'breakDuration', 'longBreakDuration', 'longBreakInterval', 'autoMode',
                        'workVolume', 'breakVolume', 'longBreakVolume',
                        'dailyFocusGoal', 'pomodoroMiniWindowStyle',
                        'pomodoroCompletionNotePopup', 'pomodoroEndSoundLoop'
                    ];
                    const randomRestEnabledChanged = String(prev.randomRestEnabled) !== String(next.randomRestEnabled);
                    const restChanged = restFields.some(f => String(prev[f]) !== String(next[f]));
                    const coreChanged = corePomodoroFields.some(f => String(prev[f]) !== String(next[f]));
                    this.lastPomodoroSettings = pomodoroSettings;

                    const currentPomodoro = PomodoroManager.getInstance().getCurrentPomodoroTimer();

                    if (!restChanged && !coreChanged) {
                        return;
                    }

                    // 仅同步休息设置，保留正在运行的计时和背景音。
                    if (restChanged && !coreChanged) {
                        let updatedCount = 0;
                        if (currentPomodoro && typeof currentPomodoro.applyRestSettings === 'function') {
                            if (typeof currentPomodoro.isWindowActive === 'function' && !currentPomodoro.isWindowActive()) {
                                PomodoroManager.getInstance().cleanupInactiveTimer();
                            } else {
                                try {
                                    currentPomodoro.applyRestSettings(pomodoroSettings, {
                                        syncEnabled: randomRestEnabledChanged
                                    });
                                    updatedCount++;
                                } catch (e) {
                                    console.warn("Failed to apply rest settings to standalone pomodoro window:", e);
                                    if (e?.message?.includes('destroyed') || e?.message?.includes('Object has been destroyed')) {
                                        PomodoroManager.getInstance().cleanupInactiveTimer();
                                    }
                                }
                            }
                        }

                        for (const [, view] of this.tabViews) {
                            if (view && typeof view.applyRestSettings === 'function') {
                                try {
                                    if (typeof view.isWindowActive === 'function' && !view.isWindowActive()) {
                                        continue;
                                    }
                                    view.applyRestSettings(pomodoroSettings, {
                                        syncEnabled: randomRestEnabledChanged
                                    });
                                    updatedCount++;
                                } catch (e) {
                                    console.warn("Failed to apply rest settings to tab pomodoro:", e);
                                }
                            }
                        }

                        if (updatedCount > 0) {
                            try { showMessage(i18n('pomodoroSettingsApplied') || '番茄钟设置已应用到打开的计时器', 1500); } catch (e) { }
                        }
                    } else {
                        // 有实例且核心番茄钟设置发生改变，进行更新
                        let updatedCount = 0;
                        if (currentPomodoro && typeof currentPomodoro.getCurrentState === 'function' && typeof currentPomodoro.updateState === 'function') {
                            // 先检查窗口是否仍然存在，避免操作已销毁的 BrowserWindow
                            if (typeof currentPomodoro.isWindowActive === 'function' && !currentPomodoro.isWindowActive()) {
                                // 窗口已失效，清理引用，不再尝试更新
                                PomodoroManager.getInstance().cleanupInactiveTimer();
                            } else {
                                try {
                                    const state = currentPomodoro.getCurrentState();
                                    // 强制更新，即使正在运行
                                    const reminder = { id: state.reminderId, title: state.reminderTitle };
                                    await currentPomodoro.updateState(reminder, pomodoroSettings, state.isCountUp, state, true, true);
                                    updatedCount++;
                                } catch (e) {
                                    console.warn("Failed to update standalone pomodoro window settings:", e);
                                    // 如果是 BrowserWindow 已销毁导致的错误，清理引用
                                    if (e?.message?.includes('destroyed') || e?.message?.includes('Object has been destroyed')) {
                                        PomodoroManager.getInstance().cleanupInactiveTimer();
                                    }
                                }
                            }
                        }

                        for (const [, view] of this.tabViews) {
                            if (view && typeof view.updateState === 'function' && typeof view.getCurrentState === 'function') {
                                try {
                                    // 同样检查 Tab 中的番茄钟窗口是否有效
                                    if (typeof view.isWindowActive === 'function' && !view.isWindowActive()) {
                                        continue;
                                    }
                                    const state = view.getCurrentState();
                                    // 强制更新，即使正在运行
                                    const reminder = { id: state.reminderId, title: state.reminderTitle };
                                    await view.updateState(reminder, pomodoroSettings, state.isCountUp, state, true, true);
                                    updatedCount++;
                                } catch (e) {
                                    console.warn("Failed to update tab pomodoro settings:", e);
                                }
                            }
                        }

                        // 仅在至少有一个实例实际被更新时提示用户（跳过运行中计时器时不提示）
                        if (updatedCount > 0) {
                            try { showMessage(i18n('pomodoroSettingsApplied') || '番茄钟设置已应用到打开的计时器', 1500); } catch (e) { }
                        }
                    }
                } catch (err2) {
                    console.warn("Error updating pomodoro timer settings:", err2);
                }

                // 处理ICS同步设置变更
                await handleIcsSyncSettingsChange(this, settings);
            } catch (err) {
                console.warn("Failed to handle settings changes:", err);
            }
        };
        window.addEventListener('reminderSettingsUpdated', onSettingsUpdated);
        this.addCleanup(() => {
            window.removeEventListener('reminderSettingsUpdated', onSettingsUpdated);
            this.coordinatorChannel?.close();
        });

        // 监听文档树右键菜单事件
        const handleDocTreeMenu = this.handleDocumentTreeMenu.bind(this);
        this.eventBus.on('open-menu-doctree', handleDocTreeMenu);
        this.addCleanup(() => this.eventBus.off('open-menu-doctree', handleDocTreeMenu));

        // 初始化当前逻辑日期
        this.currentLogicalDate = getLogicalDateString();

        // 执行数据迁移
        await performDataMigration(this);
        if (this.storageDisposed) return;

        // 初始化多窗口协调器
        this.initCoordinator();

        // 云端同步不占用思源等待 onload 的关键路径；禁用时取消未开始的任务。
        const icsStartupTimer = setTimeout(() => {
            if (this.storageDisposed) return;
            void Promise.allSettled([initIcsSync(this), initIcsSubscriptionSync(this)]).then(results => {
                for (const result of results) {
                    if (result.status === 'rejected') console.warn('Failed to initialize ICS sync:', result.reason);
                }
            });
        }, 0);
        this.addCleanup(() => clearTimeout(icsStartupTimer));

        const frontend = getFrontend();
        const isBrowser = frontend.startsWith('browser');

        // // 为了测试NotificationDialog和showReminderSystemNotification能否在手机上显示，onload就显示测试数据
        // setTimeout(() => {
        //     const testReminder = {
        //         id: 'test-reminder-id',
        //         blockId: 'test-block-id',
        //         title: '测试提醒(用于手机端测试)',
        //         note: '这是一条测试通知内容，验证在手机端是否能正常显示NotificationDialog。',
        //         priority: 'high',
        //         date: this.currentLogicalDate || new Date().toISOString().split('T')[0],
        //         categoryName: '测试分类',
        //         categoryColor: '#ff0000',
        //         time: '12:00',
        //         isAllDay: false
        //     };
        //     NotificationDialog.show(testReminder);
        //     this.showReminderSystemNotification('测试系统通知标题', '测试系统通知内容，用于手机端测试', testReminder);
        // }, 3000);

        if (!this.isInMobileApp && !isBrowser) {
            // 尝试恢复已存在的番茄钟独立窗口
            // 先询问其他窗口是否已有活跃番茄钟，避免多窗口同时恢复导致重复计时
            import("./components/panel/PomodoroTimer").then(async ({ PomodoroTimer }) => {
                try {
                    if (this.storageDisposed) return;
                    const hasActiveInOtherWindow = await new Promise<boolean>(resolve => {
                        const finish = (active: boolean) => {
                            clearTimeout(timeout);
                            this.coordinatorChannel.removeEventListener('message', handler);
                            resolve(active);
                        };
                        const timeout = setTimeout(() => finish(false), 500);
                        const handler = (event: MessageEvent) => {
                            if (event.data?.type === 'pomodoroActiveConfirm') {
                                finish(true);
                            }
                        };
                        this.coordinatorChannel.addEventListener('message', handler);
                        this.coordinatorChannel.postMessage({ type: 'pomodoroQueryActive' });
                        this.addCleanup(() => finish(false));
                    });
                    if (this.storageDisposed) return;
                    if (hasActiveInOtherWindow) {
                        console.log("[PomodoroRecovery] Another window has an active pomodoro timer; skipping recovery in this window");
                        return;
                    }
                    const settings = await this.getPomodoroSettings();
                    if (this.storageDisposed) return;
                    const timer = await PomodoroTimer.recoverOrphanedWindow(this, settings);
                    if (timer) {
                        PomodoroManager.getInstance().setCurrentPomodoroTimer(timer);
                    }
                } catch (e) {
                    console.warn("Failed to recover standalone pomodoro window:", e);
                }
            });
        }


    }

    private enableAudioOnUserInteraction() {
        const enableAudio = async () => {
            if (this.audioEnabled) return;

            try {
                // 预加载音频文件
                const soundPath = await this.getNotificationSound();
                if (soundPath) {
                    const resolved = await resolveAudioPath(soundPath);
                    this.preloadedAudio = new Audio(resolved);
                    this.preloadedAudio.volume = 0; // 很小的音量进行预加载
                    await this.preloadedAudio.play();
                    this.preloadedAudio.pause();
                    this.preloadedAudio.currentTime = 0;
                    // 在预加载音频上设置 ended 处理，确保状态能被正确重置
                    this.preloadedAudio.onended = () => {
                        this.isPlayingNotificationSound = false;
                    };
                    this.preloadedAudio.volume = 1; // 恢复正常音量
                    this.audioEnabled = true;
                }
            } catch (error) {
                // console.warn('Audio preload failed; using silent mode:', error);
                this.audioEnabled = false;
            }
        };

        // 监听多种用户交互事件
        const events = ['click', 'touchstart', 'keydown'];
        const handleUserInteraction = () => {
            enableAudio();
            // 移除事件监听器，只需要启用一次
            events.forEach(event => {
                document.removeEventListener(event, handleUserInteraction);
            });
        };

        events.forEach(event => {
            document.addEventListener(event, handleUserInteraction, { once: true });
        });
        this.addCleanup(() => {
            events.forEach(event => {
                document.removeEventListener(event, handleUserInteraction);
            });
        });
    }


    // 重写 openSetting 方法
    async openSetting(initialGroup: string = '') {
        const isMobile = getFrontend().endsWith('mobile');
        let dialog = new Dialog({
            title: i18n("settingsPanel"),
            content: `<div id="SettingPanel" style="height: 100%;"></div>`,
            width: "min(900px, 95%)",
            height: isMobile ? "90vh" : "80vh",
            destroyCallback: () => {
                pannel.$destroy();
            }
        });

        let pannel = new SettingPanelComponent({
            target: dialog.element.querySelector("#SettingPanel"),
            props: {
                plugin: this,
                initialGroup
            }
        });
    }

    public openVipDialog() {
        showVipDialog(this);
    }

    // 加载设置的封装函数（支持并发去重与 VIP 数据并行加载）
    async loadSettings(update: boolean = false) {
        if (!update && this.settings) {
            return this.settings;
        }

        return this.dedupeDataLoad('settings', update, async () => {
            // 并行读取设置文件与 VIP 授权文件，避免串行等待
            const [rawSettings] = await Promise.all([
                this.loadData(SETTINGS_FILE),
                this.loadVipData(),
            ]);
            const data = rawSettings || {};
            const isFreshInstall = !data || Object.keys(data).length === 0;

            // 新安装用户默认视为已完成迁移，避免首次启动因迁移写入 settings 文件。
            const defaultDatatransfer = isFreshInstall
                ? {
                    ...DEFAULT_SETTINGS.datatransfer,
                    bindblockAddAttr: true,
                    termTypeTransfer: true,
                    randomRestTransfer: true,
                    audioFileTransfer: true,
                    habitCheckinTransfer: true,
                    pomodoroRecordTransfer: true,
                    reminderSkipWeekendModeTransfer: true,
                    filterSettingsFileTransfer: true,
                    repeatInstanceStateTransfer: true,
                    taskNotesSplitTransfer: true,
                }
                : { ...DEFAULT_SETTINGS.datatransfer };

            // 合并默认设置和用户设置，确保所有设置项都有值
            const settings = {
                ...DEFAULT_SETTINGS,
                ...data,
                datatransfer: {
                    ...defaultDatatransfer,
                    ...(data.datatransfer || {}),
                },
            };

            settings.icsReminderVisibility = getIcsReminderVisibility(data);

            // 旧版子菜单模式统一迁移为置底，只保留一个手动排序方向。
            settings.taskListSortMenuMode = settings.taskListSortMenuMode === 'top' ? 'top' : 'bottom';

            const rawWeekendMode = Object.prototype.hasOwnProperty.call(data, 'reminderSkipWeekendMode')
                ? normalizeReminderSkipWeekendMode(data.reminderSkipWeekendMode)
                : undefined;
            settings.reminderSkipWeekendMode = rawWeekendMode ||
                normalizeReminderSkipWeekendMode(data.reminderSkipWeekends) ||
                'none';
            settings.timedTaskAdvanceReminders = normalizeTimedTaskAdvanceReminders(data.timedTaskAdvanceReminders);

            // 确保 weekStartDay 在加载后是数字（可能以字符串形式保存）
        if (typeof settings.weekStartDay === 'string') {
            const parsed = parseInt(settings.weekStartDay, 10);
            settings.weekStartDay = isNaN(parsed) ? DEFAULT_SETTINGS.weekStartDay : parsed;
        }
        // 兼容旧设置中使用数字 hour 的情况，将其转换为 HH:MM 格式字符串
        if (typeof settings.dailyNotificationTime === 'number') {
            const hours = Math.max(0, Math.min(23, Math.floor(settings.dailyNotificationTime)));
            settings.dailyNotificationTime = (hours < 10 ? '0' : '') + hours.toString() + ':00';
        }
        if (typeof settings.dailyNotificationTime === 'string') {
            // Normalize formats like '8' -> '08:00', '8:5' -> '08:05'
            const raw = settings.dailyNotificationTime;
            const m = raw.match(/^(\d{1,2})(?::(\d{1,2}))?$/);
            if (m) {
                const h = Math.max(0, Math.min(23, parseInt(m[1], 10) || 0));
                const min = Math.max(0, Math.min(59, parseInt(m[2] || '0', 10) || 0));
                settings.dailyNotificationTime = (h < 10 ? '0' : '') + h.toString() + ':' + (min < 10 ? '0' : '') + min.toString();
            } else {
                // 如果无法解析，则回退到默认字符串
                settings.dailyNotificationTime = DEFAULT_SETTINGS.dailyNotificationTime as any;
            }
        }
        if (settings.mobileTaskShortcutPosition !== 'left' && settings.mobileTaskShortcutPosition !== 'right') {
            settings.mobileTaskShortcutPosition = 'right';
        }
        if (settings.mobileTaskShortcutBadgeMode !== 'merged' && settings.mobileTaskShortcutBadgeMode !== 'separate') {
            settings.mobileTaskShortcutBadgeMode = 'separate';
        }
        settings.reminderWebhookEnabled = settings.reminderWebhookEnabled === true;
        Object.assign(settings, normalizeEmailSettings({ ...settings, reminderEmailTransport: data.reminderEmailTransport }));
        settings.reminderWebhookUrl = typeof settings.reminderWebhookUrl === 'string'
            ? settings.reminderWebhookUrl.trim()
            : '';
        settings.reminderWebhookJsonTemplate = typeof settings.reminderWebhookJsonTemplate === 'string'
            ? settings.reminderWebhookJsonTemplate
            : '';
        const oldDefaultWebhookTemplate = '{\n    "msg_type": "text",\n    "content": {\n        "text": "${message}"\n    }\n}';
        if (settings.reminderWebhookJsonTemplate === oldDefaultWebhookTemplate) {
            settings.reminderWebhookJsonTemplate = WEBHOOK_JSON_TEMPLATES.feishu;
        }
        settings.reminderWebhookJsonType = Object.prototype.hasOwnProperty.call(data, 'reminderWebhookJsonType')
            ? normalizeReminderWebhookJsonType(settings.reminderWebhookJsonType)
            : inferReminderWebhookJsonType(settings.reminderWebhookJsonTemplate);
        settings.habitMemoSyncTemplate = typeof settings.habitMemoSyncTemplate === 'string'
            ? settings.habitMemoSyncTemplate
            : DEFAULT_SETTINGS.habitMemoSyncTemplate;
        if (typeof settings.todayStartTime === 'number') {
            const hours = Math.max(0, Math.min(23, Math.floor(settings.todayStartTime)));
            settings.todayStartTime = (hours < 10 ? '0' : '') + hours.toString() + ':00';
        }
        if (typeof settings.todayStartTime === 'string') {
            const raw = settings.todayStartTime;
            const m = raw.match(/^(\d{1,2})(?::(\d{1,2}))?$/);
            if (m) {
                const h = Math.max(0, Math.min(23, parseInt(m[1], 10) || 0));
                const min = Math.max(0, Math.min(59, parseInt(m[2] || '0', 10) || 0));
                settings.todayStartTime = (h < 10 ? '0' : '') + h.toString() + ':' + (min < 10 ? '0' : '') + min.toString();
            } else {
                settings.todayStartTime = DEFAULT_SETTINGS.todayStartTime as any;
            }
        }
        if (typeof settings.calendarCollapseStartTime === 'string') {
            const raw = settings.calendarCollapseStartTime;
            const m = raw.match(/^(\d{1,2})(?::(\d{1,2}))?$/);
            if (m) {
                const h = Math.max(0, Math.min(24, parseInt(m[1], 10) || 0));
                const min = Math.max(0, Math.min(59, parseInt(m[2] || '0', 10) || 0));
                settings.calendarCollapseStartTime = (h < 10 ? '0' : '') + h.toString() + ':' + (min < 10 ? '0' : '') + min.toString();
            } else {
                settings.calendarCollapseStartTime = DEFAULT_SETTINGS.calendarCollapseStartTime;
            }
        } else {
            settings.calendarCollapseStartTime = DEFAULT_SETTINGS.calendarCollapseStartTime;
        }
        if (typeof settings.calendarCollapseEndTime === 'string') {
            const raw = settings.calendarCollapseEndTime;
            const m = raw.match(/^(\d{1,2})(?::(\d{1,2}))?$/);
            if (m) {
                const h = Math.max(0, Math.min(24, parseInt(m[1], 10) || 0));
                const min = Math.max(0, Math.min(59, parseInt(m[2] || '0', 10) || 0));
                settings.calendarCollapseEndTime = (h < 10 ? '0' : '') + h.toString() + ':' + (min < 10 ? '0' : '') + min.toString();
            } else {
                settings.calendarCollapseEndTime = DEFAULT_SETTINGS.calendarCollapseEndTime;
            }
        } else {
            settings.calendarCollapseEndTime = DEFAULT_SETTINGS.calendarCollapseEndTime;
        }
        if (Array.isArray(settings.pomodoroDurationPresets)) {
            const seen = new Set<number>();
            settings.pomodoroDurationPresets = settings.pomodoroDurationPresets
                .map((item: any) => Number(item))
                .filter((item: number) => Number.isInteger(item) && item > 0)
                .filter((item: number) => {
                    if (seen.has(item)) return false;
                    seen.add(item);
                    return true;
                });
        } else {
            settings.pomodoroDurationPresets = [...DEFAULT_SETTINGS.pomodoroDurationPresets];
        }
        if (!settings.audioFileLists) settings.audioFileLists = {};
        if (!settings.audioFileLists.taskCompleteSound) {
            settings.audioFileLists.taskCompleteSound = [...DEFAULT_SETTINGS.audioFileLists.taskCompleteSound];
        }
        if (!settings.audioSelected) settings.audioSelected = {};
        if (!settings.audioSelected.taskCompleteSound) {
            settings.audioSelected.taskCompleteSound = DEFAULT_SETTINGS.audioSelected.taskCompleteSound;
        }
        if (settings.taskCompleteSoundEnabled === undefined) {
            settings.taskCompleteSoundEnabled = DEFAULT_SETTINGS.taskCompleteSoundEnabled;
        }
        if (settings.taskCompleteVolume === undefined) {
            settings.taskCompleteVolume = DEFAULT_SETTINGS.taskCompleteVolume;
        }
        setDayStartTime(settings.todayStartTime);
        setSingleDateDefaultRole(settings.singleDateDefaultRole);
        this.settings = settings;
        return settings;
        });
    }

    /**
     * 保存设置数据，并更新缓存
     * @param settings 设置数据
     */
    public async saveSettings(settings: any): Promise<void> {
        const oldGlobalEnabled = this.settings?.enableGlobalTaskListAutoSort === true;
        const oldDirection = this.settings?.taskListSortMenuMode === 'top' ? 'top' : 'bottom';
        const oldAdvanceReminders = JSON.stringify(normalizeTimedTaskAdvanceReminders(this.settings?.timedTaskAdvanceReminders));
        const oldSkipWeekendMode = this.settings?.reminderSkipWeekendMode;
        const oldSkipHolidays = this.settings?.reminderSkipHolidays === true;
        settings.taskListSortMenuMode = settings.taskListSortMenuMode === 'top' ? 'top' : 'bottom';
        settings.timedTaskAdvanceReminders = normalizeTimedTaskAdvanceReminders(settings.timedTaskAdvanceReminders);
        await this.saveData(SETTINGS_FILE, settings);
        this.settings = settings;
        if (settings.enableGlobalTaskListAutoSort === true &&
            (!oldGlobalEnabled || oldDirection !== settings.taskListSortMenuMode)) {
            void this.taskListAutoSorter?.reconcileGlobal().catch(error => {
                console.error('Failed to initially sort existing task lists:', error);
                showMessage(i18n('taskListSortFailed'), 5000, 'error');
            });
        }
        const reminderRuleChanged =
            oldAdvanceReminders !== JSON.stringify(settings.timedTaskAdvanceReminders) ||
            oldSkipWeekendMode !== settings.reminderSkipWeekendMode ||
            oldSkipHolidays !== (settings.reminderSkipHolidays === true);
        if (this.isInMobileApp && reminderRuleChanged) {
            void this.queueMobileNotificationRebuild();
        }
        void this.kernel.rpc.call['refresh-reminder-schedule']().catch(() => {});
    }

    /**
     * 合并用户音频列表与默认内置声音，并过滤掉已删除项，同时保持内置声音的排序
     */
    private getMergedAudioFileList(settings: any, key: string): string[] {
        const userList: AudioFileItem[] = settings.audioFileLists?.[key] ?? [];
        const defaultList: AudioFileItem[] = (DEFAULT_SETTINGS.audioFileLists as any)[key] ?? [];

        const result: AudioFileItem[] = [];
        const processedPath = new Set<string>();

        // 1. 遍历默认列表，保持其原有顺序
        for (const defItem of defaultList) {
            const userEntry = userList.find(i => i.path === defItem.path);
            if (userEntry) {
                result.push(userEntry);
                processedPath.add(defItem.path);
                // 查找是否有针对此项的替换项（下载到本地后的版本）
                const replacement = userList.find(i => i.replaces === defItem.path);
                if (replacement) {
                    result.push(replacement);
                    processedPath.add(replacement.path);
                }
            } else {
                result.push({ ...defItem });
            }
        }

        // 2. 追加用户完全自定义的项（上传的
        for (const userItem of userList) {
            if (!processedPath.has(userItem.path)) {
                result.push(userItem);
            }
        }

        return result.filter(i => !i.removed).map(i => i.path);
    }

    // 获取番茄钟设置
    async getPomodoroSettings(currentSettings?: any) {
        const settings = currentSettings || await this.loadSettings();
        return {
            workDuration: settings.pomodoroWorkDuration,
            breakDuration: settings.pomodoroBreakDuration,
            longBreakDuration: settings.pomodoroLongBreakDuration,
            longBreakInterval: Math.max(1, settings.pomodoroLongBreakInterval),
            autoMode: settings.pomodoroAutoMode,
            globalWindowEnabled: settings.pomodoroGlobalWindow === true,
            workSound: settings.audioSelected?.pomodoroWorkSound || '',
            breakSound: settings.audioSelected?.pomodoroBreakSound || '',
            longBreakSound: settings.audioSelected?.pomodoroLongBreakSound || '',
            workEndSound: settings.audioSelected?.pomodoroWorkEndSound || '',
            breakEndSound: settings.audioSelected?.pomodoroBreakEndSound || '',
            workVolume: Math.max(0, Math.min(1, settings.workVolume ?? 0.5)),
            breakVolume: Math.max(0, Math.min(1, settings.breakVolume ?? 0.5)),
            longBreakVolume: Math.max(0, Math.min(1, settings.longBreakVolume ?? 0.5)),
            workEndVolume: Math.max(0, Math.min(1, settings.workEndVolume ?? 1)),
            breakEndVolume: Math.max(0, Math.min(1, settings.breakEndVolume ?? 1)),
            randomRestVolume: Math.max(0, Math.min(1, settings.randomRestVolume ?? 1)),
            randomRestEndVolume: Math.max(0, Math.min(1, settings.randomRestEndVolume ?? 1)),
            systemNotification: settings.pomodoroSystemNotification, // 新增
            randomRestEnabled: settings.randomRestEnabled,
            randomRestMinInterval: Math.max(1, settings.randomRestMinInterval),
            randomRestMaxInterval: Math.max(1, settings.randomRestMaxInterval),
            randomRestBreakDuration: Math.max(1, settings.randomRestBreakDuration),
            randomRestSounds: settings.audioSelected?.randomRestSounds || '',
            randomRestEndSound: settings.audioSelected?.randomRestEndSound || '',
            randomRestSystemNotification: settings.randomRestSystemNotification, // 新增
            dailyFocusGoal: settings.dailyFocusGoal,
            randomRestPopupWindow: settings.randomRestPopupWindow,
            randomRestShowCloseButton: settings.randomRestShowCloseButton !== false,
            pomodoroEndPopupWindow: settings.pomodoroEndPopupWindow,
            pomodoroShortBreakPopupWindow: settings.pomodoroShortBreakPopupWindow === true,
            pomodoroLongBreakPopupWindow: settings.pomodoroLongBreakPopupWindow === true,
            pomodoroEndSoundLoop: settings.pomodoroEndSoundLoop === true,
            pomodoroCompletionNotePopup: settings.pomodoroCompletionNotePopup === true,
            pomodoroDefaultWindowMode: settings.pomodoroDefaultWindowMode || 'full',
            pomodoroDockPosition: settings.pomodoroDockPosition || 'top',
            pomodoroMiniWindowStyle: settings.pomodoroMiniWindowStyle || 'ring'
        };
    }

    // 获取提醒系统弹窗设置
    async getReminderSystemNotificationEnabled(): Promise<boolean> {
        const settings = await this.loadSettings();
        return settings.reminderSystemNotification !== false;
    }

    // 获取是否显示内部通知框设置
    async getShowInternalNotificationEnabled(): Promise<boolean> {
        const settings = await this.loadSettings();
        return settings.showInternalNotification !== false;
    }

    public async sendTestWebhook(url: string, template: string, jsonType: string = 'custom'): Promise<boolean> {
        return await this.kernel.rpc.call['test-webhook']({
            url, template, jsonType,
            title: i18n('testWebhookTitle') || 'Webhook 测试',
            message: i18n('testWebhookMessage') || '这是一条来自思源笔记任务管理插件的测试 Webhook 消息。'
        });
    }

    public async sendTestEmail(settings: Partial<EmailSettings>): Promise<boolean> {
        const normalized = normalizeEmailSettings(settings);
        if (normalized.reminderEmailTransport === 'smtp') {
            await this.getDesktopSmtpSender().send(normalized, i18n('testEmailTitle'), i18n('testEmailMessage'));
            return true;
        }
        return await this.kernel.rpc.call['test-email']({
            ...normalized,
            title: i18n('testEmailTitle'), message: i18n('testEmailMessage')
        });
    }

    private getDesktopSmtpSender() {
        const nodeRequire = (window as any).require;
        const dataDir = (window as any).siyuan?.config?.system?.dataDir;
        if (this.isInMobileApp || typeof nodeRequire !== 'function' || !dataDir) throw new Error('emailSmtpDesktopOnly');
        if (!this.desktopSmtpSender) {
            const modulePath = nodeRequire('path').join(dataDir, 'plugins', this.name, 'desktop-smtp.cjs');
            try {
                // 插件重载后读取新版本的单文件 SMTP 模块。
                if (nodeRequire.cache) delete nodeRequire.cache[nodeRequire.resolve(modulePath)];
                const { DesktopSmtpSender } = nodeRequire(modulePath);
                this.desktopSmtpSender = new DesktopSmtpSender();
            } catch { throw new Error('emailSmtpModuleMissing'); }
        }
        return this.desktopSmtpSender;
    }

    // 获取通知声音设置
    async getNotificationSound(): Promise<string> {
        const settings = await this.loadSettings();
        return getNotificationSoundUtil(settings);
    }

    // 播放通知声音
    async playNotificationSound() {
        const settings = await this.loadSettings();
        await playNotificationSoundUtil(this, settings);
    }

    // 播放任务完成音效
    async playTaskCompleteSound() {
        const settings = await this.loadSettings();
        await playTaskCompleteSoundUtil(settings);
    }
    private registerDockPanel(options: {
        type: string;
        icon: string;
        title: string;
        text: string;
        init: (element: HTMLElement) => void;
    }) {
        this.registeredDockKeys.add(options.type);
        this.addDock({
            config: {
                position: "LeftTop",
                size: { width: 300, height: 0 },
                icon: options.icon,
                title: options.title,
                hotkey: ""
            },
            data: {
                text: options.text
            },
            resize() {
            },
            update() {
            },
            type: options.type,
            init: (dock) => {
                options.init(dock.element as HTMLElement);
            }
        });
    }

    private ensureProjectDockRegistered() {
        if (this.registeredDockKeys.has("TN_project_dock")) return;
        this.registerDockPanel({
            type: "TN_project_dock",
            icon: "iconTNProject",
            title: i18n("projectDockTitle"),
            text: "This is my custom dock",
            init: (element) => {
                if (this.storageDisposed) return;
                this.projectPanel?.destroy();
                this.projectDockElement = element;
                this.projectPanel = new ProjectPanel(element, this);
            }
        });
    }

    private ensureReminderDockRegistered() {
        if (this.registeredDockKeys.has("TN_reminder_dock")) return;
        this.registerDockPanel({
            type: "TN_reminder_dock",
            icon: "iconTNTodoList",
            title: i18n("dockPanelTitle"),
            text: "This is my custom dock",
            init: (element) => {
                if (this.storageDisposed) return;
                this.reminderPanel?.destroy();
                this.reminderPanel = new ReminderPanel(element, this);
            }
        });
    }

    private ensureHabitDockRegistered() {
        if (this.registeredDockKeys.has("TN_habit_dock")) return;
        this.registerDockPanel({
            type: "TN_habit_dock",
            icon: "iconTNHabit",
            title: i18n("habitDockTitle"),
            text: "Habit tracking dock",
            init: (element) => {
                if (this.storageDisposed) return;
                this.habitPanel?.destroy();
                this.habitPanel = new HabitPanel(element, this);
            }
        });
    }

    private ensureCalendarDockRegistered() {
        if (this.registeredDockKeys.has("TN_calendar_dock")) return;
        this.registerDockPanel({
            type: "TN_calendar_dock",
            icon: "iconTNCalendar",
            title: i18n("calendarDockTitle"),
            text: "Calendar view dock",
            init: (element) => {
                if (this.storageDisposed) return;
                this.calendarDockView?.destroy();
                this.calendarDockView = new CalendarView(element, this, { isDockMode: true });
            }
        });
    }

    private async initializeUI() {
        // 加载设置（用于初始显示/隐藏某些停靠栏）
        const settings = await this.loadSettings();
        if (this.storageDisposed) return;
        const isMobile = getFrontend().endsWith('mobile');

        // 手机端在对应侧栏开关关闭时不注册 Dock（移动端无法可靠 hide）
        if (!isMobile || settings.enableProjectDock !== false) {
            this.ensureProjectDockRegistered();
        }

        if (!isMobile || settings.enableReminderDock !== false) {
            this.ensureReminderDockRegistered();
        }

        if (!isMobile || settings.enableHabitDock !== false) {
            this.ensureHabitDockRegistered();
        }

        if (!isMobile || settings.enableCalendarDock !== false) {
            this.ensureCalendarDockRegistered();
        }



        // 注册日历视图标签页
        const thisPlugin = this;
        const destroyCalendarTab = function (this: any) {
            const calendarView = this._calendarView;
            if (calendarView && typeof calendarView.destroy === 'function') {
                calendarView.destroy();
            }
            for (const [tabId, view] of thisPlugin.tabViews) {
                if (view === calendarView) {
                    thisPlugin.tabViews.delete(tabId);
                }
            }
            this._calendarView = null;
        };
        const mountCalendarTab = (tab: any, showHabitsOnly: boolean) => {
            const existingView = tab._calendarView;
            // 当前插件实例已接管的页签无需重复挂载；热重载留下的旧实例不在新 tabViews 中。
            if (existingView && this.tabViews.get(tab.id) === existingView) {
                return;
            }

            // 思源热重载会保留 Custom 页签，但旧插件 onunload 已清空其中的日历内容。
            // 新插件实例需要主动接管该页签，并把生命周期回调更新为当前实例的闭包。
            tab.element.innerHTML = '';
            const calendarView = new CalendarView(tab.element, this, showHabitsOnly
                ? { ...tab.data, showHabitsOnly: true }
                : tab.data);
            this.tabViews.set(tab.id, calendarView);
            tab._calendarView = calendarView;
            tab.destroy = destroyCalendarTab;
        };
        const initTaskCalendarTab = (tab: any) => mountCalendarTab(tab, false);
        const initHabitCalendarTab = (tab: any) => mountCalendarTab(tab, true);

        this.addTab({
            type: TAB_TYPE,
            init: initTaskCalendarTab as any,
            destroy: destroyCalendarTab as any
        });

        // 注册习惯日历标签页（使用独立类型，避免与任务日历标签页复用）
        this.addTab({
            type: HABIT_TAB_TYPE,
            init: initHabitCalendarTab as any,
            destroy: destroyCalendarTab as any
        });

        // 插件代码热重载时，思源会保留已经打开的 Custom 页签对象，但不会重新调用新模型的 init。
        // 主动重新挂载并更新回调，避免旧实例清空容器后页签永久空白。
        if (!isMobile) {
            const openedTabs = this.getOpenedTab();
            (openedTabs[TAB_TYPE] || []).forEach((tab: any) => {
                tab.init = initTaskCalendarTab;
                mountCalendarTab(tab, false);
            });
            (openedTabs[HABIT_TAB_TYPE] || []).forEach((tab: any) => {
                tab.init = initHabitCalendarTab;
                mountCalendarTab(tab, true);
            });
        }

        // 注册四象限视图标签页
        this.addTab({
            type: EISENHOWER_TAB_TYPE,
            init: ((tab) => {
                const eisenhowerView = new EisenhowerMatrixView(tab.element, this);
                // 保存实例引用用于清理
                this.tabViews.set(tab.id, eisenhowerView);
                // 初始化视图
                eisenhowerView.initialize();
            }) as any
        });

        // 注册项目看板标签页
        this.addTab({
            type: PROJECT_KANBAN_TAB_TYPE,
            init: ((tab) => {
                // 从tab数据中获取projectId
                const projectId = tab.data?.projectId;
                if (!projectId) {
                    console.error("Project kanban tab is missing projectId");
                    tab.element.innerHTML = `<div style="padding: 20px; text-align: center; color: var(--b3-theme-error);">${i18n("missingProjectIdError")}</div>`;
                    return;
                }

                const projectKanbanView = new ProjectKanbanView(tab.element, this, projectId, tab.data || {});
                projectKanbanView.bindProjectTabDropTarget(tab.tab?.headElement);
                tab._projectKanbanView = projectKanbanView;
                // 保存实例引用用于清理
                this.tabViews.set(tab.id, projectKanbanView);
            }) as any,
            destroy: function (this: any) {
                const view = this._projectKanbanView;
                view?.destroy();
                for (const [tabId, tabView] of thisPlugin.tabViews) {
                    if (tabView === view) thisPlugin.tabViews.delete(tabId);
                }
                this._projectKanbanView = null;
            } as any
        });

        // 注册番茄钟标签页
        this.addTab({
            type: POMODORO_TAB_TYPE,
            init: ((tab) => {
                const reminder = tab.data?.reminder;
                const settings = tab.data?.settings;
                const isCountUp = tab.data?.isCountUp || false;
                const inheritState = tab.data?.inheritState;

                if (!reminder || !settings) {
                    console.error("Pomodoro tab is missing required data");
                    tab.element.innerHTML = `<div style="padding: 20px; text-align: center; color: var(--b3-theme-error);">${i18n("missingPomodoroDataError")}</div>`;
                    return;
                }


                // 动态导入PomodoroTimer避免循环依赖
                import("./components/panel/PomodoroTimer").then(({ PomodoroTimer }) => {
                    const pomodoroTimer = new PomodoroTimer(reminder, settings, isCountUp, inheritState, this, tab.element);

                    // 使用统一的tabId格式保存番茄钟实例引用
                    const standardTabId = this.name + POMODORO_TAB_TYPE;
                    this.tabViews.set(standardTabId, pomodoroTimer);
                    pomodoroTimer.show();
                });
            }) as any,
            destroy: (() => {
                // 当番茄钟Tab关闭时，清除标记

                // 清理tabViews中的引用
                const standardTabId = this.name + POMODORO_TAB_TYPE;
                if (this.tabViews.has(standardTabId)) {
                    const timer = this.tabViews.get(standardTabId);
                    if (timer && typeof timer.destroy === 'function') {
                        timer.destroy();
                    }
                    this.tabViews.delete(standardTabId);
                }
            }) as any
        });

        // 根据设置隐藏或显示停靠栏图标
        try {
            this.toggleDockVisibility('TN_project_dock', settings.enableProjectDock !== false);
            this.toggleDockVisibility('TN_reminder_dock', settings.enableReminderDock !== false);
            this.toggleDockVisibility('TN_habit_dock', settings.enableHabitDock !== false);
            this.toggleDockVisibility('TN_calendar_dock', settings.enableCalendarDock !== false);
        } catch (err) {
            console.warn("Failed to initialize dock visibility:", err);
        }

        this.mobileTaskShortcut = new MobileTaskShortcut(this);
        await this.mobileTaskShortcut.sync(settings);

        const onMobileViewportChanged = () => {
            void this.mobileTaskShortcut?.sync();
        };
        window.addEventListener('resize', onMobileViewportChanged);
        window.addEventListener('orientationchange', onMobileViewportChanged);
        this.addCleanup(() => {
            window.removeEventListener('resize', onMobileViewportChanged);
            window.removeEventListener('orientationchange', onMobileViewportChanged);
            this.mobileTaskShortcut?.destroy();
            this.mobileTaskShortcut = null;
        });
        if (this.storageDisposed) return;

        // 文档块标添加菜单
        const handleDocMenu = this.handleDocumentMenu.bind(this);
        this.eventBus.on('click-editortitleicon', handleDocMenu);
        this.addCleanup(() => this.eventBus.off('click-editortitleicon', handleDocMenu));

        // 块菜单添加菜单
        const taskListAutoCompleter = new TaskListAutoCompleter({
            request: async (url, data) => {
                const response = await fetchSyncPost(url, data);
                if (!response || response.code !== 0) throw new Error(response?.msg || 'Task list auto-completion request failed');
                return response.data;
            },
            enqueue: work => {
                const pending = this.taskListSortQueue.then(work);
                this.taskListSortQueue = pending.catch(() => {});
                return pending;
            },
            app: this.app.appId,
            canComplete: () => this.settings.autoCompleteTaskListChildren === true &&
                !this.storageDisposed && !window.siyuan?.config?.readonly &&
                !window.siyuan?.config?.editor?.readOnly && !(window.siyuan as any)?.isPublish,
            onError: error => {
                console.error('Failed to automatically complete child task list items:', error);
                showMessage(i18n('taskListAutoCompleteFailed'), 5000, 'error');
            },
        });
        const handleTaskListCompletion = (event: CustomEvent) => taskListAutoCompleter.handleTransactions(event.detail);
        this.eventBus.on('ws-main', handleTaskListCompletion);
        this.addCleanup(() => {
            this.eventBus.off('ws-main', handleTaskListCompletion);
            taskListAutoCompleter.destroy();
        });

        this.taskListAutoSorter = new TaskListAutoSorter({
            request: async (url, data) => {
                const response = await fetchSyncPost(url, data);
                if (!response || response.code !== 0) throw new Error(response?.msg || 'Task list auto-sort request failed');
                return response.data;
            },
            enqueue: work => {
                const pending = this.taskListSortQueue.then(work);
                this.taskListSortQueue = pending.catch(() => {});
                return pending;
            },
            context: { app: this.app.appId, session: this.name },
            canSort: () => !this.storageDisposed && !window.siyuan?.config?.editor?.readOnly,
            getGlobalPosition: () => this.settings.enableGlobalTaskListAutoSort === true
                ? (this.settings.taskListSortMenuMode === 'top' ? 'top' : 'bottom') : null,
            onError: error => {
                console.error('Failed to automatically sort task list:', error);
                showMessage(i18n('taskListSortFailed'), 5000, 'error');
            },
        });
        const handleAutoSort = (event: CustomEvent) => this.taskListAutoSorter?.handleTransactions(event.detail);
        this.eventBus.on('ws-main', handleAutoSort);
        this.addCleanup(() => {
            this.eventBus.off('ws-main', handleAutoSort);
            this.taskListAutoSorter?.destroy();
            this.taskListAutoSorter = null;
        });
        const handleBlkMenu = this.handleBlockMenu.bind(this);
        this.eventBus.on('click-blockicon', handleBlkMenu);
        this.addCleanup(() => this.eventBus.off('click-blockicon', handleBlkMenu));

        const handleDatabaseMenu = this.handleDatabaseMenu.bind(this);
        this.eventBus.on('open-menu-av', handleDatabaseMenu);
        this.addCleanup(() => this.eventBus.off('open-menu-av', handleDatabaseMenu));

        // 前端只订阅内核提醒事件并展示通知。
        this.startReminderReceiver();

        this.addCleanup(() => {
            for (const timer of this.badgeUpdateTimers.values()) clearTimeout(timer);
            this.badgeUpdateTimers.clear();
        });

        // 监听提醒更新事件，防抖更新徽章
        const onReminderUpdated = (event: CustomEvent) => {
            this.scheduleBadgeUpdate('reminder');
            if (event.detail?.source !== 'icsSubscription') this.scheduleHabitPomodoroAutoSync();
            this.taskNoteDOM.addBreadcrumbButtonsToExistingProtyles();
        };
        window.addEventListener('reminderUpdated', onReminderUpdated);
        this.addCleanup(() => window.removeEventListener('reminderUpdated', onReminderUpdated));

        const onWsMain = (event: CustomEvent) => {
            if (event.detail?.cmd === 'reloadPlugin') {
                const reloadPlugins = event.detail?.data?.reloadPlugins;
                this.preserveStandalonePomodoroOnUnload =
                    Array.isArray(reloadPlugins) && reloadPlugins.includes(this.name);
                return;
            }

            if (event.detail?.cmd !== 'setAppearance') return;
            window.dispatchEvent(new CustomEvent('reminderUpdated', {
                detail: {
                    source: 'setAppearance'
                }
            }));
        };
        this.eventBus.on('ws-main', onWsMain);
        this.addCleanup(() => this.eventBus.off('ws-main', onWsMain));

        this.addCleanup(() => {
            if (this.habitPomodoroAutoSyncTimer) {
                clearTimeout(this.habitPomodoroAutoSyncTimer);
                this.habitPomodoroAutoSyncTimer = null;
            }
        });

        // 监听项目更新事件，更新项目徽章并重新扫描protyle块按钮
        const onProjectUpdated = () => {
            this.scheduleBadgeUpdate('project');
            this.taskNoteDOM.addBreadcrumbButtonsToExistingProtyles();
        };
        window.addEventListener('projectUpdated', onProjectUpdated);
        this.addCleanup(() => window.removeEventListener('projectUpdated', onProjectUpdated));

        // 监听习惯更新事件，更新习惯徽章
        const onHabitUpdated = () => {
            this.scheduleBadgeUpdate('habit');
            this.scheduleHabitPomodoroAutoSync();
        };
        window.addEventListener('habitUpdated', onHabitUpdated);
        this.addCleanup(() => window.removeEventListener('habitUpdated', onHabitUpdated));

        // 监听习惯关联番茄完成事件，确保番茄目标类型也能实时刷新徽章，并执行自动打卡逻辑
        const onHabitPomodoroCompleted = async (event: CustomEvent) => {
            this.scheduleBadgeUpdate('habit');
            // 在主要入口处处理自动打卡，确保即使习惯面板未打开也能正常工作
            if (event.detail?.habitId) {
                await this.handleHabitPomodoroSync(event.detail.habitId);
            }
        };
        window.addEventListener('habitPomodoroCompleted', onHabitPomodoroCompleted as EventListener);
        this.addCleanup(() => window.removeEventListener('habitPomodoroCompleted', onHabitPomodoroCompleted as EventListener));
    }

    async onLayoutReady() {
        if (this.storageDisposed) return;
        // 初始化批量设置对话框（确保在UI初始化时创建）
        this.batchReminderDialog = new BatchReminderDialog(this);



        // 注册快捷键
        this.registerCommands();

        // 布局就绪后创建日历视图顶栏按钮（桌面端）
        const topBarSettings = await this.loadSettings();
        if (this.storageDisposed) return;
        // 首次迁移可能超过元素等待的超时时间，布局就绪后补应用 Dock 状态。
        this.toggleDockVisibility('TN_project_dock', topBarSettings.enableProjectDock !== false);
        this.toggleDockVisibility('TN_reminder_dock', topBarSettings.enableReminderDock !== false);
        this.toggleDockVisibility('TN_habit_dock', topBarSettings.enableHabitDock !== false);
        this.toggleDockVisibility('TN_calendar_dock', topBarSettings.enableCalendarDock !== false);
        this.updateBadges();
        this.updateProjectBadges();
        this.updateHabitBadges();
        if (topBarSettings.enableCalendarTopBar !== false && !this.calendarTopBarEl) {
            this.calendarTopBarEl = this.addTopBar({
                icon: 'iconTNCalendar',
                title: i18n('calendarView'),
                callback: () => this.openCalendarTab(),
                position: 'left'
            });
        }

        this.syncPomodoroTopBar(topBarSettings);

        // 启动时同步一次番茄习惯自动打卡（处理补录）
        const habitSyncTimer = setTimeout(() => {
            this.syncHabitPomodoroAutoCheckIns().catch(e => console.error('Startup habit sync failed:', e));
        }, 3000);
        this.addCleanup(() => clearTimeout(habitSyncTimer));

        // 在布局准备就绪后监听 protyle 相关事件，统一初始化按钮
        const protyleInitTimers = new Map<Element, ReturnType<typeof setTimeout>>();
        const cancelProtyleInit = (element: Element) => {
            const timer = protyleInitTimers.get(element);
            if (timer !== undefined) clearTimeout(timer);
            protyleInitTimers.delete(element);
        };
        const initProtyleButtons = (protyle: any) => {
            if (!protyle?.element) return;
            const element = protyle.element;
            cancelProtyleInit(element);
            // 延迟添加按钮，确保 protyle 切换/加载已完成
            protyleInitTimers.set(element, setTimeout(() => {
                protyleInitTimers.delete(element);
                if (!this.taskNoteDOM.isProtyleVisible(protyle)) return;
                this.taskNoteDOM.addBreadcrumbReminderButton(protyle);
                this.taskNoteDOM.addBlockProjectButtonsToProtyle(protyle);
            }, 500));
        };

        const onProtyleReady = (e: any) => {
            initProtyleButtons(e?.detail?.protyle);
        };

        const protyleEvents = ['switch-protyle', 'loaded-protyle-dynamic', 'loaded-protyle-static'] as const;
        protyleEvents.forEach((eventName) => {
            this.eventBus.on(eventName, onProtyleReady);
            this.addCleanup(() => this.eventBus.off(eventName, onProtyleReady));
        });
        const onProtyleDestroyed = (event: any) => cancelProtyleInit(event?.detail?.protyle?.element);
        this.eventBus.on('destroy-protyle', onProtyleDestroyed);
        this.addCleanup(() => {
            this.eventBus.off('destroy-protyle', onProtyleDestroyed);
            for (const timer of protyleInitTimers.values()) clearTimeout(timer);
            protyleInitTimers.clear();
        });
        // 为当前已存在的protyle添加按钮
        this.taskNoteDOM.addBreadcrumbButtonsToExistingProtyles();

        // 初始化大纲前缀监听
        this.taskNoteDOM.initOutlinePrefixObserver();
    }


    private scheduleBadgeUpdate(type: 'reminder' | 'project' | 'habit', delayMs: number = 80) {
        if (this.storageDisposed) return;
        const existing = this.badgeUpdateTimers.get(type);
        if (existing) clearTimeout(existing);
        const timer = setTimeout(() => {
            this.badgeUpdateTimers.delete(type);
            if (this.storageDisposed) return;
            if (type === 'reminder') void this.updateBadges();
            else if (type === 'project') void this.updateProjectBadges();
            else void this.updateHabitBadges();
        }, delayMs);
        this.badgeUpdateTimers.set(type, timer);
    }

    private async updateBadges() {
        try {
            // 使用 ReminderTaskLogic 的统一逻辑计算今日任务数（包括今日和逾期）
            const { ReminderTaskLogic } = await import("./utils/reminderTaskLogic");
            const uncompletedCount = await ReminderTaskLogic.getTaskCountByTabs(this, ['today', 'overdue'], true);
            this.mobileTaskShortcut?.setTaskCount(uncompletedCount);
            this.setDockBadge(uncompletedCount);
        } catch (error) {
            console.error("Failed to update badge:", error);
            this.mobileTaskShortcut?.setTaskCount(0);
            this.setDockBadge(0);
        }
    }


    private async updateProjectBadges() {
        try {
            const projectData = await this.loadProjectData();

            if (!projectData || typeof projectData !== 'object') {
                this.setProjectDockBadge(0);
                return;
            }

            // 统计正在进行的项目数量
            // 过滤内部属性（以 '_' 开头，如 _colors），只统计真实项目条目
            let activeCount = 0;
            Object.entries(projectData)
                .filter(([key]) => !key.startsWith('_'))
                .forEach(([, project]: [string, any]) => {
                    if (project && typeof project === 'object') {
                        // 数据迁移：处理旧的 archived 字段
                        const status = project.status || (project.archived ? 'archived' : 'active');
                        if (status === 'active') {
                            activeCount++;
                        }
                    }
                });

            this.setProjectDockBadge(activeCount);
        } catch (error) {
            console.error("Failed to update project badge:", error);
            this.setProjectDockBadge(0);
        }
    }

    // 等待元素渲染完成后执行的函数
    private whenElementExist(selector: string | (() => Element | null)): Promise<Element | null> {
        return this.elementWaiter.wait(selector);
    }

    private async setDockBadgeByType(type: "reminder" | "project" | "habit", count: number) {
        if (this.storageDisposed || !this.registeredDockKeys.has(`TN_${type}_dock`)) return;
        await applyDockBadgeByType({
            plugin: {
                name: this.name,
                loadSettings: () => this.loadSettings(),
                whenElementExist: (selector) => this.whenElementExist(selector)
            },
            type,
            count
        });
    }

    private async setDockBadge(count: number) {
        await this.setDockBadgeByType("reminder", count);
    }

    private async setProjectDockBadge(count: number) {
        await this.setDockBadgeByType("project", count);
    }

    private async updateHabitBadges() {
        try {
            const habitData = await this.loadHabitData();

            if (!habitData || typeof habitData !== 'object') {
                this.mobileTaskShortcut?.setHabitCount(0);
                this.setHabitDockBadge(0);
                return;
            }

            const today = getLogicalDateString();
            const holidayData = await this.loadHolidayData() || {};
            const buckets = getTodayHabitBuckets(Object.values(habitData) as any[], today, {
                getPomodoroFocusMinutes: (habitId, date) => {
                    const manager = PomodoroRecordManager.getInstance(this);
                    return manager.getEventFocusTime(habitId, date) || 0;
                },
                holidayData
            });

            const pendingHabitCount = buckets.pendingHabits.length;
            this.mobileTaskShortcut?.setHabitCount(pendingHabitCount);
            this.setHabitDockBadge(pendingHabitCount);
        } catch (error) {
            console.error("Failed to update habit badge:", error);
            this.mobileTaskShortcut?.setHabitCount(0);
            this.setHabitDockBadge(0);
        }
    }

    private async setHabitDockBadge(count: number) {
        await this.setDockBadgeByType("habit", count);
    }

    // 控制停靠栏可见性：通过隐藏停靠栏图标实现启用/禁用（不注销注册）
    private async toggleDockVisibility(dockKey: string, visible: boolean) {
        try {
            if (!this.registeredDockKeys.has(dockKey)) return;
            const selector = getDockItemSelector(this.name, dockKey);
            const dockIcon = await this.whenElementExist(selector) as HTMLElement;
            if (!dockIcon) return;
            dockIcon.style.display = visible ? '' : 'none';
            // 如果隐藏时面板处于打开状态，尝试关闭相关面板节点
            if (!visible) {
                // 关闭面板的最简单方法：尝试触发一次点击事件（如果存在）以收起
                try {
                    const btn = dockIcon.querySelector('button');
                    if (btn) (btn as HTMLElement).click();
                } catch (err) {
                    // ignore
                }
            }
        } catch (err) {
            // ignore if not exist yet
        }
    }

    // 获取已继承的项目、分组、里程碑和分类
    private async getInheritedProjectAndGroup(blockId: string) {
        const { getBlockByID, sql } = await import("./api");
        const block = await getBlockByID(blockId);
        if (!block) return { projectId: undefined, groupId: undefined, milestoneId: undefined, categoryId: undefined };

        const reminderData = await this.loadReminderData();
        const rootId = block.root_id;
        const parentId = block.parent_id;

        // 1. 优先检查父块 — 使用递归 SQL 一次性获取祖先链，避免多次 getBlockByID 调用
        let ancestors: any[] = [];
        try {
            if (parentId) {
                const ancRows = await sql(`WITH RECURSIVE anc(id,parent_id,root_id,type,subtype) AS (
                        SELECT id,parent_id,root_id,type,subtype FROM blocks WHERE id='${parentId}'
                        UNION ALL
                        SELECT b.id,b.parent_id,b.root_id,b.type,b.subtype FROM blocks b JOIN anc a ON b.id = a.parent_id
                    )
                    SELECT id,parent_id,root_id,type,subtype FROM anc;
                `);
                const ancMap: Record<string, any> = {};
                (ancRows || []).forEach((r: any) => ancMap[r.id] = r);
                // 从最近父块开始，按向上顺序构造 ancestors 数组
                let cur = parentId;
                while (cur && cur !== rootId && ancMap[cur]) {
                    ancestors.push(ancMap[cur]);
                    cur = ancMap[cur].parent_id;
                }
            }
        } catch (err) {
            // 回退到逐层获取（兼容性保障）
            let currentParentId = parentId;
            while (currentParentId && currentParentId !== rootId) {
                const parentBlock = await getBlockByID(currentParentId);
                if (!parentBlock) break;
                ancestors.push(parentBlock);
                currentParentId = parentBlock.parent_id;
            }
        }

        // 在祖先链中查找第一个含有 projectId 的 reminder
        for (const anc of ancestors) {
            const parentReminder = Object.values(reminderData).find((r: any) => r.blockId === anc.id && r.projectId);
            if (parentReminder) {
                return {
                    projectId: (parentReminder as any).projectId,
                    groupId: (parentReminder as any).customGroupId,
                    milestoneId: (parentReminder as any).milestoneId,
                    categoryId: (parentReminder as any).categoryId
                };
            }
        }

        // 1.5 补充：当项目/分组绑定的是“块”时，同文档下的块新建任务也应继承（非该分组绑定块的子块）
        if (block.type !== 'd' && rootId) {
            const projectData = await this.loadProjectData();
            if (projectData) {
                const projectList = Object.entries(projectData)
                    .filter(([key, value]) => !key.startsWith('_') && value && typeof value === 'object')
                    .map(([key, value]) => {
                        const project = value as any;
                        return {
                            ...project,
                            __projectId: project.id || key
                        };
                    }) as any[];

                const blockInfoCache = new Map<string, any | null>();
                const ancestorIdSet = new Set((ancestors || []).map((item: any) => item.id));

                // 批量预加载所有涉及到的 groupBlockId 和 projectBlockId，避免在循环中重复触发单独的 SQL 查询
                const idsToQuery = new Set<string>();
                for (const p of projectList) {
                    if (p.customGroups && Array.isArray(p.customGroups)) {
                        for (const group of p.customGroups) {
                            if (group?.archived) continue;
                            const gId = group?.blockId;
                            if (gId && gId !== rootId && !ancestorIdSet.has(gId)) {
                                idsToQuery.add(gId);
                            }
                        }
                    }
                    const pId = p?.blockId;
                    if (pId && pId !== rootId && !ancestorIdSet.has(pId)) {
                        idsToQuery.add(pId);
                    }
                }

                if (idsToQuery.size > 0) {
                    try {
                        const idsStr = Array.from(idsToQuery).map(id => `'${id}'`).join(",");
                        const rows = await sql(`SELECT id, root_id FROM blocks WHERE id IN (${idsStr})`);
                        if (Array.isArray(rows)) {
                            for (const r of rows) {
                                if (r?.id) blockInfoCache.set(r.id, r);
                            }
                        }
                    } catch (e) {
                        // ignore batch query failure, fall back to single query
                    }
                }

                const getBlockInfoWithCache = async (id?: string) => {
                    if (!id) return null;
                    if (blockInfoCache.has(id)) return blockInfoCache.get(id);
                    const blockInfo = await getBlockByID(id);
                    blockInfoCache.set(id, blockInfo || null);
                    return blockInfo || null;
                };

                // 1.5.1 优先匹配分组绑定块：同文档且不是该绑定块子块时，也默认继承该分组
                for (const p of projectList) {
                    if (!p.customGroups || !Array.isArray(p.customGroups)) continue;
                    for (const group of p.customGroups) {
                        if (group?.archived) continue;
                        const groupBlockId = group?.blockId;
                        if (!groupBlockId || groupBlockId === rootId) continue;
                        if (ancestorIdSet.has(groupBlockId)) continue;

                        const groupBlock = await getBlockInfoWithCache(groupBlockId);
                        if (groupBlock?.root_id === rootId) {
                            return {
                                projectId: p.__projectId,
                                groupId: group.id,
                                milestoneId: undefined,
                                categoryId: undefined
                            };
                        }
                    }
                }

                // 1.5.2 其次匹配项目绑定块：同文档块默认继承项目（无分组）
                for (const p of projectList) {
                    const projectBlockId = p?.blockId;
                    if (!projectBlockId || projectBlockId === rootId) continue;
                    if (ancestorIdSet.has(projectBlockId)) continue;

                    const projectBlock = await getBlockInfoWithCache(projectBlockId);
                    if (projectBlock?.root_id === rootId) {
                        return {
                            projectId: p.__projectId,
                            groupId: undefined,
                            milestoneId: undefined,
                            categoryId: undefined
                        };
                    }
                }
            }
        }

        // 2. 检查最近的同级标题
        if (block.type === 'h' && (block as any).subtype) {
            const siblingHeadings = await sql(`
                SELECT b.id
                FROM blocks AS b
                WHERE b.root_id = '${rootId}' 
                AND b.parent_id = '${block.parent_id}'
                AND b.subtype = '${(block as any).subtype}'
                AND (EXISTS (
                    SELECT 1 FROM attributes 
                    WHERE block_id = b.id 
                        AND name = 'custom-bind-reminders' 
                        AND value != ''
                )
                OR EXISTS (
                    SELECT 1 FROM attributes 
                    WHERE block_id = b.id 
                        AND name = 'custom-task-projectid' 
                        AND value != ''
                ))
                ORDER BY updated DESC 
                LIMIT 1

        `);
            if (siblingHeadings && siblingHeadings.length > 0) {
                const headingId = siblingHeadings[0].id;
                const headingReminder = Object.values(reminderData).find((r: any) => r.blockId === headingId && r.projectId);
                if (headingReminder) {
                    return {
                        projectId: (headingReminder as any).projectId,
                        groupId: (headingReminder as any).customGroupId,
                        milestoneId: (headingReminder as any).milestoneId,
                        categoryId: (headingReminder as any).categoryId
                    };
                }
            }
        }



        // 3. 检查文档根块
        if (rootId) {
            const rootReminder = Object.values(reminderData).find((r: any) => r.blockId === rootId && r.projectId);
            if (rootReminder) {
                return {
                    projectId: (rootReminder as any).projectId,
                    groupId: (rootReminder as any).customGroupId,
                    milestoneId: (rootReminder as any).milestoneId,
                    categoryId: (rootReminder as any).categoryId
                };
            }
        }

        // 4. Fallback: 检查文档是否本身是项目，或者是否绑定了某个项目分组
        const projectData = await this.loadProjectData();
        if (projectData) {
            const projectList = Object.entries(projectData)
                .filter(([key, value]) => !key.startsWith('_') && value && typeof value === 'object')
                .map(([key, value]) => {
                    const project = value as any;
                    return {
                        ...project,
                        __projectId: project.id || key
                    };
                }) as any[];

            // 4.0 先检查父块路径是否是项目或者项目分组的绑定块（使用已获取的 ancestors，避免额外查询）
            const parentChain = ancestors && ancestors.length > 0 ? ancestors : [];
            if (parentChain.length === 0 && parentId) {
                // 如果 ancestors 为空，但仍有 parentId，尝试逐层获取作为兜底（极少数情况）
                let checkParentId = parentId;
                while (checkParentId && checkParentId !== rootId) {
                    const parentBlock = await getBlockByID(checkParentId);
                    if (!parentBlock) break;
                    parentChain.push(parentBlock);
                    checkParentId = parentBlock.parent_id;
                }
            }

            for (const parentBlock of parentChain) {
                const checkId = parentBlock.id;
                // Check if this parent block is a project main block
                const parentProject = projectList.find((p: any) => p.blockId === checkId);
                if (parentProject) {
                    return {
                        projectId: (parentProject as any).__projectId,
                        groupId: undefined,
                        milestoneId: undefined,
                        categoryId: undefined
                    };
                }

                // Check if this parent block is a project group block
                for (const p of projectList) {
                    if (p.customGroups && Array.isArray(p.customGroups)) {
                        const group = p.customGroups.find((g: any) => g.blockId === checkId);
                        if (group) {
                            return {
                                projectId: p.__projectId,
                                groupId: group.id,
                                milestoneId: undefined,
                                categoryId: undefined
                            };
                        }
                    }
                }
            }

            // 4.1 检查是否是项目主文档
            const project = projectList.find((p: any) => p.blockId === rootId);
            if (project) {
                return {
                    projectId: (project as any).__projectId,
                    groupId: undefined,
                    milestoneId: undefined,
                    categoryId: undefined
                };
            }

            // 4.2 检查是否是项目分组的绑定文档
            for (const p of projectList) {
                if (p.customGroups && Array.isArray(p.customGroups)) {
                    const group = p.customGroups.find((g: any) => g.blockId === rootId);
                    if (group) {
                        return {
                            projectId: p.__projectId,
                            groupId: group.id,
                            milestoneId: undefined,
                            categoryId: undefined
                        };
                    }
                }
            }
        }

        // 5. 检查父文档继承：如果当前文档没有绑定任务，且父文档是项目（或绑定了项目任务），当前文档的块创建任务要继承父文档的项目
        if (block.path) {
            const normalized = block.path.replace(/^\//, '').replace(/\.sy$/, '');
            const docIds = normalized.split('/').filter(p => p.length >= 5);
            if (docIds.length > 1) {
                const currentDocId = docIds[docIds.length - 1];
                const hasDocTask = Object.values(reminderData).some((r: any) => r.blockId === currentDocId);
                if (!hasDocTask) {
                    const projectData = await this.loadProjectData();
                    const projectList = projectData
                        ? Object.entries(projectData)
                            .filter(([key, value]) => !key.startsWith('_') && value && typeof value === 'object')
                            .map(([key, value]) => {
                                const project = value as any;
                                return {
                                    ...project,
                                    __projectId: project.id || key
                                };
                            })
                        : [];

                    const parentDocIds = docIds.slice(0, -1).reverse();
                    for (const parentDocId of parentDocIds) {
                        // 1. 检查父文档是否有绑定项目任务
                        const parentReminder = Object.values(reminderData).find((r: any) => r.blockId === parentDocId && r.projectId);
                        if (parentReminder) {
                            return {
                                projectId: (parentReminder as any).projectId,
                                groupId: (parentReminder as any).customGroupId,
                                milestoneId: (parentReminder as any).milestoneId,
                                categoryId: (parentReminder as any).categoryId
                            };
                        }

                        // 2. 检查父文档是否是项目主文档
                        const parentProject = projectList.find((p: any) => p.blockId === parentDocId);
                        if (parentProject) {
                            return {
                                projectId: (parentProject as any).__projectId,
                                groupId: undefined,
                                milestoneId: undefined,
                                categoryId: undefined
                            };
                        }

                        // 3. 检查父文档是否是项目分组的绑定文档
                        for (const p of projectList) {
                            if (p.customGroups && Array.isArray(p.customGroups)) {
                                const group = p.customGroups.find((g: any) => g.blockId === parentDocId);
                                if (group) {
                                    return {
                                        projectId: p.__projectId,
                                        groupId: group.id,
                                        milestoneId: undefined,
                                        categoryId: undefined
                                    };
                                }
                            }
                        }

                        // 如果父文档有绑定任何任务，阻断继承
                        const parentHasAnyTask = Object.values(reminderData).some((r: any) => r.blockId === parentDocId);
                        if (parentHasAnyTask) {
                            break;
                        }
                    }
                }
            }
        }

        return { projectId: undefined, groupId: undefined, milestoneId: undefined, categoryId: undefined };
    }

    /**
     * 获取块的父任务ID（优先第一级父标题的未完成任务，其次文档根块的未完成任务）
     * @param blockId 块ID
     * @returns 父任务ID，如果没有则返回undefined
     */
    private async getParentTaskId(blockId: string): Promise<string | undefined> {
        const { sql, getBlockByID } = await import("./api");
        try {
            const block = await getBlockByID(blockId);
            if (!block) return undefined;

            const reminderData = await this.loadReminderData();

            // 1. 优先查找第一级父标题的未完成任务
            const rows = await sql(`
                WITH RECURSIVE ancestors(id, parent_id, type, subtype) AS (
                    SELECT id, parent_id, type, subtype FROM blocks WHERE id = (
                        SELECT parent_id FROM blocks WHERE id = '${blockId}'
                    )
                    UNION ALL
                    SELECT b.id, b.parent_id, b.type, b.subtype 
                    FROM blocks b 
                    JOIN ancestors a ON b.id = a.parent_id
                )
                SELECT id FROM ancestors WHERE type = 'h' LIMIT 1;
            `);
            if (rows && rows.length > 0) {
                const headingId = rows[0].id;
                const parentReminder = Object.values(reminderData).find((r: any) => r.blockId === headingId && !r.completed);
                if (parentReminder) {
                    return (parentReminder as any).id;
                }
            }

            // 2. 如果父标题没有未完成任务，查找文档根块的未完成任务
            const rootId = block.root_id;
            if (rootId) {
                const docReminder = Object.values(reminderData).find((r: any) => r.blockId === rootId && !r.completed);
                if (docReminder) {
                    return (docReminder as any).id;
                }
            }
        } catch (err) {
            console.warn("Failed to get parent task:", err);
        }
        return undefined;
    }

    private handleDocumentTreeMenu({ detail }) {
        const elements = detail.elements;
        if (!elements || !elements.length) {
            return;
        }
        // 获取所有选中的文档ID
        const documentIds = Array.from(elements)
            .map((element: Element) => element.getAttribute("data-node-id"))
            .filter((id: string | null): id is string => id !== null);

        if (!documentIds.length) return;

        // 第一个选中的文档（用于项目笔记设置和查看文档提醒）
        const firstDocumentId = documentIds[0];

        // 添加分隔符
        detail.menu.addSeparator();

        // 添加设置时间提醒菜单项
        detail.menu.addItem({
            icon: "iconTNNotification",
            label: documentIds.length > 1 ?
                i18n("batchSetReminderBlocks", { count: documentIds.length.toString() }) :
                i18n("setTimeReminder"),
            click: async () => {
                if (documentIds.length > 1) {
                    // 确保 batchReminderDialog 已初始化
                    if (!this.batchReminderDialog) {
                        this.batchReminderDialog = new BatchReminderDialog(this);
                    }
                    // 多选文档使用批量设置对话框
                    this.batchReminderDialog.show(documentIds);
                } else {
                    // 单选文档使用普通设置对话框，使用设置中的自动检测配置
                    const autoDetect = await this.getAutoDetectDateTimeEnabled();
                    // 如果文档本身是一个项目，传入该项目ID作为默认项目
                    try {
                        const { projectId, groupId, milestoneId, categoryId } = await this.getInheritedProjectAndGroup(firstDocumentId);
                        const dialog = new QuickReminderDialog(undefined, undefined, undefined, undefined, {
                            blockId: firstDocumentId,
                            autoDetectDateTime: autoDetect,
                            defaultProjectId: projectId,
                            defaultCustomGroupId: groupId,
                            defaultMilestoneId: milestoneId,
                            defaultCategoryId: categoryId,
                            mode: 'block',
                            plugin: this
                        });
                        dialog.show();
                    } catch (err) {
                        const dialog = new QuickReminderDialog(undefined, undefined, undefined, undefined, {
                            blockId: firstDocumentId,
                            autoDetectDateTime: autoDetect,
                            mode: 'block',
                            plugin: this
                        });
                        dialog.show();
                    }
                }
            }
        });

        // 添加查看文档所有提醒菜单项（只处理第一个选中的文档）
        if (documentIds.length === 1) {
            detail.menu.addItem({
                icon: "iconTNTodoList",
                label: i18n("viewDocumentAllReminders"),
                click: () => {
                    const documentReminderDialog = new DocumentReminderDialog(documentIds[0], this);
                    documentReminderDialog.show();
                }
            });
        }


        // 添加设置为项目笔记菜单项（只处理第一个选中的文档）
        detail.menu.addItem({
            icon: "iconTNProject",
            label: i18n("projectManagement"),
            click: async () => {
                const projectData = await this.loadProjectData();
                let targetProjectId = "";
                let targetProjectTitle = "";

                if (projectData) {
                    if (projectData.hasOwnProperty(firstDocumentId)) {
                        targetProjectId = firstDocumentId;
                        targetProjectTitle = projectData[firstDocumentId]?.title || firstDocumentId;
                    } else {
                        const foundProject = Object.values(projectData).find((p: any) => p && p.blockId === firstDocumentId);
                        if (foundProject) {
                            targetProjectId = (foundProject as any).id;
                            targetProjectTitle = (foundProject as any).title || targetProjectId;
                        }
                    }
                }

                if (targetProjectId) {
                    // 打开项目看板
                    this.openProjectKanbanTab(targetProjectId, targetProjectTitle);
                } else {
                    // 循环传递所有id
                    for (const docId of documentIds) {
                        const dialog = new ProjectDialog(docId, this);
                        dialog.show();
                    }
                }
            }
        });
    }
    private handleDocumentMenu({ detail }) {
        const documentId = detail.protyle.block.rootID;

        detail.menu.addItem({
            icon: "iconTNNotification",
            label: i18n("setTimeReminder"),
            click: async () => {
                if (documentId) {
                    const autoDetect = await this.getAutoDetectDateTimeEnabled();
                    try {
                        const { projectId, groupId, milestoneId, categoryId } = await this.getInheritedProjectAndGroup(documentId);
                        const dialog = new QuickReminderDialog(undefined, undefined, undefined, undefined, {
                            blockId: documentId,
                            autoDetectDateTime: autoDetect,
                            defaultProjectId: projectId,
                            defaultCustomGroupId: groupId,
                            defaultMilestoneId: milestoneId,
                            defaultCategoryId: categoryId,
                            mode: 'block',
                            plugin: this
                        });
                        dialog.show();
                    } catch (err) {
                        const dialog = new QuickReminderDialog(undefined, undefined, undefined, undefined, {
                            blockId: documentId,
                            autoDetectDateTime: autoDetect,
                            mode: 'block',
                            plugin: this
                        });
                        dialog.show();
                    }
                }
            }
        });

        const pomodoroDirectStart = this.settings?.pomodoroDirectStart;
        detail.menu.addItem({
            icon: "iconTNPomodoro",
            label: i18n("startPomodoro") || "开始番茄钟",
            ...(pomodoroDirectStart
                ? { click: () => this.startPomodoroForBlock(documentId) }
                : { submenu: this.createBlockPomodoroStartSubmenu(documentId) })
        });

        // 添加文档提醒查看功能
        detail.menu.addItem({
            icon: "iconTNTodoList",
            label: i18n("documentReminderManagement"),
            click: () => {
                if (documentId) {
                    const documentReminderDialog = new DocumentReminderDialog(documentId, this);
                    documentReminderDialog.show();
                }
            }
        });

        // 添加项目笔记设置功能
        detail.menu.addItem({
            icon: "iconTNProject",
            label: i18n("projectManagement"),
            click: async () => {
                if (documentId) {
                    const projectData = await this.loadProjectData();
                    let targetProjectId = "";
                    let targetProjectTitle = "";

                    if (projectData) {
                        if (projectData.hasOwnProperty(documentId)) {
                            targetProjectId = documentId;
                            targetProjectTitle = projectData[documentId]?.title || documentId;
                        } else {
                            const foundProject = Object.values(projectData).find((p: any) => p && p.blockId === documentId);
                            if (foundProject) {
                                targetProjectId = (foundProject as any).id;
                                targetProjectTitle = (foundProject as any).title || targetProjectId;
                            }
                        }
                    }

                    if (targetProjectId) {
                        // 打开项目看板
                        this.openProjectKanbanTab(targetProjectId, targetProjectTitle);
                    } else {
                        const dialog = new ProjectDialog(documentId, this);
                        dialog.show();
                    }
                }
            }
        });


    }

    private handleBlockMenu({ detail }) {
        const blockElements = Array.isArray(detail.blockElements) ? detail.blockElements : [];
        this.addTaskListSortMenu(detail, blockElements);

        // 检查选中的块是否包含列表块或列表项块
        const hasListOrListItem = blockElements.some(el => {
            const type = el?.getAttribute("data-type");
            return type === "NodeList" || type === "NodeListItem";
        });

        // 1. 单选任何块时，都显示原有的“设置任务”选项（对该块本身设置提醒）
        if (blockElements.length === 1) {
            const blockElement = blockElements[0];
            detail.menu.addItem({
                icon: "iconTNNotification",
                label: i18n("setTimeReminder"),
                click: () => {
                    const blockId = blockElement.getAttribute("data-node-id");
                    if (blockId) {
                        this.handleMultipleBlocks([blockId]);
                    }
                }
            });
        }

        // 2. 如果包含列表或列表项，且是多选或单选块有子项，才显示识别/不识别批量选项
        const singleSelectedHasChildren =
            blockElements.length === 1 && this.hasListChildren(blockElements[0]);
        if (hasListOrListItem && (blockElements.length > 1 || singleSelectedHasChildren)) {
            const hierarchicalCount = this.getHierarchicalCount(blockElements);
            const flatCount = this.getFlatCount(blockElements);

            // 只有存在嵌套子项时，才显示“识别子任务”选项
            if (hierarchicalCount > flatCount) {
                detail.menu.addItem({
                    icon: "iconTNNotification",
                    label: i18n("batchTasksWithSubtasks", { count: String(hierarchicalCount) }),
                    click: async () => {
                        await this.handleHierarchicalBatchCreateFromSelection(blockElements);
                    }
                });
            }

            detail.menu.addItem({
                icon: "iconTNNotification",
                label: i18n("batchTasksWithoutSubtasks", { count: String(flatCount) }),
                click: async () => {
                    await this.handleFlatBatchCreateFromSelection(blockElements);
                }
            });
        } else if (blockElements.length > 1) {
            // 3. 不包含列表相关的普通多选，显示默认的批量设置
            detail.menu.addItem({
                icon: "iconTNNotification",
                label: i18n("batchSetReminderBlocks", { count: blockElements.length.toString() }),
                click: () => {
                    const blockIds = blockElements
                        .map(el => el.getAttribute("data-node-id"))
                        .filter(id => id);

                    if (blockIds.length > 0) {
                        this.handleMultipleBlocks(blockIds);
                    }
                }
            });
        }

        // 添加查看绑定任务菜单项（仅当选中单个块且有custom-bind-reminders属性时显示）
        if (blockElements.length === 1) {
            const blockElement = blockElements[0];
            const blockId = blockElement.getAttribute("data-node-id");

            if (blockId) {
                const pomodoroDirectStart = this.settings?.pomodoroDirectStart;
                detail.menu.addItem({
                    icon: "iconTNPomodoro",
                    label: i18n("startPomodoro") || "开始番茄钟",
                    ...(pomodoroDirectStart
                        ? { click: () => this.startPomodoroForBlock(blockId) }
                        : { submenu: this.createBlockPomodoroStartSubmenu(blockId) })
                });
            }

            if (blockId && blockElement.hasAttribute("custom-bind-reminders")) {
                detail.menu.addItem({
                    icon: "iconTNTodoList",
                    label: i18n("viewBoundTasks"),
                    click: async () => {
                        const { BlockRemindersDialog } = await import("./components/dialog/BlockRemindersDialog");
                        const dialog = new BlockRemindersDialog(blockId, this);
                        await dialog.show();
                    }
                });
            }
        }

    }

    private addTaskListSortMenu(detail: any, blockElements: HTMLElement[]) {
        const targets = getTaskListSortTargets(blockElements);
        if (!targets.length) return;
        if (this.settings.enableTaskListSort === false && this.settings.showTaskListAutoSortMenu === false) return;
        const sorter = this.taskListAutoSorter;
        // 同一份状态快照供自动和手动菜单使用，避免重复请求完整列表。
        const states = sorter ? sorter.getStates(targets) : Promise.resolve([]);
        const submenu: IMenu[] = [];
        const autoSortMenu = this.createTaskListAutoSortMenu(detail, targets, states);
        if (autoSortMenu) submenu.push(autoSortMenu);
        if (this.settings.enableTaskListSort !== false) {
            submenu.push(this.createTaskListManualSortMenu(detail, targets, states));
        }
        if (submenu.length) {
            detail.menu.addItem({
                icon: 'iconSort',
                label: i18n('taskListSort'),
                submenu,
            });
        }
        // 即使两个菜单均隐藏，也接住状态请求失败，避免未处理的 Promise 拒绝。
        void states.catch(error => console.error('Failed to read task list sort state:', error));
    }

    private createTaskListManualSortMenu(detail: any, targets: ReturnType<typeof getTaskListSortTargets>,
        states: ReturnType<TaskListAutoSorter['getStates']>): IMenu {
        const sorter = this.taskListAutoSorter;
        const canSort = () => this.settings.enableTaskListSort !== false &&
            !this.storageDisposed && !window.siyuan?.config?.editor?.readOnly &&
            !detail.protyle?.disabled && !detail.protyle?.options?.action?.includes('cb-get-history');
        const position = this.settings.taskListSortMenuMode === 'top' ? 'top' : 'bottom';
        return {
            icon: position === 'bottom' ? 'iconDown' : 'iconUp',
            label: i18n(position === 'bottom' ? 'completedTasksToBottom' : 'completedTasksToTop'),
            disabled: !canSort(),
            bind: (element: HTMLElement) => {
                // 等待状态时先隐藏，自动排序启用的列表不再显示手动排序。
                element.style.display = 'none';
                void states.then(values => {
                    if (!sorter || values.some(state => state.position === null)) element.style.display = '';
                }).catch(() => {});
            },
            click: async () => {
                const pending = this.taskListSortQueue.then(async () => {
                    if (!canSort()) return;
                    const manualTargets = sorter
                        ? (await sorter.getStates(targets)).filter(state => state.position === null)
                            .map(state => ({ id: state.id, kind: 'list' as const }))
                        : targets;
                    if (!canSort() || !manualTargets.length) return;
                    await sortTaskLists(manualTargets, position, async (url, data) => {
                        const response = await fetchSyncPost(url, { ...data,
                            ...(detail.protyle?.notebookId ? { notebook: detail.protyle.notebookId } : {}) });
                        if (!response || response.code !== 0) throw new Error(response?.msg || 'Task list sort request failed');
                        return response.data;
                    }, { app: this.app.appId, session: this.name }, canSort);
                });
                this.taskListSortQueue = pending.catch(() => {});
                try {
                    await pending;
                } catch (error) {
                    console.error('Failed to sort task list:', error);
                    showMessage(i18n('taskListSortFailed'), 5000, 'error');
                }
            },
        };
    }

    private createTaskListAutoSortMenu(detail: any, targets: ReturnType<typeof getTaskListSortTargets>,
        states: ReturnType<TaskListAutoSorter['getStates']>): IMenu | undefined {
        const sorter = this.taskListAutoSorter;
        if (!sorter || this.settings.showTaskListAutoSortMenu === false) return;
        const canEdit = () => !this.storageDisposed && !window.siyuan?.config?.editor?.readOnly &&
            !detail.protyle?.disabled && !detail.protyle?.options?.action?.includes('cb-get-history');
        const bindState = (element: HTMLElement) => {
            element.setAttribute('disabled', 'disabled');
            void states.then(values => {
                if (!values.length || !canEdit()) return;
                element.removeAttribute('disabled');
                if (values.every(state => state.position !== null)) {
                    element.insertAdjacentHTML('beforeend', '<svg class="b3-menu__checked"><use xlink:href="#iconSelect"></use></svg>');
                }
            }).catch(error => {
                console.error('Failed to read task list auto-sort state:', error);
            });
        };
        const applyChange = async () => {
            if (!canEdit() || this.settings.showTaskListAutoSortMenu === false) return;
            try {
                await sorter.toggle(targets, this.settings.taskListSortMenuMode === 'top' ? 'top' : 'bottom', canEdit);
            } catch (error) {
                console.error('Failed to update task list auto-sort:', error);
                showMessage(i18n('taskListSortFailed'), 5000, 'error');
            }
        };
        return {
            icon: 'iconSort', label: i18n('taskListAutoSort'), disabled: !canEdit(),
            bind: bindState, click: applyChange,
        };
    }

    private handleDatabaseMenu({ detail }: { detail: DatabaseMenuContext & { menu: any } }) {
        const ids = getDatabaseSelectedIds(detail);
        if (!ids.length) return;

        const readSources = async () => {
            const { request } = await import("./api");
            return readDatabaseTaskSources(detail, request);
        };
        detail.menu.addItem({
            icon: "iconTNNotification",
            label: ids.length === 1 ? i18n("setTimeReminder")
                : i18n("batchSetReminderBlocks", { count: ids.length.toString() }),
            click: async () => {
                try {
                    const sources = await readSources();
                    if (sources.length === 1 && sources[0].blockId) {
                        await this.handleMultipleBlocks([sources[0].blockId]);
                    } else {
                        const source = sources[0];
                        const defaults = await this.getInheritedProjectAndGroup(source.blockId || source.databaseBlockId);
                        const defaultSettings = {
                            defaultProjectId: defaults.projectId,
                            defaultCustomGroupId: defaults.groupId,
                            defaultMilestoneId: defaults.milestoneId,
                            defaultCategoryId: defaults.categoryId,
                        };
                        if (sources.length === 1) {
                            const dialog = new QuickReminderDialog(undefined, undefined, undefined, undefined, {
                                ...defaultSettings,
                                defaultTitle: source.title || i18n("untitledTask"),
                                defaultUrl: source.url,
                                autoDetectDateTime: await this.getAutoDetectDateTimeEnabled(),
                                mode: 'quick',
                                plugin: this,
                            });
                            await dialog.show();
                        } else {
                            this.batchReminderDialog ||= new BatchReminderDialog(this);
                            await this.batchReminderDialog.showDatabaseItems(sources, defaultSettings);
                        }
                    }
                } catch (error) {
                    console.error("Failed to create task for database entry:", error);
                    showMessage(i18n("operationFailed"), 3000);
                }
            },
        });

        if (ids.length !== 1) return;
        const startPomodoro = async (workDurationOverride?: number) => {
            try {
                const [source] = await readSources();
                if (source.blockId) {
                    await this.startPomodoroForBlock(source.blockId, workDurationOverride);
                } else {
                    await this.startPomodoroForReminder(
                        buildDatabasePomodoroReminder(source, i18n("untitledTask") || "未命名任务"), workDurationOverride);
                }
            } catch (error) {
                console.error("Failed to start pomodoro timer for database entry:", error);
                showMessage(i18n("operationFailed"), 3000);
            }
        };
        detail.menu.addItem({
            icon: "iconTNPomodoro",
            label: i18n("startPomodoro") || "开始番茄钟",
            ...(this.settings?.pomodoroDirectStart ? { click: () => startPomodoro() } : {
                submenu: createSharedPomodoroStartSubmenu({
                    source: { id: ids[0], title: i18n("untitledTask") || "未命名任务" },
                    plugin: this,
                    startPomodoro,
                }),
            }),
        });
    }

    private hasListChildren(blockElement: HTMLElement): boolean {
        const dataType = blockElement?.getAttribute("data-type");
        if (dataType === "NodeList") {
            return blockElement.querySelector('[data-type="NodeListItem"]') !== null;
        }
        if (dataType === "NodeListItem") {
            return blockElement.querySelector('[data-type="NodeList"]') !== null;
        }
        return false;
    }

    private async buildPomodoroReminderFromBlock(blockId: string): Promise<any | null> {
        try {
            const { getBlockByID } = await import("./api");
            const block = await getBlockByID(blockId);
            if (!block) {
                showMessage(i18n("blockNotExist") || "块不存在", 2500);
                return null;
            }

            // 列表/列表项的 content 会包含子块，使用 fcontent 并去除列表标记
            const isListType = block.type === 'l' || block.type === 'i';
            let rawTitle = '';
            if (isListType) {
                rawTitle = String(block.fcontent || block.content || '').trim();
                rawTitle = rawTitle
                    .replace(/^[-*+]\s+\[[ xX]\]\s+/, '')
                    .replace(/^[-*+]\s+/, '')
                    .replace(/^\d+\.\s+/, '')
                    .trim();
            } else {
                rawTitle = String(block.content || '').trim();
            }
            const title = rawTitle || (i18n("untitledTask") || "未命名任务");
            return {
                id: blockId,
                title: title.length > 80 ? `${title.slice(0, 80)}...` : title,
                blockId,
                isBlockPomodoro: true,
            };
        } catch (error) {
            console.error("Failed to read block information; cannot start pomodoro timer:", error);
            showMessage(i18n("blockPreviewFailed") || "获取块信息失败", 3000);
            return null;
        }
    }

    private createBlockPomodoroStartSubmenu(blockId: string): any[] {
        return createSharedPomodoroStartSubmenu({
            source: {
                id: blockId,
                title: i18n("untitledTask") || "未命名任务",
            },
            plugin: this,
            startPomodoro: (workDurationOverride?: number) => this.startPomodoroForBlock(blockId, workDurationOverride),
        });
    }

    private async startPomodoroForBlock(blockId: string, workDurationOverride?: number) {
        const reminder = await this.buildPomodoroReminderFromBlock(blockId);
        if (!reminder) return;

        await this.startPomodoroForReminder(reminder, workDurationOverride);
    }

    private async startPomodoroForReminder(reminder: any, workDurationOverride?: number) {
        const pomodoroManager = PomodoroManager.getInstance();
        if (pomodoroManager.hasActivePomodoroTimer()) {
            const currentState = pomodoroManager.getCurrentState();
            const currentTitle = currentState.reminderTitle || (i18n("untitledTask") || "未命名任务");
            const newTitle = reminder.title || (i18n("untitledTask") || "未命名任务");

            let confirmMessage = `${i18n("currentPomodoroTask") || "当前番茄钟任务"}："${currentTitle}"\n${i18n("switchPomodoroTask") || "切换番茄钟任务"}："${newTitle}"`;
            if (currentState.isRunning && !currentState.isPaused) {
                if (!pomodoroManager.pauseCurrentTimer()) {
                    console.warn("Failed to pause current pomodoro timer");
                }
                confirmMessage += `\n\n${i18n("confirm") || "确定"}后将继承当前计时进度继续。`;
            }

            confirm(
                i18n("switchPomodoroTask") || "切换番茄钟任务",
                confirmMessage,
                () => {
                    this.performStartPomodoroForBlock(reminder, currentState, workDurationOverride).catch((error) => {
                        console.error("Failed to switch pomodoro task:", error);
                        showMessage(i18n("operationFailed"), 3000);
                    });
                },
                () => {
                    if (currentState.isRunning && !currentState.isPaused) {
                        pomodoroManager.resumeCurrentTimer();
                    }
                }
            );
            return;
        }

        pomodoroManager.cleanupInactiveTimer();
        await this.performStartPomodoroForBlock(reminder, undefined, workDurationOverride);
    }

    private async performStartPomodoroForBlock(reminder: any, inheritState?: any, workDurationOverride?: number) {
        const settings = await this.getPomodoroSettings();
        const runtimeSettings = workDurationOverride && workDurationOverride > 0
            ? { ...settings, workDuration: workDurationOverride }
            : settings;

        const hasStandaloneWindow = (this as any).pomodoroWindowId;
        if (hasStandaloneWindow && typeof (this as any).openPomodoroWindow === "function") {
            await (this as any).openPomodoroWindow(reminder, runtimeSettings, false, inheritState);
            return;
        }

        const pomodoroManager = PomodoroManager.getInstance();
        pomodoroManager.closeCurrentTimer();

        const { PomodoroTimer } = await import("./components/panel/PomodoroTimer");
        const pomodoroTimer = new PomodoroTimer(reminder, runtimeSettings, false, inheritState, this);
        pomodoroManager.setCurrentPomodoroTimer(pomodoroTimer);
        pomodoroTimer.show();
    }

    /**
     * 获取列表块的所有列表项子块ID
     * @param listBlockId 列表块ID
     * @returns 列表项子块ID数组
     */
    private async getListItemBlockIds(listBlockId: string): Promise<string[]> {
        try {
            const { getChildBlocks } = await import("./api");
            const childBlocks = await getChildBlocks(listBlockId);
            if (childBlocks && Array.isArray(childBlocks)) {
                // 过滤出列表项块（type为'i'表示列表项）
                return childBlocks
                    .filter(block => block.type === 'i')
                    .map(block => block.id)
                    .filter(id => id);
            }
        } catch (error) {
            console.warn("Failed to get list item child blocks:", error);
        }
        return [];
    }
    /**
     * 递归获取列表块的层级结构（支持任意深度层级）
     */
    private async getListHierarchy(listBlockId: string): Promise<ListItemNode[]> {
        try {
            const { getChildBlocks } = await import("./api");
            const children = await getChildBlocks(listBlockId);
            const listItems = children.filter(b => b.type === 'i');

            const nodes: ListItemNode[] = [];
            for (const item of listItems) {
                const node = await this.getListItemHierarchy(item.id);
                if (node) {
                    nodes.push(node);
                }
            }
            return nodes;
        } catch (error) {
            console.warn("Failed to get list hierarchy:", error);
            return [];
        }
    }

    /**
     * 检查列表块 DOM 元素是否包含嵌套子列表
     */
    private hasNestedList(listBlockElement: HTMLElement): boolean {
        return !!listBlockElement.querySelector(
            ':scope > [data-type="NodeListItem"] > [data-type="NodeList"]'
        );
    }

    /**
     * 处理层级列表的批量任务创建
     * 为顶层列表项创建父任务，为嵌套列表项创建子任务
     */
    private async handleHierarchicalBatchCreate(listBlockId: string) {
        try {
            // 1. 获取层级结构
            const hierarchy = await this.getListHierarchy(listBlockId);

            // 2. 收集所有 block ID（按层级顺序：父在前，子在后）
            const allBlockIds: string[] = [];
            // 构建 hierarchyMap: parentBlockId → childBlockIds[]
            const hierarchyMap = new Map<string, string[]>();

            const collectNode = (node: ListItemNode) => {
                allBlockIds.push(node.id);
                if (node.children.length > 0) {
                    const childIds = node.children.map(c => c.id);
                    hierarchyMap.set(node.id, childIds);
                    node.children.forEach(collectNode);
                }
            };

            for (const node of hierarchy) {
                collectNode(node);
            }

            if (allBlockIds.length === 0) return;

            // 3. 确保 batchReminderDialog 已初始化
            if (!this.batchReminderDialog) {
                this.batchReminderDialog = new BatchReminderDialog(this);
            }

            // 4. 尝试获取继承信息
            let defaultSettings = {};
            try {
                const { projectId, groupId, milestoneId, categoryId } = await this.getInheritedProjectAndGroup(allBlockIds[0]);
                defaultSettings = {
                    defaultProjectId: projectId,
                    defaultCustomGroupId: groupId,
                    defaultMilestoneId: milestoneId,
                    defaultCategoryId: categoryId
                };
            } catch (err) {
                console.warn("Failed to get inheritance settings:", err);
            }

            // 5. 使用 BatchReminderDialog 显示，传入层级信息
            await this.batchReminderDialog.show(allBlockIds, defaultSettings, hierarchyMap);
        } catch (error) {
            console.error("Failed to create tasks in batch from hierarchy:", error);
            showMessage(i18n("batchCreateFailed") || "批量创建任务失败", 3000, "error");
        }
    }

    /**
     * 递归获取单个列表项的子列表层级关系（支持任意深度层级）
     */
    private async getListItemHierarchy(listItemBlockId: string): Promise<ListItemNode | null> {
        try {
            const { getChildBlocks } = await import("./api");
            const node: ListItemNode = { id: listItemBlockId, children: [] };

            // 查找当前列表项下面的子列表
            const itemChildren = await getChildBlocks(listItemBlockId);
            if (itemChildren && Array.isArray(itemChildren)) {
                const subLists = itemChildren.filter(b => b.type === 'l');
                for (const subList of subLists) {
                    const subChildren = await getChildBlocks(subList.id);
                    if (subChildren && Array.isArray(subChildren)) {
                        const subItems = subChildren.filter(b => b.type === 'i');
                        for (const subItem of subItems) {
                            const subNode = await this.getListItemHierarchy(subItem.id);
                            if (subNode) {
                                node.children.push(subNode);
                            }
                        }
                    }
                }
            }
            return node;
        } catch (error) {
            console.warn("Failed to get list item sublist hierarchy:", error);
            return null;
        }
    }

    private getHierarchicalCount(blockElements: HTMLElement[]): number {
        let count = 0;
        for (const el of blockElements) {
            const dataType = el.getAttribute("data-type");
            if (dataType === "NodeList") {
                count += el.querySelectorAll('[data-type="NodeListItem"]').length;
            } else if (dataType === "NodeListItem") {
                count += 1 + el.querySelectorAll('[data-type="NodeListItem"]').length;
            } else {
                count += 1;
            }
        }
        return count;
    }

    private getFlatCount(blockElements: HTMLElement[]): number {
        let count = 0;
        for (const el of blockElements) {
            const dataType = el.getAttribute("data-type");
            if (dataType === "NodeList") {
                count += el.querySelectorAll(':scope > [data-type="NodeListItem"]').length;
            } else {
                count += 1;
            }
        }
        return count;
    }

    private async handleHierarchicalBatchCreateFromSelection(blockElements: HTMLElement[]) {
        try {
            const allBlockIds: string[] = [];
            const hierarchyMap = new Map<string, string[]>();

            const collectNode = (node: ListItemNode) => {
                allBlockIds.push(node.id);
                if (node.children.length > 0) {
                    const childIds = node.children.map(c => c.id);
                    hierarchyMap.set(node.id, childIds);
                    node.children.forEach(collectNode);
                }
            };

            for (const el of blockElements) {
                const id = el.getAttribute("data-node-id");
                if (!id) continue;

                const dataType = el.getAttribute("data-type");
                if (dataType === "NodeList") {
                    const hierarchy = await this.getListHierarchy(id);
                    for (const node of hierarchy) {
                        collectNode(node);
                    }
                } else if (dataType === "NodeListItem") {
                    const node = await this.getListItemHierarchy(id);
                    if (node) {
                        collectNode(node);
                    }
                } else {
                    allBlockIds.push(id);
                }
            }

            // 过滤重复的 block ID
            const uniqueBlockIds = Array.from(new Set(allBlockIds));

            if (uniqueBlockIds.length === 0) return;

            if (!this.batchReminderDialog) {
                this.batchReminderDialog = new BatchReminderDialog(this);
            }

            let defaultSettings = {};
            try {
                const { projectId, groupId, milestoneId, categoryId } = await this.getInheritedProjectAndGroup(uniqueBlockIds[0]);
                defaultSettings = {
                    defaultProjectId: projectId,
                    defaultCustomGroupId: groupId,
                    defaultMilestoneId: milestoneId,
                    defaultCategoryId: categoryId
                };
            } catch (err) {
                console.warn("Failed to get inheritance settings:", err);
            }

            await this.batchReminderDialog.show(uniqueBlockIds, defaultSettings, hierarchyMap.size > 0 ? hierarchyMap : undefined);
        } catch (error) {
            console.error("Failed to create tasks in batch from hierarchy:", error);
            showMessage(i18n("batchCreateFailed") || "批量创建任务失败", 3000, "error");
        }
    }

    private async handleFlatBatchCreateFromSelection(blockElements: HTMLElement[]) {
        try {
            const blockIds: string[] = [];
            for (const el of blockElements) {
                const id = el.getAttribute("data-node-id");
                if (!id) continue;

                const dataType = el.getAttribute("data-type");
                if (dataType === "NodeList") {
                    const listItems = await this.getListItemBlockIds(id);
                    blockIds.push(...listItems);
                } else {
                    blockIds.push(id);
                }
            }

            const uniqueBlockIds = Array.from(new Set(blockIds));
            if (uniqueBlockIds.length > 0) {
                await this.handleMultipleBlocks(uniqueBlockIds);
            }
        } catch (error) {
            console.error("Failed to create tasks in batch:", error);
            showMessage(i18n("batchCreateFailed") || "批量创建任务失败", 3000, "error");
        }
    }

    private async handleMultipleBlocks(blockIds: string[], hierarchyMap?: Map<string, string[]>) {
        if (blockIds.length === 1) {
            // 单个块时使用普通对话框，应用自动检测设置
            const autoDetect = await this.getAutoDetectDateTimeEnabled();
            let parentTaskId: string | undefined;
            try {
                parentTaskId = await this.getParentTaskId(blockIds[0]);
            } catch (e) {
                // ignore
            }
            try {
                const { projectId, groupId, milestoneId, categoryId } = await this.getInheritedProjectAndGroup(blockIds[0]);
                const dialog = new QuickReminderDialog(undefined, undefined, undefined, undefined, {
                    blockId: blockIds[0],
                    autoDetectDateTime: autoDetect,
                    defaultProjectId: projectId,
                    defaultCustomGroupId: groupId,
                    defaultMilestoneId: milestoneId,
                    defaultCategoryId: categoryId,
                    defaultParentId: parentTaskId,
                    mode: 'block',
                    plugin: this
                });
                dialog.show();
            } catch (err) {
                const dialog = new QuickReminderDialog(undefined, undefined, undefined, undefined, {
                    blockId: blockIds[0],
                    autoDetectDateTime: autoDetect,
                    defaultParentId: parentTaskId,
                    mode: 'block',
                    plugin: this
                });
                dialog.show();
            }
        } else {
            // 确保 batchReminderDialog 已初始化
            if (!this.batchReminderDialog) {
                this.batchReminderDialog = new BatchReminderDialog(this);
            }

            // 尝试获取第一个块的继承信息作为默认值
            let defaultSettings = {};
            try {
                const { projectId, groupId, milestoneId, categoryId } = await this.getInheritedProjectAndGroup(blockIds[0]);
                defaultSettings = {
                    defaultProjectId: projectId,
                    defaultCustomGroupId: groupId,
                    defaultMilestoneId: milestoneId,
                    defaultCategoryId: categoryId
                };
            } catch (err) {
                console.warn("Failed to get inheritance settings:", err);
            }

            // 使用新的批量设置组件
            await this.batchReminderDialog.show(blockIds, defaultSettings);
        }
    }

    private supportsStandalonePomodoroWindow(frontend = getFrontend()): boolean {
        return !this.isInMobileApp && frontend.startsWith('desktop') && typeof (window as any).require === 'function';
    }

    private syncPomodoroTopBar(settings: any): void {
        const frontend = getFrontend();
        const mobile = this.isInMobileApp || frontend.endsWith('mobile');
        const enabled = (mobile || this.supportsStandalonePomodoroWindow(frontend)) &&
            settings.enablePomodoroTopBar !== false;
        if (enabled && !this.pomodoroTopBarEl) {
            this.pomodoroTopBarEl = this.addTopBar({
                icon: 'iconTNPomodoro',
                title: i18n(mobile ? 'showPomodoroFloatingWindow' : 'togglePomodoroWindow'),
                position: 'left',
                callback: () => { void this.togglePomodoroWindow(); }
            });
        }
        if (this.pomodoroTopBarEl) this.pomodoroTopBarEl.style.display = enabled ? '' : 'none';
    }

    private async togglePomodoroWindow(): Promise<void> {
        if (this.pomodoroWindowToggleBusy || this.storageDisposed) return;
        this.pomodoroWindowToggleBusy = true;
        const manager = PomodoroManager.getInstance();
        let newTimer: PomodoroTimer | null = null;
        try {
            const mobile = this.isInMobileApp || getFrontend().endsWith('mobile');
            // 等待正在创建的计时器，避免连点或任务启动期间重复开窗。
            const current = manager.getCurrentPomodoroTimer();
            if (current) await current.show(false);
            if (this.storageDisposed) return;

            const { PomodoroTimer } = await import('./components/panel/PomodoroTimer');
            if (mobile) {
                // 移动端只唤出已有内部悬浮窗，不改变计时或暂停状态。
                if (current && await current.showFloatingWindow()) return;
            } else {
                // 也查找其他思源窗口持有的计时器；只控制原生窗口，不接管其计时。
                if (await PomodoroTimer.toggleExistingStandaloneWindow(this)) return;
            }
            if (this.storageDisposed) return;
            if (manager.hasActivePomodoroTimer()) {
                showMessage(i18n(mobile ? 'pomodoroWindowInOtherView' : 'pomodoroWindowNotStandalone'), 5000);
                return;
            }

            const settings = await this.getPomodoroSettings();
            if (this.storageDisposed) return;
            manager.cleanupInactiveTimer();
            newTimer = new PomodoroTimer({
                id: 'pomodoro-standalone', title: i18n('pomodoroFocusDefault')
            }, { ...settings, globalWindowEnabled: !mobile }, false, undefined, this);
            manager.setCurrentPomodoroTimer(newTimer);
            // 打开待开始的窗口，等用户主动开始计时。
            await newTimer.show(false);
            const windowReady = mobile ? await newTimer.showFloatingWindow() : newTimer.isStandaloneWindow();
            if (this.storageDisposed || !windowReady) {
                throw new Error('Pomodoro window was not created');
            }
        } catch (error) {
            if (newTimer) {
                newTimer.destroy();
                if (manager.getCurrentPomodoroTimer() === newTimer) manager.setCurrentPomodoroTimer(null);
            }
            if (!this.storageDisposed) {
                console.error('Failed to open or toggle pomodoro window:', error);
                showMessage(i18n('operationFailed'), 3000);
            }
        } finally {
            this.pomodoroWindowToggleBusy = false;
        }
    }

    private initCoordinator() {
        const channelName = this.getWorkspaceScopedChannelName('siyuan-plugin-task-note-management-coordinator');
        this.coordinatorChannel = new BroadcastChannel(channelName);

        // 监听来自其他窗口的消息
        this.coordinatorChannel.onmessage = (event) => {
            const type = event.data?.type;
            if (type === 'reminderUpdated' || type === 'habitUpdated' || type === 'calendarConfigUpdated') {
                // 转发给当前窗口的其他组件，附带标记避免循环发送
                window.dispatchEvent(new CustomEvent(type, { detail: { _fromSync: true, source: event.data?.source } }));
                // 刷新徽章
                this.updateBadges();
                this.updateProjectBadges();
                if (event.data?.source !== 'icsSubscription') this.updateHabitBadges();
            } else if (type === 'pomodoroQueryActive') {
                // 若本窗口有活跃的番茄钟，通知询问方无需再次恢复
                if (PomodoroManager.getInstance().hasActivePomodoroTimer()) {
                    this.coordinatorChannel.postMessage({ type: 'pomodoroActiveConfirm', instanceId: this.instanceId });
                }
            }
        };

        // 监听当前窗口的事件并广播
        const broadcastEvent = (e: CustomEvent) => {
            if (e.detail?._fromSync) return;
            this.coordinatorChannel?.postMessage({ type: e.type, source: e.detail?.source });
        };

        window.addEventListener('reminderUpdated', broadcastEvent as any);
        window.addEventListener('habitUpdated', broadcastEvent as any);
        window.addEventListener('calendarConfigUpdated', broadcastEvent as any);

        this.addCleanup(() => {
            window.removeEventListener('reminderUpdated', broadcastEvent as any);
            window.removeEventListener('habitUpdated', broadcastEvent as any);
            window.removeEventListener('calendarConfigUpdated', broadcastEvent as any);
        });
    }

    /**
     * 为 ICS 自动同步协调窗口；提醒调度由内核独立负责。
     */
    public isPrimaryInstance(): boolean {
        const now = Date.now();
        const lockKey = 'siyuan_task_note_coordinator_lock';
        const lockStr = localStorage.getItem(lockKey);

        if (lockStr) {
            try {
                const lock = JSON.parse(lockStr);
                // 其他窗口持有的租约未过期时，本窗口跳过同步检查。
                if (lock.instanceId !== this.instanceId && now - lock.timestamp < 45000) {
                    return false;
                }
            } catch {
                // 旧锁损坏时重新建立租约。
            }
        }

        localStorage.setItem(lockKey, JSON.stringify({
            instanceId: this.instanceId,
            timestamp: now
        }));
        return true;
    }

    private startReminderReceiver() {
        const presenter = new ReminderEventPresenter({
            isInMobileApp: this.isInMobileApp,
            playNotificationSound: () => this.playNotificationSound(),
            getReminderSystemNotificationEnabled: () => this.getReminderSystemNotificationEnabled(),
            getShowInternalNotificationEnabled: () => this.getShowInternalNotificationEnabled(),
            getCategory: id => this.categoryManager.getCategoryById(id),
            canPresent: () => this.frontendReminders !== null,
            showSystem: (title, message, info) => this.showReminderSystemNotification(title, message, info)
        });
        this.frontendReminders = new FrontendReminderService({
            owner: this.instanceId,
            isReady: () => this.kernel.state.code === 2,
            bind: (method, handler) => this.kernel.rpc.bind(method, handler),
            unbind: (method, handler) => this.kernel.rpc.unbind(method, handler),
            call: (method, params) => params === undefined ? this.kernel.rpc.call[method]() : this.kernel.rpc.call[method](params),
            canReceive: () => !this.isInMobileApp,
            hasNotified: async event => {
                await this.loadNotifyData(true);
                return event.event === 'daily-reminders'
                    ? this.hasNotifiedToday(event.logicalDate) : this.hasReminderNotified(event.frontendKey);
            },
            markNotified: event => event.event === 'daily-reminders'
                ? this.markNotifiedToday(event.logicalDate) : this.markReminderNotified(event.frontendKey),
            show: event => presenter.show(event),
            onLogicalDate: date => {
                if (!date || date === this.currentLogicalDate) return;
                this.currentLogicalDate = date;
                window.dispatchEvent(new CustomEvent('reminderUpdated'));
                window.dispatchEvent(new CustomEvent('habitUpdated'));
            },
            onError: error => console.warn("Failed to receive kernel reminder:", error)
        });
        const refresh = (event?: Event) => {
            if (this.isInMobileApp && (event as CustomEvent)?.detail?.source === 'icsSubscription') {
                void this.queueMobileNotificationRebuild();
            }
            if (this.kernel.state.code !== 2) return;
            void this.kernel.rpc.call['refresh-reminder-schedule']().catch(() => {});
            void this.frontendReminders?.recover();
            void this.desktopEmails?.recover();
        };
        const events = ['reminderUpdated', 'habitUpdated', 'calendarConfigUpdated'];
        for (const event of events) window.addEventListener(event, refresh);
        const resume = () => { if (document.visibilityState === 'visible') refresh(); };
        const onKernelState = (event: CustomEvent) => {
            if (event.detail?.code === 2) {
                void this.frontendReminders?.recover();
                void this.desktopEmails?.recover();
            }
        };
        document.addEventListener('visibilitychange', resume);
        window.addEventListener('focus', refresh);
        this.eventBus.on('kernel-plugin-state-change', onKernelState);
        this.addCleanup(() => {
            for (const event of events) window.removeEventListener(event, refresh);
            document.removeEventListener('visibilitychange', resume);
            window.removeEventListener('focus', refresh);
            this.eventBus.off('kernel-plugin-state-change', onKernelState);
            this.desktopEmails?.stop();
            this.desktopEmails = null;
            this.desktopSmtpSender?.close();
            this.desktopSmtpSender = null;
        });
        this.desktopEmails = new DesktopEmailService({
            owner: this.instanceId,
            canSend: () => !this.isInMobileApp && typeof (window as any).require === 'function',
            isReady: () => this.kernel.state.code === 2,
            isEnabled: () => this.settings?.reminderEmailEnabled === true && this.settings.reminderEmailTransport === 'smtp',
            bind: (method, handler) => this.kernel.rpc.bind(method, handler),
            unbind: (method, handler) => this.kernel.rpc.unbind(method, handler),
            call: (method, params) => params === undefined ? this.kernel.rpc.call[method]() : this.kernel.rpc.call[method](params),
            send: (settings, title, message) => this.getDesktopSmtpSender().send(settings, title, message),
            close: () => this.desktopSmtpSender?.close(),
            onError: stage => console.warn(stage === 'send'
                ? "Desktop SMTP email sending failed; kernel will schedule retry"
                : "Failed to recover pending SMTP emails from kernel")
        });
        this.desktopEmails.start();
        this.frontendReminders.start();
        if (this.isInMobileApp) {
            void this.loadSubscriptionData().then(data => {
                if (Object.values(data?.subscriptions || {}).some((subscription: any) => subscription?.enabled && subscription.type === 'dida')) {
                    return this.queueMobileNotificationRebuild();
                }
            }).catch(error => console.warn('Failed to load mobile subscription reminder schedules:', error));
        }
    }

    private getReminderSkipHolidayDataSnapshot(): HolidayData {
        return (this.holidayDataCache && typeof this.holidayDataCache === 'object') ? this.holidayDataCache : {};
    }

    private canReminderNotifyOnDate(reminder: any, date: string, holidayData: HolidayData = this.getReminderSkipHolidayDataSnapshot()): boolean {
        return !shouldSkipReminderOnDate(reminder, date, this.settings, holidayData);
    }

    // 时间字符串转换为数字便于比较 (HH:MM -> HHMM)
    private extractDateAndTime(value?: string): { date?: string | null, time?: string | null } {
        if (!value || typeof value !== 'string') return { date: null, time: null };
        if (value.includes('T')) {
            const [datePart, timePart] = value.split('T');
            if (!timePart) return { date: datePart, time: null };
            const time = timePart.split(':').slice(0, 2).join(':');
            return { date: datePart, time };
        }
        if (value.includes(' ')) {
            const [datePart, timePart] = value.split(' ');
            const time = (timePart || '').split(':').slice(0, 2).join(':') || null;
            return { date: datePart, time };
        }
        if (value.split(':').length >= 2) {
            return { date: null, time: value.split(':').slice(0, 2).join(':') };
        }
        return { date: null, time: null };
    }

    private normalizeReminderDateText(value?: string | null): string {
        return typeof value === "string" ? value.trim() : "";
    }

    private formatReminderDateForBoundDisplay(dateText: string): string {
        const safeDateText = this.normalizeReminderDateText(dateText);
        if (!safeDateText) return "";
        const compact = safeDateText.replace(/[^\d]/g, "");
        return compact.length === 8 ? compact : safeDateText;
    }

    private normalizeReminderTimeText(value?: string | null): string {
        if (!value || typeof value !== "string") return "";
        const parsed = this.extractDateAndTime(value);
        if (parsed?.time) return parsed.time;
        const trimmed = value.trim();
        if (!trimmed) return "";
        const match = trimmed.match(/^(\d{1,2}):(\d{1,2})/);
        if (!match) return "";
        const hour = Math.max(0, Math.min(23, Number(match[1]) || 0));
        const minute = Math.max(0, Math.min(59, Number(match[2]) || 0));
        return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
    }

    private getReminderLogicalDateForDisplay(dateText: string, timeText?: string): string {
        if (!dateText) return "";
        if (!timeText) return dateText;
        try {
            return getLogicalDateString(new Date(`${dateText}T${timeText}:00`));
        } catch {
            return dateText;
        }
    }

    private parseReminderScheduleTimestamp(dateText: string, timeText?: string): number {
        if (!dateText) return Number.MAX_SAFE_INTEGER;
        const normalizedTime = timeText || "00:00";
        try {
            const dt = new Date(`${dateText}T${normalizedTime}:00`);
            const ts = dt.getTime();
            return Number.isFinite(ts) ? ts : Number.MAX_SAFE_INTEGER;
        } catch {
            return Number.MAX_SAFE_INTEGER;
        }
    }

    private parseReminderCompletedTimestamp(completedAt?: string): number {
        if (!completedAt || typeof completedAt !== "string") return Number.NEGATIVE_INFINITY;
        const ts = new Date(completedAt).getTime();
        return Number.isFinite(ts) ? ts : Number.NEGATIVE_INFINITY;
    }

    private formatReminderScheduleDisplayText(reminder: any): string {
        const dateText = this.normalizeReminderDateText(reminder?.date);
        if (!dateText) {
            const entries: Array<{ time: string; note?: string }> = [];
            if (Array.isArray(reminder?.reminderTimes)) {
                reminder.reminderTimes.forEach((rtItem: any) => {
                    if (!rtItem) return;
                    const rt = typeof rtItem === 'string' ? rtItem : rtItem.time;
                    const note = typeof rtItem === 'string' ? '' : String(rtItem.note || '').trim();
                    if (rt) {
                        entries.push({ time: rt, note });
                    }
                });
            }
            if (entries.length === 0 && typeof reminder?.customReminderTime === 'string' && reminder.customReminderTime.trim()) {
                entries.push({ time: reminder.customReminderTime.trim() });
            }

            if (entries.length > 0) {
                try {
                    const times = entries.map(item => {
                        let s = String(item.time).trim();
                        let timePart = s.includes('T') ? s.split('T')[1] : s;
                        const displayTime = timePart ? timePart.substring(0, 5) : '';
                        return item.note && displayTime ? `${displayTime}（${item.note}）` : displayTime;
                    }).filter(Boolean).join(', ');
                    if (times) {
                        return `⏰${times}`;
                    }
                } catch (e) {
                    console.warn('format reminderTimes failed', e);
                }
            }
            return "";
        }
        const timeText = this.normalizeReminderTimeText(reminder?.time);
        const displayDateText = this.formatReminderDateForBoundDisplay(dateText);
        const endDateText = this.normalizeReminderDateText(reminder?.endDate) || dateText;
        const displayEndDateText = this.formatReminderDateForBoundDisplay(endDateText);
        const endTimeText = this.normalizeReminderTimeText(reminder?.endTime);

        if (endDateText !== dateText && !endTimeText) {
            const startText = timeText ? `${displayDateText} ${timeText}` : displayDateText;
            return `${startText}-${displayEndDateText}`;
        }

        if (!endTimeText) {
            return timeText ? `${displayDateText} ${timeText}` : displayDateText;
        }

        if (endDateText === dateText) {
            if (timeText) {
                return `${displayDateText} ${timeText}-${endTimeText}`;
            }
            return `${displayDateText} ${endTimeText}`;
        }

        const startText = timeText ? `${displayDateText} ${timeText}` : displayDateText;
        const endText = `${displayEndDateText} ${endTimeText}`;
        return `${startText}-${endText}`;
    }

    private formatReminderCompletedDisplayText(completedAt?: string): string {
        if (!completedAt || typeof completedAt !== "string") return "";
        try {
            const dt = new Date(completedAt);
            if (!Number.isFinite(dt.getTime())) return "";
            const datePart = dt.toLocaleDateString(getLocaleTag());
            const timePart = dt.toLocaleTimeString(getLocaleTag(), {
                hour: "2-digit",
                minute: "2-digit",
                hour12: false
            });
            return `${datePart} ${timePart}`.trim();
        } catch {
            return "";
        }
    }

    private isReminderOverdueForBoundDateDisplay(reminder: any, logicalToday: string): boolean {
        const startDate = this.normalizeReminderDateText(reminder?.date);
        if (!startDate) return false;
        const startTime = this.normalizeReminderTimeText(reminder?.time);
        const startLogicalDate = this.getReminderLogicalDateForDisplay(startDate, startTime);

        const endDate = this.normalizeReminderDateText(reminder?.endDate) || startDate;
        const endTime = this.normalizeReminderTimeText(reminder?.endTime) || startTime;
        const endLogicalDate = this.getReminderLogicalDateForDisplay(endDate, endTime) || startLogicalDate;

        return !!endLogicalDate && compareDateStrings(endLogicalDate, logicalToday) < 0;
    }

    public areAllBoundRemindersAbandoned(reminderIds: string[]): boolean {
        const reminders = (reminderIds || [])
            .map((id) => this.reminderDataCache?.[String(id || "").trim()])
            .filter((reminder: any) => reminder?.id);
        return reminders.length > 0 && reminders.every((reminder: any) => reminder.kanbanStatus === "abandoned");
    }

    private buildBoundReminderDateDisplayInfo(
        reminderIds: string[],
        reminderData: any
    ): BoundReminderDateDisplayInfo | null {
        const normalizedIds = Array.from(new Set((reminderIds || []).map((id) => String(id || "").trim()).filter(Boolean)));
        if (normalizedIds.length === 0) return null;
        if (!reminderData || typeof reminderData !== "object") return null;

        const idOrderMap = new Map<string, number>();
        normalizedIds.forEach((id, index) => idOrderMap.set(id, index));

        const reminders = normalizedIds
            .map((id) => reminderData[id])
            .filter((reminder: any) => reminder && reminder.id && reminder.kanbanStatus !== "abandoned");
        if (reminders.length === 0) return null;

        const allCompleted = reminders.every((reminder: any) => !!reminder.completed);
        if (allCompleted) {
            let selectedReminder: any = reminders[0];
            let latestCompletedTs = this.parseReminderCompletedTimestamp(selectedReminder?.completedAt);
            for (const reminder of reminders.slice(1)) {
                const ts = this.parseReminderCompletedTimestamp(reminder?.completedAt);
                if (ts > latestCompletedTs) {
                    selectedReminder = reminder;
                    latestCompletedTs = ts;
                }
            }

            if (!Number.isFinite(latestCompletedTs) || latestCompletedTs === Number.NEGATIVE_INFINITY) {
                selectedReminder = reminders[reminders.length - 1];
            }

            let displayText = this.formatReminderCompletedDisplayText(selectedReminder?.completedAt);
            if (!displayText) {
                displayText = this.formatReminderScheduleDisplayText(selectedReminder);
            }
            if (!displayText) {
                displayText = i18n("completed") || "已完成";
            }

            return {
                reminderId: String(selectedReminder.id),
                displayText,
                displayType: "completed",
            };
        }

        const logicalToday = getLogicalDateString();
        const incompleteWithDate = reminders.filter((reminder: any) =>
            !reminder.completed && (
                this.normalizeReminderDateText(reminder?.date) ||
                (reminder.reminderTimes && reminder.reminderTimes.length > 0) ||
                (typeof reminder.customReminderTime === 'string' && reminder.customReminderTime.trim())
            )
        );
        if (incompleteWithDate.length === 0) return null;

        const nonOverdueIncomplete = incompleteWithDate.filter((reminder: any) =>
            !this.isReminderOverdueForBoundDateDisplay(reminder, logicalToday)
        );
        const candidates = nonOverdueIncomplete.length > 0 ? nonOverdueIncomplete : incompleteWithDate;

        candidates.sort((a: any, b: any) => {
            const aDate = this.normalizeReminderDateText(a?.date);
            const bDate = this.normalizeReminderDateText(b?.date);
            const aTime = this.normalizeReminderTimeText(a?.time);
            const bTime = this.normalizeReminderTimeText(b?.time);
            const aTs = this.parseReminderScheduleTimestamp(aDate, aTime);
            const bTs = this.parseReminderScheduleTimestamp(bDate, bTime);
            if (aTs !== bTs) return aTs - bTs;
            const aIndex = idOrderMap.get(String(a?.id || "")) ?? Number.MAX_SAFE_INTEGER;
            const bIndex = idOrderMap.get(String(b?.id || "")) ?? Number.MAX_SAFE_INTEGER;
            return aIndex - bIndex;
        });

        const selectedReminder = candidates[0];
        const displayText = this.formatReminderScheduleDisplayText(selectedReminder);
        if (!displayText) return null;

        return {
            reminderId: String(selectedReminder.id),
            displayText,
            displayType: "schedule",
        };
    }

    public getBoundReminderDateDisplayInfoSync(reminderIds: string[]): BoundReminderDateDisplayInfo | null {
        try {
            return this.buildBoundReminderDateDisplayInfo(reminderIds, this.reminderDataCache);
        } catch (error) {
            console.warn("Failed to synchronously get block bound task date display information:", error);
            return null;
        }
    }

    public async getBoundReminderDateDisplayInfo(reminderIds: string[]): Promise<BoundReminderDateDisplayInfo | null> {
        try {
            const reminderData = await this.loadReminderData();
            return this.buildBoundReminderDateDisplayInfo(reminderIds, reminderData);
        } catch (error) {
            console.warn("Failed to get block bound task date display information:", error);
            return null;
        }
    }

    public async openReminderEditDialog(blockId: string, reminderId: string): Promise<boolean> {
        const targetReminderId = String(reminderId || "").trim();
        if (!targetReminderId) return false;
        try {
            const reminderData = await this.loadReminderData();
            const reminder = reminderData?.[targetReminderId];
            if (!reminder) {
                showMessage(i18n("taskNotFound") || "任务不存在", 3000, "error");
                return false;
            }
            const dialog = new QuickReminderDialog(undefined, undefined, undefined, undefined, {
                blockId,
                reminder,
                plugin: this,
                mode: "edit"
            });
            dialog.show();
            return true;
        } catch (error) {
            console.error("Failed to open task edit dialog:", error);
            showMessage(i18n("openModifyDialogFailed") || "打开修改对话框失败，请重试", 3000, "error");
            return false;
        }
    }

    /**
     * 检查习惯是否在给定日期应该打卡（统一走 habitUtils）
     */
    private shouldCheckHabitOnDate(habit: any, date: string, holidayData: HolidayData = this.getReminderSkipHolidayDataSnapshot()): boolean {
        const scheduleOptions = { holidayData };
        return isHabitActiveOnDate(habit, date, scheduleOptions) && shouldCheckInOnDate(habit, date, scheduleOptions);
    }

    private getLinkedTaskPomodoroStatsSnapshot(
        reminderData?: Record<string, any>
    ): Map<string, Map<string, LinkedTaskPomodoroDayStats>> {
        const recordManager = PomodoroRecordManager.getInstance(this);
        const records = recordManager.getDailySummaries() || this.pomodoroRecordsCache || {};
        return buildLinkedHabitPomodoroData(
            reminderData || this.reminderDataCache || {},
            records,
            (session) => recordManager.calculateSessionCount(session)
        ).statsByHabit;
    }

    private isHabitCompletedOnDate(
        habit: any,
        date: string,
        linkedTaskPomodoroStats?: Map<string, Map<string, LinkedTaskPomodoroDayStats>>
    ): boolean {
        return isHabitCompletedOnDateUtil(habit, date, {
            getPomodoroFocusMinutes: (habitId, logicalDate) => {
                const manager = PomodoroRecordManager.getInstance(this);
                const selfFocusMinutes = manager.getEventFocusTime(habitId, logicalDate) || 0;
                const linkedFocusMinutes = linkedTaskPomodoroStats
                    ? getLinkedTaskPomodoroStatsByDateUtil(linkedTaskPomodoroStats, habitId, logicalDate).focusMinutes
                    : 0;
                return selfFocusMinutes + linkedFocusMinutes;
            }
        });
    }


    private showReminderSystemNotification(title: string, message: string, reminderInfo?: ReminderNotificationInfo, scheduledTime?: Date | string): Promise<number | undefined> {
        return this.reminderNotifications.show(title, message, reminderInfo, scheduledTime);
    }

    // 打开日历视图标签页
    openCalendarTab(data?: { projectFilter?: string, showHabitsOnly?: boolean }) {
        const isMobile = getFrontend().endsWith('mobile');
        const calendarTitle = data?.showHabitsOnly
            ? (i18n("habitCalendar") || "习惯日历")
            : i18n("calendarView");

        if (isMobile) {
            // 手机端：使用Dialog打开日历视图
            let calendarView: CalendarView | undefined;
            const dialog = new Dialog({
                title: calendarTitle,
                content: '<div id="mobileCalendarContainer" style="height: 100%; width: 100%;"></div>',
                width: "99%",
                height: "100%",
                destroyCallback: () => {
                    calendarView?.destroy();
                    calendarView = undefined;
                    this.mobileViewDialogs.delete(dialog);
                }
            });
            this.mobileViewDialogs.add(dialog);

            // 在Dialog中创建日历视图
            const calendarContainer = dialog.element.querySelector('#mobileCalendarContainer') as HTMLElement;
            if (calendarContainer) {
                calendarView = new CalendarView(calendarContainer, this, data);
                // 保存实例引用用于清理
                (calendarContainer as any)._calendarView = calendarView;
            }
        } else {
            // 桌面端：使用Tab打开日历视图
            // 习惯日历使用独立的 tab 类型/ID，避免与已打开的任务日历标签页复用
            const tabType = data?.showHabitsOnly ? HABIT_TAB_TYPE : TAB_TYPE;
            openTab({
                app: this.app,
                custom:
                {
                    title: calendarTitle,
                    icon: 'iconTNCalendar',
                    id: this.name + tabType,
                    data: data || {}
                }
            });
        }
    }

    // 打开项目看板标签页
    openProjectKanbanTab(projectId: string, projectTitle: string, options: any = {}) {
        const isMobile = getFrontend().endsWith('mobile');

        if (isMobile) {
            // 手机端：使用Dialog打开项目看板
            let projectKanbanView: ProjectKanbanView | undefined;
            const dialog = new Dialog({
                title: projectTitle,
                content: '<div id="mobileProjectKanbanContainer" style="height: 100%; width: 100%;"></div>',
                width: "99%",
                height: "100%",
                destroyCallback: () => {
                    projectKanbanView?.destroy();
                    projectKanbanView = undefined;
                    this.mobileViewDialogs.delete(dialog);
                }
            });
            this.mobileViewDialogs.add(dialog);

            // 在Dialog中创建项目看板
            const kanbanContainer = dialog.element.querySelector('#mobileProjectKanbanContainer') as HTMLElement;
            if (kanbanContainer) {
                projectKanbanView = new ProjectKanbanView(kanbanContainer, this, projectId, options || {});
                // 保存实例引用用于清理
                (kanbanContainer as any)._projectKanbanView = projectKanbanView;
            }
        } else {
            // 桌面端：使用Tab打开项目看板
            openTab({
                app: this.app,
                custom: {
                    title: projectTitle,
                    icon: "iconTNProject",
                    id: this.name + PROJECT_KANBAN_TAB_TYPE,
                    data: {
                        projectId: projectId,
                        projectTitle: projectTitle,
                        ...options
                    }
                }
            });
        }
    }

    // 打开四象限矩阵标签页
    openEisenhowerMatrixTab() {
        const isMobile = getFrontend().endsWith('mobile');

        if (isMobile) {
            // 手机端：使用Dialog打开四象限矩阵
            const dialog = new Dialog({
                title: i18n("eisenhowerMatrix"),
                content: '<div id="mobileEisenhowerContainer" style="height: 100%; width: 100%;"></div>',
                width: "99%",
                height: "100%",
                destroyCallback: () => {
                    // 清理四象限矩阵实例
                    const eisenhowerContainer = dialog.element.querySelector('#mobileEisenhowerContainer') as HTMLElement;
                    if (eisenhowerContainer && (eisenhowerContainer as any)._eisenhowerView) {
                        const eisenhowerView = (eisenhowerContainer as any)._eisenhowerView;
                        if (typeof eisenhowerView.destroy === 'function') {
                            eisenhowerView.destroy();
                        }
                    }
                }
            });

            // 在Dialog中创建四象限矩阵视图
            const eisenhowerContainer = dialog.element.querySelector('#mobileEisenhowerContainer') as HTMLElement;
            if (eisenhowerContainer) {
                const eisenhowerView = new EisenhowerMatrixView(eisenhowerContainer, this);
                // 保存实例引用用于清理
                (eisenhowerContainer as any)._eisenhowerView = eisenhowerView;
                // 初始化视图
                eisenhowerView.initialize();
            }
        } else {
            // 桌面端：使用Tab打开四象限矩阵
            openTab({
                app: this.app,
                custom: {
                    title: i18n("eisenhowerMatrix"),
                    icon: "iconTNGrid",
                    id: this.name + EISENHOWER_TAB_TYPE,
                    data: {}
                }
            });
        }
    }

    /**
     * 注册快捷键命令
     */
    private registerCommands() {
        if (this.supportsStandalonePomodoroWindow()) {
            const togglePomodoroWindow = () => this.togglePomodoroWindow();
            this.addCommand({
                langKey: 'togglePomodoroWindow',
                hotkey: '',
                // 独立番茄钟窗口获得焦点时，同一快捷键仍能隐藏窗口。
                globalCallback: togglePomodoroWindow,
                callback: togglePomodoroWindow
            });
        }

        // 快捷键：打开日历视图
        this.addCommand({
            langKey: "shortcutOpenCalendarView",
            hotkey: "",
            editorCallback: () => {
                this.openCalendarTab();
            },
            callback: () => {
                this.openCalendarTab();
            },
            fileTreeCallback: () => {
                this.openCalendarTab();
            },
            dockCallback: () => {
                this.openCalendarTab();
            }
        });

        // 快捷键：设置当前文档为任务
        this.addCommand({
            langKey: "shortcutSetDocumentAsTask",
            hotkey: "",
            editorCallback: async (protyle: any) => {
                // 获取当前文档ID
                const documentId = protyle?.block?.rootID;
                if (documentId) {
                    const autoDetect = await this.getAutoDetectDateTimeEnabled();
                    try {
                        const projectData = await this.loadProjectData();
                        const projectId = projectData && projectData[documentId] ? projectData[documentId].blockId || projectData[documentId].id : undefined;
                        const dialog = new QuickReminderDialog(undefined, undefined, undefined, undefined, {
                            blockId: documentId,
                            autoDetectDateTime: autoDetect,
                            defaultProjectId: projectId,
                            mode: 'block',
                            plugin: this
                        });
                        dialog.show();
                    } catch (err) {
                        const dialog = new QuickReminderDialog(undefined, undefined, undefined, undefined, {
                            blockId: documentId,
                            autoDetectDateTime: autoDetect,
                            mode: 'block',
                            plugin: this
                        });
                        dialog.show();
                    }
                }
            },
            callback: () => {
                showMessage(i18n("selectBlockFirst"), 3000, "info");
            }
        });

        // 快捷键：设置当前块为任务
        this.addCommand({
            langKey: "shortcutSetBlockAsTask",
            hotkey: "",
            editorCallback: async (protyle: any) => {
                // 通过 protyle.element 获取编辑器元素，然后查找选中的块
                if (!protyle || !protyle.element) {
                    showMessage(i18n("selectBlockFirst"), 3000, "info");
                    return;
                }

                const selectedBlocks = protyle.element.querySelectorAll('.protyle-wysiwyg--select');

                if (selectedBlocks && selectedBlocks.length > 0) {
                    // 获取所有选中块的 ID
                    const blockIds = Array.from(selectedBlocks)
                        .map((el: Element) => el.getAttribute('data-node-id'))
                        .filter((id: string | null): id is string => id !== null);

                    if (blockIds.length > 0) {
                        await this.handleMultipleBlocks(blockIds);
                    } else {
                        showMessage(i18n("selectBlockFirst"), 3000, "info");
                    }
                } else {
                    // 如果没有选中块，获取当前光标所在的块
                    const currentBlock = protyle.element.querySelector('.protyle-wysiwyg [data-node-id].protyle-wysiwyg--hl');
                    if (currentBlock) {
                        const blockId = currentBlock.getAttribute('data-node-id');
                        if (blockId) {
                            await this.handleMultipleBlocks([blockId]);
                            return;
                        }
                    }
                    showMessage(i18n("selectBlockFirst"), 3000, "info");
                }
            },
            callback: () => {
                showMessage(i18n("selectBlockFirst"), 3000, "info");
            }
        });

        // 快捷键：设置项目管理
        this.addCommand({
            langKey: "shortcutProjectManagement",
            hotkey: "",
            editorCallback: async (protyle: any) => {
                const documentId = protyle?.block?.rootID;
                if (documentId) {
                    const projectData = await this.loadProjectData();
                    let targetProjectId = "";
                    let targetProjectTitle = "";

                    if (projectData) {
                        if (projectData.hasOwnProperty(documentId)) {
                            targetProjectId = documentId;
                            targetProjectTitle = projectData[documentId]?.title || documentId;
                        } else {
                            const foundProject = Object.values(projectData).find((p: any) => p && p.blockId === documentId);
                            if (foundProject) {
                                targetProjectId = (foundProject as any).id;
                                targetProjectTitle = (foundProject as any).title || targetProjectId;
                            }
                        }
                    }

                    if (targetProjectId) {
                        // 打开项目看板
                        this.openProjectKanbanTab(targetProjectId, targetProjectTitle);
                    } else {
                        const dialog = new ProjectDialog(documentId, this);
                        dialog.show();
                    }
                }
            },
            callback: () => {
                showMessage(i18n("selectBlockFirst"), 3000, "info");
            }
        });


    }

    private destroyAuxiliaryViews(): void {
        this.calendarDockView?.destroy();
        this.calendarDockView = undefined;
        for (const dialog of [...this.mobileViewDialogs]) dialog.destroy();
        this.mobileViewDialogs.clear();
    }

    onunload() {
        if (this.storageDisposed) return;
        this.storageDisposed = true;
        dismissTaskUndo(this);
        // 先停止事件、观察器及延时任务，避免删除 DOM 时再次触发旧实例刷新。
        const cleanups = this.cleanupFunctions.splice(0);
        cleanups.forEach(fn => {
            try { fn(); } catch (e) { console.warn("Failed to execute cleanup function:", e); }
        });
        this.elementWaiter.dispose();
        this.reminderPanel?.destroy();
        this.projectPanel?.destroy();
        this.habitPanel?.destroy();
        clearTimeout(this.pomodoroRefreshTimer);
        this.pendingPomodoroDates.clear();
        void PomodoroRecordManager.getInstance(this).closeStorage().catch(error => {
            console.warn('Failed to close pomodoro storage:', error);
        });
        console.log("Task note management plugin disabled; starting resource cleanup...");
        this.reminderNotifications.destroy();
        // 清理音频资源
        if (this.preloadedAudio) {
            this.preloadedAudio.pause();
            this.preloadedAudio = null;
        }

        // 清理全局番茄钟管理器
        const pomodoroManager = PomodoroManager.getInstance();
        const preservedStandalonePomodoro = pomodoroManager.cleanup(this.preserveStandalonePomodoroOnUnload);
        if (preservedStandalonePomodoro) {
            console.log("Plugin code reloaded: standalone pomodoro window preserved; waiting for new instance");
        }

        // 清理所有Tab视图实例
        this.destroyAuxiliaryViews();
        this.tabViews.forEach((view) => {
            if (view && typeof view.destroy === 'function') {
                view.destroy();
            }
        });
        this.tabViews.clear();

        // 清理所有面包屑和块按钮
        document.querySelectorAll('[data-plugin-added="reminder-plugin"], .view-reminder-breadcrumb-btn, .project-breadcrumb-btn, .block-project-btn').forEach(btn => {
            btn.remove();
        });
        // 清理 ICS 同步定时器
        try {
            cleanupIcsSync(this);
        } catch (e) {
            console.warn("Failed to clean up ICS sync timer:", e);
        }

        this.frontendReminders?.stop();
        this.frontendReminders = null;

    }
    uninstall() {
        // 卸载插件时删除插件数据

    }
    async onDataChanged(reason?: 'sync' | 'overwrite') {
        try {
            let snapshot: Awaited<ReturnType<PluginDataChanges['scan']>> | undefined;
            try {
                snapshot = await this.pluginDataChanges.scan();
            } catch (error) {
                // 无法确定变化范围时保留原有的全量刷新，不能漏掉外部修改。
                console.warn('Failed to inspect plugin data changes, reloading all data:', error);
            }
            const changed = snapshot ? this.pluginDataChanges.changed(snapshot, reason === 'sync') : null;
            const has = (group: PluginDataGroup) => !changed || changed.has(group);
            const reloads: Promise<any>[] = [];
            if (has('settings')) reloads.push(this.loadSettings(true));
            if (has('reminders')) {
                invalidateTaskNoteCache();
                reloads.push(this.loadReminderData(true));
            }
            if (has('projects')) reloads.push(this.loadProjectData(true));
            if (has('statuses')) reloads.push(this.loadProjectStatus(true));
            if (has('categories')) reloads.push(this.loadCategories(true));
            if (has('habits')) reloads.push(this.loadHabitData(true));
            if (has('habitGroups')) reloads.push(this.loadHabitGroupData(true).then(() => HabitGroupManager.getInstance().initialize(true)));
            if (has('holidays')) reloads.push(this.loadHolidayData(true));
            if (has('subscriptions')) {
                this.subscriptionTasksCache = {};
                reloads.push(this.loadSubscriptionData(true));
            }
            if (has('pomodoros')) reloads.push(PomodoroRecordManager.getInstance(this).reloadRecords());
            if (this.isInMobileApp && has('mobileNotifications')) {
                reloads.push(this.loadMobileNotifyData(true), this.loadMobileHabitNotifyData(true));
            }
            await Promise.all(reloads);
            if (this.storageDisposed) return;
            if (snapshot) {
                this.pluginDataChanges.commit(snapshot);
                this.pluginDataBaselineReady = true;
            }
            const habitsChanged = has('habits') || has('habitGroups') || has('settings');
            const remindersChanged = habitsChanged || has('reminders') || has('projects') || has('statuses')
                || has('categories') || has('subscriptions') || has('pomodoros') || has('holidays');
            const subscriptionsOnly = changed?.size === 1 && changed.has('subscriptions');
            if (remindersChanged) window.dispatchEvent(new CustomEvent('reminderUpdated', {
                detail: subscriptionsOnly ? { source: 'icsSubscription' } : undefined,
            }));
            if (habitsChanged) window.dispatchEvent(new CustomEvent('habitUpdated'));

            if (this.isInMobileApp && !subscriptionsOnly && (remindersChanged || has('mobileNotifications'))) {
                await this.queueMobileNotificationRebuild();
            }

        } catch (err) {
            console.warn("Failed to handle onDataChanged event:", err);
        }
    }
    private queueMobileNotificationRebuild(): Promise<void> {
        this.mobileNotificationRebuild = this.mobileNotificationRebuild.then(() => this.rebuildMobileNotificationPlans());
        return this.mobileNotificationRebuild;
    }

    private async rebuildMobileNotificationPlans(): Promise<void> {
        if (this.storageDisposed) return;
        try {
            const reminders = await getAllReminders(this, undefined, false, 'none', { strict: true });
            const tasks = Object.values(reminders).filter((task: any) => !task?.isSubscribed || task.subscriptionType === 'dida');
            const taskPlan = this.buildMobileNotificationPlan(tasks, 7);
            const habits = this.habitDataCache || await this.loadHabitData(true);
            const habitPlan: Record<string, string[]> = {};
            const linkedTaskStats = this.getLinkedTaskPomodoroStatsSnapshot();
            for (const [id, habit] of Object.entries(habits || {}) as [string, any][]) {
                try {
                    if (!habit || habit.completed) continue;
                    const times = this.calculateHabitNotificationTimes(habit, 7, linkedTaskStats).map(time => time.toISOString()).sort();
                    if (times.length > 0) habitPlan[id] = times;
                } catch (error) {
                    console.warn(`Failed to calculate mobile notifications for habit ${id}:`, error);
                }
            }

            if (this.storageDisposed || (
                this.isSameMobileNotificationPlan(this.mobileNotificationPlansCache, taskPlan) &&
                this.isSameMobileNotificationPlan(this.mobileHabitNotificationPlansCache, habitPlan)
            )) return;

            await this.cancelAllCurrentDeviceMobileNotifications();
            for (const [plan, source] of [[taskPlan, reminders], [habitPlan, habits]] as const) {
                for (const [id, times] of Object.entries(plan)) {
                    try {
                        await this.scheduleMobileNotificationsAtTimes(source[id], times);
                    } catch (error) {
                        console.warn(`Failed to rebuild mobile notifications for ${id}:`, error);
                    }
                }
            }
            this.mobileNotificationPlansCache = taskPlan;
            this.mobileHabitNotificationPlansCache = habitPlan;
        } catch (error) {
            console.warn('Failed to rebuild mobile notification plans:', error);
        }
    }

    private addCleanup(fn: () => void) {
        if (this.storageDisposed) fn();
        else this.cleanupFunctions.push(fn);
    }

    // ==================== 移动端定时通知管理 ====================

    /**
     * 为提醒设置移动端系统定时通知
     * @param reminder 提醒对象
     * @param daysLimit 限制天数，只计算未来指定天数内的通知（默认7天），设为0表示不限制
     * @returns 通知ID（如果设置成功）
     */
    public async scheduleMobileNotification(reminder: any, daysLimit: number = 7): Promise<number | undefined> {
        if (!this.isInMobileApp) return;
        if (!reminder || !reminder.id || reminder.completed || reminder.kanbanStatus === 'abandoned') return;
        if (typeof reminder.id === 'string' && reminder.id.startsWith('habit')) return;

        // 获取系统通知启用状态
        const systemNotificationEnabled = await this.getReminderSystemNotificationEnabled();
        if (!systemNotificationEnabled) return;

        try {
            // 计算最近的提醒时间
            const nextNotifyTime = this.calculateNextNotificationTime(reminder, daysLimit);
            if (!nextNotifyTime) return;

            // 如果时间在过去，不发送
            if (nextNotifyTime.getTime() <= Date.now()) return;

            // 统一走按时间点调度逻辑，确保任务名后可附加“(提醒备注)”
            await this.cancelMobileNotification(reminder.id);
            const ids = await this.scheduleMobileNotificationsAtTimes(reminder, [nextNotifyTime.toISOString()]);
            return ids[0];
        } catch (error) {
            console.warn("[MobileNotification] Failed to set scheduled notification:", error);
        }
    }

    /**
     * 为提醒设置所有未来的移动端系统定时通知
     * @param reminder 提醒对象
     * @param daysLimit 限制天数，只计算未来指定天数内的通知（默认7天），设为0表示不限制
     * @returns 所有设置成功的通知ID数组
     */
    public async scheduleAllMobileNotifications(reminder: any, daysLimit: number = 7): Promise<number[]> {
        if (!this.isInMobileApp) return [];
        if (!reminder || !reminder.id || reminder.completed || reminder.kanbanStatus === 'abandoned') return [];
        if (typeof reminder.id === 'string' && reminder.id.startsWith('habit')) return [];

        // 获取系统通知启用状态
        const systemNotificationEnabled = await this.getReminderSystemNotificationEnabled();
        if (!systemNotificationEnabled) return [];

        try {
            // 计算所有未来的提醒时间
            const allNotifyTimes = this.calculateAllNotificationTimes(reminder, daysLimit);
            if (allNotifyTimes.length === 0) {
                await this.cancelMobileNotification(reminder.id);
                return [];
            }

            // 先取消已存在的通知
            await this.cancelMobileNotification(reminder.id);
            // 统一走按时间点调度逻辑，确保任务名后可附加“(提醒备注)”
            return await this.scheduleMobileNotificationsAtTimes(
                reminder,
                allNotifyTimes.map((time) => time.toISOString())
            );
        } catch (error) {
            console.warn("[MobileNotification] Failed to set all scheduled notifications:", error);
            return [];
        }
    }

    public async scheduleAllMobileHabitNotifications(habit: any, daysLimit: number = 7): Promise<number[]> {
        if (!this.isInMobileApp) return [];
        if (!habit || !habit.id || habit.completed) return [];
        if (!(typeof habit.id === 'string' && habit.id.startsWith('habit'))) return [];

        // 已放弃或已结束的习惯不设置通知，并清理已存在的通知
        if (habit.abandoned === true) {
            await this.cancelMobileNotification(habit.id);
            return [];
        }
        const today = getLogicalDateString();
        if (habit.endDate && habit.endDate < today) {
            await this.cancelMobileNotification(habit.id);
            return [];
        }

        const systemNotificationEnabled = await this.getReminderSystemNotificationEnabled();
        if (!systemNotificationEnabled) return [];

        try {
            const allNotifyTimes = this.calculateHabitNotificationTimes(habit, daysLimit);
            if (allNotifyTimes.length === 0) {
                await this.cancelMobileNotification(habit.id);
                return [];
            }

            await this.cancelMobileNotification(habit.id);
            const isoTimes = allNotifyTimes.map((t) => t.toISOString());
            return await this.scheduleMobileNotificationsAtTimes(habit, isoTimes);
        } catch (error) {
            console.warn("[MobileHabitNotification] Failed to set all scheduled notifications:", error);
            return [];
        }
    }

    /**
     * 取消提醒的移动端系统通知
     * @param reminderIdOrReminder 提醒ID或提醒对象
     */
    public async cancelMobileNotification(reminderIdOrReminder: string | any): Promise<void> {
        if (!this.isInMobileApp) return;

        try {
            let reminderId: string | undefined;
            let notificationIds: number[] = [];
            let isHabit = false;

            if (typeof reminderIdOrReminder === 'string') {
                reminderId = reminderIdOrReminder;
                isHabit = reminderId.startsWith('habit');
            } else if (reminderIdOrReminder?.id) {
                reminderId = reminderIdOrReminder.id;
                isHabit = reminderId.startsWith('habit');
            }

            if (reminderId) {
                if (isHabit) {
                    const habitIds = await this.getMobileHabitNotificationIds(reminderId);
                    const legacyTaskIds = await this.getMobileNotificationIds(reminderId);
                    notificationIds = [...new Set([...(habitIds || []), ...(legacyTaskIds || [])])];
                } else {
                    notificationIds = await this.getMobileNotificationIds(reminderId);
                }
            }

            // 取消所有与该提醒相关的通知
            for (const notificationId of notificationIds) {
                try {
                    cancelNotification(notificationId);
                } catch (e) {
                    console.warn(`[MobileNotification] Failed to cancel notification: reminderId=${reminderId}, notificationId=${notificationId}`, e);
                }
            }

            // 从 notify.json 中移除记录
            if (reminderId) {
                if (isHabit) {
                    await this.removeMobileHabitNotificationId(reminderId);
                    // 兼容清理：历史版本里习惯通知可能误存到任务记录
                    await this.removeMobileNotificationId(reminderId);
                } else {
                    await this.removeMobileNotificationId(reminderId);
                }

                // 【修复：同步更新内存计划快照，避免删除任务或习惯后触发无谓的通知全量重建】
                if (this.mobileNotificationPlansCache && this.mobileNotificationPlansCache[reminderId]) {
                    delete this.mobileNotificationPlansCache[reminderId];
                }
                if (this.mobileHabitNotificationPlansCache && this.mobileHabitNotificationPlansCache[reminderId]) {
                    delete this.mobileHabitNotificationPlansCache[reminderId];
                }
            }
        } catch (error) {
            console.warn("[MobileNotification] Failed to cancel notification:", error);
        }
    }

    /**
     * 取消当前设备记录的所有移动端系统通知，并清空通知ID记录。
     * 用于同步后重建通知前的全量清理，避免已删除任务的残留通知。
     */
    public async cancelAllCurrentDeviceMobileNotifications(): Promise<number> {
        if (!this.isInMobileApp) return 0;

        try {
            const allNotificationMap = await this.getAllMobileNotificationIds();
            const allHabitNotificationMap = await this.getAllMobileHabitNotificationIds();
            const idSet = new Set<any>();

            Object.values(allNotificationMap).forEach((ids) => {
                (ids || []).forEach((id) => {
                    if (id !== undefined && id !== null) idSet.add(id);
                });
            });
            Object.values(allHabitNotificationMap).forEach((ids) => {
                (ids || []).forEach((id) => {
                    if (id !== undefined && id !== null) idSet.add(id);
                });
            });

            let canceledCount = 0;
            for (const notificationId of idSet) {
                try {
                    cancelNotification(notificationId);
                    canceledCount++;
                } catch (e) {
                    console.warn(`[MobileNotification] Failed to cancel all notifications: notificationId=${notificationId}`, e);
                }
            }

            // 无论系统取消是否部分失败，都清空本地记录，防止脏数据阻塞后续重建
            await this.clearAllMobileNotificationIds();
            await this.clearAllMobileHabitNotificationIds();
            return canceledCount;
        } catch (error) {
            console.warn("[MobileNotification] Failed to cancel all notifications for current device:", error);
            return 0;
        }
    }

    /**
     * 根据给定的 ISO 时间点列表为指定提醒设置移动端系统通知（不重新计算时间）
     * @param reminder 提醒对象
     * @param isoTimes ISO 字符串数组
     */
    public async scheduleMobileNotificationsAtTimes(reminder: any, isoTimes: string[]): Promise<number[]> {
        if (!this.isInMobileApp) return [];
        if (!reminder || !reminder.id) return [];

        const systemNotificationEnabled = await this.getReminderSystemNotificationEnabled();
        if (!systemNotificationEnabled) return [];

        const isHabit = typeof reminder.id === 'string' && reminder.id.startsWith('habit');
        const noteByDateTime: Record<string, string> = {};
        const noteByTimeOnly: Record<string, string> = {};
        if (reminder.reminderTimes && Array.isArray(reminder.reminderTimes)) {
            for (const rt of reminder.reminderTimes) {
                if (typeof rt === 'object' && rt.time) {
                    const parsedRt = this.extractDateAndTime(rt.time);
                    const note = rt.note || '';
                    if (parsedRt.time) {
                        noteByTimeOnly[parsedRt.time] = note;
                    }
                    if (parsedRt.date && parsedRt.time) {
                        noteByDateTime[`${parsedRt.date}T${parsedRt.time}`] = note;
                    }
                }
            }
        }
        const advanceByDateTime: Record<string, { label: string; taskTime: string }> = {};
        const advanceByTimeOnly: Record<string, { label: string; taskTime: string }> = {};
        if (!isHabit && !Array.isArray(reminder.didaReminderTimes) && reminder.time) {
            const normalizedTaskTime = this.extractDateAndTime(reminder.time).time;
            const anchorDate = reminder.date || reminder.endDate;
            if (normalizedTaskTime && anchorDate) {
                const occurrences = computeTimedTaskAdvanceOccurrences(anchorDate, normalizedTaskTime, this.settings);
                for (const occ of occurrences) {
                    const label = i18n(occ.notifyI18nKey);
                    if (!reminder.repeat?.enabled) {
                        advanceByDateTime[occ.dateTime] = { label, taskTime: normalizedTaskTime };
                    } else if (occ.time !== normalizedTaskTime) {
                        advanceByTimeOnly[occ.time] = { label, taskTime: normalizedTaskTime };
                    }
                }
            }
        }

        const notificationIds: number[] = [];
        for (const iso of (isoTimes || [])) {
            try {
                const scheduledTime = new Date(iso);
                if (isNaN(scheduledTime.getTime())) continue;
                // 跳过已经过去的时间
                if (scheduledTime.getTime() <= Date.now()) continue;

                const title = isHabit ? "🌱" + i18n('habitReminder') : `⏰ ${i18n("timeReminderNotification")}`;

                const hours = scheduledTime.getHours().toString().padStart(2, '0');
                const minutes = scheduledTime.getMinutes().toString().padStart(2, '0');
                const datePart = getLocalDateString(scheduledTime);
                const timePart = `${hours}:${minutes}`;
                const customNote = noteByDateTime[`${datePart}T${timePart}`] || noteByTimeOnly[timePart] || '';
                const advanceInfo = !customNote
                    ? (advanceByDateTime[`${datePart}T${timePart}`] || advanceByTimeOnly[timePart])
                    : undefined;
                const displayTime = advanceInfo ? advanceInfo.taskTime : timePart;
                const note = customNote || advanceInfo?.label || '';
                let message = `${displayTime} ${reminder.title || i18n("unnamedNote")}`;
                if (note) {
                    message += ` (${note})`;
                }

                const notificationId = await this.showReminderSystemNotification(
                    title,
                    message,
                    { blockId: reminder.blockId },
                    scheduledTime
                );

                if (notificationId !== undefined) {
                    if (isHabit) {
                        await this.saveMobileHabitNotificationId(reminder.id, notificationId);
                    } else {
                        await this.saveMobileNotificationId(reminder.id, notificationId);
                    }
                    notificationIds.push(notificationId);
                }
            } catch (e) {
                console.warn("[MobileNotification] Failed to schedule notification at time:", e);
            }
        }

        return notificationIds;
    }

    /**
     * 计算下次通知时间
     * @param reminder 提醒对象
     * @param daysLimit 限制天数，只计算未来指定天数内的通知（默认0表示不限制）
     * @returns 下次通知时间，如果没有则返回 null
     */
    private calculateNextNotificationTime(reminder: any, daysLimit: number = 0): Date | null {
        const allTimes = this.calculateAllNotificationTimes(reminder, daysLimit);
        return allTimes.length > 0 ? allTimes[0] : null;
    }

    private getRepeatNotificationScanDays(reminder: any, daysLimit: number): number {
        const baseDays = daysLimit > 0 ? daysLimit : 400;
        const repeat = reminder?.repeat;
        if (!repeat?.enabled) return baseDays;

        const interval = Math.max(1, Math.floor(Number(repeat.interval) || 1));
        switch (repeat.type) {
            case 'weekly':
                return Math.max(baseDays, interval * 14 + 7);
            case 'custom':
                if (Array.isArray(repeat.months) && repeat.months.length > 0) return Math.max(baseDays, 800);
                if (Array.isArray(repeat.monthDays) && repeat.monthDays.length > 0) return Math.max(baseDays, 93);
                if (Array.isArray(repeat.weekDays) && repeat.weekDays.length > 0) return Math.max(baseDays, 21);
                return Math.max(baseDays, 32);
            case 'monthly':
            case 'lunar-monthly':
                return Math.max(baseDays, interval * 62 + 31);
            case 'yearly':
            case 'lunar-yearly':
                return Math.max(baseDays, 800);
            case 'ebbinghaus':
                return Math.max(baseDays, 45);
            default:
                return Math.max(baseDays, 32);
        }
    }

    /**
     * 计算所有未来的通知时间
     * @param reminder 提醒对象
     * @param daysLimit 限制天数，只计算未来指定天数内的通知（默认0表示不限制）
     * @returns 所有未来通知时间的数组，按时间升序排列
     */
    private calculateAllNotificationTimes(reminder: any, daysLimit: number = 0): Date[] {
        if (!reminder || reminder.completed || reminder.kanbanStatus === 'abandoned') return [];
        reminder = withSubscribedReminderTimes(reminder);
        const hasDidaReminderSchedule = Array.isArray(reminder.didaReminderTimes);
        const now = new Date();
        const today = getLogicalDateString();
        const holidayData = this.getReminderSkipHolidayDataSnapshot();

        // 计算限制日期
        const limitDate = daysLimit > 0 ? new Date(now.getTime() + daysLimit * 24 * 60 * 60 * 1000) : null;

        if (reminder?.repeat?.enabled && reminder?.date) {
            const relativeWindow = getRelativeReminderWindow(reminder.reminderTimes, reminder.date, reminder.endDate);
            const hasTimedInstance = !!reminder.time || Object.values(reminder.repeat?.instances || {}).some((s: any) => s && !s.deleted && !!s.time);
            const advanceLookAheadDays = (!hasDidaReminderSchedule && hasTimedInstance)
                ? getTimedTaskAdvanceLookAheadDays(this.settings)
                : 0;
            const repeatWindow = {
                lookBackDays: relativeWindow.lookBackDays,
                lookAheadDays: Math.max(relativeWindow.lookAheadDays, advanceLookAheadDays)
            };
            const scanDays = this.getRepeatNotificationScanDays(reminder, daysLimit);
            const scanEndDate = addDaysToDate(today, scanDays);
            const instanceStartDate = addDaysToDate(today, -repeatWindow.lookBackDays);
            const instanceEndDate = addDaysToDate(scanEndDate, repeatWindow.lookAheadDays);
            const rangeDays = Math.max(getDaysDifference(instanceStartDate, instanceEndDate) + 1, 1);
            const instances = generateRepeatInstances(reminder, instanceStartDate, instanceEndDate, Math.max(rangeDays * 2, 500), {
                settings: this.settings,
                holidayData
            });
            const futureTimes: Date[] = [];
            const minRepeatInstanceDates = daysLimit > 0 ? 2 : 0;
            const includedRepeatInstanceKeys = new Set<string>();

            for (const instance of instances) {
                if (instance.completed) continue;
                const instanceTimes: string[] = [];
                if (!hasDidaReminderSchedule && instance.time) {
                    instanceTimes.push(instance.time);
                    if (instance.date && this.canReminderNotifyOnDate(instance, instance.date, holidayData)) {
                        for (const occ of computeTimedTaskAdvanceOccurrences(instance.date, instance.time, this.settings)) {
                            instanceTimes.push(occ.dateTime);
                        }
                    }
                }
                if (instance.reminderTimes && Array.isArray(instance.reminderTimes)) {
                    for (const rt of instance.reminderTimes) {
                        if (typeof rt === 'string') {
                            instanceTimes.push(rt);
                        } else if (rt?.time) {
                            instanceTimes.push(rt.time);
                        }
                    }
                }

                const instanceFutureTimes: Date[] = [];
                for (const timeStr of instanceTimes) {
                    const parsed = this.extractDateAndTime(timeStr);
                    if (!parsed.time) continue;
                    const datePart = parsed.date || instance.date;
                    if (!this.canReminderNotifyOnDate(instance, datePart, holidayData)) continue;
                    const dateTime = new Date(`${datePart}T${parsed.time}`);
                    if (isNaN(dateTime.getTime())) continue;

                    const diff = dateTime.getTime() - now.getTime();
                    if (diff > -60000) {
                        instanceFutureTimes.push(dateTime);
                    }
                }

                if (instanceFutureTimes.length === 0) continue;

                instanceFutureTimes.sort((a, b) => a.getTime() - b.getTime());
                const instanceKey = instance.instanceId || `${instance.originalId || reminder.id}_${instance.date}`;
                const withinLimitTimes = limitDate
                    ? instanceFutureTimes.filter((dateTime) => dateTime.getTime() <= limitDate.getTime())
                    : instanceFutureTimes;

                if (withinLimitTimes.length > 0) {
                    futureTimes.push(...withinLimitTimes);
                    includedRepeatInstanceKeys.add(instanceKey);
                } else if (includedRepeatInstanceKeys.size < minRepeatInstanceDates) {
                    futureTimes.push(...instanceFutureTimes);
                    includedRepeatInstanceKeys.add(instanceKey);
                }
            }

            // 已过发生日的实例不会进入上面的生成窗口，但仍可能设置了未来的指定日期提醒。
            // 从实例修改记录补充这些时间，完成或删除实例后不再排入系统通知。
            for (const [originalDate, state] of Object.entries(reminder.repeat?.instances || {})) {
                const instanceState = state as any;
                if (!instanceState || instanceState.deleted || instanceState.date === null ||
                    instanceState.completed || reminder.dailyCompletions?.[originalDate] ||
                    !Array.isArray(instanceState.reminderTimes)) continue;

                const instanceDate = instanceState.date || originalDate;
                const instanceEndDate = instanceState.endDate !== undefined
                    ? instanceState.endDate
                    : (reminder.endDate && reminder.date
                        ? addDaysToDate(instanceDate, getDaysDifference(reminder.date, reminder.endDate))
                        : undefined);
                const resolvedTimes = resolveRepeatReminderTimes(
                    instanceState.reminderTimes,
                    instanceDate,
                    instanceEndDate,
                    reminder.date,
                    reminder.endDate
                );
                if (!resolvedTimes) continue;

                const instanceReminder = { ...reminder, ...instanceState };
                for (const entry of resolvedTimes) {
                    const parsed = this.extractDateAndTime(entry.time);
                    if (!parsed.date || !parsed.time || !this.canReminderNotifyOnDate(instanceReminder, parsed.date, holidayData)) continue;
                    const dateTime = new Date(`${parsed.date}T${parsed.time}`);
                    if (isNaN(dateTime.getTime()) || dateTime.getTime() <= now.getTime() - 60000) continue;
                    if (limitDate && dateTime.getTime() > limitDate.getTime()) continue;
                    futureTimes.push(dateTime);
                }
            }

            futureTimes.sort((a, b) => a.getTime() - b.getTime());
            const dedupSet = new Set<number>();
            const deduped: Date[] = [];
            for (const dt of futureTimes) {
                const ts = dt.getTime();
                if (dedupSet.has(ts)) continue;
                dedupSet.add(ts);
                deduped.push(dt);
            }
            return deduped;
        }

        // 获取提醒日期和时间
        const startDateStr = reminder.date || today;
        const endDateStr = reminder.endDate || startDateStr;
        const isCrossDay = !!(reminder.date && reminder.endDate && reminder.endDate !== reminder.date);

        const entries: Array<{ time: string; everyDay: boolean; overrides?: any }> = [];
        if (!hasDidaReminderSchedule && reminder.time) {
            entries.push({ time: reminder.time, everyDay: isCrossDay });
            const advanceAnchorDate = reminder.date || reminder.endDate;
            const skipCrossDayAdvance = isCrossDay && reminder.dailyCompletions?.[advanceAnchorDate] === true;
            if (advanceAnchorDate && !skipCrossDayAdvance && this.canReminderNotifyOnDate(reminder, advanceAnchorDate, holidayData)) {
                for (const occ of computeTimedTaskAdvanceOccurrences(advanceAnchorDate, reminder.time, this.settings)) {
                    entries.push({ time: occ.dateTime, everyDay: false });
                }
            }
        }
        if (reminder.reminderTimes && Array.isArray(reminder.reminderTimes)) {
            for (const rt of reminder.reminderTimes) {
                if (typeof rt === 'string') {
                    entries.push({ time: rt, everyDay: isCrossDay });
                } else if (rt?.time) {
                    entries.push({
                        time: rt.time,
                        everyDay: !!rt.everyDay || isCrossDay,
                        overrides: rt.overrides
                    });
                }
            }
        }

        if (entries.length === 0) return [];

        // 收集所有未来的有效时间
        const futureTimes: Date[] = [];

        for (const entry of entries) {
            const parsed = this.extractDateAndTime(entry.time);
            if (!parsed.time) continue;

            const hasExplicitDate = !!parsed.date;
            const applicableDates: string[] = [];

            if (hasExplicitDate) {
                applicableDates.push(parsed.date!);
            } else {
                const isDaily = entry.everyDay || isCrossDay;
                if (isDaily) {
                    if (endDateStr >= startDateStr) {
                        const startParts = startDateStr.split('-').map(Number);
                        const endParts = endDateStr.split('-').map(Number);
                        const startObj = new Date(startParts[0], startParts[1] - 1, startParts[2]);
                        const endObj = new Date(endParts[0], endParts[1] - 1, endParts[2]);

                        const scanDays = this.getRepeatNotificationScanDays(reminder, daysLimit);
                        const maxDateObj = new Date(startObj.getTime() + scanDays * 24 * 60 * 60 * 1000);
                        const finalEndObj = endObj < maxDateObj ? endObj : maxDateObj;

                        for (let d = new Date(startObj); d <= finalEndObj; d.setDate(d.getDate() + 1)) {
                            const y = d.getFullYear();
                            const m = String(d.getMonth() + 1).padStart(2, '0');
                            const dateDay = String(d.getDate()).padStart(2, '0');
                            applicableDates.push(`${y}-${m}-${dateDay}`);
                        }
                    } else {
                        applicableDates.push(startDateStr);
                    }
                } else {
                    applicableDates.push(startDateStr);
                }
            }

            for (const datePart of applicableDates) {
                if (!this.canReminderNotifyOnDate(reminder, datePart, holidayData)) continue;

                // 如果是跨天事件且在该日期已完成，则跳过通知
                const isCompletedOnDate = reminder.completed || (reminder.dailyCompletions && reminder.dailyCompletions[datePart] === true);
                if (isCrossDay && isCompletedOnDate) continue;

                let targetTimeStr = parsed.time;
                if (entry.overrides?.[datePart]) {
                    const override = entry.overrides[datePart];
                    if (override.time) {
                        const timeMatch = override.time.match(/^\d{1,2}:\d{2}/);
                        if (timeMatch) {
                            targetTimeStr = timeMatch[0].padStart(5, '0');
                        }
                    }
                }

                const dateTime = new Date(`${datePart}T${targetTimeStr}`);
                if (isNaN(dateTime.getTime())) continue;

                // 检查是否超过限制天数
                if (limitDate && dateTime.getTime() > limitDate.getTime()) continue;

                // 只考虑未来的时间（给 1 分钟缓冲）
                const diff = dateTime.getTime() - now.getTime();
                if (diff > -60000) {
                    futureTimes.push(dateTime);
                }
            }
        }

        // 按时间升序排序并且去重
        futureTimes.sort((a, b) => a.getTime() - b.getTime());
        const dedupSet = new Set<number>();
        const deduped: Date[] = [];
        for (const dt of futureTimes) {
            const ts = dt.getTime();
            if (dedupSet.has(ts)) continue;
            dedupSet.add(ts);
            deduped.push(dt);
        }

        return deduped;
    }

    private calculateHabitNotificationTimes(
        habit: any,
        daysLimit: number = 0,
        linkedTaskPomodoroStats?: Map<string, Map<string, LinkedTaskPomodoroDayStats>>
    ): Date[] {
        const now = new Date();
        const today = getLogicalDateString();
        const limitDate = daysLimit > 0 ? new Date(now.getTime() + daysLimit * 24 * 60 * 60 * 1000) : null;
        const scanDays = daysLimit > 0 ? daysLimit : 30;

        // 已放弃的习惯不设置通知
        if (habit?.abandoned === true) return [];

        const startDateCursor = new Date(`${today}T00:00:00`);
        const futureTimes: Date[] = [];
        const resolvedLinkedTaskPomodoroStats = linkedTaskPomodoroStats || this.getLinkedTaskPomodoroStatsSnapshot();
        const holidayData = this.getReminderSkipHolidayDataSnapshot();

        for (let dayOffset = 0; dayOffset <= scanDays; dayOffset++) {
            const currentDate = new Date(startDateCursor);
            currentDate.setDate(startDateCursor.getDate() + dayOffset);
            const logicalDate = getLocalDateString(currentDate);

            if (!this.shouldCheckHabitOnDate(habit, logicalDate, holidayData)) continue;
            if (this.isHabitCompletedOnDate(habit, logicalDate, resolvedLinkedTaskPomodoroStats)) continue;

            const timeEntries = getHabitReminderTimesForDate(habit, logicalDate);
            if (timeEntries.length === 0) continue;

            for (const item of timeEntries) {
                const parsed = this.extractDateAndTime(item.time);
                if (!parsed.time) continue;
                if (parsed.date && parsed.date !== logicalDate) continue;

                const datePart = parsed.date || logicalDate;
                const dateTime = new Date(`${datePart}T${parsed.time}`);
                if (isNaN(dateTime.getTime())) continue;
                if (limitDate && dateTime.getTime() > limitDate.getTime()) continue;

                const diff = dateTime.getTime() - now.getTime();
                if (diff > -60000) {
                    futureTimes.push(dateTime);
                }
            }
        }

        futureTimes.sort((a, b) => a.getTime() - b.getTime());
        const dedupSet = new Set<number>();
        const deduped: Date[] = [];
        for (const dt of futureTimes) {
            const ts = dt.getTime();
            if (dedupSet.has(ts)) continue;
            dedupSet.add(ts);
            deduped.push(dt);
        }
        return deduped;
    }

    /**
     * 构建移动端通知计划快照：任务ID -> 未来提醒时间(ISO)数组。
     * 说明：仅用于比较是否需要重建通知，不包含系统通知ID。
     */
    private buildMobileNotificationPlan(reminders: any[], daysLimit: number = 7): Record<string, string[]> {
        const plan: Record<string, string[]> = {};
        for (const reminder of reminders) {
            if (!reminder || !reminder.id || reminder.completed || reminder.kanbanStatus === 'abandoned') continue;
            const times = this.calculateAllNotificationTimes(reminder, daysLimit)
                .map((time) => time.toISOString())
                .sort();
            if (times.length > 0) {
                plan[reminder.id] = times;
            }
        }
        return plan;
    }

    /**
     * 比较两个移动端通知计划是否一致（与任务顺序无关）。
     */
    private isSameMobileNotificationPlan(a: Record<string, string[]> | null, b: Record<string, string[]>): boolean {
        if (!a) return false;

        const aKeys = Object.keys(a).sort();
        const bKeys = Object.keys(b).sort();
        if (aKeys.length !== bKeys.length) return false;

        for (let i = 0; i < aKeys.length; i++) {
            if (aKeys[i] !== bKeys[i]) return false;
            const aTimes = [...(a[aKeys[i]] || [])].sort();
            const bTimes = [...(b[bKeys[i]] || [])].sort();
            if (aTimes.length !== bTimes.length) return false;
            for (let j = 0; j < aTimes.length; j++) {
                if (aTimes[j] !== bTimes[j]) return false;
            }
        }

        return true;
    }

    /**
     * 格式化通知时间显示（只显示时刻，不显示日期）
     */
    private buildNotificationMessage(reminder: any, specificTimeStr?: string): string {
        let message = '';
        let timeText = specificTimeStr || '';

        if (!timeText) {
            const parts: string[] = [];
            // 只显示时间，不显示日期
            if (reminder.time) {
                parts.push(`${reminder.time}`);
            }
            if (reminder.endTime) {
                parts.push(`- ${reminder.endTime}`);
            }
            timeText = parts.join(' ');
        }

        if (timeText) {
            message += `${timeText} `;
        }

        message += `${reminder.title || i18n("unnamedNote")}`;

        if (reminder.categoryId) {
            const category = this.categoryManager?.getCategoryById(reminder.categoryId);
            if (category) {
                message += `[${category.name}]`;
            }
        }

        const notePreview = getTaskNotePreviewText(reminder);
        if (notePreview) {
            message += `\n📝 ${notePreview}`;
        }

        return message;
    }

    /**
     * 更新提醒的移动端通知（在保存提醒后调用）
     * @param reminder 提醒对象
     * @param oldReminder 旧的提醒对象（如果有，用于取消旧通知）
     * @param daysLimit 限制天数，只计算未来指定天数内的通知（默认7天），设为0表示不限制
     */
    public async updateMobileNotification(reminder: any, oldReminder?: any, daysLimit: number = 7): Promise<void> {
        if (!this.isInMobileApp) return;
        if (!reminder?.id) return;

        try {
            const isHabit = typeof reminder.id === 'string' && reminder.id.startsWith('habit');

            // 检查是否需要取消旧通知
            if (oldReminder?.id) {
                const timeChanged =
                    oldReminder.date !== reminder.date ||
                    oldReminder.time !== reminder.time ||
                    JSON.stringify(oldReminder.reminderTimes) !== JSON.stringify(reminder.reminderTimes);

                const completedChanged = !oldReminder.completed && reminder.completed;

                // 习惯：已放弃状态变更时也需要取消旧通知，否则旧通知仍会在手机端触发
                const abandonedChanged = isHabit && !oldReminder.abandoned && reminder.abandoned === true;

                if (timeChanged || completedChanged || abandonedChanged) {
                    await this.cancelMobileNotification(oldReminder.id);
                }
            } else if (reminder.completed) {
                // 如果没有旧提醒数据，但当前任务已完成，也取消通知
                await this.cancelMobileNotification(reminder.id);
            } else if (isHabit && reminder.abandoned === true) {
                // 如果没有旧提醒数据，但当前习惯已放弃，也取消通知
                await this.cancelMobileNotification(reminder.id);
            }

            // 如果已完成或已放弃，不需要设置新通知
            if (reminder.completed || (isHabit && reminder.abandoned === true)) {
                console.log(`[MobileNotification] ${reminder.completed ? 'completed' : 'abandoned'}; skipping notification: id=${reminder.id}`);
                // 同步从计划快照中移除（通过 ID 前缀区分习惯与任务）
                if (isHabit) {
                    if (this.mobileHabitNotificationPlansCache && this.mobileHabitNotificationPlansCache[reminder.id]) {
                        delete this.mobileHabitNotificationPlansCache[reminder.id];
                    }
                } else {
                    if (this.mobileNotificationPlansCache && this.mobileNotificationPlansCache[reminder.id]) {
                        delete this.mobileNotificationPlansCache[reminder.id];
                    }
                }
                return;
            }

            // 为所有未来的提醒时间设置通知（默认限制7天内）
            if (isHabit) {
                await this.scheduleAllMobileHabitNotifications(reminder, daysLimit);
            } else {
                await this.scheduleAllMobileNotifications(reminder, daysLimit);
            }

            // 【修复：本地保存时同步更新计划快照，防止与 onDataChanged 冲突导致误判及通知残留】
            const times = (isHabit ? this.calculateHabitNotificationTimes(reminder, daysLimit) : this.calculateAllNotificationTimes(reminder, daysLimit))
                .map((time) => time.toISOString())
                .sort();
            if (times.length > 0) {
                if (isHabit) {
                    if (!this.mobileHabitNotificationPlansCache) this.mobileHabitNotificationPlansCache = {};
                    this.mobileHabitNotificationPlansCache[reminder.id] = times;
                } else {
                    if (!this.mobileNotificationPlansCache) this.mobileNotificationPlansCache = {};
                    this.mobileNotificationPlansCache[reminder.id] = times;
                }
            } else {
                if (isHabit) {
                    if (this.mobileHabitNotificationPlansCache && this.mobileHabitNotificationPlansCache[reminder.id]) delete this.mobileHabitNotificationPlansCache[reminder.id];
                } else {
                    if (this.mobileNotificationPlansCache && this.mobileNotificationPlansCache[reminder.id]) delete this.mobileNotificationPlansCache[reminder.id];
                }
            }
        } catch (error) {
            console.warn("[MobileNotification] Failed to update notification:", error);
        }
    }

    /**
     * 删除提醒并取消移动端通知
     * @param reminderId 提醒ID
     * @param reminderData 提醒数据对象（可选，如果不提供则自动加载）
     * @returns 是否成功删除
     */
    public async deleteReminder(reminderId: string, reminderData?: any): Promise<boolean> {
        try {
            const data = reminderData || await this.loadReminderData();
            const reminder = data[reminderId];

            if (!reminder) return false;
            const blockId = reminder.blockId;

            // 删除提醒数据
            delete data[reminderId];
            // 取消移动端通知（从 notify.json 获取并取消）
            await this.cancelMobileNotification(reminderId);

            // 如果没有传入 reminderData，则保存更改
            if (!reminderData) {
                await this.saveReminderData(data);
                if (blockId) {
                    try {
                        const { updateBindBlockAtrrs } = await import('./api');
                        await updateBindBlockAtrrs(blockId, this);
                    } catch (e) {
                        console.warn("Failed to update block attributes after deleting task:", blockId, e);
                    }
                }
            }

            return true;
        } catch (error) {
            console.warn("[MobileNotification] Failed to delete reminder:", error);
            return false;
        }
    }

    /**
     * 设置任务完成状态
     * @param reminderId 提醒ID
     * @param completed 是否完成（默认true）
     * @param reminderData 可选的提醒数据对象（如果不提供则自动加载）
     * @returns 是否成功
     */
    public async setReminderCompleted(reminderId: string, completed: boolean = true, reminderData?: any): Promise<boolean> {
        try {
            const data = reminderData || await this.loadReminderData();
            const reminder = data[reminderId];

            if (!reminder) return false;

            const wasCompleted = reminder.completed;
            reminder.completed = completed;

            // 如果标记为完成且之前未完成，取消移动端通知
            if (completed && !wasCompleted) {
                await this.cancelMobileNotification(reminderId);
            }

            // 如果没有传入 reminderData，则保存更改
            if (!reminderData) {
                await this.saveReminderData(data);
            }

            return true;
        } catch (error) {
            console.warn("[MobileNotification] Failed to set task completion state:", error);
            return false;
        }
    }

    // 获取每日通知时间设置
    async getDailyNotificationTime(): Promise<string> {
        const settings = await this.loadSettings();
        let time = settings.dailyNotificationTime;
        // 如果是数字形式的旧配置，转换为 HH:MM 字符串
        if (typeof time === 'number') {
            const h = Math.max(0, Math.min(23, Math.floor(time)));
            time = (h < 10 ? '0' : '') + h + ':00';
        }
        // 如果不是字符串或格式不正确，使用默认
        if (typeof time !== 'string') {
            time = DEFAULT_SETTINGS.dailyNotificationTime as any;
        }
        // 规范化为 HH:MM
        const m = (time as string).match(/^(\d{1,2})(?::(\d{1,2}))?$/);
        if (m) {
            const h = Math.max(0, Math.min(23, parseInt(m[1], 10) || 0));
            const min = Math.max(0, Math.min(59, parseInt(m[2] || '0', 10) || 0));
            return (h < 10 ? '0' : '') + h.toString() + ':' + (min < 10 ? '0' : '') + min.toString();
        }
        return DEFAULT_SETTINGS.dailyNotificationTime as any;
    }

    // 获取每日通知启用状态
    async getDailyNotificationEnabled(): Promise<boolean> {
        const settings = await this.loadSettings();
        return settings.dailyNotificationEnabled !== false;
    }

    // 获取自动识别日期时间设置
    async getAutoDetectDateTimeEnabled(): Promise<boolean> {
        const settings = await this.loadSettings();
        return settings.autoDetectDateTime !== false;
    }

    // 获取识别后移除日期设置
    async getRemoveDateAfterDetectionMode(): Promise<'none' | 'date' | 'all'> {
        const settings = await this.loadSettings();
        // 兼容旧版 bool 值，迁移逻辑主要在 performDataMigration，这里做兜底
        if (settings.removeDateAfterDetection === true) return 'all';
        if (settings.removeDateAfterDetection === false) return 'none';
        return settings.removeDateAfterDetection || 'all';
    }

    // 获取单日期无关键词时默认识别目标
    async getSingleDateDefaultRole(): Promise<'deadline' | 'start'> {
        const settings = await this.loadSettings();
        return settings.singleDateDefaultRole === 'start' ? 'start' : 'deadline';
    }

    // 获取任务编辑弹窗标题粘贴自动识别设置
    async getQuickReminderTitlePasteAutoDetectEnabled(): Promise<boolean> {
        const settings = await this.loadSettings();
        return settings.quickReminderTitlePasteAutoDetect !== false;
    }

    private scheduleHabitPomodoroAutoSync() {
        if (this.habitPomodoroAutoSyncTimer) {
            clearTimeout(this.habitPomodoroAutoSyncTimer);
        }
        this.habitPomodoroAutoSyncTimer = window.setTimeout(() => {
            this.habitPomodoroAutoSyncTimer = null;
            this.syncHabitPomodoroAutoCheckIns().catch(error => {
                console.warn("[HabitSync] Failed to sync automatic pomodoro check-in on reminderUpdated:", error);
            });
        }, 1200);
    }

    private isPomodoroTargetAutoCheckInEntry(entry: any, configuredEmoji?: string): boolean {
        if (!entry || typeof entry !== "object") return false;
        const meaning = String(entry.meaning || "");
        const matchedMeaning = meaning === POMODORO_TARGET_AUTO_CHECKIN_MEANING || meaning === POMODORO_PER_SESSION_AUTO_CHECKIN_MEANING;
        if (!matchedMeaning) return false;
        if (configuredEmoji && entry.emoji !== configuredEmoji) return false;
        return true;
    }

    private removePomodoroTargetAutoCheckInFromDate(
        habit: Habit,
        date: string,
        configuredEmoji: string,
        now: string
    ): boolean {
        const dayData = habit.checkIns?.[date];
        if (!dayData) return false;

        const entries = Array.isArray(dayData.entries) ? dayData.entries : [];
        let removedCount = 0;

        if (entries.length > 0) {
            const remained = entries.filter((entry: any) => {
                const shouldRemove = this.isPomodoroTargetAutoCheckInEntry(entry, configuredEmoji);
                if (shouldRemove) removedCount += 1;
                return !shouldRemove;
            });
            if (removedCount === 0) return false;

            dayData.entries = remained;
            dayData.status = remained.map((entry: any) => entry?.emoji).filter(Boolean);
            dayData.count = remained.length;
        } else {
            const status = Array.isArray(dayData.status) ? dayData.status : [];
            const index = status.indexOf(configuredEmoji);
            if (index === -1) return false;
            status.splice(index, 1);
            dayData.status = status;
            dayData.count = Math.max(0, Number(dayData.count || 0) - 1);
            removedCount = 1;
        }

        dayData.timestamp = now;
        habit.totalCheckIns = Math.max(0, Number(habit.totalCheckIns || 0) - removedCount);
        habit.updatedAt = now;

        const leftEntries = Array.isArray(dayData.entries) ? dayData.entries.length : 0;
        const leftStatus = Array.isArray(dayData.status) ? dayData.status.length : 0;
        const leftCount = Math.max(0, Number(dayData.count || 0));
        if (leftEntries === 0 && leftStatus === 0 && leftCount === 0) {
            delete habit.checkIns[date];
        }

        return true;
    }

    /**
     * 处理习惯关联的番茄钟完成后的同步逻辑
     * @param habitId 习惯ID
     */
    private async handleHabitPomodoroSync(habitId: string) {
        try {
            const habitData = await this.loadHabitData();
            const habit = habitData[habitId] as Habit;
            if (!habit) return;

            // 1. 如果开启了每番茄自动打卡，则立即执行一次打卡
            if (habit.autoCheckInAfterPomodoro) {
                const configuredEmoji = habit.autoCheckInEmoji || habit.checkInEmojis?.[0]?.emoji || '✅';
                let emojiConfig = habit.checkInEmojis?.find(item => item.emoji === configuredEmoji);
                if (!emojiConfig) {
                    emojiConfig = {
                        emoji: configuredEmoji,
                        meaning: i18n("automaticPomodoroCheckIn"),
                        countsAsSuccess: true,
                        promptNote: false
                    };
                }

                const autoCheckInConfig: HabitEmojiConfig = {
                    ...emojiConfig,
                    meaning: POMODORO_PER_SESSION_AUTO_CHECKIN_MEANING
                };
                await this.performHabitCheckIn(habit, autoCheckInConfig, { silent: true });
                showMessage(i18n("pomodoroAutoCheckedIn", { emoji: String(emojiConfig.emoji) }), 2500);
            }

            // 2. 番茄目标型习惯触发一次同步检查（会在 sync 内判断是否开启自动打卡）
            if (hasHabitPomodoroGoal(habit)) {
                await this.syncHabitPomodoroAutoCheckIns(habitData, habitId);
            }
        } catch (error) {
            console.error("[HabitSync] Failed to process pomodoro completion sync:", error);
        }
    }

    /**
     * 同步番茄钟习惯的自动打卡（达标补录）
     * @param habitData 习惯数据
     * @param targetHabitId 可选，只处理特定习惯
     */
    private async syncHabitPomodoroAutoCheckIns(habitData?: Record<string, Habit>, targetHabitId?: string): Promise<void> {
        if (!habitData) habitData = await this.loadHabitData();
        let changed = false;
        const now = getLocalDateTimeString(new Date());
        const recordManager = PomodoroRecordManager.getInstance(this);
        await recordManager.initialize();
        const records = recordManager.getDailySummaries() || {};
        const allDates = Object.keys(records);

        const reminderData = (await this.loadReminderData()) || {};
        const linkedPomodoroData = buildLinkedHabitPomodoroData(
            reminderData,
            records,
            (session) => recordManager.calculateSessionCount(session)
        );
        const linkedTaskPomodoroStats = linkedPomodoroData.statsByHabit;
        const holidayData = await this.loadHolidayData() || {};
        const scheduleOptions = { holidayData };

        const habitsToProcess = targetHabitId ? [habitData[targetHabitId]].filter(Boolean) : Object.values(habitData);

        for (const habit of habitsToProcess) {
            if (!habit || !habit.id) continue;
            // 仅对番茄目标型习惯自动补录
            if (!hasHabitPomodoroGoal(habit)) continue;
            // 仅在开启「番茄达标自动打卡」时执行
            if (!habit.autoCheckInAfterPomodoro) continue;

            const targetMinutes = getHabitPomodoroTargetMinutes(habit);
            if (targetMinutes <= 0) continue;

            // 确定补录使用的 Emoji
            const configuredEmoji = habit.autoCheckInEmoji || habit.checkInEmojis?.[0]?.emoji || '✅';
            let autoEmojiConfig = habit.checkInEmojis?.find(item => item.emoji === configuredEmoji);

            const habitCheckInDates = Object.keys(habit.checkIns || {});
            const datesToCheck = new Set<string>([...allDates, ...habitCheckInDates]);

            datesToCheck.forEach((date) => {
                const shouldCheckOnDate = isHabitActiveOnDate(habit, date, scheduleOptions) && shouldCheckInOnDate(habit, date, scheduleOptions);
                const linkedFocusMinutes = getLinkedTaskPomodoroStatsByDateUtil(linkedTaskPomodoroStats, habit.id, date).focusMinutes;
                const focusMinutes = (recordManager.getEventFocusTime(habit.id, date) || 0) + linkedFocusMinutes;
                const isPomodoroTargetMet = shouldCheckOnDate && focusMinutes >= targetMinutes;

                const dayData = habit.checkIns?.[date];
                const entries = Array.isArray(dayData?.entries) ? dayData.entries : [];
                const autoSyncedCount = entries.filter((entry: any) =>
                    this.isPomodoroTargetAutoCheckInEntry(entry, configuredEmoji)
                ).length;

                // 番茄不达标（或该日不需要打卡）时，回收此前自动补录的打卡
                if (!isPomodoroTargetMet) {
                    if (autoSyncedCount > 0 && this.removePomodoroTargetAutoCheckInFromDate(habit, date, configuredEmoji, now)) {
                        changed = true;
                    }
                    return;
                }

                // 检查当天是否已有成功打卡（忽略当前机制自动补录的项）
                let successCount = 0;
                if (entries.length > 0) {
                    successCount = entries.filter((entry: any) => {
                        if (this.isPomodoroTargetAutoCheckInEntry(entry, configuredEmoji)) return false;
                        const config = habit.checkInEmojis.find(c => c.emoji === entry?.emoji);
                        return config ? config.countsAsSuccess !== false : true;
                    }).length;
                } else if (Array.isArray(dayData?.status) && dayData.status.length > 0) {
                    successCount = dayData.status.filter((emoji: string) => {
                        const config = habit.checkInEmojis.find(c => c.emoji === emoji);
                        return config ? config.countsAsSuccess !== false : true;
                    }).length;
                } else if (typeof dayData?.count === 'number' && dayData.count > 0) {
                    successCount = dayData.count;
                }

                if (successCount + autoSyncedCount >= 1) return;

                // 补录一条自动打卡
                if (!autoEmojiConfig) {
                    autoEmojiConfig = {
                        emoji: configuredEmoji,
                        meaning: POMODORO_TARGET_AUTO_CHECKIN_MEANING,
                        countsAsSuccess: true,
                        promptNote: false
                    };
                    habit.checkInEmojis = [...(habit.checkInEmojis || []), autoEmojiConfig];
                }

                habit.checkIns = habit.checkIns || {};
                if (!habit.checkIns[date]) {
                    habit.checkIns[date] = { count: 0, status: [], timestamp: now, entries: [] };
                }
                const dayCheckIn = habit.checkIns[date];
                dayCheckIn.entries = dayCheckIn.entries || [];
                dayCheckIn.entries.push({
                    emoji: autoEmojiConfig.emoji,
                    timestamp: now,
                    meaning: autoEmojiConfig.meaning,
                    group: (autoEmojiConfig.group || '').trim() || undefined
                });
                dayCheckIn.status = (dayCheckIn.status || []).concat([autoEmojiConfig.emoji]);
                dayCheckIn.count = (dayCheckIn.count || 0) + 1;
                dayCheckIn.timestamp = now;
                habit.totalCheckIns = (habit.totalCheckIns || 0) + 1;
                habit.updatedAt = now;
                changed = true;
            });
        }

        if (changed) {
            await this.saveHabitData(habitData);
            window.dispatchEvent(new CustomEvent('habitUpdated'));
        }
    }

    /**
     * 执行打卡核心逻辑
     */
    private async performHabitCheckIn(habit: Habit, emojiConfig: HabitEmojiConfig, options?: { silent?: boolean }) {
        const date = getLogicalDateString();
        const now = getLocalDateTimeString(new Date());

        habit.checkIns = habit.checkIns || {};
        if (!habit.checkIns[date]) {
            habit.checkIns[date] = { count: 0, status: [], timestamp: now, entries: [] };
        }
        const checkIn = habit.checkIns[date];
        checkIn.entries = checkIn.entries || [];
        checkIn.entries.push({
            emoji: emojiConfig.emoji,
            timestamp: now,
            meaning: emojiConfig.meaning,
            group: (emojiConfig.group || '').trim() || undefined
        });
        checkIn.count = (checkIn.count || 0) + 1;
        checkIn.status = (checkIn.status || []).concat([emojiConfig.emoji]);
        checkIn.timestamp = now;
        habit.totalCheckIns = (habit.totalCheckIns || 0) + 1;
        habit.updatedAt = now;

        await this.saveHabitPartial(habit.id, habit);
        await this.playTaskCompleteSound();

        if (!options?.silent) {
            showMessage(`${i18n("checkInSuccess")}${emojiConfig.emoji}`);
        }

        // 尝试同步更新系统通知
        try {
            await this.updateMobileNotification(habit, habit, 7);
        } catch (e) { }

        window.dispatchEvent(new CustomEvent('habitUpdated'));
    }
}
