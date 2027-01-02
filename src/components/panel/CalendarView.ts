import { renderPomodoroIcons } from "../render/pomodoroIcons";
import { renderTaskMetadataIcon, setTaskMetadataText } from "../render/taskMetadataIcons";
import { renderTaskTitleContent } from '../render/taskTitleContent';
import { saveExcludedTaskInstance } from "../../utils/taskInstanceActions";
import { TaskActionUndo } from "../../utils/taskActionUndo";
import { addReminderSubtask, getReminderSubtaskSchedule, type TaskReminderTime } from "../../utils/taskReminderSubtask";
import { Calendar, formatDate, formatRange } from '@fullcalendar/core';
import { getDragHandleIcon } from "../../utils/dragHandleIcon";
import { CalendarEventReconciler } from '../../utils/calendarEventReconciler';
import { ViewLifecycle } from '../../utils/viewLifecycle';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import multiMonthPlugin from '@fullcalendar/multimonth';
import listPlugin from '@fullcalendar/list';
import interactionPlugin from '@fullcalendar/interaction';
import { colorWithOpacity } from "../../utils/uiUtils";
import { getLuteInstance } from "../../utils/luteSingleton";
import { showMessage, confirm, Menu, Dialog, Constants, platformUtils, getFrontend } from "siyuan";
import { refreshSql, getBlockByID, updateBindBlockAtrrs, openBlock, pushMsg, sql } from "../../api";
import { getLocalDateString, getLocalDateTime, getLocalDateTimeString, compareDateStrings, getLogicalDateString, getRelativeDateString, getDayStartAdjustedDate, getLocaleTag } from "../../utils/dateUtils";
import { QuickReminderDialog } from "../dialog/QuickReminderDialog";
import { buildQuickDateMenuItems } from "../menu/QuickDateMenu";
import { ProjectSelectorPopup } from "../dialog/ProjectSelectorPopup";
import { CategoryManager } from "../dataManager/categoryManager";
import { confirmDialog } from "../../libs/dialog";
import { createCompletedInstanceReminders, showDeleteRepeatTaskDialog } from "../../utils/repeatTaskDeletion";
import { showAddTaskReminderTimeDialog } from "../dialog/AddTaskReminderTimeDialog";
import { ProjectManager } from "../dataManager/projectManager";
import { StatusManager } from "../dataManager/statusManager";
import { CategoryManageDialog } from "../dialog/CategoryManageDialog";
import { ProjectColorDialog } from "../dialog/ProjectColorDialog";
import { PomodoroTimer } from "./PomodoroTimer";
import { i18n } from "../../pluginInstance";
import { generateRepeatInstances, getDaysDifference, addDaysToDate, resolveRepeatReminderTimes, getMonthlyWeekdayDate, getMonthlyWeekRules, parseReminderInstanceId, getRepeatInstanceOriginalKey, isRepeatInstanceCompleted, getRepeatInstanceCompletedTime, setRepeatInstanceCompletion, setRepeatInstanceOverride, patchRepeatInstanceState, deleteRepeatInstanceState, getRepeatInstanceState, getInstanceField, getRepeatDescription } from "../dataManager/repeatUtils";
import { getAllReminders, isWritableSubscriptionType, saveReminders, loadHolidays, loadSubscriptions } from "../../utils/icsSubscription";
import {
    applyTaskNoteMetadata,
    copyTaskNote,
    getCachedTaskNote,
    getTaskNotePreviewText,
    hasTaskNote,
    loadTaskNote,
    resolveExpandedInstanceNoteFields,
    resolveTaskNoteRef,
} from "../../utils/taskNoteStorage";
import type { ReminderItem } from "../../types/reminder";
import { CalendarConfigManager, CALENDAR_CONFIG_UPDATED_EVENT } from "../dataManager/calendarConfigManager";
import { showStatsDialog } from "../stats/ShowStatsDialog";
import { PomodoroManager } from "../dataManager/pomodoroManager";
import { getNextLunarMonthlyDate, getNextLunarYearlyDate } from "../../utils/lunarUtils";
import { BlockBindingDialog } from "../dialog/BlockBindingDialog";
import { PomodoroRecordManager, type PomodoroSession } from "../dataManager/pomodoroRecord";
import { Solar } from 'lunar-typescript';

import { createPomodoroStartSubmenu } from "@/utils/pomodoroPresets";
import { HabitEditDialog } from "../dialog/HabitEditDialog";
import { HabitStatsDialog } from "../stats/HabitStatsDialog";
import { HabitDayDialog } from "../dialog/HabitDayDialog";
import {
    formatHabitReminderTimeDisplay,
    getHabitGoalType,
    hasHabitPomodoroGoal,
    getHabitProgressOnDate,
    getHabitReminderTimes,
    getHabitReminderTimesForDate,
    isHabitReminderTimeCrossDay,
    resolveHabitReminderTimeRange,
    shouldCheckInOnDate as shouldCheckInOnDateUtil,
    isHabitActiveOnDate
} from "../../utils/habitUtils";
import { buildLinkedHabitPomodoroData, getLinkedTaskPomodoroStatsByDate, type LinkedTaskPomodoroDayStats } from "../../utils/linkedHabitPomodoro";
import { HabitGroupManager } from "../dataManager/habitGroupManager";
import { normalizeReminderSkipWeekendMode, shouldSkipReminderOnDate, type HolidayData, getReminderSkipWeekendsEffective, getReminderSkipHolidaysEffective } from "../../utils/reminderSkipDate";
import { syncHabitMemoBlock, type HabitMemoCheckInEntry, type HabitMemoEmojiConfig } from "../dataManager/habitMemoBlockSync";
import { isOpenEndedStartDateTask } from "../../utils/startDateOverdue";

type CalendarViewPeriod = 'year' | 'month' | 'week' | 'day' | 'multiDays';

export class CalendarView {
    private readonly lifecycle = new ViewLifecycle();
    private resizeCleanup?: () => void;
    private container: HTMLElement;
    private calendar: Calendar;
    private plugin: any;
    private resizeObserver: ResizeObserver;
    private resizeTimeout: number;
    private displaySettingsDropdown: HTMLDivElement | null = null;
    private filterDropdowns: { project: HTMLDivElement, category: HTMLDivElement } | null = null;
    private syncFilterControls: (() => void) | null = null;
    private categoryManager: CategoryManager; // 添加分类管理器
    private projectManager: ProjectManager;
    private statusManager: StatusManager; // 添加状态管理器
    private calendarConfigManager: CalendarConfigManager;

    private currentCategoryFilter: Set<string> = new Set(['all']); // 当前分类过滤（支持多选）
    private currentProjectFilter: Set<string> = new Set(['all']); // 当前项目过滤（支持多选）
    private projectFilterPopup?: ProjectSelectorPopup;
    private initialProjectFilter: string | null = null;
    private openedFromHabitPanel: boolean = false;
    private showCategoryAndProject: boolean = true; // 是否显示分类和项目信息
    private showTasks: boolean = true; // 是否显示任务
    private showHabits: boolean = true; // 是否显示习惯
    private showLunar: boolean = true; // 是否显示农历
    private showHoliday: boolean = true; // 是否显示节假日
    private showPomodoro: boolean = true; // 是否显示番茄专注时间
    private showPomodoroDuration: boolean = false; // 是否置顶显示每日总专注时长
    private showPomodoroBreakTime: boolean = true; // 是否显示番茄钟休息时间，默认显示
    private pomodoroUseTaskColor: boolean = false; // 番茄钟工作时间是否使用任务上色方式
    private showCrossDayTasks: boolean = true; // 是否显示跨天任务
    private crossDayThreshold: number = -1; // 跨度多少天以下才显示
    private showSubtasks: boolean = true; // 是否显示子任务
    private showRepeatTasks: boolean = true; // 是否显示重复任务
    private repeatInstanceLimit: number = -1; // 重复任务显示实例数量限制
    private eventMaxStack: number = 3; // 同一时段最多显示任务数，默认3
    private showHiddenTasks: boolean = false; // 是否显示不在日历视图显示的任务
    private showEventCheckbox: boolean = true; // 是否显示日历事件前的复选框
    private showReminderTime: boolean = true; // 是否显示任务提醒时间
    private reminderConversionsInProgress = new Set<string>();
    private alwaysShowHabitReminderTime: boolean = false; // 是否始终显示习惯提醒时间
    private showHabitCheckInTime: boolean = false; // 是否显示习惯打卡时间
    private showCompletedTaskTime: boolean = true; // 是否显示任务完成时间（总开关）
    private showCompletedTaskTimeTimed: boolean = false; // 是否显示非全天（定时）任务的完成时间
    private showCompletedTaskTimeAllDay: boolean = true; // 是否显示全天任务的完成时间
    private showCompletedTaskTimeNoDate: boolean = true; // 是否显示无日期任务的完成时间
    private completedTaskTimeUseTaskColor: boolean = false; // 完成任务时间是否使用任务上色方式
    private calendarOpacityLight: number = 0.25; // 浅色模式任务上色背景色透明度
    private calendarOpacityDark: number = 0.3; // 深色模式任务上色背景色透明度
    private pomodoroToggleBtn: HTMLElement | null = null; // Pomodoro toggle button
    private holidays: { [date: string]: { title: string, type: 'holiday' | 'workday' } } = {}; // 节假日数据
    private reminderSkipSettings: any = {};
    private colorBy: 'category' | 'priority' | 'project' = 'priority'; // 按分类或优先级上色
    private tooltip: HTMLElement | null = null; // 添加提示框元素
    private dropIndicator: HTMLElement | null = null; // 拖放放置指示器
    private lightOpacitySlider: HTMLInputElement | null = null;
    private lightOpacityValueEl: HTMLDivElement | null = null;
    private darkOpacitySlider: HTMLInputElement | null = null;
    private darkOpacityValueEl: HTMLDivElement | null = null;
    private completionFilterSelect: HTMLSelectElement | null = null;
    private externalReminderUpdatedHandler: ((e: Event) => void) | null = null;
    private externalCalendarConfigUpdatedHandler: ((e: Event) => void) | null = null;
    private settingUpdateHandler: ((e: Event) => void) | null = null;
    private hideTooltipTimeout: number | null = null; // 添加提示框隐藏超时控制
    private tooltipShowTimeout: number | null = null; // 添加提示框显示延迟控制
    private lastClickTime: number = 0; // 添加双击检测
    private clickTimeout: number | null = null; // 添加单击延迟超时
    private lastEventClickTime: number = 0; // 事件双击检测
    private lastEventClickId: string | null = null;
    private eventClickTimeout: number | null = null;
    private refreshTimeout: number | null = null; // 添加刷新防抖超时
    private readonly calendarViewInstanceId: string = `calendar-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    private readonly eventReconciler = new CalendarEventReconciler(this.calendarViewInstanceId);
    private refreshVersion: number = 0;
    private disposed: boolean = false;
    private currentCompletionFilter: string = 'all'; // 当前完成状态过滤
    private isDragging: boolean = false; // 标记是否正在拖动事件
    private refreshPendingDuringDrag: boolean = false; // 标记拖动期间是否有未处理的刷新请求
    private isRefreshingEvents: boolean = false; // 标记是否正在刷新事件，防止并发执行
    private refreshPending: boolean = false; // 标记是否有被挂起的刷新请求
    private refreshPendingForce: boolean = false; // 挂起刷新请求时是否强制刷新
    private refreshPendingIncremental: boolean = true; // 合并请求中只要有一次完整刷新，就不能降级
    private lastRefreshedStart: number | null = null;
    private lastRefreshedEnd: number | null = null;
    private lastRefreshedViewType: string | null = null;
    private allDayDragState: {
        draggedEvent: any;
        targetEvent: { id: string; el: HTMLElement } | null;
        isAbove: boolean;
        date: string;
        isLocked?: boolean;
    } | null = null;
    private allDayDragListener: ((e: MouseEvent | TouchEvent) => void) | null = null;
    private allDayReorderPromise: Promise<void> | null = null; // 串行化全天重排序与 eventDrop 保存
    private calendarEventElMap: WeakMap<HTMLElement, any> = new WeakMap();
    private mobileEventContextTimer: number = 0;
    private readonly mobileEventMoveThresholdPx = 8;
    private mobileEventTouchSession: {
        menuOpened: boolean;
        touchId: number;
        startX: number;
        startY: number;
        point: { clientX: number; clientY: number };
        event: any;
        cleanupTarget?: () => void;
    } | null = null;
    private suppressCalendarClickUntil: number = 0;
    private mobileSelectedEventId: string | null = null;
    private mobileSelectedEventUntil: number = 0;
    private mobileSelectionExpireTimer: number = 0;

    // 全天事件区域调整相关
    private allDayHeight: number = 200;
    private isResizingAllDay: boolean = false;
    private startResizeY: number = 0;
    private startResizeHeight: number = 0;
    private isCollapseTimeRangeTemp: boolean = true; // 缓存临时的折叠状态，支持在界面上手动展开/折叠
    private isTopCollapseTemp: boolean = true; // 缓存顶部临时的折叠状态
    private isBottomCollapseTemp: boolean = true; // 缓存底部临时的折叠状态
    private dragHandleEl: HTMLElement | null = null; // 缓存拖拽手柄元素
    private isDraggingCollapseEnd: boolean = false; // 标记当前是否在拖拽手柄
    private justDraggedCollapseEnd: boolean = false; // 标记是否刚刚结束拖拽手柄调整
    private lastCalendarCollapseTimeRangeSetting: boolean | undefined = undefined; // 缓存上一次的数据库折叠配置

    // 性能优化：颜色缓存
    private colorCache: Map<string, { backgroundColor: string; borderColor: string }> = new Map();
    private subscriptionOrderMap: Map<string, number> = new Map(); // 订阅日历排序缓存
    private lastNavigatedToTodayAt: number = 0; // 记录最后一次点击"今天"的时间
    private hasScrolledToCurrentTimeOnFirstTimeGrid: boolean = false; // 标记是否已在第一次打开 timeGrid 视图时滚动到当前时间

    // 视图按钮引用
    private monthBtn: HTMLButtonElement;
    private weekBtn: HTMLButtonElement;
    private dayBtn: HTMLButtonElement;
    private yearBtn: HTMLButtonElement;
    private multiDaysBtn: HTMLButtonElement;
    private viewPeriodButton: HTMLButtonElement | null = null;
    private viewTypeButton: HTMLButtonElement;
    private isDockMode: boolean = false; // 是否在 Dock 面板中显示


    // 使用全局番茄钟管理器
    private pomodoroManager: PomodoroManager = PomodoroManager.getInstance();
    private pomodoroRecordManager: PomodoroRecordManager;
    private linkedHabitPomodoroStats = new Map<string, Map<string, LinkedTaskPomodoroDayStats>>();
    private lute: any; // Markdown 渲染器

    // Dock 和 Tab 独立的视图配置代理方法
    private _getViewMode(): ReturnType<typeof this.calendarConfigManager.getViewMode> {
        if (this.isDockMode) {
            const viewType = this._getViewType();
            if (viewType === 'timeline') {
                return 'timeGridDay';
            } else if (viewType === 'kanban') {
                return 'dayGridDay';
            } else {
                return 'listDay';
            }
        }
        return this.calendarConfigManager.getViewMode();
    }
    private async _setViewMode(viewMode: Parameters<typeof this.calendarConfigManager.setViewMode>[0]) {
        if (this.isDockMode) {
            await this.calendarConfigManager.setDockViewMode(viewMode);
        } else {
            await this.calendarConfigManager.setViewMode(viewMode);
        }
    }
    private _getViewType(): ReturnType<typeof this.calendarConfigManager.getViewType> {
        return this.isDockMode
            ? this.calendarConfigManager.getDockViewType()
            : this.calendarConfigManager.getViewType();
    }
    private async _setViewType(viewType: Parameters<typeof this.calendarConfigManager.setViewType>[0]) {
        if (this.isDockMode) {
            await this.calendarConfigManager.setDockViewType(viewType);
        } else {
            await this.calendarConfigManager.setViewType(viewType);
        }
    }



    private async updateSettings(fromSettingPanel = false) {
        if (this.disposed) return;
        const settings = await this.plugin.loadSettings();
        if (this.disposed) return;
        this.reminderSkipSettings = settings || {};
        this.showCategoryAndProject = settings.calendarShowCategoryAndProject !== false;
        this.showLunar = settings.calendarShowLunar !== false;
        this.showHoliday = settings.calendarShowHoliday !== false;
        this.showPomodoro = settings.calendarShowPomodoro;

        if (this.calendarConfigManager) {
            await this.calendarConfigManager.initialize();
            if (this.disposed) return;

            // 在配置初始化完成后再读取显示任务/习惯的开关，确保值最新
            this.showTasks = this.calendarConfigManager.getShowTasks();
            this.showHabits = this.calendarConfigManager.getShowHabits();
            // 习惯日历强制只显示习惯、不显示任务
            if (this.openedFromHabitPanel) {
                this.showTasks = false;
                this.showHabits = true;
            }

            this.colorBy = this.calendarConfigManager.getColorBy();
            this.showCrossDayTasks = this.calendarConfigManager.getShowCrossDayTasks();
            this.crossDayThreshold = this.calendarConfigManager.getCrossDayThreshold();
            this.showSubtasks = this.calendarConfigManager.getShowSubtasks();
            this.showRepeatTasks = this.calendarConfigManager.getShowRepeatTasks();
            this.repeatInstanceLimit = this.calendarConfigManager.getRepeatInstanceLimit();
            this.eventMaxStack = this.calendarConfigManager.getEventMaxStack();
            this.showHiddenTasks = this.calendarConfigManager.getShowHiddenTasks();
            this.showEventCheckbox = this.calendarConfigManager.getShowEventCheckbox();
            this.showReminderTime = this.calendarConfigManager.getShowReminderTime();
            this.alwaysShowHabitReminderTime = this.calendarConfigManager.getAlwaysShowHabitReminderTime();
            this.showHabitCheckInTime = this.calendarConfigManager.getShowHabitCheckInTime();
            this.showPomodoro = this.calendarConfigManager.getShowPomodoro();
            this.showPomodoroDuration = this.calendarConfigManager.getShowPomodoroDuration();
            this.showPomodoroBreakTime = this.calendarConfigManager.getShowPomodoroBreakTime();
            this.pomodoroUseTaskColor = this.calendarConfigManager.getPomodoroUseTaskColor();
            this.showCompletedTaskTime = this.calendarConfigManager.getShowCompletedTaskTime();
            this.showCompletedTaskTimeTimed = this.calendarConfigManager.getShowCompletedTaskTimeTimed();
            this.showCompletedTaskTimeAllDay = this.calendarConfigManager.getShowCompletedTaskTimeAllDay();
            this.showCompletedTaskTimeNoDate = this.calendarConfigManager.getShowCompletedTaskTimeNoDate();
            this.completedTaskTimeUseTaskColor = this.calendarConfigManager.getCompletedTaskTimeUseTaskColor();
            this.calendarOpacityLight = this.calendarConfigManager.getCalendarOpacityLight();
            this.calendarOpacityDark = this.calendarConfigManager.getCalendarOpacityDark();

            if (this.lightOpacitySlider && this.lightOpacityValueEl) {
                this.lightOpacitySlider.value = this.calendarOpacityLight.toString();
                this.lightOpacityValueEl.innerText = `${Math.round(this.calendarOpacityLight * 100)}%`;
            }
            if (this.darkOpacitySlider && this.darkOpacityValueEl) {
                this.darkOpacitySlider.value = this.calendarOpacityDark.toString();
                this.darkOpacityValueEl.innerText = `${Math.round(this.calendarOpacityDark * 100)}%`;
            }

            try {
                this.currentCompletionFilter = this.calendarConfigManager.getCompletionFilter();
            } catch (e) {
                this.currentCompletionFilter = 'all';
            }
            if (this.completionFilterSelect) {
                this.completionFilterSelect.value = this.currentCompletionFilter;
            }
        }

        const weekStartDay = await this.getWeekStartDay();
        if (this.disposed) return;
        const dayStartTime = await this.getDayStartTime();
        if (this.disposed) return;
        const todayStartTime = await this.getTodayStartTime();
        if (this.disposed) return;

        // 只有从设置面板修改/保存，或者首次加载时，或者配置的值真实发生改变时，才重载 UI 的折叠状态。
        // 其余日常刷新（如其他位置发送的广播）需要保留当前 UI 界面的临时展开/收起状态。
        if (fromSettingPanel || this.lastCalendarCollapseTimeRangeSetting === undefined ||
            this.lastCalendarCollapseTimeRangeSetting !== settings.calendarCollapseTimeRange) {
            this.isCollapseTimeRangeTemp = settings.calendarCollapseTimeRange === true;
            this.isTopCollapseTemp = settings.calendarCollapseTimeRange === true;
            this.isBottomCollapseTemp = settings.calendarCollapseTimeRange === true;
            this.lastCalendarCollapseTimeRangeSetting = settings.calendarCollapseTimeRange;
        }
        const collapseStart = settings.calendarCollapseStartTime || '00:00';
        const collapseEnd = settings.calendarCollapseEndTime || '08:00';
        const hiddenTimeRanges = this.computeHiddenTimeRanges(
            todayStartTime,
            settings.calendarCollapseTimeRange === true,
            this.isTopCollapseTemp,
            this.isBottomCollapseTemp,
            collapseStart,
            collapseEnd
        );

        this.calendar.setOption('firstDay', weekStartDay);
        // slotMinTime/slotMaxTime 恒为逻辑一天的范围，折叠由原生 hiddenTimeRanges 实现
        this.calendar.setOption('slotMinTime', todayStartTime);
        this.calendar.setOption('slotMaxTime', this.calculateSlotMaxTime(todayStartTime));
        this.calendar.setOption('hiddenTimeRanges', hiddenTimeRanges);
        this.calendar.setOption('eventMaxStack', this.eventMaxStack);
        this.calendar.setOption('eventOrderStrict', this.showPomodoroDuration && !this.openedFromHabitPanel);

        // 滚动目标：用户设置的日历视图起始时间（dayStartTime）。
        // 折叠由原生 hiddenTimeRanges 实现后，时间->坐标映射始终一致，直接滚动即可。
        const targetScrollTime = dayStartTime;
        this.calendar.setOption('scrollTime', targetScrollTime);
        this.calendar.setOption('nextDayThreshold', todayStartTime);

        await this.handleCollapseUI();
        if (this.disposed) return;

        // 尝试即时滚动到新的一天起始时间 (拖拽事件结束后避免触发跳转)
        if (!this.justDraggedCollapseEnd) {
            this.lifecycle.frame(() => {
                this.lifecycle.timeout(() => {
                    try {
                        this.calendar.scrollToTime(targetScrollTime);
                    } catch (e) {
                        // ignore
                    }
                }, 50);
            });
        }

        // 更新视图类型按钮文本
        if (this.viewTypeButton && this.calendarConfigManager) {
            const currentViewType = this._getViewType();
            const viewTypeOptions = [
                { value: 'timeline', text: i18n("viewTypeTimeline") },
                { value: 'kanban', text: i18n("viewTypeKanban") },
                { value: 'list', text: i18n("viewTypeList") }
            ];
            const currentViewTypeText = viewTypeOptions.find(opt => opt.value === currentViewType)?.text;
            if (currentViewTypeText) {
                const textSpan = this.viewTypeButton.querySelector('.filter-button-text');
                if (textSpan) {
                    textSpan.textContent = currentViewTypeText;
                }
            }

            // 同步视图模式
            const savedViewMode = this._getViewMode();
            if (this.calendar.view.type !== savedViewMode) {
                this.calendar.changeView(savedViewMode);
                this.updateViewButtonStates();
                this.updatePomodoroButtonVisibility();
            }
        }

        // 刷新事件
        await this.refreshEvents();
        if (this.disposed) return;

        // 解决 FC v6 的重绘问题：仅仅 render() 或 changeView() 同类型视图可能不会销毁并重建 DOM
        // 通过切换一个结构性选项（如 dayHeaders）并切回来，可以强制它完全重建内部网格，从而触发 Mount 钩子
        const hasHeaders = this.calendar.getOption('dayHeaders');
        this.calendar.setOption('dayHeaders', !hasHeaders);
        this.calendar.setOption('dayHeaders', hasHeaders);

        // 额外强制执行一次 render
        this.calendar.render();

        if (this.isCalendarVisible()) {
            this.calendar.updateSize();
        }
    }

    private shouldDisplayRepeatInstance(instance: any, fallbackReminder?: any): boolean {
        const reminder = fallbackReminder
            ? { ...fallbackReminder, ...instance, repeat: fallbackReminder.repeat }
            : instance;
        const targetDate = instance?.date;
        return !shouldSkipReminderOnDate(
            reminder,
            targetDate,
            this.reminderSkipSettings || this.plugin?.settings,
            this.holidays as HolidayData
        );
    }

    constructor(container: HTMLElement, plugin: any, data?: { projectFilter?: string, isDockMode?: boolean, showHabitsOnly?: boolean }) {
        this.container = container;
        this.plugin = plugin;
        this.isDockMode = data?.isDockMode || false;
        this.openedFromHabitPanel = data?.showHabitsOnly === true;
        this.pomodoroRecordManager = PomodoroRecordManager.getInstance(plugin);
        this.categoryManager = CategoryManager.getInstance(plugin); // 初始化分类管理器
        this.projectManager = ProjectManager.getInstance(this.plugin);
        this.statusManager = StatusManager.getInstance(plugin);
        this.calendarConfigManager = CalendarConfigManager.getInstance(this.plugin);

        if (data?.projectFilter) {
            this.initialProjectFilter = data.projectFilter;
        }
        if (this.openedFromHabitPanel) {
            this.showTasks = false;
            this.showHabits = true;
        }

        // 使用插件全局共享的 Lute 实例，避免重复创建
        this.lute = getLuteInstance();

        this.initUI();
    }

    private handleViewDidMount(arg: any) {
        // 只在时间网格视图（周/日/多天）中处理全天事件区域
        if (arg.view.type.startsWith('timeGrid')) {
            this.setupAllDayResizer(arg.el);
            if (!this.hasScrolledToCurrentTimeOnFirstTimeGrid) {
                this.hasScrolledToCurrentTimeOnFirstTimeGrid = true;
                this.scrollToCurrentTime();
            }
        }
    }

    private scrollToCurrentTime() {
        if (!this.calendar) return;
        const now = new Date();
        const currentMin = now.getHours() * 60 + now.getMinutes();
        const scrollMin = Math.max(0, currentMin - 30);
        const hours = String(Math.floor(scrollMin / 60)).padStart(2, '0');
        const mins = String(scrollMin % 60).padStart(2, '0');
        const scrollTimeStr = `${hours}:${mins}:00`;

        this.lifecycle.frame(() => {
            this.lifecycle.timeout(() => {
                try {
                    this.calendar.scrollToTime(scrollTimeStr);
                } catch (e) {
                    // ignore
                }
            }, 80);
        });
    }


    private setupAllDayResizer(el: HTMLElement) {
        // 查找包含 all-day daygrid 的 row
        const allDayBody = el.querySelector('.fc-daygrid-body');
        if (!allDayBody) return;

        // 向上查找 wrapper
        // 结构: tr.fc-scrollgrid-section > td > div.fc-scroller-harness > div.fc-scroller > div.fc-daygrid-body
        const scroller = allDayBody.closest('.fc-scroller') as HTMLElement;
        const harness = allDayBody.closest('.fc-scroller-harness') as HTMLElement;

        if (scroller && harness) {
            harness.classList.add('fc-allday-resizable-container');

            // 应用当前高度设置
            scroller.style.maxHeight = `${this.allDayHeight}px`;

            // 检查是否已存在调整手柄
            if (harness.querySelector('.fc-allday-resizer')) return;

            const resizer = document.createElement('div');
            resizer.className = 'fc-allday-resizer';
            resizer.classList.add('ariaLabel'); resizer.setAttribute('aria-label', i18n("dragToResize") || "拖动调整高度");
            harness.appendChild(resizer);

            const divider = el.querySelector('.fc-timegrid-divider') as HTMLElement | null;
            const resolveStartHeight = (): number => {
                const currentStyle = window.getComputedStyle(scroller);
                const currentMaxHeight = parseInt(currentStyle.maxHeight, 10);
                if (isNaN(currentMaxHeight)) {
                    return Math.max(60, scroller.offsetHeight);
                }
                const usefulMax = Math.max(scroller.scrollHeight || 0, scroller.offsetHeight || 0, 60);
                return Math.max(60, Math.min(currentMaxHeight, usefulMax));
            };
            let resizeRaf = 0;
            let pendingResizeY: number | null = null;
            const applyResizeHeight = (clientY: number) => {
                const delta = clientY - this.startResizeY;
                const maxAllowed = Math.max(240, Math.round((window.innerHeight || 800) * 0.7));
                const newHeight = Math.max(60, Math.min(maxAllowed, Math.round(this.startResizeHeight + delta)));
                if (newHeight === this.allDayHeight && scroller.style.maxHeight === `${newHeight}px`) return;
                this.allDayHeight = newHeight;
                scroller.style.maxHeight = `${newHeight}px`;
            };
            const scheduleResizeHeight = (clientY: number) => {
                pendingResizeY = clientY;
                if (typeof requestAnimationFrame !== 'function') {
                    applyResizeHeight(clientY);
                    pendingResizeY = null;
                    return;
                }
                if (resizeRaf) return;
                resizeRaf = requestAnimationFrame(() => {
                    resizeRaf = 0;
                    if (pendingResizeY !== null && this.isResizingAllDay) {
                        const y = pendingResizeY;
                        pendingResizeY = null;
                        applyResizeHeight(y);
                    }
                });
            };
            const flushResizeFrame = () => {
                if (resizeRaf && typeof cancelAnimationFrame === 'function') {
                    cancelAnimationFrame(resizeRaf);
                    resizeRaf = 0;
                }
                if (pendingResizeY !== null && this.isResizingAllDay) {
                    const y = pendingResizeY;
                    pendingResizeY = null;
                    applyResizeHeight(y);
                } else {
                    pendingResizeY = null;
                }
            };

            resizer.addEventListener('mousedown', (e: MouseEvent) => {
                e.stopPropagation(); // 防止触发 FC 的点击日期事件
                e.preventDefault();  // 防止选择文本

                this.isResizingAllDay = true;
                this.startResizeY = e.clientY;
                this.startResizeHeight = resolveStartHeight();

                harness.classList.add('resizing');
                resizer.classList.add('resizing');
                divider?.classList.add('resizing');
                const previousCursor = document.body.style.cursor;
                document.body.style.cursor = 'row-resize';

                const moveHandler = (moveEvent: MouseEvent) => {
                    if (!this.isResizingAllDay) return;
                    scheduleResizeHeight(moveEvent.clientY);
                };

                const upHandler = () => {
                    stopResize();
                };

                const removeMove = this.lifecycle.listen(document, 'mousemove', moveHandler);
                const removeUp = this.lifecycle.listen(document, 'mouseup', upHandler);
                const stopResize = this.lifecycle.addCleanup(() => {
                    flushResizeFrame();
                    removeMove(); removeUp();
                    this.isResizingAllDay = false;
                    harness.classList.remove('resizing');
                    resizer.classList.remove('resizing');
                    divider?.classList.remove('resizing');
                    document.body.style.cursor = previousCursor;
                });
            });

            // 移动端：长按全天区域底部手柄或分隔线 220ms 后上下拖动调整全天区域高度
            const bindTouchResize = (handle: HTMLElement) => {
                let touchId: number | null = null;
                let pressTimer = 0;
                let startX = 0;
                let startY = 0;
                let lastY = 0;
                let active = false;
                let cleanupTouch: (() => void) | null = null;

                const stopTouchResize = () => {
                    if (pressTimer) {
                        this.lifecycle.clearTimeout(pressTimer);
                        pressTimer = 0;
                    }
                    touchId = null;
                    if (active) {
                        flushResizeFrame();
                        active = false;
                        this.isResizingAllDay = false;
                        harness.classList.remove('resizing');
                        resizer.classList.remove('resizing');
                        divider?.classList.remove('resizing');
                    }
                    if (cleanupTouch) {
                        const fn = cleanupTouch;
                        cleanupTouch = null;
                        fn();
                    }
                };

                this.lifecycle.listen(handle, 'touchstart', (e: TouchEvent) => {
                    stopTouchResize();
                    if (this.disposed || e.touches.length !== 1) return;
                    const touch = e.touches[0];
                    touchId = touch.identifier;
                    startX = touch.clientX;
                    startY = touch.clientY;
                    lastY = touch.clientY;

                    const onTouchMove = (moveEvent: TouchEvent) => {
                        const current = Array.from(moveEvent.touches).find(t => t.identifier === touchId);
                        if (moveEvent.touches.length !== 1 || !current) {
                            stopTouchResize();
                            return;
                        }
                        lastY = current.clientY;
                        if (!active) {
                            if (Math.hypot(current.clientX - startX, current.clientY - startY) > 8) {
                                stopTouchResize();
                            }
                            return;
                        }
                        if (moveEvent.cancelable) moveEvent.preventDefault();
                        moveEvent.stopImmediatePropagation();
                        scheduleResizeHeight(current.clientY);
                    };

                    const onTouchEnd = (endEvent: TouchEvent) => {
                        if (active && endEvent.cancelable) endEvent.preventDefault();
                        stopTouchResize();
                    };

                    const removeMove = this.lifecycle.listen(document, 'touchmove', onTouchMove, { capture: true, passive: false });
                    const removeEnd = this.lifecycle.listen(document, 'touchend', onTouchEnd, { capture: true, passive: false });
                    const removeCancel = this.lifecycle.listen(document, 'touchcancel', () => stopTouchResize(), true);
                    const removeBlur = this.lifecycle.listen(window, 'blur', () => stopTouchResize());
                    cleanupTouch = this.lifecycle.addCleanup(() => {
                        removeMove(); removeEnd(); removeCancel(); removeBlur();
                    });

                    pressTimer = this.lifecycle.timeout(() => {
                        pressTimer = 0;
                        if (touchId === null || this.disposed) return;
                        active = true;
                        this.isResizingAllDay = true;
                        this.startResizeY = lastY;
                        this.startResizeHeight = resolveStartHeight();
                        harness.classList.add('resizing');
                        resizer.classList.add('resizing');
                        divider?.classList.add('resizing');
                        this.triggerMobileTouchHaptic();
                    }, 220);
                }, { passive: true });
            };

            bindTouchResize(resizer);
            if (divider && divider.dataset.alldayTouchBound !== 'true') {
                divider.dataset.alldayTouchBound = 'true';
                bindTouchResize(divider);
            }
        }
    }

    private async initUI() {
        if (this.disposed) return;
        // 初始化分类管理器
        await this.categoryManager.initialize();
        if (this.disposed) return;
        await this.projectManager.initialize();
        if (this.disposed) return;
        await this.statusManager.initialize();
        if (this.disposed) return;
        await this.calendarConfigManager.initialize();
        if (this.disposed) return;

        if (this.initialProjectFilter) {
            this.currentProjectFilter = new Set([this.initialProjectFilter]);
            this.currentCategoryFilter = new Set(['all']);
        }

        // 从配置中读取colorBy和viewMode设置
        this.colorBy = this.calendarConfigManager.getColorBy();
        const settings = await this.plugin.loadSettings();
        if (this.disposed) return;
        this.reminderSkipSettings = settings || {};
        this.showCategoryAndProject = settings.calendarShowCategoryAndProject !== false;
        this.showTasks = this.calendarConfigManager.getShowTasks();
        this.showHabits = this.calendarConfigManager.getShowHabits();
        if (this.openedFromHabitPanel) {
            this.showTasks = false;
            this.showHabits = true;
        }
        this.showLunar = this.calendarConfigManager.getShowLunar();
        this.showHoliday = settings.calendarShowHoliday !== false;
        this.showPomodoro = this.calendarConfigManager.getShowPomodoro(); // Use config manager for pomodoro state
        this.showPomodoroDuration = this.calendarConfigManager.getShowPomodoroDuration();
        this.showPomodoroBreakTime = this.calendarConfigManager.getShowPomodoroBreakTime(); // 加载番茄钟休息时间显示设置
        this.pomodoroUseTaskColor = this.calendarConfigManager.getPomodoroUseTaskColor(); // 加载番茄钟工作时间上色设置
        this.showCrossDayTasks = this.calendarConfigManager.getShowCrossDayTasks();
        this.crossDayThreshold = this.calendarConfigManager.getCrossDayThreshold();
        this.showSubtasks = this.calendarConfigManager.getShowSubtasks();
        this.showRepeatTasks = this.calendarConfigManager.getShowRepeatTasks();
        this.repeatInstanceLimit = this.calendarConfigManager.getRepeatInstanceLimit();
        this.eventMaxStack = this.calendarConfigManager.getEventMaxStack();
        this.showHiddenTasks = this.calendarConfigManager.getShowHiddenTasks();
        this.showEventCheckbox = this.calendarConfigManager.getShowEventCheckbox();
        this.showReminderTime = this.calendarConfigManager.getShowReminderTime();
        this.alwaysShowHabitReminderTime = this.calendarConfigManager.getAlwaysShowHabitReminderTime();
        this.showHabitCheckInTime = this.calendarConfigManager.getShowHabitCheckInTime();
        this.showCompletedTaskTime = this.calendarConfigManager.getShowCompletedTaskTime();
        this.showCompletedTaskTimeTimed = this.calendarConfigManager.getShowCompletedTaskTimeTimed();
        this.showCompletedTaskTimeAllDay = this.calendarConfigManager.getShowCompletedTaskTimeAllDay();
        this.showCompletedTaskTimeNoDate = this.calendarConfigManager.getShowCompletedTaskTimeNoDate();
        this.completedTaskTimeUseTaskColor = this.calendarConfigManager.getCompletedTaskTimeUseTaskColor();
        this.calendarOpacityLight = this.calendarConfigManager.getCalendarOpacityLight();
        this.calendarOpacityDark = this.calendarConfigManager.getCalendarOpacityDark();
        this.currentCompletionFilter = this.calendarConfigManager.getCompletionFilter();
        this.holidays = await loadHolidays(this.plugin);
        if (this.disposed) return;

        // 获取周开始日设置
        const weekStartDay = await this.getWeekStartDay();
        if (this.disposed) return;

        // 获取日历视图滚动位置（dayStartTime）
        const dayStartTime = await this.getDayStartTime();
        if (this.disposed) return;

        // 获取逻辑一天起始时间（todayStartTime）与折叠时间区设置
        const todayStartTime = await this.getTodayStartTime();
        if (this.disposed) return;
        this.isCollapseTimeRangeTemp = settings.calendarCollapseTimeRange === true;
        this.isTopCollapseTemp = settings.calendarCollapseTimeRange === true;
        this.isBottomCollapseTemp = settings.calendarCollapseTimeRange === true;
        const collapseStart = settings.calendarCollapseStartTime || '00:00';
        const collapseEnd = settings.calendarCollapseEndTime || '08:00';
        const hiddenTimeRanges = this.computeHiddenTimeRanges(
            todayStartTime,
            this.isCollapseTimeRangeTemp,
            this.isTopCollapseTemp,
            this.isBottomCollapseTemp,
            collapseStart,
            collapseEnd
        );
        // slotMinTime/slotMaxTime 恒为逻辑一天的范围，折叠由原生 hiddenTimeRanges 实现
        const slotMinTimeVal = todayStartTime;
        const slotMaxTimeVal = this.calculateSlotMaxTime(todayStartTime);

        this.container.classList.add('TN-reminder-calendar-view');
        this.container.classList.toggle('TN-reminder-calendar-view--dock', this.isDockMode);
        this.container.classList.toggle('TN-reminder-calendar-view--tab', !this.isDockMode);

        // 注入自定义样式，强制修正 FullCalendar 的顶部布局
        const style = document.createElement('style');
        style.textContent = `
            .TN-reminder-calendar-view .fc-daygrid-day-top {
                flex-direction: row !important;
                justify-content: space-between !important;
                padding-right: 4px !important;
            }
            .TN-reminder-calendar-view .fc-daygrid-day-number {
                width: auto !important;
                text-decoration: none !important;
                padding: 4px !important;
                z-index: 2;
            }
        `;
        this.container.appendChild(style);

        // 创建工具栏
        const isMobileClient = getFrontend().endsWith('mobile') || this.plugin?.isInMobileApp === true;
        const toolbar = document.createElement('div');
        toolbar.className = 'reminder-calendar-toolbar';
        toolbar.classList.toggle('reminder-calendar-toolbar--mobile', isMobileClient && !this.isDockMode);
        this.container.appendChild(toolbar);

        // Dock 模式：声明“在标签页打开”按钮
        let openTabBtn: HTMLButtonElement | null = null;
        if (this.isDockMode) {
            toolbar.classList.add('reminder-calendar-toolbar--dock');

            // 在标签页打开按钮（始终显示）
            openTabBtn = document.createElement('button');
            openTabBtn.className = 'b3-button b3-button--outline';
            openTabBtn.style.padding = '4px 8px';
            openTabBtn.innerHTML = '<svg class="b3-button__icon" style="margin-right: 0;"><use xlink:href="#iconOpen"></use></svg>';
            openTabBtn.classList.add('ariaLabel'); openTabBtn.setAttribute('aria-label', i18n("openCalendarInTab") || "在标签页中打开");
            openTabBtn.addEventListener('click', () => {
                this.plugin.openCalendarTab();
            });
        }

        // 工具栏内容的实际父容器
        const toolbarViewParent = toolbar;
        const toolbarFilterParent = toolbar;



        // 视图切换按钮
        let viewGroup: HTMLDivElement | null = null;
        if (!this.isDockMode) {
            viewGroup = document.createElement('div');
            viewGroup.className = 'TN-reminder-calendar-view-group';
            toolbarViewParent.appendChild(viewGroup);
        }
        this.yearBtn = document.createElement('button');
        this.yearBtn.className = 'b3-button b3-button--outline';
        this.yearBtn.textContent = i18n("year");
        this.yearBtn.addEventListener('click', async () => {
            await this.changeViewPeriod('year');
        });
        if (!isMobileClient && viewGroup) {
            viewGroup.appendChild(this.yearBtn);
        }
        this.monthBtn = document.createElement('button');
        this.monthBtn.className = 'b3-button b3-button--outline';
        this.monthBtn.textContent = i18n("month");
        this.monthBtn.addEventListener('click', async () => {
            await this.changeViewPeriod('month');
        });
        if (!isMobileClient && viewGroup) {
            viewGroup.appendChild(this.monthBtn);
        }

        this.weekBtn = document.createElement('button');
        this.weekBtn.className = 'b3-button b3-button--outline';
        this.weekBtn.textContent = i18n("week");
        this.weekBtn.addEventListener('click', async () => {
            await this.changeViewPeriod('week');
        });
        if (!isMobileClient && viewGroup) {
            viewGroup.appendChild(this.weekBtn);
        }

        // 多天视图按钮（默认最近3天，今日为第二天）
        this.multiDaysBtn = document.createElement('button');
        this.multiDaysBtn.className = 'b3-button b3-button--outline';
        this.multiDaysBtn.textContent = i18n("multiDays") || "多天";
        this.multiDaysBtn.addEventListener('click', async () => {
            await this.changeViewPeriod('multiDays');
        });
        if (!isMobileClient && viewGroup) {
            viewGroup.appendChild(this.multiDaysBtn);
        }

        this.dayBtn = document.createElement('button');
        this.dayBtn.className = 'b3-button b3-button--outline';
        this.dayBtn.textContent = i18n("day");
        this.dayBtn.addEventListener('click', async () => {
            await this.changeViewPeriod('day');
        });
        if (!isMobileClient && viewGroup) {
            viewGroup.appendChild(this.dayBtn);
        }

        if (isMobileClient && viewGroup) {
            const periodContainer = document.createElement('div');
            periodContainer.className = 'filter-dropdown-container mobile-calendar-toolbar-period';
            const periodButton = document.createElement('button');
            periodButton.type = 'button';
            periodButton.className = 'b3-button b3-button--outline';
            periodButton.setAttribute('aria-label', i18n("currentView"));
            periodButton.setAttribute('aria-haspopup', 'menu');
            periodButton.innerHTML = '<span class="filter-button-text" style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1;"></span><span style="margin-left: 4px; flex-shrink: 0;">▼</span>';
            const periods: Array<{ value: CalendarViewPeriod, label: string }> = [
                { value: 'year', label: i18n("year") },
                { value: 'month', label: i18n("month") },
                { value: 'week', label: i18n("week") },
                { value: 'day', label: i18n("day") },
                { value: 'multiDays', label: i18n("multiDays") }
            ];
            periodButton.addEventListener('click', (event) => {
                event.stopPropagation();
                this.container.querySelectorAll<HTMLElement>('.filter-dropdown-menu').forEach(menu => menu.style.display = 'none');
                if (this.displaySettingsDropdown) this.displaySettingsDropdown.style.display = 'none';
                if (this.filterDropdowns) Object.values(this.filterDropdowns).forEach(menu => menu.style.display = 'none');
                const menu = new Menu('calendar-period-menu');
                periods.forEach(period => menu.addItem({
                    label: period.label,
                    icon: periodButton.dataset.period === period.value ? 'iconSelect' : undefined,
                    click: () => this.changeViewPeriod(period.value)
                }));
                const rect = periodButton.getBoundingClientRect();
                menu.open({ x: rect.left, y: rect.bottom + 4 });
            });
            this.viewPeriodButton = periodButton;
            periodContainer.appendChild(periodButton);
            viewGroup.appendChild(periodContainer);
        }

        // 添加视图类型下拉框（按钮样式）
        const viewTypeContainer = document.createElement('div');
        viewTypeContainer.className = 'filter-dropdown-container';
        viewTypeContainer.style.position = 'relative';
        viewTypeContainer.style.display = 'inline-block';
        viewTypeContainer.style.marginLeft = '8px';

        const currentViewType = this._getViewType();
        const viewTypeOptions = [
            { value: 'timeline', text: i18n("viewTypeTimeline") },
            { value: 'kanban', text: i18n("viewTypeKanban") },
            { value: 'list', text: i18n("viewTypeList") }
        ];

        const currentViewTypeText = viewTypeOptions.find(opt => opt.value === currentViewType)?.text || i18n("viewTypeTimeline");

        this.viewTypeButton = document.createElement('button');
        this.viewTypeButton.className = 'b3-button b3-button--outline';
        this.viewTypeButton.style.width = '80px';
        this.viewTypeButton.style.display = 'flex';
        this.viewTypeButton.style.justifyContent = 'space-between';
        this.viewTypeButton.style.alignItems = 'center';
        this.viewTypeButton.style.textAlign = 'left';
        this.viewTypeButton.setAttribute('aria-haspopup', 'menu');
        this.viewTypeButton.innerHTML = `<span class="filter-button-text" style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1;">${currentViewTypeText}</span> <span style="margin-left: 4px; flex-shrink: 0;">▼</span>`;
        viewTypeContainer.appendChild(this.viewTypeButton);

        const changeViewType = async (option: typeof viewTypeOptions[number]) => {
            const selectedViewType = option.value as 'timeline' | 'kanban' | 'list';
            const currentViewMode = this._getViewMode();

            // Determine the new view mode based on current view mode and new view type
            let newViewMode: string;

            // Extract the time period from current view mode (year, month, week, day)
            if (currentViewMode === 'multiMonthYear') {
                // 对于年视图，按选中的 viewType 决定是保留 timeline/kanban 还是切换为 listYear
                if (selectedViewType === 'list') {
                    newViewMode = 'listYear';
                } else {
                    newViewMode = 'multiMonthYear';
                }
            } else if (currentViewMode === 'dayGridMonth') {
                // 对于月视图，按选中的 viewType 决定是保留 dayGridMonth 还是切换为 listMonth
                if (selectedViewType === 'list') {
                    newViewMode = 'listMonth';
                } else {
                    newViewMode = 'dayGridMonth';
                }
            } else if (currentViewMode.includes('Week')) {
                // Week view
                if (selectedViewType === 'timeline') {
                    newViewMode = 'timeGridWeek';
                } else if (selectedViewType === 'kanban') {
                    newViewMode = 'dayGridWeek';
                } else { // list
                    newViewMode = 'listWeek';
                }
            } else if (currentViewMode.includes('MultiDays')) {
                // Multi-days view
                if (selectedViewType === 'timeline') {
                    newViewMode = 'timeGridMultiDays';
                } else if (selectedViewType === 'kanban') {
                    newViewMode = 'dayGridMultiDays';
                } else { // list
                    newViewMode = 'listMultiDays';
                }
            } else if (currentViewMode.includes('Day')) {
                // Day view
                if (selectedViewType === 'timeline') {
                    newViewMode = 'timeGridDay';
                } else if (selectedViewType === 'kanban') {
                    newViewMode = 'dayGridDay';
                } else { // list
                    newViewMode = 'listDay';
                }
            } else if (currentViewMode.includes('Month')) {
                // List month view
                if (selectedViewType === 'list') {
                    newViewMode = 'listMonth';
                } else {
                    newViewMode = 'dayGridMonth';
                }
            } else if (currentViewMode.includes('Year')) {
                // List year view
                if (selectedViewType === 'list') {
                    newViewMode = 'listYear';
                } else {
                    newViewMode = 'multiMonthYear';
                }
            } else {
                // Default to week view
                if (selectedViewType === 'timeline') {
                    newViewMode = 'timeGridWeek';
                } else if (selectedViewType === 'kanban') {
                    newViewMode = 'dayGridWeek';
                } else { // list
                    newViewMode = 'listWeek';
                }
            }

            await this._setViewType(selectedViewType);
            await this._setViewMode(newViewMode as any);
            this.calendar.changeView(newViewMode);
            this.updateViewButtonStates();
            this.updatePomodoroButtonVisibility();

            const textSpan = this.viewTypeButton.querySelector('.filter-button-text');
            if (textSpan) {
                textSpan.textContent = option.text;
            }
        };

        if (this.isDockMode) {
            // 在 Dock 模式下，我们将 viewTypeContainer 放入过滤器组（filterGroup）中，以实现单行自适应排版
        } else if (viewGroup) {
            viewGroup.appendChild(viewTypeContainer);
        }



        // 初始化按钮状态
        this.updatePomodoroButtonState();

        // 添加统一过滤器
        const filterGroup = document.createElement('div');
        filterGroup.className = 'reminder-calendar-filter-group';
        filterGroup.style.display = 'flex';
        filterGroup.style.alignItems = 'center';
        filterGroup.style.flexWrap = 'wrap';
        filterGroup.style.gap = '8px';
        toolbarFilterParent.appendChild(filterGroup);
        const actionGroup = isMobileClient && viewGroup && !this.openedFromHabitPanel ? viewGroup : filterGroup;
        if (this.openedFromHabitPanel) {
            filterGroup.style.display = 'none';
        }

        // 常驻筛选入口，项目和分类下拉框仅在存在实际筛选时显示。
        const filterButton = document.createElement('button');
        filterButton.type = 'button';
        filterButton.className = 'b3-button b3-button--outline ariaLabel';
        filterButton.style.padding = '6px';
        filterButton.setAttribute('aria-label', i18n("filter"));
        filterButton.setAttribute('aria-haspopup', 'menu');
        filterButton.innerHTML = '<svg class="b3-button__icon" style="margin-right: 0;"><use xlink:href="#iconFilter"></use></svg>';
        if (!this.isDockMode) {
            actionGroup.appendChild(filterButton);
        }

        // 如果是 Dock 模式，把视图类型下拉框（时间轴/看板/列表）合并到过滤器组中，紧跟筛选图标
        if (this.isDockMode) {
            filterGroup.appendChild(viewTypeContainer);
        }

        // 创建项目筛选容器（带下拉菜单）
        const projectFilterContainer = document.createElement('div');
        projectFilterContainer.className = 'filter-dropdown-container';
        projectFilterContainer.style.position = 'relative';
        projectFilterContainer.style.display = 'inline-block';

        const projectFilterButton = document.createElement('button');
        projectFilterButton.className = 'b3-button b3-button--outline';
        projectFilterButton.style.width = '100px';
        projectFilterButton.style.display = 'flex';
        projectFilterButton.style.justifyContent = 'space-between';
        projectFilterButton.style.alignItems = 'center';
        projectFilterButton.style.textAlign = 'left';
        projectFilterButton.innerHTML = `<span class="filter-button-text" style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1;">${i18n("allProjects") || "全部项目"}</span> <span style="margin-left: 4px; flex-shrink: 0;">▼</span>`;
        projectFilterContainer.appendChild(projectFilterButton);

        const projectDropdown = document.createElement('div');
        projectDropdown.className = 'filter-dropdown-menu';
        projectDropdown.style.display = 'none';
        // 使用 fixed 定位避免被父容器 overflow:hidden 裁剪，同时便于移动端视口适配
        projectDropdown.style.position = 'fixed';
        projectDropdown.style.boxSizing = 'border-box';
        projectDropdown.style.width = this.isDockMode ? '220px' : '260px';
        projectDropdown.style.maxWidth = 'calc(100vw - 16px)';
        projectDropdown.style.maxHeight = '70vh';
        projectDropdown.style.overflowY = 'auto';
        projectDropdown.style.zIndex = '1000';
        projectDropdown.style.backgroundColor = 'var(--b3-theme-background)';
        projectDropdown.style.border = '1px solid var(--b3-border-color)';
        projectDropdown.style.borderRadius = '4px';
        projectDropdown.style.boxShadow = '0 2px 8px rgba(0,0,0,0.15)';
        projectDropdown.style.padding = '0';

        if (!this.isDockMode) {
            filterGroup.appendChild(projectFilterContainer);
        }

        // 创建分类筛选容器（带下拉菜单）
        const categoryFilterContainer = document.createElement('div');
        categoryFilterContainer.className = 'filter-dropdown-container calendar-category-filter';
        categoryFilterContainer.style.position = 'relative';
        categoryFilterContainer.style.display = 'inline-block';

        const categoryFilterButton = document.createElement('button');
        categoryFilterButton.className = 'b3-button b3-button--outline';
        categoryFilterButton.style.width = '100px';
        categoryFilterButton.style.display = 'flex';
        categoryFilterButton.style.justifyContent = 'space-between';
        categoryFilterButton.style.alignItems = 'center';
        categoryFilterButton.style.textAlign = 'left';
        categoryFilterButton.innerHTML = `<span class="filter-button-text" style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1;">${i18n("allCategories") || "全部分类"}</span> <span style="margin-left: 4px; flex-shrink: 0;">▼</span>`;
        categoryFilterContainer.appendChild(categoryFilterButton);

        const categoryDropdown = document.createElement('div');
        categoryDropdown.className = 'filter-dropdown-menu';
        categoryDropdown.style.display = 'none';
        // 使用 fixed 定位避免被父容器 overflow:hidden 裁剪，同时便于移动端视口适配
        categoryDropdown.style.position = 'fixed';
        categoryDropdown.style.boxSizing = 'border-box';
        categoryDropdown.style.width = '220px';
        categoryDropdown.style.minWidth = '0';
        categoryDropdown.style.maxWidth = 'calc(100vw - 16px)';
        categoryDropdown.style.maxHeight = 'min(400px, 70vh)';
        categoryDropdown.style.overflowY = 'auto';
        categoryDropdown.style.zIndex = '1000';
        categoryDropdown.style.backgroundColor = 'var(--b3-theme-background)';
        categoryDropdown.style.border = '1px solid var(--b3-border-color)';
        categoryDropdown.style.borderRadius = '4px';
        categoryDropdown.style.boxShadow = '0 2px 8px rgba(0,0,0,0.15)';
        categoryDropdown.style.padding = '8px';

        if (!this.isDockMode) {
            filterGroup.appendChild(categoryFilterContainer);
        }

        // 菜单独立挂载，未启用筛选时也能从筛选按钮打开，不受隐藏容器裁剪。
        document.body.append(projectDropdown, categoryDropdown);
        this.filterDropdowns = { project: projectDropdown, category: categoryDropdown };
        this.syncFilterControls = () => {
            const projectActive = !this.currentProjectFilter.has('all');
            const categoryActive = !this.currentCategoryFilter.has('all');
            projectFilterContainer.style.display = projectActive ? 'inline-block' : 'none';
            categoryFilterContainer.style.display = categoryActive ? 'inline-block' : 'none';
            if (!projectActive) projectDropdown.style.display = 'none';
            if (!categoryActive) categoryDropdown.style.display = 'none';
            filterButton.classList.toggle('b3-button--primary', projectActive || categoryActive);
            filterButton.classList.toggle('b3-button--outline', !projectActive && !categoryActive);
            if (isMobileClient && !this.isDockMode && !this.openedFromHabitPanel) {
                filterGroup.style.display = projectActive || categoryActive ? 'flex' : 'none';
            }
        };
        this.syncFilterControls();
        this.lifecycle.addCleanup(() => {
            projectDropdown.remove();
            categoryDropdown.remove();
            this.filterDropdowns = null;
            this.syncFilterControls = null;
        });
        filterButton.addEventListener('click', (event) => {
            event.stopPropagation();
            projectDropdown.style.display = 'none';
            categoryDropdown.style.display = 'none';
            if (this.displaySettingsDropdown) this.displaySettingsDropdown.style.display = 'none';
            const menu = new Menu('calendar-filter-menu');
            menu.addItem({
                icon: 'iconTNProject',
                label: i18n("calendarFilterProjects"),
                click: () => {
                    this.lifecycle.frame(() => this.positionDropdown(projectDropdown, filterButton, 260));
                }
            });
            menu.addItem({
                icon: 'iconTags',
                label: i18n("calendarFilterCategories"),
                click: () => {
                    this.lifecycle.frame(() => this.positionDropdown(categoryDropdown, filterButton, 220));
                }
            });
            const rect = filterButton.getBoundingClientRect();
            menu.open({ x: rect.left, y: rect.bottom + 4 });
        });


        // 渲染项目和分类筛选器
        await this.renderProjectFilterCheckboxes(projectDropdown, projectFilterButton);
        if (this.disposed) return;
        await this.renderCategoryFilterCheckboxes(categoryDropdown, categoryFilterButton);
        if (this.disposed) return;

        if (this.initialProjectFilter) {
            this.updateProjectFilterButtonText(projectFilterButton);
        }


        // 添加显示设置按钮
        const displaySettingsContainer = document.createElement('div');
        displaySettingsContainer.className = 'filter-dropdown-container';
        displaySettingsContainer.classList.toggle('mobile-calendar-toolbar-action', actionGroup === viewGroup);
        displaySettingsContainer.style.position = 'relative';
        displaySettingsContainer.style.display = 'inline-block';

        const displaySettingsButton = document.createElement('button');
        displaySettingsButton.className = 'b3-button b3-button--outline';
        displaySettingsButton.style.padding = '6px';
        displaySettingsButton.innerHTML = '<svg class="b3-button__icon" style="margin-right: 0;"><use xlink:href="#iconEye"></use></svg>';
        displaySettingsButton.classList.add('ariaLabel'); displaySettingsButton.setAttribute('aria-label', i18n("displaySettings") || "显示设置");
        displaySettingsContainer.appendChild(displaySettingsButton);

        const displaySettingsDropdown = document.createElement('div');
        displaySettingsDropdown.className = 'filter-dropdown-menu';
        displaySettingsDropdown.style.display = 'none';
        displaySettingsDropdown.style.position = 'fixed';
        displaySettingsDropdown.style.zIndex = '1000';
        displaySettingsDropdown.style.backgroundColor = 'var(--b3-theme-background)';
        displaySettingsDropdown.style.border = '1px solid var(--b3-border-color)';
        displaySettingsDropdown.style.borderRadius = '4px';
        displaySettingsDropdown.style.boxShadow = '0 2px 8px rgba(0,0,0,0.15)';
        displaySettingsDropdown.style.boxSizing = 'border-box';
        displaySettingsDropdown.style.minWidth = '0';
        displaySettingsDropdown.style.overflowX = 'hidden';
        displaySettingsDropdown.style.overscrollBehavior = 'contain';
        displaySettingsDropdown.style.whiteSpace = 'normal';
        displaySettingsDropdown.style.overflowWrap = 'anywhere';
        displaySettingsDropdown.style.padding = '8px';

        const createSwitchItem = (label: string, value: boolean, onChange: (checked: boolean) => void) => {
            const item = document.createElement('div');
            item.className = 'fn__flex fn__flex-center';
            item.style.padding = '6px 12px';
            item.style.gap = '8px';
            item.innerHTML = `
                <div class="fn__flex-1">${label}</div>
                <input class="b3-switch" type="checkbox" ${value ? 'checked' : ''}>
            `;
            const checkbox = item.querySelector('input') as HTMLInputElement;
            checkbox.style.flexShrink = '0';
            checkbox.addEventListener('change', () => onChange(checkbox.checked));
            return item;
        };

        const createCollapsibleGroup = (label: string) => {
            const subItems = document.createElement('div');
            subItems.style.paddingLeft = '20px';
            let enabled = true;
            let expanded = false;

            const toggle = document.createElement('button');
            toggle.type = 'button';
            toggle.className = 'b3-button b3-button--text fn__flex-1';
            toggle.style.padding = '0';
            toggle.style.justifyContent = 'flex-start';
            toggle.style.position = 'relative';
            toggle.style.overflow = 'visible';
            toggle.style.color = 'inherit';
            toggle.style.textAlign = 'left';
            toggle.style.whiteSpace = 'normal';
            // 箭头占用行内左侧留白，让父级文字与普通设置项对齐。
            toggle.innerHTML = '<svg class="b3-button__icon" style="position: absolute; left: -16px; top: 50%; width: 12px; height: 12px; margin: 0;" aria-hidden="true"><use xlink:href="#iconRight"></use></svg>';
            const labelText = document.createElement('span');
            labelText.textContent = label;
            toggle.appendChild(labelText);

            const updateExpansion = () => {
                const visible = enabled && expanded;
                subItems.style.display = visible ? 'block' : 'none';
                toggle.setAttribute('aria-expanded', String(visible));
                toggle.disabled = !enabled;
                (toggle.querySelector('svg') as SVGElement).style.transform = visible ? 'translateY(-50%) rotate(90deg)' : 'translateY(-50%)';
            };
            toggle.addEventListener('click', () => {
                expanded = !expanded;
                updateExpansion();
            });

            const item = document.createElement('div');
            item.className = 'fn__flex fn__flex-center';
            item.style.padding = '6px 12px';
            item.style.gap = '8px';
            item.appendChild(toggle);
            updateExpansion();
            return {
                item,
                subItems,
                setEnabled: (value: boolean) => {
                    enabled = value;
                    if (!enabled) expanded = false;
                    updateExpansion();
                }
            };
        };

        const createCollapsibleSwitchItem = (label: string, value: boolean, onChange: (checked: boolean) => void) => {
            const group = createCollapsibleGroup(label);
            const item = createSwitchItem(label, value, (checked) => {
                group.setEnabled(checked);
                onChange(checked);
            });
            item.firstElementChild?.replaceWith(group.item.firstElementChild!);
            group.setEnabled(value);
            return { item, subItems: group.subItems };
        };

        const createDisplayLimitItem = (label: string, unit: string, value: number, onChange: (limit: number) => void) => {
            const item = document.createElement('div');
            item.className = 'fn__flex fn__flex-center';
            item.style.padding = '6px 12px';
            item.style.gap = '8px';

            const mode = document.createElement('select');
            mode.className = 'b3-select';
            mode.setAttribute('aria-label', label);
            mode.add(new Option(i18n("displayLimitNone"), 'none'));
            mode.add(new Option(i18n("displayLimitEnabled"), 'limited'));
            mode.value = value >= 0 ? 'limited' : 'none';
            item.appendChild(mode);

            const limitFields = document.createElement('div');
            limitFields.className = 'fn__flex fn__flex-center fn__flex-1';
            limitFields.style.minWidth = '0';
            limitFields.style.gap = '8px';
            const input = document.createElement('input');
            input.className = 'b3-text-field';
            input.type = 'number';
            input.min = '0';
            input.style.width = '60px';
            input.style.flexShrink = '0';
            input.setAttribute('aria-label', `${label} - ${unit}`);
            // 保留已有的 0 值含义；切换为不限制时仅写入原有的 -1 标记。
            let lastLimit = Number.isFinite(value) && value >= 0 ? Math.floor(value) : 3;
            input.value = String(lastLimit);
            const unitText = document.createElement('span');
            unitText.textContent = unit;
            limitFields.append(input, unitText);
            item.appendChild(limitFields);

            const updateVisibility = () => {
                limitFields.style.display = mode.value === 'limited' ? 'flex' : 'none';
            };
            mode.addEventListener('change', () => {
                updateVisibility();
                onChange(mode.value === 'limited' ? lastLimit : -1);
            });
            input.addEventListener('change', () => {
                const parsed = Number(input.value);
                if (input.value.trim() && Number.isFinite(parsed)) {
                    lastLimit = Math.max(0, Math.floor(parsed));
                }
                input.value = String(lastLimit);
                onChange(mode.value === 'limited' ? lastLimit : -1);
            });
            updateVisibility();
            return item;
        };

        // 任务显示开关
        const taskDisplayGroup = createCollapsibleSwitchItem(i18n("showTasks") || "显示任务", this.showTasks, async (checked) => {
            this.showTasks = checked;
            await this.calendarConfigManager.setShowTasks(checked);
            await this.refreshEvents();
        });
        displaySettingsDropdown.append(taskDisplayGroup.item, taskDisplayGroup.subItems);

        // 隐藏任务设置（强制显示标记为不在日历显示的任务）
        displaySettingsDropdown.appendChild(createSwitchItem(i18n("showHiddenTasks") || "显示日历隐藏任务", this.showHiddenTasks, async (checked) => {
            this.showHiddenTasks = checked;
            await this.calendarConfigManager.setShowHiddenTasks(checked);
            await this.refreshEvents();
        }));

        // 任务状态设置
        const statusLabel = document.createElement('div');
        statusLabel.style.padding = '4px 12px';
        statusLabel.style.fontSize = '0.9em';
        statusLabel.style.color = 'var(--b3-theme-on-surface-light)';
        statusLabel.innerText = i18n("taskStatusFilter");

        const statusGroup = document.createElement('div');
        statusGroup.className = 'fn__flex fn__flex-center';
        statusGroup.style.padding = '6px 12px';
        statusGroup.style.gap = '4px';

        const createStatusBtn = (label: string, value: 'all' | 'completed' | 'incomplete') => {
            const btn = document.createElement('button');
            btn.className = `b3-button b3-button--small ${this.currentCompletionFilter === value ? '' : 'b3-button--outline'}`;
            btn.style.flex = '1';
            btn.innerText = label;
            btn.addEventListener('click', async () => {
                this.currentCompletionFilter = value;
                await this.calendarConfigManager.setCompletionFilter(value);
                // 更新下拉菜单中的按钮状态
                Array.from(statusGroup.querySelectorAll('button')).forEach(b => b.classList.add('b3-button--outline'));
                btn.classList.remove('b3-button--outline');
                await this.refreshEvents();
            });
            return btn;
        };

        if (this.openedFromHabitPanel) {
            statusGroup.appendChild(createStatusBtn(i18n("all") || "全部", 'all'));
            statusGroup.appendChild(createStatusBtn(i18n("completed") || "已完成", 'completed'));
            statusGroup.appendChild(createStatusBtn(i18n("uncompleted") || "未完成", 'incomplete'));
        } else {
            const statusSelect = document.createElement('select');
            this.completionFilterSelect = statusSelect;
            statusSelect.className = 'b3-select';
            statusSelect.setAttribute('aria-label', i18n("taskStatusFilter"));
            statusSelect.add(new Option(i18n("all"), 'all'));
            statusSelect.add(new Option(i18n("completed"), 'completed'));
            statusSelect.add(new Option(i18n("uncompleted"), 'incomplete'));
            statusSelect.value = this.currentCompletionFilter;
            statusSelect.addEventListener('change', async () => {
                const value = statusSelect.value as 'all' | 'completed' | 'incomplete';
                this.currentCompletionFilter = value;
                await this.calendarConfigManager.setCompletionFilter(value);
                await this.refreshEvents();
            });
            statusGroup.appendChild(statusSelect);
            taskDisplayGroup.subItems.appendChild(statusGroup);
        }

        // 任务提醒时间显示开关
        displaySettingsDropdown.appendChild(createSwitchItem(i18n("showReminderTime") || "显示任务提醒时间", this.showReminderTime, async (checked) => {
            this.showReminderTime = checked;
            await this.calendarConfigManager.setShowReminderTime(checked);
            await this.refreshEvents();
        }));

        // 跨天任务设置
        const crossDayDisplayGroup = createCollapsibleSwitchItem(i18n("showCrossDayTasks") || "显示跨天任务", this.showCrossDayTasks, async (checked) => {
            this.showCrossDayTasks = checked;
            await this.calendarConfigManager.setShowCrossDayTasks(checked);
            await this.refreshEvents();
        });
        displaySettingsDropdown.append(crossDayDisplayGroup.item, crossDayDisplayGroup.subItems);

        const thresholdItem = createDisplayLimitItem(i18n("showCrossDayTasks"), i18n("crossDayThreshold"), this.crossDayThreshold, async (limit) => {
            this.crossDayThreshold = limit;
            await this.calendarConfigManager.setCrossDayThreshold(limit);
            await this.refreshEvents();
        });
        crossDayDisplayGroup.subItems.appendChild(thresholdItem);

        // 子任务设置
        displaySettingsDropdown.appendChild(createSwitchItem(i18n("showSubtasks") || "显示子任务", this.showSubtasks, async (checked) => {
            this.showSubtasks = checked;
            await this.calendarConfigManager.setShowSubtasks(checked);
            await this.refreshEvents();
        }));

        // 重复任务设置
        const repeatDisplayGroup = createCollapsibleSwitchItem(i18n("showRepeatTasks") || "显示重复任务", this.showRepeatTasks, async (checked) => {
            this.showRepeatTasks = checked;
            await this.calendarConfigManager.setShowRepeatTasks(checked);
            await this.refreshEvents();
        });
        displaySettingsDropdown.append(repeatDisplayGroup.item, repeatDisplayGroup.subItems);

        const repeatLimitItem = createDisplayLimitItem(i18n("showRepeatTasks"), i18n("instances"), this.repeatInstanceLimit, async (limit) => {
            this.repeatInstanceLimit = limit;
            await this.calendarConfigManager.setRepeatInstanceLimit(limit);
            await this.refreshEvents();
        });
        repeatDisplayGroup.subItems.appendChild(repeatLimitItem);

        // 同一时段最多显示任务数
        const eventMaxStackItem = document.createElement('div');
        eventMaxStackItem.className = 'fn__flex fn__flex-center';
        eventMaxStackItem.style.padding = '6px 12px';
        eventMaxStackItem.style.gap = '8px';
        eventMaxStackItem.innerHTML = `
            <div class="fn__flex-1">${i18n("eventMaxStack") || "同一时段最多显示"}</div>
            <input class="b3-text-field" type="number" value="${this.eventMaxStack}" min="1" style="width: 50px; text-align: center;">
            <div>${i18n("tasksUnit") || "个任务"}</div>
        `;
        const eventMaxStackInput = eventMaxStackItem.querySelector('input') as HTMLInputElement;
        eventMaxStackInput.addEventListener('change', async () => {
            let val = parseInt(eventMaxStackInput.value);
            if (isNaN(val) || val < 1) val = 1;
            this.eventMaxStack = val;
            eventMaxStackInput.value = val.toString();
            await this.calendarConfigManager.setEventMaxStack(this.eventMaxStack);
            this.calendar.setOption('eventMaxStack', this.eventMaxStack);
            await this.refreshEvents();
        });
        displaySettingsDropdown.appendChild(eventMaxStackItem);

        // 完成任务时间设置 - 总开关
        const completedTaskTimeGroup = createCollapsibleSwitchItem(i18n("showCompletedTaskTime") || "显示任务完成时间", this.showCompletedTaskTime, async (checked) => {
            this.showCompletedTaskTime = checked;
            await this.calendarConfigManager.setShowCompletedTaskTime(checked);
            await this.refreshEvents();
        });
        const completedTaskTimeSubItems = completedTaskTimeGroup.subItems;
        displaySettingsDropdown.appendChild(completedTaskTimeGroup.item);

        // 子选项：显示非全天任务完成时间
        completedTaskTimeSubItems.appendChild(createSwitchItem(i18n("showCompletedTaskTimeTimed") || "显示非全天任务", this.showCompletedTaskTimeTimed, async (checked) => {
            this.showCompletedTaskTimeTimed = checked;
            await this.calendarConfigManager.setShowCompletedTaskTimeTimed(checked);
            await this.refreshEvents();
        }));

        // 子选项：显示全天任务完成时间
        completedTaskTimeSubItems.appendChild(createSwitchItem(i18n("showCompletedTaskTimeAllDay") || "显示全天任务", this.showCompletedTaskTimeAllDay, async (checked) => {
            this.showCompletedTaskTimeAllDay = checked;
            await this.calendarConfigManager.setShowCompletedTaskTimeAllDay(checked);
            await this.refreshEvents();
        }));

        // 子选项：显示无日期任务完成时间
        completedTaskTimeSubItems.appendChild(createSwitchItem(i18n("showCompletedTaskTimeNoDate") || "显示无日期任务", this.showCompletedTaskTimeNoDate, async (checked) => {
            this.showCompletedTaskTimeNoDate = checked;
            await this.calendarConfigManager.setShowCompletedTaskTimeNoDate(checked);
            await this.refreshEvents();
        }));

        // 子选项：使用任务上色方式
        completedTaskTimeSubItems.appendChild(createSwitchItem(i18n("completedTaskTimeUseTaskColor") || "使用任务上色方式", this.completedTaskTimeUseTaskColor, async (checked) => {
            this.completedTaskTimeUseTaskColor = checked;
            await this.calendarConfigManager.setCompletedTaskTimeUseTaskColor(checked);
            await this.refreshEvents();
        }));

        displaySettingsDropdown.appendChild(completedTaskTimeSubItems);

        // 番茄专注设置
        displaySettingsDropdown.appendChild(createSwitchItem(i18n("showPomodoroDuration") || "显示番茄钟总专注时长", this.showPomodoroDuration, async (checked) => {
            this.showPomodoroDuration = checked;
            await this.calendarConfigManager.setShowPomodoroDuration(checked);
            // 严格遵守排序，避免跨天任务为了紧凑布局挤到统计行之前。
            this.calendar.setOption('eventOrderStrict', checked);
            await this.refreshEvents();
        }));

        const pomodoroDisplayGroup = createCollapsibleSwitchItem(i18n("showPomodoroRecords") || "显示番茄专注", this.showPomodoro, async (checked) => {
            this.showPomodoro = checked;
            await this.calendarConfigManager.setShowPomodoro(checked);
            this.updatePomodoroButtonState();
            await this.refreshEvents();
        });
        const pomodoroDisplaySubItems = pomodoroDisplayGroup.subItems;
        displaySettingsDropdown.appendChild(pomodoroDisplayGroup.item);
        displaySettingsDropdown.appendChild(pomodoroDisplaySubItems);

        // 番茄钟休息时间显示设置（子选项）
        pomodoroDisplaySubItems.appendChild(createSwitchItem(i18n("showPomodoroBreakTime") || "显示休息时间", this.showPomodoroBreakTime, async (checked) => {
            this.showPomodoroBreakTime = checked;
            await this.calendarConfigManager.setShowPomodoroBreakTime(checked);
            await this.refreshEvents();
        }));

        // 番茄钟使用任务上色方式设置（子选项）
        pomodoroDisplaySubItems.appendChild(createSwitchItem(i18n("pomodoroUseTaskColor") || "使用任务上色方式", this.pomodoroUseTaskColor, async (checked) => {
            this.pomodoroUseTaskColor = checked;
            await this.calendarConfigManager.setPomodoroUseTaskColor(checked);
            await this.refreshEvents();
        }));

        // 习惯显示开关
        const habitDisplayGroup = createCollapsibleSwitchItem(i18n("showHabits") || "显示习惯", this.showHabits, async (checked) => {
            this.showHabits = checked;
            await this.calendarConfigManager.setShowHabits(checked);
            await this.refreshEvents();
        });
        const habitDisplaySubItems = habitDisplayGroup.subItems;
        displaySettingsDropdown.appendChild(habitDisplayGroup.item);
        displaySettingsDropdown.appendChild(habitDisplaySubItems);

        const habitTimelineOnlyItem = createSwitchItem(i18n("showHabitsOnlyInTimeline"), this.calendarConfigManager.getShowHabitsOnlyInTimeline(), async (checked) => {
            await this.calendarConfigManager.setShowHabitsOnlyInTimeline(checked);
            await this.refreshEvents();
        });
        habitDisplaySubItems.appendChild(habitTimelineOnlyItem);
        const habitTimelineOnlySwitch = habitTimelineOnlyItem.querySelector('input')!;

        // 习惯打卡时间显示开关
        const showHabitCheckInTimeItem = createSwitchItem(i18n("showHabitCheckInTime") || "显示习惯实际打卡时间", this.showHabitCheckInTime, async (checked) => {
            this.showHabitCheckInTime = checked;
            await this.calendarConfigManager.setShowHabitCheckInTime(checked);
            await this.refreshEvents();
        });
        habitDisplaySubItems.appendChild(showHabitCheckInTimeItem);

        // 始终显示习惯提醒时间开关
        const alwaysShowHabitReminderTimeItem = createSwitchItem(i18n("alwaysShowHabitReminderTime") || "日历视图始终显示习惯提醒时间", this.alwaysShowHabitReminderTime, async (checked) => {
            this.alwaysShowHabitReminderTime = checked;
            await this.calendarConfigManager.setAlwaysShowHabitReminderTime(checked);
            await this.refreshEvents();
        });
        habitDisplaySubItems.appendChild(alwaysShowHabitReminderTimeItem);

        // 样式设置统一收纳，默认折叠。
        const styleSettingsGroup = createCollapsibleGroup(i18n("calendarStyleSettings"));
        displaySettingsDropdown.append(styleSettingsGroup.item, styleSettingsGroup.subItems);
        const styleSettingsContent = styleSettingsGroup.subItems;

        // 任务样式设置（无复选框 / 有复选框）
        const taskStyleLabel = document.createElement('div');
        taskStyleLabel.style.padding = '4px 12px';
        taskStyleLabel.style.fontSize = '0.9em';
        taskStyleLabel.style.color = 'var(--b3-theme-on-surface-light)';
        taskStyleLabel.innerText = i18n("taskStyle") || "任务样式";
        styleSettingsContent.appendChild(taskStyleLabel);

        const taskStyleGroup = document.createElement('div');
        taskStyleGroup.className = 'fn__flex fn__flex-center';
        taskStyleGroup.style.padding = '4px 8px';
        taskStyleGroup.style.gap = '4px';

        const createTaskStyleBtn = (label: string, showCheckbox: boolean) => {
            const btn = document.createElement('button');
            btn.className = `b3-button b3-button--small ${this.showEventCheckbox === showCheckbox ? '' : 'b3-button--outline'}`;
            btn.style.flex = '1';
            btn.innerText = label;
            btn.addEventListener('click', async () => {
                if (this.showEventCheckbox === showCheckbox) return;
                this.showEventCheckbox = showCheckbox;
                await this.calendarConfigManager.setShowEventCheckbox(showCheckbox);
                Array.from(taskStyleGroup.querySelectorAll('button')).forEach(b => b.classList.add('b3-button--outline'));
                btn.classList.remove('b3-button--outline');
                await this.refreshEvents();
            });
            return btn;
        };

        taskStyleGroup.appendChild(createTaskStyleBtn(i18n("noEventCheckbox") || "无复选框", false));
        taskStyleGroup.appendChild(createTaskStyleBtn(i18n("withEventCheckbox") || "有复选框", true));
        styleSettingsContent.appendChild(taskStyleGroup);

        // 上色方案设置
        const colorLabel = document.createElement('div');
        colorLabel.style.padding = '4px 12px';
        colorLabel.style.fontSize = '0.9em';
        colorLabel.style.color = 'var(--b3-theme-on-surface-light)';
        colorLabel.innerText = i18n("colorScheme") || "任务上色方案";
        styleSettingsContent.appendChild(colorLabel);

        const colorGroup = document.createElement('div');
        colorGroup.className = 'fn__flex fn__flex-center';
        colorGroup.style.padding = '4px 8px';
        colorGroup.style.gap = '4px';

        const createColorBtn = (label: string, value: 'category' | 'priority' | 'project') => {
            const btn = document.createElement('button');
            btn.className = `b3-button b3-button--small ${this.colorBy === value ? '' : 'b3-button--outline'}`;
            btn.style.flex = '1';
            btn.innerText = label;
            btn.addEventListener('click', async () => {
                this.colorBy = value;
                await this.calendarConfigManager.setColorBy(this.colorBy);
                // 更新下拉菜单中的按钮状态
                Array.from(colorGroup.querySelectorAll('button')).forEach(b => b.classList.add('b3-button--outline'));
                btn.classList.remove('b3-button--outline');
                // 清除颜色缓存并刷新
                this.colorCache.clear();
                await this.refreshEvents();
            });
            return btn;
        };

        colorGroup.appendChild(createColorBtn(i18n("colorByPriority") || "优先级", 'priority'));
        colorGroup.appendChild(createColorBtn(i18n("colorByCategory") || "分类", 'category'));
        colorGroup.appendChild(createColorBtn(i18n("colorByProject") || "项目", 'project'));
        styleSettingsContent.appendChild(colorGroup);

        // 任务上色透明度设置
        const opacityLabel = document.createElement('div');
        opacityLabel.style.padding = '4px 12px';
        opacityLabel.style.fontSize = '0.9em';
        opacityLabel.style.color = 'var(--b3-theme-on-surface-light)';
        opacityLabel.innerText = i18n("calendarOpacitySettings") || "任务上色不透明度";
        styleSettingsContent.appendChild(opacityLabel);

        const lightOpacityItem = document.createElement('div');
        lightOpacityItem.className = 'fn__flex-column';
        lightOpacityItem.style.padding = '4px 12px';
        lightOpacityItem.innerHTML = `
            <div class="fn__flex fn__flex-center" style="gap: 8px;">
                <div style="font-size: 0.85em; min-width: 60px; color: var(--b3-theme-on-surface-light);">${i18n("lightMode") || "浅色模式"}</div>
                <input class="b3-slider fn__flex-1" type="range" min="0" max="1" step="0.05" value="${this.calendarOpacityLight}">
                <div class="opacity-value" style="font-size: 0.85em; min-width: 35px; text-align: right;">${Math.round(this.calendarOpacityLight * 100)}%</div>
            </div>
        `;
        const lightSlider = lightOpacityItem.querySelector('input') as HTMLInputElement;
        const lightValueEl = lightOpacityItem.querySelector('.opacity-value') as HTMLDivElement;
        lightSlider.addEventListener('input', () => {
            lightValueEl.innerText = `${Math.round(parseFloat(lightSlider.value) * 100)}%`;
        });
        lightSlider.addEventListener('change', async () => {
            const val = parseFloat(lightSlider.value);
            this.calendarOpacityLight = val;
            await this.calendarConfigManager.setCalendarOpacityLight(val);
            await this.refreshEvents();
        });
        this.lightOpacitySlider = lightSlider;
        this.lightOpacityValueEl = lightValueEl;
        styleSettingsContent.appendChild(lightOpacityItem);

        const darkOpacityItem = document.createElement('div');
        darkOpacityItem.className = 'fn__flex-column';
        darkOpacityItem.style.padding = '4px 12px';
        darkOpacityItem.innerHTML = `
            <div class="fn__flex fn__flex-center" style="gap: 8px;">
                <div style="font-size: 0.85em; min-width: 60px; color: var(--b3-theme-on-surface-light);">${i18n("darkMode") || "深色模式"}</div>
                <input class="b3-slider fn__flex-1" type="range" min="0" max="1" step="0.05" value="${this.calendarOpacityDark}">
                <div class="opacity-value" style="font-size: 0.85em; min-width: 35px; text-align: right;">${Math.round(this.calendarOpacityDark * 100)}%</div>
            </div>
        `;
        const darkSlider = darkOpacityItem.querySelector('input') as HTMLInputElement;
        const darkValueEl = darkOpacityItem.querySelector('.opacity-value') as HTMLDivElement;
        darkSlider.addEventListener('input', () => {
            darkValueEl.innerText = `${Math.round(parseFloat(darkSlider.value) * 100)}%`;
        });
        darkSlider.addEventListener('change', async () => {
            const val = parseFloat(darkSlider.value);
            this.calendarOpacityDark = val;
            await this.calendarConfigManager.setCalendarOpacityDark(val);
            await this.refreshEvents();
        });
        this.darkOpacitySlider = darkSlider;
        this.darkOpacityValueEl = darkValueEl;
        styleSettingsContent.appendChild(darkOpacityItem);

        // 习惯日历只展示与习惯相关的显示设置，避免混入任务专用选项
        if (this.openedFromHabitPanel) {
            statusLabel.innerText = i18n("habitCheckIn") || "习惯打卡情况";
            // 习惯专用日历没有父级开关，选项保持直接可见。
            habitDisplaySubItems.style.paddingLeft = '0';
            habitDisplaySubItems.style.display = 'block';
            displaySettingsDropdown.replaceChildren(
                statusLabel,
                statusGroup,
                habitDisplaySubItems
            );
        }

        // 挂到页面浮层，避免侧栏的 overflow 和变换容器裁剪菜单。
        document.body.appendChild(displaySettingsDropdown);
        this.displaySettingsDropdown = displaySettingsDropdown;
        this.lifecycle.addCleanup(() => {
            displaySettingsDropdown.remove();
            if (this.displaySettingsDropdown === displaySettingsDropdown) {
                this.displaySettingsDropdown = null;
            }
        });
        actionGroup.appendChild(displaySettingsContainer);

        displaySettingsButton.addEventListener('click', (e) => {
            e.stopPropagation();
            const isVisible = displaySettingsDropdown.style.display === 'block';
            displaySettingsDropdown.style.display = isVisible ? 'none' : 'block';
            projectDropdown.style.display = 'none';
            categoryDropdown.style.display = 'none';
            if (!isVisible) {
                habitTimelineOnlySwitch.checked = this.calendarConfigManager.getShowHabitsOnlyInTimeline();
                this.positionDisplaySettingsDropdown(displaySettingsDropdown, displaySettingsButton);
            }
        });

        // 更新原有的下拉菜单关闭逻辑
        // 更新项目的点击事件
        projectFilterButton.onclick = null;
        projectFilterButton.addEventListener('click', (e) => {
            e.stopPropagation();
            const isVisible = projectDropdown.style.display === 'block';
            projectDropdown.style.display = isVisible ? 'none' : 'block';
            categoryDropdown.style.display = 'none';
            displaySettingsDropdown.style.display = 'none';
            if (!isVisible) {
                this.positionDropdown(projectDropdown, projectFilterButton, 260);
            }
        });

        categoryFilterButton.onclick = null;
        categoryFilterButton.addEventListener('click', (e) => {
            e.stopPropagation();
            const isVisible = categoryDropdown.style.display === 'block';
            categoryDropdown.style.display = isVisible ? 'none' : 'block';
            projectDropdown.style.display = 'none';
            displaySettingsDropdown.style.display = 'none';
            if (!isVisible) {
                this.positionDropdown(categoryDropdown, categoryFilterButton, 220);
            }
        });

        // 周期和样式统一使用宿主菜单，手机端由宿主提供抽屉交互。
        this.viewTypeButton.onclick = null;
        this.viewTypeButton.addEventListener('click', (e) => {
            e.stopPropagation();
            projectDropdown.style.display = 'none';
            categoryDropdown.style.display = 'none';
            displaySettingsDropdown.style.display = 'none';
            const menu = new Menu('calendar-view-type-menu');
            viewTypeOptions.forEach(option => menu.addItem({
                label: option.text,
                icon: this._getViewType() === option.value ? 'iconSelect' : undefined,
                click: () => changeViewType(option)
            }));
            const rect = this.viewTypeButton.getBoundingClientRect();
            menu.open({ x: rect.left, y: rect.bottom + 4 });
        });

        // 点击外部关闭所有下拉菜单
        this.lifecycle.listen(document, 'click', () => {
            projectDropdown.style.display = 'none';
            categoryDropdown.style.display = 'none';
            displaySettingsDropdown.style.display = 'none';
        });

        // 防止下拉菜单内部点击触发全局关闭
        projectDropdown.addEventListener('click', (e) => e.stopPropagation());
        categoryDropdown.addEventListener('click', (e) => e.stopPropagation());
        displaySettingsDropdown.addEventListener('click', (e) => e.stopPropagation());


        // 刷新按钮
        const refreshBtn = document.createElement('button');
        refreshBtn.className = 'b3-button b3-button--outline';
        refreshBtn.style.padding = '6px';
        refreshBtn.innerHTML = '<svg class="b3-button__icon" style="margin-right: 0;"><use xlink:href="#iconRefresh"></use></svg>';
        refreshBtn.classList.add('ariaLabel'); refreshBtn.setAttribute('aria-label', i18n("refresh"));
        refreshBtn.addEventListener('click', async () => {
            const svgIcon = refreshBtn.querySelector('svg');
            svgIcon?.classList.add('fn__rotate');
            refreshBtn.disabled = true;
            try {
                await this.refreshEvents(true);
                showMessage(i18n("refreshSuccess"));
            } catch (error) {
                console.error("Manual refresh failed:", error);
                showMessage(i18n("refreshFailed") || "刷新失败");
            } finally {
                svgIcon?.classList.remove('fn__rotate');
                refreshBtn.disabled = false;
            }
        });
        if (this.openedFromHabitPanel) {
            const habitToolbarActions = document.createElement('div');
            habitToolbarActions.style.display = 'flex';
            habitToolbarActions.style.alignItems = 'center';
            habitToolbarActions.style.gap = '8px';
            toolbar.appendChild(habitToolbarActions);
            habitToolbarActions.appendChild(refreshBtn);
            habitToolbarActions.appendChild(displaySettingsContainer);

            const habitStatsBtn = document.createElement('button');
            habitStatsBtn.className = 'b3-button b3-button--outline';
            habitStatsBtn.style.padding = '6px';
            habitStatsBtn.innerHTML = '<svg class="b3-button__icon" style="margin-right: 0;"><use xlink:href="#iconTNStatistic"></use></svg>';
            habitStatsBtn.classList.add('ariaLabel');
            habitStatsBtn.setAttribute('aria-label', i18n("habitStats") || "习惯统计");
            habitStatsBtn.addEventListener('click', () => {
                showStatsDialog(this.plugin, 'habit');
            });
            habitToolbarActions.appendChild(habitStatsBtn);

            const openTaskCalendarBtn = document.createElement('button');
            openTaskCalendarBtn.className = 'b3-button b3-button--outline';
            openTaskCalendarBtn.style.padding = '6px';
            openTaskCalendarBtn.innerHTML = '<svg class="b3-button__icon" style="margin-right: 0;"><use xlink:href="#iconTNCalendar"></use></svg>';
            openTaskCalendarBtn.classList.add('ariaLabel'); openTaskCalendarBtn.setAttribute('aria-label', i18n("calendarView") || "任务日历视图");
            openTaskCalendarBtn.addEventListener('click', () => {
                this.plugin.openCalendarTab();
            });
            habitToolbarActions.appendChild(openTaskCalendarBtn);
        } else {
            actionGroup.appendChild(refreshBtn);
        }



        if (!this.openedFromHabitPanel) {
            // 摘要按钮
            const summaryBtn = document.createElement('button');
            summaryBtn.className = 'b3-button b3-button--outline';
            summaryBtn.style.padding = '6px';
            summaryBtn.innerHTML = '<svg class="b3-button__icon" style="margin-right: 0;"><use xlink:href="#iconTNStatistic"></use></svg>';
            summaryBtn.classList.add('ariaLabel'); summaryBtn.setAttribute('aria-label', i18n("taskSummary") || "任务摘要");
            summaryBtn.addEventListener('click', () => {
                showStatsDialog(this.plugin, 'summary', this.calendar);
            });
            actionGroup.appendChild(summaryBtn);
            // 更多按钮（包含管理分类、项目颜色、插件设置）
            const moreBtn = document.createElement('button');
            moreBtn.className = 'b3-button b3-button--outline';
            moreBtn.classList.add('ariaLabel'); moreBtn.setAttribute('aria-label', i18n('more') || '更多');
            moreBtn.innerHTML = '<svg class="b3-button__icon"><use xlink:href="#iconMore"></use></svg>';
            moreBtn.addEventListener('click', (e) => {
                try {
                    e.stopPropagation();
                    e.preventDefault();
                    const menu = new Menu('calendar-more-menu');

                    menu.addItem({
                        icon: 'iconTags',
                        label: i18n('manageCategories') || '管理分类',
                        click: () => this.showCategoryManageDialog()
                    });

                    menu.addItem({
                        icon: 'iconTNProject',
                        label: i18n('projectColor') || '项目颜色',
                        click: () => this.showProjectColorDialog()
                    });

                    menu.addItem({
                        icon: 'iconSettings',
                        label: i18n('pluginSettings') || '插件设置',
                        click: () => {
                            try {
                                if (this.plugin && typeof this.plugin.openSetting === 'function') {
                                    this.plugin.openSetting();
                                } else {
                                    console.warn('plugin.openSetting is not available');
                                }
                            } catch (err) {
                                console.error("Failed to open plugin settings:", err);
                            }
                        }
                    });

                    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                    menu.open({ x: rect.right, y: rect.bottom + 4 });
                } catch (err) {
                    console.error("Failed to open more menu:", err);
                }
            });

            actionGroup.appendChild(moreBtn);
        }

        if (openTabBtn) {
            filterGroup.appendChild(openTabBtn);
        }
        // 创建日历容器
        const calendarEl = document.createElement('div');
        calendarEl.className = 'reminder-calendar-container';
        this.container.appendChild(calendarEl);

        // 初始化日历 - 使用用户设置的周开始日
        const initialViewMode = this._getViewMode();
        const multiDaysCount = this.calendarConfigManager.getMultiDaysCount();
        const multiDaysStartDate = getRelativeDateString(-1);
        this.calendar = new Calendar(calendarEl, {
            plugins: [dayGridPlugin, timeGridPlugin, multiMonthPlugin, listPlugin, interactionPlugin],
            initialView: initialViewMode,
            initialDate: (initialViewMode && initialViewMode.includes('MultiDays')) ? multiDaysStartDate : getLogicalDateString(),
            views: {
                timeGridMultiDays: { type: 'timeGrid', duration: { days: multiDaysCount } },
                dayGridMultiDays: { type: 'dayGrid', duration: { days: multiDaysCount } },
                listMultiDays: { type: 'list', duration: { days: multiDaysCount }, listDayFormat: { weekday: 'short', month: 'numeric', day: 'numeric', omitCommas: true }, listDaySideFormat: false },
                listDay: { listDayFormat: { weekday: 'short', month: 'numeric', day: 'numeric', omitCommas: true }, listDaySideFormat: false },
                listWeek: { listDayFormat: { weekday: 'short', month: 'numeric', day: 'numeric', omitCommas: true }, listDaySideFormat: false },
                listMonth: { listDayFormat: { weekday: 'short', month: 'numeric', day: 'numeric', omitCommas: true }, listDaySideFormat: false },
                listYear: { listDayFormat: { weekday: 'short', month: 'numeric', day: 'numeric', omitCommas: true }, listDaySideFormat: false }
            },
            multiMonthMaxColumns: 1, // force a single column
            titleFormat: (arg: any) => this.formatCalendarTitle(arg),
            headerToolbar: {
                left: 'prev,myToday,next jumpTo',
                center: 'title',
                right: ''
            },
            customButtons: {
                myToday: {
                    text: i18n("today"),
                    click: () => {
                        this.lastNavigatedToTodayAt = Date.now();
                        let targetDate = getDayStartAdjustedDate(new Date());

                        // 若为多日视图，则跳转到昨天，以使今天保持在第二天的位置
                        if (this.calendar.view.type.includes('MultiDays')) {
                            const yesterday = new Date(targetDate);
                            yesterday.setDate(yesterday.getDate() - 1);
                            targetDate = yesterday;
                        }

                        this.calendar.gotoDate(targetDate);

                        if (this.calendar.view.type.startsWith('timeGrid')) {
                            this.scrollToCurrentTime();
                        }

                        // 尝试滚动到今天的位置（主要修复 dayGridMonth 不会自动滚动的问题）
                        setTimeout(() => {
                            // 优先查找高亮的今天元素
                            const realTodayDate = getDayStartAdjustedDate(new Date());
                            const todayEl = this.container.querySelector('.fc-day-today') ||
                                this.container.querySelector('.fc-today-custom') ||
                                this.container.querySelector(`[data-date="${getLocalDateString(realTodayDate)}"]`);

                            if (todayEl) {
                                todayEl.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
                            }
                        }, 100);
                    }
                },
                jumpTo: {
                    text: ' ',
                    click: () => {
                        const activeDate = getLocalDateString(this.calendar.getDate());
                        const inputContainer = document.createElement('div');
                        inputContainer.style.display = 'flex';
                        inputContainer.style.gap = '8px';
                        inputContainer.style.alignItems = 'center';
                        inputContainer.innerHTML = `<input type="date" id="reminder-jump-to-date" class="b3-text-field" value="${activeDate}" max="9999-12-31" style="min-width:160px;">`;

                        confirmDialog({
                            title: i18n("jumpToDate") || "跳转到日期",
                            content: inputContainer,
                            confirm: (ele) => {
                                const inputEl = (ele.querySelector('#reminder-jump-to-date') || document.getElementById('reminder-jump-to-date')) as HTMLInputElement;
                                if (!inputEl || !inputEl.value) {
                                    showMessage(i18n("pleaseEnterDate") || "请选择一个日期", 3000, "info");
                                    return;
                                }
                                const target = new Date(inputEl.value + 'T00:00:00');
                                if (isNaN(target.getTime())) {
                                    showMessage(i18n("invalidDate") || "无效的日期", 3000, "error");
                                    return;
                                }
                                this.calendar.gotoDate(target);
                            }
                        });

                        // 将焦点设置到输入框并支持回车提交
                        setTimeout(() => {
                            const el = document.getElementById('reminder-jump-to-date') as HTMLInputElement;
                            if (el) {
                                el.focus();
                                el.addEventListener('keydown', (e) => {
                                    if (e.key === 'Enter') {
                                        const confirmBtn = document.querySelector('.b3-dialog__action .b3-button:last-child') as HTMLButtonElement;
                                        if (confirmBtn) confirmBtn.click();
                                    }
                                }, { once: true });
                            }
                        }, 50);
                    }
                }
            },
            viewDidMount: this.handleViewDidMount.bind(this),
            editable: true,
            selectable: !this.openedFromHabitPanel,
            selectMirror: true,
            selectOverlap: true,
            longPressDelay: 250,
            eventLongPressDelay: 220,
            // 时间轴先点选再拖动，全天和月视图仍长按拖动。
            delaySelectedEventDrag: this.isMobileCalendarClient(),
            timeGridTouchDragMinDistance: this.isMobileCalendarClient() ? this.mobileEventMoveThresholdPx : 0,
            selectLongPressDelay: 250,
            eventResizableFromStart: true, // 允许从事件顶部拖动调整开始时间
            locale: window.siyuan.config.lang.toLowerCase().replace('_', '-'),
            scrollTime: (initialViewMode && initialViewMode.startsWith('timeGrid')) ? (() => {
                const now = new Date();
                const scrollMin = Math.max(0, now.getHours() * 60 + now.getMinutes() - 30);
                return `${String(Math.floor(scrollMin / 60)).padStart(2, '0')}:${String(scrollMin % 60).padStart(2, '0')}:00`;
            })() : dayStartTime, // 初始视图为 timeGrid 时默认滚动到当前时间
            firstDay: weekStartDay, // 使用用户设置的周开始日
            slotMinTime: slotMinTimeVal, // 逻辑一天的起始时间
            slotMaxTime: slotMaxTimeVal, // 逻辑一天的结束时间
            hiddenTimeRanges: hiddenTimeRanges, // 折叠（隐藏）的非工作时段，由 fork 的 timegrid 原生支持
            nextDayThreshold: todayStartTime, // 跨天事件的判断阈值
            now: () => new Date(), // 使用当前时间，确保 nowIndicator 正确
            nowIndicator: true, // 显示当前时间指示线
            snapDuration: '00:05:00', // 设置吸附间隔为5分钟
            slotDuration: '00:15:00', // 设置默认时间间隔为15分钟
            eventMaxStack: this.eventMaxStack, // 最多显示重叠任务数，默认3
            allDayText: i18n("allDay"), // 置全天事件的文本
            slotEventOverlap: false, // 不允许事件重叠
            slotLabelFormat: {
                hour: '2-digit',
                minute: '2-digit',
                hour12: false
            },
            eventTimeFormat: {
                hour: '2-digit',
                minute: '2-digit',
                meridiem: false,
                hour12: false
            },
            eventClassNames: (arg: any) => {
                const classNames = ['reminder-calendar-event'];
                const isEmptySelectionMirror = arg.isMirror === true &&
                    arg.isDragging !== true &&
                    arg.isResizing !== true &&
                    !String(arg.event?.title || '').trim();

                if (isEmptySelectionMirror) {
                    classNames.push('reminder-selection-mirror');
                }

                return classNames;
            },
            eventOrder: (a: any, b: any) => this.compareEventsForOrder(a, b),
            eventOrderStrict: this.showPomodoroDuration && !this.openedFromHabitPanel,
            displayEventTime: true,
            // Custom Lunar Date and Holiday Rendering using DidMount hooks to preserve default behavior
            dayCellDidMount: (arg) => {
                const existingExtra = arg.el.querySelector('.day-extra-info-wrapper');
                if (existingExtra) existingExtra.remove();
                const existingLunar = arg.el.querySelector('.day-lunar');
                if (existingLunar) existingLunar.remove();
                const existingHoliday = arg.el.querySelector('.day-holiday');
                if (existingHoliday) existingHoliday.remove();

                // Only for month views and multiMonthYear
                if (arg.view.type === 'dayGridMonth' || arg.view.type === 'multiMonthYear') {
                    const topEl = arg.el.querySelector('.fc-daygrid-day-top');
                    if (topEl) {
                        const dateStr = getLocalDateString(arg.date);
                        const holidayName = this.holidays[dateStr];

                        const extraInfoWrapper = document.createElement('div');
                        extraInfoWrapper.className = 'day-extra-info-wrapper';
                        extraInfoWrapper.style.cssText = 'display: flex; align-items: center; justify-content: flex-end; gap: 4px;  line-height: 1; margin-right: 4px; flex: 1; min-width: 0; overflow: hidden;';

                        if (this.showLunar) {
                            const { displayLunar, isFestival, fullLunarDate, festivalName } = this.getLunarInfo(arg.date);
                            const lunarSpan = document.createElement('span');
                            lunarSpan.className = `day-lunar ${isFestival ? 'festival' : ''}`;
                            lunarSpan.textContent = displayLunar;
                            lunarSpan.classList.add('ariaLabel'); lunarSpan.setAttribute('aria-label', isFestival && festivalName ? `${fullLunarDate} ${festivalName}` : fullLunarDate);
                            lunarSpan.style.cssText = `${isFestival ? 'color: var(--b3-theme-primary); font-weight: bold;' : 'color: var(--b3-theme-on-surface-light); opacity: 0.8; font-size: 0.9em;'} z-index: 1; line-height: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; text-align: right;`;
                            extraInfoWrapper.appendChild(lunarSpan);
                        }

                        if (this.showHoliday && holidayName) {
                            const isWorkday = typeof holidayName === 'object' && holidayName.type === 'workday';
                            const holidaySpan = document.createElement('span');
                            holidaySpan.className = 'day-holiday';
                            holidaySpan.textContent = isWorkday ? i18n('workdayMarker') : i18n('holidayMarker');
                            holidaySpan.classList.add('ariaLabel'); holidaySpan.setAttribute('aria-label', typeof holidayName === 'object' ? holidayName.title : holidayName);
                            holidaySpan.style.cssText = `background-color: ${isWorkday ? 'var(--b3-theme-error)' : colorWithOpacity("var(--b3-card-success-color)", 0.5)}; color: var(--b3-theme-background); font-size: 0.75em; padding: 2px 4px; border-radius: 50%; cursor: help; font-weight: normal; line-height: 1; flex-shrink: 0;`;
                            extraInfoWrapper.appendChild(holidaySpan);
                        }

                        if (extraInfoWrapper.children.length > 0) {
                            topEl.appendChild(extraInfoWrapper);
                        }
                    }
                }
            },
            dayHeaderDidMount: (arg) => {
                // 清理可能已存在的元素
                const existingExtra = arg.el.querySelector('.day-header-extra-wrapper');
                if (existingExtra) existingExtra.remove();
                const existingLunar = arg.el.querySelector('.day-header-lunar');
                if (existingLunar) existingLunar.remove();
                const existingHoliday = arg.el.querySelector('.day-header-holiday');
                if (existingHoliday) existingHoliday.remove();

                if (!this.showLunar && !this.showHoliday) return;

                const viewType = arg.view.type;
                if (!viewType.startsWith('list') &&
                    (viewType === 'timeGridWeek' || viewType === 'timeGridDay' ||
                        viewType === 'dayGridWeek' || viewType === 'dayGridDay' ||
                        viewType.includes('MultiDays'))) {

                    const cushion = arg.el.querySelector('.fc-col-header-cell-cushion');
                    if (cushion && cushion.parentElement) {
                        const parent = cushion.parentElement as HTMLElement;
                        parent.style.display = 'flex';
                        parent.style.flexDirection = 'column';
                        parent.style.alignItems = 'center';
                        parent.style.justifyContent = 'center';

                        const dateStr = getLocalDateString(arg.date);
                        const holidayName = this.holidays[dateStr];

                        const extraInfoWrapper = document.createElement('div');
                        extraInfoWrapper.className = 'day-header-extra-wrapper';
                        extraInfoWrapper.style.cssText = 'display: flex; align-items: center; gap: 4px; margin-top: 2px; line-height: 1.2; min-width: 0; max-width: 100%; overflow: hidden;';

                        if (this.showLunar) {
                            const { displayLunar, isFestival, fullLunarDate, festivalName } = this.getLunarInfo(arg.date);
                            const lunarSpan = document.createElement('span');
                            lunarSpan.className = `day-header-lunar ${isFestival ? 'festival' : ''}`;
                            lunarSpan.textContent = displayLunar;
                            lunarSpan.classList.add('ariaLabel'); lunarSpan.setAttribute('aria-label', isFestival && festivalName ? `${fullLunarDate} ${festivalName}` : fullLunarDate);
                            lunarSpan.style.cssText = `font-size: 0.8em; ${isFestival ? 'color: var(--b3-theme-primary);' : 'color: var(--b3-theme-on-surface-light); opacity: 0.8;'} white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; flex-shrink: 1;`;
                            extraInfoWrapper.appendChild(lunarSpan);
                        }

                        if (this.showHoliday && holidayName) {
                            const isWorkday = typeof holidayName === 'object' && holidayName.type === 'workday';
                            const holidaySpan = document.createElement('span');
                            holidaySpan.className = 'day-header-holiday';
                            holidaySpan.textContent = isWorkday ? i18n('workdayMarker') : i18n('holidayMarker');
                            holidaySpan.classList.add('ariaLabel'); holidaySpan.setAttribute('aria-label', typeof holidayName === 'object' ? holidayName.title : holidayName);
                            holidaySpan.style.cssText = `background-color: ${isWorkday ? 'var(--b3-theme-error)' : colorWithOpacity("var(--b3-card-success-color)", 0.5)}; color: var(--b3-theme-background); font-size: 0.75em; padding: 2px 4px; border-radius: 50%; cursor: help; font-weight: normal; line-height: 1; flex-shrink: 0;`;
                            extraInfoWrapper.appendChild(holidaySpan);
                        }

                        if (extraInfoWrapper.children.length > 0) {
                            parent.appendChild(extraInfoWrapper);
                        }
                    }
                }
            },
            eventContent: this.renderEventContent.bind(this),
            eventClick: this.handleEventClick.bind(this),
            eventDragStart: (info) => {
                if (this.isMobileCalendarClient() && info.el.classList.contains('fc-v-event')) {
                    this.cancelMobileEventContextMenuTimer();
                }
                this.isDragging = true;
                this.forceHideTooltip();
                this.triggerMobileTouchHaptic();
                if (this.isMobileCalendarClient() && info.event?.id) {
                    this.keepMobileEventSelected(info.event.id);
                }
                this.startAllDayDragTracking(info);
            },
            eventDragStop: (info) => {
                this.cancelMobileEventContextMenuTimer();
                if (this.isMobileCalendarClient() && info.event?.id) {
                    this.keepMobileEventSelected(info.event.id);
                    this.lifecycle.frame(() => this.restoreMobileEventSelectionIfActive());
                }
                // 如果是全天事件，执行追踪停止逻辑
                if (info.event.allDay) {
                    this.stopAllDayDragTracking(info);
                } else {
                    this.isDragging = false;
                }

                // 延迟重置拖动标志，防止拖动结束后立即触发点击
                this.lifecycle.timeout(() => {
                    this.isDragging = false;
                    if (this.refreshPendingDuringDrag) {
                        this.refreshPendingDuringDrag = false;
                        this.refreshEvents();
                    }
                }, 100);
            },
            eventDrop: this.handleEventDrop.bind(this),
            eventResizeStart: (info) => {
                this.cancelMobileEventContextMenuTimer();
                this.isDragging = true;
                this.forceHideTooltip();
                this.triggerMobileTouchHaptic();
                if (this.isMobileCalendarClient() && info.event?.id) {
                    this.keepMobileEventSelected(info.event.id);
                }
            },
            eventResizeStop: (info) => {
                this.cancelMobileEventContextMenuTimer();
                if (this.isMobileCalendarClient() && info.event?.id) {
                    this.keepMobileEventSelected(info.event.id);
                    this.lifecycle.frame(() => this.restoreMobileEventSelectionIfActive());
                }
                // 延迟重置拖动标志，防止调整大小结束后立即触发点击
                this.lifecycle.timeout(() => {
                    this.isDragging = false;
                    if (this.refreshPendingDuringDrag) {
                        this.refreshPendingDuringDrag = false;
                        this.refreshEvents();
                    }
                }, 100);
            },
            eventResize: this.handleEventResize.bind(this),
            eventAllow: (dropInfo, draggedEvent) => {
                // 拖动导致时间/日期变化时，立即取消移动端静止长按菜单计时器
                const startChanged = dropInfo.start?.valueOf() !== draggedEvent.start?.valueOf();
                const endChanged = dropInfo.end?.valueOf() !== draggedEvent.end?.valueOf();
                if (startChanged || endChanged) {
                    this.cancelMobileEventContextMenuTimer();
                }
                // ICS 订阅只读；CalDAV 订阅根据 caldavEditable 决定是否允许编辑。
                if (draggedEvent.extendedProps.isSubscribed) {
                    if (!isWritableSubscriptionType(draggedEvent.extendedProps.subscriptionType) || !draggedEvent.extendedProps.caldavEditable) {
                        return false;
                    }
                }
                if (draggedEvent.extendedProps.isHabit) {
                    if (draggedEvent.extendedProps.type !== 'habitReminderTime' && draggedEvent.extendedProps.type !== 'habitCheckInTime') {
                        return false;
                    }
                    const targetDate = draggedEvent.extendedProps.date;
                    const dropDate = getLocalDateString(dropInfo.start);
                    const dropEndDate = dropInfo.end ? getLocalDateString(new Date(dropInfo.end.getTime() - 1000)) : dropDate;
                    if (draggedEvent.extendedProps.type === 'habitReminderTime') {
                        const maxEndDate = targetDate ? addDaysToDate(targetDate, 1) : dropDate;
                        const durationMs = dropInfo.end ? dropInfo.end.getTime() - dropInfo.start.getTime() : 0;
                        if (
                            dropDate !== targetDate ||
                            (dropEndDate !== targetDate && dropEndDate !== maxEndDate) ||
                            durationMs >= 24 * 60 * 60 * 1000
                        ) {
                            return false;
                        }
                    } else if (dropDate !== targetDate || dropEndDate !== targetDate) {
                        return false;
                    }
                }
                return this.handleEventAllow(dropInfo, draggedEvent);
            },
            dateClick: this.handleDateClick.bind(this),
            select: this.handleDateSelect.bind(this),
            // 移除自动事件源，改为手动管理事件
            events: [],
            dayCellClassNames: (arg) => {
                const today = getLogicalDateString();
                const cellDate = getLocalDateString(arg.date);

                if (cellDate === today) {
                    return ['fc-today-custom'];
                }
                return [];
            },
            dayHeaderClassNames: (arg) => {
                const today = getLogicalDateString();
                const cellDate = getLocalDateString(arg.date);

                if (cellDate === today) {
                    return ['fc-today-custom'];
                }
                return [];
            },
            eventDidMount: (info) => {
                // List View Lunar Logic
                if (info.view.type.startsWith('list')) {
                    // Find the preceding list header
                    let prev = info.el.previousElementSibling;
                    let listHeader = null;
                    while (prev) {
                        if (prev.classList.contains('fc-list-day')) {
                            listHeader = prev;
                            break;
                        }
                        prev = prev.previousElementSibling;
                    }

                    if (listHeader) {
                        const dateStr = listHeader.getAttribute('data-date');
                        if (dateStr) {
                            const date = new Date(dateStr);
                            const localDateStr = getLocalDateString(date);
                            const holidayName = this.holidays[localDateStr];
                            const textContainer = listHeader.querySelector('.fc-list-day-text') || listHeader.querySelector('.fc-list-day-cushion');

                            // Handle Lunar in List View
                            if (!this.showLunar) {
                                const existingLunar = listHeader.querySelector('.day-lunar');
                                if (existingLunar) existingLunar.remove();
                                listHeader.removeAttribute('data-lunar-processed');
                            } else if (!listHeader.getAttribute('data-lunar-processed')) {
                                if (textContainer) {
                                    const { displayLunar, isFestival, fullLunarDate, festivalName } = this.getLunarInfo(date);
                                    const lunarSpan = document.createElement('span');
                                    lunarSpan.className = `day-lunar ${isFestival ? 'festival' : ''}`;
                                    lunarSpan.textContent = displayLunar;
                                    lunarSpan.classList.add('ariaLabel'); lunarSpan.setAttribute('aria-label', isFestival && festivalName ? `${fullLunarDate} ${festivalName}` : fullLunarDate);
                                    lunarSpan.style.cssText = `${isFestival ? 'color: var(--b3-theme-primary); font-weight: bold;' : 'color: var(--b3-theme-on-surface-light); opacity: 0.8; font-size: 0.9em;'} margin-left: 8px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; vertical-align: middle; max-width: 200px; display: inline-block;`;
                                    textContainer.appendChild(lunarSpan);
                                }
                                listHeader.setAttribute('data-lunar-processed', 'true');
                            }

                            // Handle Holiday in List View
                            if (!this.showHoliday) {
                                const existingHoliday = listHeader.querySelector('.day-holiday');
                                if (existingHoliday) existingHoliday.remove();
                                listHeader.removeAttribute('data-holiday-processed');
                            } else if (!listHeader.getAttribute('data-holiday-processed')) {
                                if (textContainer && holidayName) {
                                    const isWorkday = typeof holidayName === 'object' && holidayName.type === 'workday';
                                    const holidaySpan = document.createElement('span');
                                    holidaySpan.className = 'day-holiday';
                                    holidaySpan.textContent = isWorkday ? i18n('workdayMarker') : i18n('holidayMarker');
                                    holidaySpan.classList.add('ariaLabel'); holidaySpan.setAttribute('aria-label', typeof holidayName === 'object' ? holidayName.title : holidayName);
                                    holidaySpan.style.cssText = `background-color: ${isWorkday ? 'var(--b3-theme-error)' : 'var(--b3-card-success-color)'}; color: #fff; font-size: 0.75em; padding: 2px 4px; border-radius: 4px; cursor: help; font-weight: normal; line-height: 1; margin-left: 8px;`;
                                    textContainer.appendChild(holidaySpan);
                                }
                                listHeader.setAttribute('data-holiday-processed', 'true');
                            }

                            // Handle Today highlighting in List View
                            if (localDateStr === getLogicalDateString()) {
                                listHeader.classList.add('fc-list-day-today-custom');
                            } else {
                                listHeader.classList.remove('fc-list-day-today-custom');
                            }
                        }
                    }
                }

                // Modern UI Style: Pale background, thick left border, dark text
                const targetEl = info.el.querySelector('.fc-daygrid-event') as HTMLElement || info.el as HTMLElement;

                // Force block display for month view non-all-day events
                if (info.view.type === 'dayGridMonth' && !info.event.allDay) {
                    targetEl.classList.remove('fc-daygrid-dot-event');
                    targetEl.classList.add('fc-daygrid-block-event');
                }

                // Ensure events in popovers are not absolute positioned (fixes timeGrid popover issues)
                if (info.el.closest('.fc-popover')) {
                    targetEl.style.position = 'relative';
                    targetEl.style.top = 'auto';
                    targetEl.style.left = 'auto';
                    targetEl.style.right = 'auto';
                    targetEl.style.bottom = 'auto';
                    targetEl.style.width = '100%';
                }

                if (!info.view.type.startsWith('list')) {
                    // 背景色使用项目/分类颜色，左边框使用优先级颜色
                    const bgColor = info.event.backgroundColor || 'var(--b3-theme-primary)';
                    const borderColor = info.event.borderColor || bgColor;

                    // Reset standard styles
                    targetEl.style.border = 'none';
                    // Adjust opacity based on theme mode
                    const themeMode = document.querySelector('html')?.getAttribute('data-theme-mode');
                    const opacity = themeMode === 'dark' ? this.calendarOpacityDark : this.calendarOpacityLight;
                    targetEl.style.backgroundColor = colorWithOpacity(bgColor, opacity);

                    const hasStartDate = !!info.event.extendedProps?.date;
                    const hasEndDate = !!info.event.extendedProps?.endDate;
                    const isTimeGridTimedEvent = info.view.type.startsWith('timeGrid') && !info.event.allDay;

                    if (hasStartDate || hasEndDate) {
                        if (isTimeGridTimedEvent) {
                            targetEl.style.borderLeft = `3px solid ${borderColor}`;
                            // no bottom border
                        } else {
                            targetEl.style.borderLeft = hasStartDate ? `3px solid ${borderColor}` : 'none';
                            targetEl.style.borderRight = hasEndDate ? `3px solid ${borderColor}` : 'none';
                        }
                    } else {
                        targetEl.style.borderLeft = `3px solid ${borderColor}`;
                    }
                    targetEl.style.borderRadius = '3px';

                    // Set text color to theme text color (black/dark in light mode, light in dark mode)
                    // The user requested "Black text", which usually corresponds to the main text color in modern UIs
                    targetEl.style.color = 'var(--b3-theme-on-background)';

                    // Clean up potential overrides
                    if (targetEl.style.borderColor === borderColor) {
                        targetEl.style.borderColor = 'transparent';
                    }
                }

                // 统计行沿用番茄钟事件的主题颜色和透明度，只展示数据。
                if (info.event.extendedProps?.type === 'pomodoroDailySummary') {
                    info.el.title = info.event.title;
                    return;
                }

                this.calendarEventElMap.set(info.el, info.event);
                if (targetEl !== info.el) {
                    this.calendarEventElMap.set(targetEl, info.event);
                }

                info.el.addEventListener('contextmenu', (e) => {
                    e.preventDefault();
                    // 触控长按由静止计时器统一弹出菜单，避免系统 contextmenu 重复触发。
                    if (this.mobileEventTouchSession || Date.now() < this.suppressCalendarClickUntil || this.isMobileCalendarClient()) return;
                    this.showEventContextMenu(e, info.event).catch((err) => {
                        console.error("Failed to show event context menu:", err);
                    });
                });

                // 手机端只响应轻点，忽略长按产生的模拟鼠标事件。
                if (this.isMobileCalendarClient()) return;
                info.el.addEventListener('mouseenter', (e) => {
                    this.handleEventMouseEnter(e, info.event);
                });

                info.el.addEventListener('mouseleave', () => {
                    this.handleEventMouseLeave();
                });

                // 鼠标移动时更新提示框位置
                info.el.addEventListener('mousemove', (e) => {
                    if (this.tooltip && this.tooltip.style.display !== 'none' && this.tooltip.style.opacity === '1') {
                        this.updateTooltipPosition(e);
                    }
                });
            },
            // 添加视图切换和日期变化的监听
            datesSet: (info: any) => {
                const activeStartStr = info.start.valueOf();
                const activeEndStr = info.end.valueOf();
                const viewType = info.view.type;

                // 只有当日期范围或视图类型发生实质变化时，才重新加载事件，防止无限渲染循环
                if (this.lastRefreshedStart !== activeStartStr ||
                    this.lastRefreshedEnd !== activeEndStr ||
                    this.lastRefreshedViewType !== viewType) {

                    this.lastRefreshedStart = activeStartStr;
                    this.lastRefreshedEnd = activeEndStr;
                    this.lastRefreshedViewType = viewType;

                    // 当视图的日期范围改变时（包括切换前后时间），刷新事件
                    this.refreshEvents();
                }

                // 每次 FullCalendar 重绘视图时，都需要重新应用/恢复折叠 UI 行与样式，防止其在内部重绘后消失
                this.lifecycle.frame(() => {
                    this.handleCollapseUI();
                });
            }
        });

        this.calendar.render();

        this.setupMobileEventTouchInteractions(calendarEl);

        // 绑定点击折叠条（fork 原生渲染的 .fc-timegrid-hidden-bar）展开对应时段的事件委托
        calendarEl.addEventListener('click', async (e: MouseEvent) => {
            const target = e.target as HTMLElement;
            const bar = target.closest('.fc-timegrid-hidden-bar') as HTMLElement;
            if (!bar) return;

            e.stopPropagation();
            e.preventDefault();

            const settings = await this.plugin.loadSettings();
            const todayStartTime = await this.getTodayStartTime();
            const collapseStart = settings.calendarCollapseStartTime || '00:00';

            const parseToMinutes = (t: string): number => {
                const parts = t.split(':');
                return parseInt(parts[0] || '0', 10) * 60 + parseInt(parts[1] || '0', 10);
            };

            const logicalStartMin = parseToMinutes(todayStartTime);
            const cStartMin = parseToMinutes(collapseStart);
            const barStartMin = parseToMinutes(bar.getAttribute('data-start') || '') % 1440;

            const relStart = (cStartMin - logicalStartMin + 1440) % 1440;
            const relEnd = (parseToMinutes(settings.calendarCollapseEndTime || '08:00') - logicalStartMin + 1440) % 1440;

            if (relStart > relEnd) {
                // 折叠区间跨越逻辑天起点：区分顶部段（始于 todayStartTime）与底部段（始于 collapseStart）
                if (barStartMin === cStartMin % 1440 && cStartMin !== logicalStartMin) {
                    // 展开底部折叠段，顶部段保持原状态
                    this.isBottomCollapseTemp = false;
                    this.isCollapseTimeRangeTemp = this.isTopCollapseTemp;
                } else {
                    // 展开顶部折叠段，底部段保持原状态
                    this.isTopCollapseTemp = false;
                    this.isCollapseTimeRangeTemp = this.isBottomCollapseTemp;
                }
            } else if (relEnd === 0 && relStart !== 0) {
                // 折叠区间位于时间轴结尾（底部折叠）
                this.isBottomCollapseTemp = false;
                this.isCollapseTimeRangeTemp = this.isTopCollapseTemp;
            } else {
                // 折叠区间从逻辑天起点开始，或位于一天中间（统一按顶部段处理）
                this.isTopCollapseTemp = false;
                this.isCollapseTimeRangeTemp = this.isBottomCollapseTemp;
            }

            await this.applyCollapseState();
        });

        // 绑定点击置灰时间轴区域的折叠事件委托
        calendarEl.addEventListener('click', async (e: MouseEvent) => {
            if (this.justDraggedCollapseEnd) {
                this.justDraggedCollapseEnd = false;
                return;
            }
            const target = e.target as HTMLElement;
            const labelCell = target.closest('.fc-timegrid-slot-label') as HTMLElement;
            if (!labelCell) return;

            const timeStr = labelCell.getAttribute('data-time') || '';
            const settings = await this.plugin.loadSettings();
            if (!settings.calendarCollapseTimeRange) return;

            const todayStartTime = await this.getTodayStartTime();
            const collapseStartTime = settings.calendarCollapseStartTime || '00:00';
            const collapseEndTime = settings.calendarCollapseEndTime || '08:00';

            const parseToMinutes = (t: string): number => {
                const parts = t.split(':');
                return parseInt(parts[0] || '0', 10) * 60 + parseInt(parts[1] || '0', 10);
            };

            const logicalStartMin = parseToMinutes(todayStartTime);
            const cStartMin = parseToMinutes(collapseStartTime);
            const cEndMin = parseToMinutes(collapseEndTime);
            const rowMin = parseToMinutes(timeStr);
            const normalizedRowMin = rowMin % 1440;

            // 计算相对逻辑天起始时间的偏移
            const relStart = (cStartMin - logicalStartMin + 1440) % 1440;
            const relEnd = (cEndMin - logicalStartMin + 1440) % 1440;

            let shouldCollapse = false;

            if (relStart > relEnd) {
                // 跨越逻辑天起始时间：
                // 顶部段位于时间轴开头 [todayStartTime, collapseEnd]
                // 底部段位于时间轴结尾 [collapseStart, todayStartTime]
                const inTopSegment = normalizedRowMin >= logicalStartMin && normalizedRowMin < cEndMin;
                const inBottomSegment = normalizedRowMin >= cStartMin && normalizedRowMin < logicalStartMin;
                if (!this.isCollapseTimeRangeTemp) {
                    // 完全展开状态：点击任意一段折叠该段
                    if (inTopSegment) {
                        this.isTopCollapseTemp = true;
                        shouldCollapse = true;
                    } else if (inBottomSegment) {
                        this.isBottomCollapseTemp = true;
                        shouldCollapse = true;
                    }
                } else {
                    // 部分折叠状态：只折叠尚未折叠的段
                    if (inTopSegment && !this.isTopCollapseTemp) {
                        this.isTopCollapseTemp = true;
                        shouldCollapse = true;
                    } else if (inBottomSegment && !this.isBottomCollapseTemp) {
                        this.isBottomCollapseTemp = true;
                        shouldCollapse = true;
                    }
                }
            } else {
                // 不跨越：折叠区间位于一侧
                const inCollapsedRange = relStart === 0
                    ? (normalizedRowMin >= logicalStartMin && normalizedRowMin < cEndMin)
                    : (normalizedRowMin >= cStartMin && normalizedRowMin < cEndMin);
                if (inCollapsedRange) {
                    if (relEnd === 0 && relStart !== 0) {
                        // 折叠区间位于时间轴结尾（底部折叠）
                        this.isBottomCollapseTemp = true;
                    } else {
                        // 折叠区间从逻辑天起点开始，或位于一天中间（统一按顶部段处理）
                        this.isTopCollapseTemp = true;
                    }
                    shouldCollapse = true;
                }
            }

            // 当展开状态下点击置灰的时间轴单元格时，折叠对应时段
            if (shouldCollapse) {
                e.stopPropagation();
                e.preventDefault();
                this.isCollapseTimeRangeTemp = true;
                await this.applyCollapseState();
            }
        });

        // 绑定悬停置灰时间轴区域的整体高亮委托（绑定在永不销毁的 calendarEl 上）
        calendarEl.addEventListener('mouseover', (e: MouseEvent) => {
            const target = e.target as HTMLElement;
            const labelCell = target.closest('.calendar-collapse-axis-grey');
            const allGreyCells = calendarEl.querySelectorAll('.calendar-collapse-axis-grey');
            if (labelCell) {
                allGreyCells.forEach(cell => cell.classList.add('calendar-collapse-axis-hovered'));
            } else {
                allGreyCells.forEach(cell => cell.classList.remove('calendar-collapse-axis-hovered'));
            }
        });

        // 配合 mouseout 处理离开灰色区域时的清理
        calendarEl.addEventListener('mouseout', (e: MouseEvent) => {
            const relatedTarget = e.relatedTarget as HTMLElement;
            if (!relatedTarget || !relatedTarget.closest('.calendar-collapse-axis-grey')) {
                const allGreyCells = calendarEl.querySelectorAll('.calendar-collapse-axis-grey');
                allGreyCells.forEach(cell => cell.classList.remove('calendar-collapse-axis-hovered'));
            }
        });

        // 将跳转到日期按钮替换为日历图标
        const jumpToBtn = calendarEl.querySelector('.fc-jumpTo-button') as HTMLButtonElement;
        if (jumpToBtn) {
            jumpToBtn.innerHTML = '<svg class="b3-button__icon" style="width: 14px; height: 14px; margin-right: 0;"><use xlink:href="#iconForward"></use></svg>';
            jumpToBtn.classList.add('ariaLabel'); jumpToBtn.setAttribute('aria-label', i18n("jumpToDate") || "跳转到日期");
        }

        this.observeCalendarPopovers(calendarEl);

        // Update Pomodoro button visibility after initial render
        this.updatePomodoroButtonVisibility();


        // 支持从提醒面板将任务拖拽到日历上以调整任务时间
        // 接受 mime-type: 'application/x-reminder' (JSON) 或纯文本 reminder id
        calendarEl.addEventListener('dragover', (e: DragEvent) => {
            const types = e.dataTransfer?.types || [];
            const isSiYuanDrag = Array.from(types).some(t => t.startsWith(Constants.SIYUAN_DROP_GUTTER)) ||
                types.includes(Constants.SIYUAN_DROP_FILE) ||
                types.includes(Constants.SIYUAN_DROP_TAB);
            const isExternalDrag = e.dataTransfer?.types.includes('application/x-reminder') || e.dataTransfer?.types.includes('text/plain');

            if (isSiYuanDrag || isExternalDrag) {
                e.preventDefault();
                if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
                // 更新并显示放置指示器
                try {
                    this.updateDropIndicator(e.clientX, e.clientY, calendarEl);
                } catch (err) {
                    // ignore
                }
            }
        });

        calendarEl.addEventListener('dragleave', () => {
            // 隐藏指示器（当拖出日历区域）
            this.hideDropIndicator();
        });

        calendarEl.addEventListener('drop', async (e: DragEvent) => {
            e.preventDefault();
            // 隐藏指示器（优先）
            this.hideDropIndicator();
            try {
                const dt = e.dataTransfer;
                if (!dt) return;

                const types = Array.from(dt.types);
                let blockIds: string[] = [];

                // 1. 处理思源内部拖拽 (Gutter, File, Tab)
                const gutterType = types.find(t => t.startsWith(Constants.SIYUAN_DROP_GUTTER));
                if (gutterType) {
                    // 思源 1d9589e363 起将 data 改为合法 JSON，但实际选中块 ID 仍编码在 MIME 类型中。
                    // 始终优先解析 MIME，避免 JSON.parse 成功后因 payload 不含 id 而丢失拖动块。
                    const meta = gutterType.replace(Constants.SIYUAN_DROP_GUTTER, '');
                    const info = meta.split('\u200b');
                    if (info.length >= 3) {
                        blockIds = this.extractSiYuanBlockIds(info[2]);
                    }

                    const data = dt.getData(gutterType) || dt.getData(Constants.SIYUAN_DROP_GUTTER);
                    if (blockIds.length === 0 && data) {
                        try {
                            const parsed = JSON.parse(data);
                            if (Array.isArray(parsed)) blockIds = parsed.map(item => item.id);
                            else if (parsed && parsed.id) blockIds = [parsed.id];
                        } catch (e) {
                            blockIds = this.extractSiYuanBlockIds(data);
                        }
                    }
                } else if (types.includes(Constants.SIYUAN_DROP_FILE)) {
                    const ele: HTMLElement = (window as any).siyuan?.dragElement;
                    if (ele && ele.innerText) {
                        blockIds = ele.innerText.split(',').map(id => id.trim()).filter(id => id && id !== '/');
                    }
                    if (blockIds.length === 0) {
                        const data = dt.getData(Constants.SIYUAN_DROP_FILE);
                        if (data) {
                            try {
                                const parsed = JSON.parse(data);
                                if (Array.isArray(parsed)) blockIds = parsed.map(item => item.id || item);
                                else if (parsed && parsed.id) blockIds = [parsed.id];
                                else if (typeof parsed === 'string') blockIds = [parsed];
                            } catch (e) { blockIds = [data]; }
                        }
                    }
                } else if (types.includes(Constants.SIYUAN_DROP_TAB)) {
                    const data = dt.getData(Constants.SIYUAN_DROP_TAB);
                    if (data) {
                        try {
                            const parsed = JSON.parse(data);
                            const extractId = (item: any) => {
                                if (item.children && item.children.blockId) return item.children.blockId;
                                if (item.children && item.children.rootId) return item.children.rootId;
                                if (item.blockId) return item.blockId;
                                if (item.rootId) return item.rootId;
                                return item.id;
                            };

                            if (Array.isArray(parsed)) {
                                blockIds = parsed.map(extractId).filter(id => id);
                            } else if (parsed) {
                                const bid = extractId(parsed);
                                if (bid) blockIds = [bid];
                            }

                            if (blockIds.length === 0 && typeof parsed === 'string') {
                                blockIds = [parsed];
                            }
                        } catch (e) {
                            blockIds = [data];
                        }
                    }
                }

                blockIds = [...new Set(blockIds.flatMap(id => this.extractSiYuanBlockIds(id)))];

                // 2. 处理已有提醒拖拽 (提醒面板拖入)
                let reminderId = '';
                if (blockIds.length === 0) {
                    let payloadStr = dt.getData('application/x-reminder') || dt.getData('text/plain') || '';
                    if (!payloadStr) return;
                    try {
                        const payload = JSON.parse(payloadStr);
                        reminderId = payload.id;
                    } catch (err) {
                        reminderId = payloadStr;
                    }
                }

                if (blockIds.length === 0 && !reminderId) return;

                // 找到放置位置对应的日期
                const pointX = e.clientX;
                const pointY = e.clientY;
                const dateEls = Array.from(calendarEl.querySelectorAll('[data-date]')) as HTMLElement[];
                let dateEl: HTMLElement | null = null;

                // 优先查找包含该点的元素
                for (const d of dateEls) {
                    const r = d.getBoundingClientRect();
                    if (pointX >= r.left && pointX <= r.right && pointY >= r.top && pointY <= r.bottom) {
                        dateEl = d;
                        break;
                    }
                }

                // 若没有直接包含的元素，则选择距离点中心最近的日期单元格
                if (!dateEl && dateEls.length > 0) {
                    let minDist = Infinity;
                    for (const d of dateEls) {
                        const r = d.getBoundingClientRect();
                        const cx = (r.left + r.right) / 2;
                        const cy = (r.top + r.bottom) / 2;
                        const dx = cx - pointX;
                        const dy = cy - pointY;
                        const dist = Math.sqrt(dx * dx + dy * dy);
                        if (dist < minDist) {
                            minDist = dist;
                            dateEl = d;
                        }
                    }
                }

                // 若仍未找到，使用日历当前显示的日期作为回退
                if (!dateEl) {
                    const fallbackDate = this.calendar ? this.calendar.getDate() : getDayStartAdjustedDate(new Date());
                    const dateStrFallback = getLocalDateString(fallbackDate);
                    dateEl = null;
                    // 直接使用回退日期字符串
                    var dateStr = dateStrFallback;
                } else {
                    var dateStr = dateEl.getAttribute('data-date') || '';
                }
                if (!dateStr) {
                    showMessage(i18n("dropToCalendarFailed"));
                    return;
                }

                // 判断是否在时间网格（timeGrid）内部
                const elAtPoint = document.elementFromPoint(pointX, pointY) as HTMLElement | null;
                const inTimeGrid = !!(elAtPoint && elAtPoint.closest('.fc-timegrid'));

                // 检测是否落在“全天”区域（FullCalendar 在 timeGrid 上方会渲染 dayGrid/all-day 区域）
                const inAllDayArea = !!(elAtPoint && (elAtPoint.closest('.fc-daygrid') || elAtPoint.closest('.fc-daygrid-day') || elAtPoint.closest('.fc-daygrid-body') || elAtPoint.closest('.fc-all-day')));

                let startDate: Date;
                let isAllDay = false;

                if (inAllDayArea) {
                    // 明确放置到全天区域，按全天事件处理
                    startDate = new Date(`${dateStr}T00:00:00`);
                    isAllDay = true;
                } else if (inTimeGrid) {
                    // 基于实际 slat 的 data-time 计算落点时间。不能使用行下标推算：缩放时间刻度
                    // 或折叠非工作时段后，DOM 行号与实际时间不再是一一对应关系。
                    const todayStartTime = await this.getTodayStartTime();
                    // FullCalendar 将 data-time 放在行内的 td.fc-timegrid-slot 上，而不是 tr 上。
                    const slotRows = Array.from(this.container.querySelectorAll('.fc-timegrid-slots tbody tr')) as HTMLElement[];
                    const slotDurationOpt = this.calendar ? (this.calendar.getOption('slotDuration') as any) : null;
                    const parsedSlotDuration = typeof slotDurationOpt === 'string'
                        ? this.parseDuration(slotDurationOpt)
                        : (slotDurationOpt?.milliseconds ? slotDurationOpt.milliseconds / 60000 : 0);
                    const slotDurMin = parsedSlotDuration > 0 ? parsedSlotDuration : 15;
                    const slotMinMin = this.parseDuration(todayStartTime);
                    const slotMaxMin = this.parseDuration(this.calculateSlotMaxTime(todayStartTime));

                    const getTimelineMinutes = (time: string | null | undefined): number | null => {
                        if (!time || !/^\d{1,2}:\d{2}/.test(time)) return null;
                        let minutes = this.parseDuration(time);
                        // FullCalendar 在跨午夜部分可能把 24:00 之后重新格式化为 00:00。
                        while (minutes < slotMinMin) minutes += 24 * 60;
                        return minutes;
                    };

                    let m: number | null = null;
                    const hiddenBar = elAtPoint?.closest('.fc-timegrid-hidden-bar') as HTMLElement | null;
                    if (hiddenBar) {
                        // 落在折叠条上时使用折叠区间结束时间，即下方第一个可见时间。
                        m = getTimelineMinutes(hiddenBar.dataset.end || hiddenBar.dataset.start);
                    }

                    let nearestMinutes: number | null = null;
                    let nearestDistance = Infinity;
                    for (const slotRow of slotRows) {
                        const r = slotRow.getBoundingClientRect();
                        if (r.height <= 0) continue;
                        const timeCell = slotRow.querySelector<HTMLElement>('.fc-timegrid-slot[data-time]');
                        const rowStartMinutes = getTimelineMinutes(timeCell?.dataset.time);
                        if (rowStartMinutes === null) continue;

                        if (pointY >= r.top && pointY < r.bottom) {
                            if (!hiddenBar) {
                                const frac = r.height > 0 ? (pointY - r.top) / r.height : 0;
                                m = rowStartMinutes + frac * slotDurMin;
                            }
                            break;
                        }

                        const distance = pointY < r.top ? r.top - pointY : pointY - r.bottom;
                        if (distance < nearestDistance) {
                            nearestDistance = distance;
                            nearestMinutes = rowStartMinutes + (pointY >= r.bottom ? slotDurMin : 0);
                        }
                    }

                    if (m === null) {
                        // 表格边缘或折叠间隙：使用纵向距离最近的真实时间槽边界。
                        m = nearestMinutes ?? slotMinMin;
                    }

                    m = Math.max(slotMinMin, Math.min(slotMaxMin - 5, m));

                    startDate = new Date(`${dateStr}T00:00:00`);
                    // 吸附到5分钟步长，避免出现如 19:03 之类的时间
                    m = Math.round(m / 5) * 5;
                    const hh = Math.floor(m / 60);
                    const mm = m % 60;
                    startDate.setHours(hh, mm, 0, 0);
                    // 额外确保秒和毫秒为0，并做一次稳定的吸附
                    startDate = this.snapToMinutes(startDate, 5);
                    isAllDay = false;
                } else {
                    // 月视图或无时间信息：视为全天
                    startDate = new Date(`${dateStr}T00:00:00`);
                    isAllDay = true;
                }

                const durationMinutes = 60; // Default duration for new events
                let endDate: Date;
                if (isAllDay) {
                    // 对于全天事件，FullCalendar 要求 end 为排他日期（next day midnight）
                    // 因此将结束时间设为开始日期的下一天 00:00，避免在后续处理中被减一天后产生比开始早的问题
                    endDate = new Date(startDate.getTime() + 24 * 60 * 60000);
                    endDate.setHours(0, 0, 0, 0);
                } else {
                    endDate = new Date(startDate.getTime() + durationMinutes * 60000);
                    endDate = this.snapToMinutes(endDate, 5);
                }

                if (reminderId) {
                    // 更新已有提醒
                    await this.updateEventTime(reminderId, { event: { start: startDate, end: endDate, allDay: isAllDay } }, false);
                } else if (blockIds.length > 0) {
                    // 创建新任务
                    for (const bid of blockIds) {
                        await this.addItemByBlockId(bid, startDate, isAllDay);
                    }
                }

                // 通知全局提醒更新，触发 ReminderPanel 刷新
                try {
                    window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'calendar' } }));
                } catch (err) {
                    // ignore
                }

                // 刷新日历显示
                await this.refreshEvents();
                // 隐藏指示器
                this.hideDropIndicator();
            } catch (err) {
                console.error("Failed to handle external drop", err);
                showMessage(i18n('operationFailed'));
                this.hideDropIndicator();
            }
        });


        // 更新视图按钮状态
        this.updateViewButtonStates();

        // datesSet 会在 render 后自动触发，无需额外调用 refreshEvents

        // 添加自定义样式

        this.bindUpdateListeners(calendarEl);
    }


    private observeCalendarPopovers(calendarEl: HTMLElement): void {
        if (this.disposed) return;
        // Fix fc-more-popover overflow: when the "+N more" popover appears near the right edge,
        // FullCalendar may position it with a left value that causes it to overflow the container.
        // We use a MutationObserver to detect when the popover appears and clamp its position.
        const popoverObserver = new MutationObserver((mutations) => {
            if (this.disposed) return;
            for (const mutation of mutations) {
                for (const node of Array.from(mutation.addedNodes)) {
                    if (node instanceof HTMLElement) {
                        const popover = node.classList.contains('fc-popover')
                            ? node
                            : node.querySelector?.('.fc-popover');
                        if (popover instanceof HTMLElement) {
                            // Use requestAnimationFrame to ensure styles have been applied
                            this.lifecycle.frame(() => {
                                const containerRect = calendarEl.getBoundingClientRect();
                                const popoverRect = popover.getBoundingClientRect();
                                // If popover overflows the right edge of the calendar container
                                if (popoverRect.right > containerRect.right) {
                                    const currentLeft = parseFloat(popover.style.left) || 0;
                                    const overflow = popoverRect.right - containerRect.right;
                                    const newLeft = Math.max(0, currentLeft - overflow - 4);
                                    popover.style.left = `${newLeft}px`;
                                }
                                // Also ensure it doesn't overflow the left edge
                                if (popoverRect.left < containerRect.left) {
                                    popover.style.left = '4px';
                                }
                            });
                        }
                    }
                }
            }
        });
        popoverObserver.observe(calendarEl, { childList: true, subtree: true });
        this.lifecycle.addCleanup(() => popoverObserver.disconnect());


    }

    private bindUpdateListeners(calendarEl: HTMLElement): void {
        if (this.disposed) return;
        // 监听提醒更新事件
        this.externalReminderUpdatedHandler = (e: Event) => {
            // 获取事件详细信息
            const detail = (e as CustomEvent).detail;

            // 仅忽略当前实例自己触发的刷新事件，允许其它日历实例（如侧栏/页签）互相同步
            if (detail && detail.source === 'calendar' && detail.instanceId === this.calendarViewInstanceId) {
                return;
            }

            this.refreshEvents(false, true);
        };
        this.lifecycle.listen(window, 'reminderUpdated', this.externalReminderUpdatedHandler);

        // 监听设置更新事件
        this.settingUpdateHandler = async (e: Event) => {
            const customEvent = e as CustomEvent;
            const fromSettingPanel = customEvent?.detail?.fromSettingPanel === true;
            await this.updateSettings(fromSettingPanel);
        };
        this.lifecycle.listen(window, 'reminderSettingsUpdated', this.settingUpdateHandler);

        this.externalCalendarConfigUpdatedHandler = async () => {
            await this.updateSettings(true);
        };
        this.lifecycle.listen(window, CALENDAR_CONFIG_UPDATED_EVENT, this.externalCalendarConfigUpdatedHandler);

        // 监听项目颜色更新事件
        this.lifecycle.listen(window, 'projectColorUpdated', () => {
            this.colorCache.clear();
            this.refreshEvents();
        });

        // 监听主题变化
        const themeObserver = new MutationObserver((mutations) => {
            if (this.disposed) return;
            mutations.forEach((mutation) => {
                if (mutation.type === 'attributes' && mutation.attributeName === 'data-theme-mode') {
                    this.refreshEvents();
                }
            });
        });

        themeObserver.observe(document.documentElement, {
            attributes: true,
            attributeFilter: ['data-theme-mode']
        });
        this.lifecycle.addCleanup(() => themeObserver.disconnect());

        // 添加窗口大小变化监听器
        this.addResizeListeners();

        // 添加滚轮缩放监听器
        this.addWheelZoomListener(calendarEl);
    }

    private async renderProjectFilterCheckboxes(container: HTMLElement, button: HTMLButtonElement) {
        if (this.disposed) return;
        try {
            if (!this.projectFilterPopup || (this.projectFilterPopup as any).container !== container) {
                this.projectFilterPopup = new ProjectSelectorPopup({
                    plugin: this.plugin,
                    container: container,
                    isMultiSelect: true,
                    selectedIds: this.currentProjectFilter,
                    excludeArchived: true,
                    includeNoProject: true,
                    maxListHeight: 'min(250px, 50vh)',
                    onChange: async (selectedIds) => {
                        this.currentProjectFilter = selectedIds;
                        this.updateProjectFilterButtonText(button);
                        this.refreshEvents();
                    }
                });
                await this.projectFilterPopup.initialize();
                if (this.disposed) return;
            } else {
                this.projectFilterPopup.updateSelection(this.currentProjectFilter);
            }
        } catch (error) {
            console.error("Failed to render project filter", error);
        }
    }

    private async renderCategoryFilterCheckboxes(container: HTMLElement, button: HTMLButtonElement) {
        if (this.disposed) return;
        try {
            const categories = this.categoryManager.getCategories();
            const categoryIds = categories.map(c => c.id);
            categoryIds.push('none'); // 添加"无分类"标识

            container.innerHTML = '';

            // 添加"全选/取消全选"按钮
            const selectAllBtn = document.createElement('button');
            selectAllBtn.className = 'b3-button b3-button--text';
            selectAllBtn.style.width = '100%';
            selectAllBtn.style.marginBottom = '8px';

            const isAllSelected = this.currentCategoryFilter.has('all');
            selectAllBtn.textContent = isAllSelected ? (i18n("deselectAll") || "取消全选") : (i18n("selectAll") || "全选");

            selectAllBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (this.currentCategoryFilter.has('all')) {
                    this.currentCategoryFilter = new Set();
                } else {
                    this.currentCategoryFilter = new Set(['all']);
                }
                this.updateCategoryFilterButtonText(button);
                this.renderCategoryFilterCheckboxes(container, button);
                this.refreshEvents();
            });
            container.appendChild(selectAllBtn);

            const divider = document.createElement('div');
            divider.style.borderTop = '1px solid var(--b3-border-color)';
            divider.style.margin = '8px 0';
            container.appendChild(divider);

            const createCheckboxItem = (id: string, name: string, icon: string = '') => {
                const item = document.createElement('label');
                item.style.display = 'flex';
                item.style.alignItems = 'center';
                item.style.padding = '4px 8px';
                item.style.cursor = 'pointer';
                item.style.userSelect = 'none';

                const checkbox = document.createElement('input');
                checkbox.type = 'checkbox';
                checkbox.style.marginRight = '8px';
                checkbox.checked = this.currentCategoryFilter.has('all') || this.currentCategoryFilter.has(id);

                checkbox.addEventListener('change', (e) => {
                    e.stopPropagation();
                    if (checkbox.checked) {
                        this.currentCategoryFilter.delete('all');
                        this.currentCategoryFilter.add(id);

                        // 检查是否所有项都被勾选了
                        let allChecked = true;
                        for (const cid of categoryIds) {
                            if (!this.currentCategoryFilter.has(cid)) {
                                allChecked = false;
                                break;
                            }
                        }
                        if (allChecked) {
                            this.currentCategoryFilter = new Set(['all']);
                            this.renderCategoryFilterCheckboxes(container, button);
                        }
                    } else {
                        if (this.currentCategoryFilter.has('all')) {
                            this.currentCategoryFilter = new Set(categoryIds);
                        }
                        this.currentCategoryFilter.delete(id);
                    }
                    this.updateCategoryFilterButtonText(button);
                    this.refreshEvents();
                });

                const label = document.createElement('span');
                label.textContent = `${icon}${name}`;

                item.appendChild(checkbox);
                item.appendChild(label);
                return item;
            };

            // 首先添加"无分类"
            container.appendChild(createCheckboxItem('none', i18n("noCategory") || "无分类", '🚫 '));

            if (categories && categories.length > 0) {
                categories.forEach(category => {
                    container.appendChild(createCheckboxItem(category.id, category.name, category.icon || ''));
                });
            }
        } catch (error) {
            console.error("Failed to render category filter", error);
        }
    }

    private updateProjectFilterButtonText(button: HTMLButtonElement) {
        const textSpan = button.querySelector('.filter-button-text');
        if (!textSpan) return;

        if (this.currentProjectFilter.has('all')) {
            textSpan.textContent = i18n("allProjects") || "全部项目";
        } else if (this.currentProjectFilter.size === 0) {
            textSpan.textContent = i18n("noProjectSelected");
        } else if (this.currentProjectFilter.size === 1) {
            const projectId = Array.from(this.currentProjectFilter)[0];
            if (projectId === 'none') {
                textSpan.textContent = i18n("noProject") || "无项目";
            } else {
                const projectName = this.projectManager.getProjectName(projectId);
                textSpan.textContent = projectName || i18n("unnamedProject") || "未命名项目";
            }
        } else {
            const count = this.currentProjectFilter.size;
            textSpan.textContent = `${count} ${i18n("projectsSelected") || "个项目"}`;
        }
        this.syncFilterControls?.();
    }

    private updateCategoryFilterButtonText(button: HTMLButtonElement) {
        const textSpan = button.querySelector('.filter-button-text');
        if (!textSpan) return;

        if (this.currentCategoryFilter.has('all')) {
            textSpan.textContent = i18n("allCategories") || "全部分类";
        } else if (this.currentCategoryFilter.size === 0) {
            textSpan.textContent = i18n("noCategorySelected");
        } else if (this.currentCategoryFilter.size === 1) {
            const categoryId = Array.from(this.currentCategoryFilter)[0];
            if (categoryId === 'none') {
                textSpan.textContent = i18n("noCategory") || "无分类";
            } else {
                const category = this.categoryManager.getCategoryById(categoryId);
                textSpan.textContent = category ? (category.icon ? `${category.icon} ${category.name}` : category.name) : (i18n("unnamedCategory") || "未命名分类");
            }
        } else {
            const count = this.currentCategoryFilter.size;
            textSpan.textContent = `${count} ${i18n("categoriesSelected") || "个分类"}`;
        }
        this.syncFilterControls?.();
    }


    private async showCategoryManageDialog() {
        const categoryDialog = new CategoryManageDialog(this.plugin, async () => {
            // 分类更新后重新渲染分类筛选器和事件
            const categoryButton = this.container.querySelector<HTMLButtonElement>('.calendar-category-filter button');
            const categoryDropdown = this.filterDropdowns?.category;
            if (categoryDropdown && categoryButton) {
                await this.renderCategoryFilterCheckboxes(categoryDropdown, categoryButton);
            }
            this.refreshEvents();
            window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'calendar' } }));
        });
        categoryDialog.show();
    }

    private showProjectColorDialog() {
        const projectColorDialog = new ProjectColorDialog(() => {
            this.refreshEvents();
        });
        projectColorDialog.show();
    }

    private addResizeListeners() {
        if (this.disposed) return;
        this.resizeCleanup?.();
        // 窗口大小变化监听器
        const handleResize = () => {
            this.debounceResize();
        };

        this.lifecycle.listen(window, 'resize', handleResize);

        // 使用 ResizeObserver 监听容器大小变化
        if (typeof ResizeObserver !== 'undefined') {
            this.resizeObserver = new ResizeObserver(() => {
                this.debounceResize();
            });
            this.resizeObserver.observe(this.container);
        }

        // 监听标签页切换和显示事件
        const handleVisibilityChange = () => {
            if (!document.hidden && this.isCalendarVisible()) {
                this.debounceResize();
            }
        };

        this.lifecycle.listen(document, 'visibilitychange', handleVisibilityChange);

        // 清理函数
        const cleanup = () => {
            window.removeEventListener('resize', handleResize);
            document.removeEventListener('visibilitychange', handleVisibilityChange);
            if (this.resizeObserver) {
                this.resizeObserver.disconnect();
            }
            if (this.resizeTimeout) {
                this.lifecycle.clearTimeout(this.resizeTimeout);
            }
            // 清理提示框超时
            if (this.hideTooltipTimeout) {
                this.lifecycle.clearTimeout(this.hideTooltipTimeout);
            }
            // 清理提示框显示延迟超时
            if (this.tooltipShowTimeout) {
                this.lifecycle.clearTimeout(this.tooltipShowTimeout);
            }
            // 清理设置更新监听
            if (this.settingUpdateHandler) {
                window.removeEventListener('reminderSettingsUpdated', this.settingUpdateHandler);
            }
            if (this.externalCalendarConfigUpdatedHandler) {
                window.removeEventListener(CALENDAR_CONFIG_UPDATED_EVENT, this.externalCalendarConfigUpdatedHandler);
            }
            if (this.dragHandleEl) {
                this.dragHandleEl.remove();
                this.dragHandleEl = null;
            }
        };

        // 将清理函数绑定到容器，以便在组件销毁时调用
        this.resizeCleanup = this.lifecycle.addCleanup(cleanup);
        (this.container as any)._calendarCleanup = this.resizeCleanup;
    }

    private debounceResize() {
        if (this.disposed) return;
        if (this.resizeTimeout) {
            this.lifecycle.clearTimeout(this.resizeTimeout);
        }

        this.resizeTimeout = this.lifecycle.timeout(() => {
            if (this.filterDropdowns) Object.values(this.filterDropdowns).forEach(menu => menu.style.display = 'none');
            if (this.displaySettingsDropdown) {
                this.displaySettingsDropdown.style.display = 'none';
            }
            // 窗口/面板大小变化时关闭下拉菜单，避免 fixed 定位的菜单停留在错误位置
            this.container?.querySelectorAll('.filter-dropdown-menu').forEach((el) => {
                (el as HTMLElement).style.display = 'none';
            });

            if (this.calendar && this.isCalendarVisible()) {
                try {
                    // 仅更新尺寸即可；调用 render() 容易与 refreshEvents/datesSet 形成渲染循环
                    this.calendar.updateSize();
                } catch (error) {
                    console.error("Failed to rerender calendar:", error);
                }
            }
        }, 100);
    }

    private isCalendarVisible(): boolean {
        // 检查容器是否可见
        const containerRect = this.container.getBoundingClientRect();
        const isVisible = containerRect.width > 0 && containerRect.height > 0;

        // 检查容器是否在视口中或父级容器是否可见
        const style = window.getComputedStyle(this.container);
        const isDisplayed = style.display !== 'none' && style.visibility !== 'hidden';

        return isVisible && isDisplayed;
    }

    private getLunarInfo(date: Date) {
        const solar = Solar.fromYmd(date.getFullYear(), date.getMonth() + 1, date.getDate());
        const lunar = solar.getLunar();
        const lunarText = lunar.getDayInChinese();
        const festival = lunar.getFestivals()[0] || solar.getFestivals()[0] || lunar.getJieQi() || "";
        const displayLunar = festival ? festival : lunarText;
        const isFestival = !!festival;
        const fullLunarDate = getLocaleTag().startsWith('zh')
            ? lunar.getMonthInChinese() + '月' + lunar.getDayInChinese()
            : new Intl.DateTimeFormat(`${getLocaleTag()}-u-ca-chinese`, { month: 'long', day: 'numeric' }).format(date);
        return { displayLunar, isFestival, dateNum: date.getDate(), fullLunarDate, festivalName: festival };
    }



    private handleEventMouseEnter(event: MouseEvent, calendarEvent: any) {
        if (this.isDragging) return;
        const latestCalendarEvent = this.resolveLatestCalendarEvent(calendarEvent);
        // 当鼠标进入事件元素时，安排显示提示框
        // 如果已经有一个计划中的显示，则取消它
        if (this.tooltipShowTimeout) {
            this.lifecycle.clearTimeout(this.tooltipShowTimeout);
        }
        // 如果隐藏计时器正在运行，也取消它
        if (this.hideTooltipTimeout) {
            this.lifecycle.clearTimeout(this.hideTooltipTimeout);
            this.hideTooltipTimeout = null;
        }

        this.tooltipShowTimeout = this.lifecycle.timeout(() => {
            this.showEventTooltip(event, latestCalendarEvent);
        }, 500); // 500ms延迟显示
    }

    private handleEventMouseLeave() {
        // 当鼠标离开事件元素时，安排隐藏提示框
        // 如果显示计时器正在运行，取消它
        if (this.tooltipShowTimeout) {
            this.lifecycle.clearTimeout(this.tooltipShowTimeout);
            this.tooltipShowTimeout = null;
        }

        // 安排隐藏
        this.hideTooltipTimeout = this.lifecycle.timeout(() => {
            this.hideEventTooltip();
        }, 300); // 300ms延迟隐藏
    }

    private normalizeReminderTimeTaskEvent(calendarEvent: any): any {
        if (calendarEvent?.extendedProps?.type !== 'reminderTime') {
            return calendarEvent;
        }

        return {
            ...calendarEvent,
            id: calendarEvent.extendedProps.sourceEventId || calendarEvent.id,
            title: calendarEvent.extendedProps.eventTitle || calendarEvent.title,
            extendedProps: {
                ...calendarEvent.extendedProps,
                type: undefined
            }
        };
    }

    private getReminderTimeEventIndex(calendarEvent: any): number {
        const eventId = String(calendarEvent?.id || '');
        const matched = eventId.match(/__reminder__(\d+)(?:_d\d+)?$/);
        if (!matched) return -1;
        return Number.parseInt(matched[1], 10);
    }

    private async convertReminderTimeEvent(event: any): Promise<void> {
        const props = event.extendedProps;
        const parentId = props.originalId;
        if (!parentId || !event.start || props.isSubscribed || this.reminderConversionsInProgress.has(parentId)) return;
        this.reminderConversionsInProgress.add(parentId);
        try {
            const data = await this.plugin.loadReminderData(true);
            const parent = data[parentId];
            const instanceDate = props.isRepeated ? parseReminderInstanceId(props.sourceEventId)?.instanceDate : undefined;
            const state = instanceDate ? getRepeatInstanceState(parent, instanceDate) : undefined;
            const times = getInstanceField(state, 'reminderTimes', parent?.reminderTimes);
            const index = this.getReminderTimeEventIndex(event);
            const legacy = props.legacyReminderTime;
            const entry = legacy ? parent?.customReminderTime : times?.[index];
            if (!parent || parent.isSubscribed || Boolean(parent.repeat?.enabled) !== Boolean(props.isRepeated) ||
                (props.isRepeated && (!instanceDate || state?.deleted || state?.date === null || parent.repeat?.excludeDates?.includes(instanceDate))) ||
                !entry || JSON.stringify([times, parent.customReminderTime]) !== props.reminderTimeSource) {
                showMessage(i18n('taskSaveConflict'));
                return;
            }

            const { dateStr, timeStr } = getLocalDateTime(event.start);
            const schedule = getReminderSubtaskSchedule({
                time: timeStr,
                endTime: props.reminderEndAt,
                note: props.reminderTimeNote
            }, dateStr);
            if (!schedule) {
                showMessage(i18n('operationFailed'));
                return;
            }

            const undo = new TaskActionUndo(this.plugin, data);
            const remaining = Array.isArray(times) ? [...times] : [];
            if (typeof entry === 'object' && entry.everyDay) {
                remaining[index] = { ...entry, overrides: { ...entry.overrides, [dateStr]: { deleted: true } } };
            } else if (!legacy) {
                remaining.splice(index, 1);
            }
            if (instanceDate) {
                patchRepeatInstanceState(parent, instanceDate, { reminderTimes: remaining });
            } else {
                parent.reminderTimes = remaining.length > 0 ? remaining : undefined;
                if (legacy || remaining.length === 0) delete parent.customReminderTime;
            }

            const effectiveParent = { ...parent, ...state };
            const child = addReminderSubtask(data, effectiveParent, props.isRepeated ? props.sourceEventId : parentId, schedule);
            await undo.save(data);
            undo.show(i18n('reminderTimeConvertedToSubtask'));
            window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'calendar' } }));
            await Promise.allSettled([
                this.refreshEvents(),
                this.plugin.updateMobileNotification(parent),
                this.plugin.updateMobileNotification(child)
            ]);
        } catch (error) {
            console.error('Failed to convert reminder time to subtask:', error);
            showMessage(i18n('operationFailed'));
        } finally {
            this.reminderConversionsInProgress.delete(parentId);
        }
    }

    private serializeHabitReminderTimeEntries(entries: Array<{ time: string; endTime?: string; note?: string }>): Array<string | { time: string; endTime?: string; note?: string }> {
        return entries
            .filter((item) => item && typeof item.time === 'string' && item.time.trim())
            .map((item) => {
                const time = item.time.trim();
                const endTime = typeof item.endTime === 'string' ? item.endTime.trim() : '';
                const note = typeof item.note === 'string' ? item.note.trim() : '';
                return note || endTime ? { time, endTime: endTime || undefined, note: note || undefined } : time;
            });
    }

    private isSameHabitReminderTimeEntries(
        left: Array<{ time: string; endTime?: string; note?: string }>,
        right: Array<{ time: string; endTime?: string; note?: string }>
    ): boolean {
        if (left.length !== right.length) return false;
        return left.every((item, index) => {
            const other = right[index];
            return !!other &&
                item.time === other.time &&
                (item.endTime || '') === (other.endTime || '') &&
                (item.note || '') === (other.note || '');
        });
    }

    private extractSiYuanBlockIds(value: unknown): string[] {
        if (typeof value !== 'string' || !value) return [];
        const matches = value.match(/\b\d{14}-[a-z0-9]{7}\b/gi) || [];
        return [...new Set(matches)];
    }

    private async updateHabitReminderTimeEvent(info: any) {
        const reminderIndex = this.getReminderTimeEventIndex(info.event);
        if (reminderIndex < 0) {
            info.revert();
            return;
        }

        try {
            const habitData = await this.plugin.loadHabitData();
            const habitId = info.event.extendedProps.habitId;
            const targetDate = info.event.extendedProps.date;
            const habit = habitData?.[habitId];
            if (!habit || !targetDate) {
                throw new Error(i18n("habitDataMissing"));
            }

            const oldHabitSnapshot = JSON.parse(JSON.stringify(habit));
            const resolvedReminderTimes = getHabitReminderTimesForDate(habit, targetDate);
            if (!resolvedReminderTimes[reminderIndex]) {
                throw new Error(i18n("habitReminderIndexMissing"));
            }

            let newStartDate = info.event.start;
            let newEndDate = info.event.end;
            if (newStartDate) {
                newStartDate = this.snapToMinutes(newStartDate, 5);
            }
            if (newEndDate) {
                newEndDate = this.snapToMinutes(newEndDate, 5);
            } else if (newStartDate) {
                newEndDate = new Date(newStartDate.getTime() + 15 * 60 * 1000);
                newEndDate = this.snapToMinutes(newEndDate, 5);
            }
            if (!newStartDate) {
                throw new Error(i18n("habitReminderStartMissing"));
            }

            const { timeStr: startTimeStr } = getLocalDateTime(newStartDate);
            const { timeStr: endTimeStr } = newEndDate ? getLocalDateTime(newEndDate) : { timeStr: null };
            if (!startTimeStr) {
                throw new Error(i18n("habitReminderStartMissing"));
            }

            const updatedReminderTimes = resolvedReminderTimes.map((item) => ({ ...item }));
            const previousEntry = resolvedReminderTimes[reminderIndex];
            const oldDuration = info.oldEvent?.start && info.oldEvent?.end
                ? info.oldEvent.end.getTime() - info.oldEvent.start.getTime()
                : null;
            const newDuration = newStartDate && newEndDate
                ? newEndDate.getTime() - newStartDate.getTime()
                : null;
            const shouldPersistEndTime = !!previousEntry?.endTime || (!!oldDuration && !!newDuration && oldDuration !== newDuration);
            let normalizedEndTime = shouldPersistEndTime && endTimeStr ? endTimeStr : undefined;
            if (normalizedEndTime && normalizedEndTime === startTimeStr && newDuration && newDuration > 0) {
                const clampedEnd = new Date(newStartDate.getTime() + Math.min(newDuration, 23 * 60 * 60 * 1000 + 55 * 60 * 1000));
                normalizedEndTime = getLocalDateTime(clampedEnd).timeStr;
            }
            updatedReminderTimes[reminderIndex] = {
                ...updatedReminderTimes[reminderIndex],
                time: startTimeStr,
                endTime: normalizedEndTime
            };

            if (!habit.reminderTimeModifications) {
                habit.reminderTimeModifications = {};
            }

            const baseReminderTimes = getHabitReminderTimes(habit);
            if (this.isSameHabitReminderTimeEntries(updatedReminderTimes, baseReminderTimes)) {
                delete habit.reminderTimeModifications[targetDate];
            } else {
                habit.reminderTimeModifications[targetDate] = {
                    reminderTimes: this.serializeHabitReminderTimeEntries(updatedReminderTimes),
                    modifiedAt: getLocalDateString(new Date())
                };
            }

            if (habit.reminderTimeModifications && Object.keys(habit.reminderTimeModifications).length === 0) {
                delete habit.reminderTimeModifications;
            }

            habit.updatedAt = getLocalDateTimeString(new Date());
            habitData[habitId] = habit;
            await this.plugin.saveHabitData(habitData);

            if (this.plugin?.updateMobileNotification) {
                try {
                    await this.plugin.updateMobileNotification(habit, oldHabitSnapshot, 7);
                } catch (e) {
                    console.warn("Failed to update habit mobile notifications:", e);
                }
            }

            await this.refreshEvents(true);
            window.dispatchEvent(new CustomEvent('habitUpdated'));
            window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'calendar' } }));
            showMessage(i18n("instanceTimeUpdated") || '提醒时间已更新');
        } catch (error) {
            console.error("Failed to update habit reminder time:", error);
            showMessage(i18n("operationFailed"));
            info.revert();
        }
    }

    private async updateHabitCheckInTimeEvent(info: any) {
        try {
            const habitData = await this.plugin.loadHabitData();
            const habitId = info.event.extendedProps.habitId;
            const targetDate = info.event.extendedProps.date;
            const checkInIndex = info.event.extendedProps.checkInIndex;
            const habit = habitData?.[habitId];
            if (!habit || !targetDate || typeof checkInIndex !== 'number') {
                throw new Error(i18n("habitCheckInDataMissing"));
            }

            const checkIn = habit.checkIns?.[targetDate];
            if (!checkIn) {
                throw new Error(i18n("habitCheckInRecordMissing"));
            }

            // 获取打卡条目
            const entries = Array.isArray(checkIn.entries) ? checkIn.entries : [];
            if (!entries[checkInIndex]) {
                throw new Error(i18n("habitCheckInIndexMissing"));
            }

            let newStartDate = info.event.start;
            if (newStartDate) {
                newStartDate = this.snapToMinutes(newStartDate, 5);
            }
            if (!newStartDate) {
                throw new Error(i18n("habitCheckInStartMissing"));
            }

            const { dateStr: newDateStr, timeStr: newTimeStr } = getLocalDateTime(newStartDate);
            if (!newTimeStr) {
                throw new Error(i18n("habitCheckInTimeMissing"));
            }

            // 更新打卡条目的 timestamp (格式: "YYYY-MM-DD HH:mm")
            const newTimestamp = `${newDateStr} ${newTimeStr}`;
            const previousEntry = { ...entries[checkInIndex] } as HabitMemoCheckInEntry;
            entries[checkInIndex] = {
                ...entries[checkInIndex],
                timestamp: newTimestamp
            } as HabitMemoCheckInEntry;

            const emojiConfig = Array.isArray(habit.checkInEmojis)
                ? habit.checkInEmojis.find((item: any) => item.emoji === entries[checkInIndex].emoji && (!entries[checkInIndex].meaning || item.meaning === entries[checkInIndex].meaning))
                || habit.checkInEmojis.find((item: any) => item.emoji === entries[checkInIndex].emoji)
                : undefined;
            await syncHabitMemoBlock({
                habit,
                entry: entries[checkInIndex] as HabitMemoCheckInEntry,
                emojiConfig: emojiConfig as HabitMemoEmojiConfig | undefined,
                previousEntry
            });

            // 更新 checkIn 数据
            checkIn.entries = entries;
            checkIn.timestamp = entries[entries.length - 1]?.timestamp || checkIn.timestamp;

            habit.updatedAt = getLocalDateTimeString(new Date());
            habitData[habitId] = habit;
            await this.plugin.saveHabitData(habitData);

            await this.refreshEvents(true);
            window.dispatchEvent(new CustomEvent('habitUpdated'));
            window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'calendar' } }));
            showMessage(i18n("habitCheckInTimeUpdated") || '打卡时间已更新');
        } catch (error) {
            console.error("Failed to update habit check-in time:", error);
            showMessage(i18n("operationFailed"));
            info.revert();
        }
    }

    private async updateReminderTimeEvent(info: any) {
        const reminderIndex = this.getReminderTimeEventIndex(info.event);
        if (reminderIndex < 0) {
            info.revert();
            return;
        }

        try {
            const reminderData = await getAllReminders(this.plugin);
            const originalReminderId = info.event.extendedProps.originalId;
            const sourceEventId = info.event.extendedProps.sourceEventId || '';
            const isRepeated = !!info.event.extendedProps.isRepeated;

            let newStartDate = info.event.start;
            let newEndDate = info.event.end;

            if (newStartDate) {
                newStartDate = this.snapToMinutes(newStartDate, 5);
            }

            if (newEndDate) {
                newEndDate = this.snapToMinutes(newEndDate, 5);
            } else if (newStartDate) {
                const fallbackDuration = info.oldEvent?.end && info.oldEvent?.start
                    ? info.oldEvent.end.getTime() - info.oldEvent.start.getTime()
                    : 15 * 60 * 1000;
                newEndDate = new Date(newStartDate.getTime() + fallbackDuration);
                newEndDate = this.snapToMinutes(newEndDate, 5);
            }

            if (!newStartDate || !newEndDate) {
                throw new Error(i18n("reminderEventRangeMissing"));
            }

            const { dateStr: startDateStr, timeStr: startTimeStr } = getLocalDateTime(newStartDate);
            const { dateStr: endDateStr, timeStr: endTimeStr } = getLocalDateTime(newEndDate);
            if (!startTimeStr) {
                throw new Error(i18n("reminderEventStartMissing"));
            }

            if (isRepeated) {
                const originalReminder = reminderData[originalReminderId];
                if (!originalReminder) {
                    throw new Error(i18n("repeatTaskDataMissing"));
                }

                const parsedSource = parseReminderInstanceId(sourceEventId);
                const instanceDate = parsedSource?.instanceDate || info.event.extendedProps.date;
                if (!instanceDate) {
                    throw new Error(i18n("repeatInstanceDateMissing"));
                }

                const existingState = getRepeatInstanceState(originalReminder, instanceDate);
                const reminderTimesSource = getInstanceField(existingState, 'reminderTimes', originalReminder.reminderTimes);
                const reminderTimes = Array.isArray(reminderTimesSource) ? JSON.parse(JSON.stringify(reminderTimesSource)) : [];

                if (!reminderTimes[reminderIndex]) {
                    throw new Error(i18n("reminderIndexMissing"));
                }

                const entry = reminderTimes[reminderIndex];
                const isEveryDay = typeof entry === 'object' && entry !== null ? !!entry.everyDay : false;

                if (isEveryDay) {
                    const isAlreadyOverridden = typeof entry === 'object' && entry !== null && entry.overrides?.[startDateStr];
                    let result: 'single' | 'all' | 'cancel' = 'single';
                    if (!isAlreadyOverridden) {
                        result = await this.askApplyToAllDays();
                        if (result === 'cancel') {
                            info.revert();
                            return;
                        }
                    }

                    let targetEntry = typeof entry === 'string' ? { time: entry, everyDay: true } : { ...entry };
                    if (result === 'single') {
                        const overrides = targetEntry.overrides ? { ...targetEntry.overrides } : {};
                        overrides[startDateStr] = {
                            time: startTimeStr,
                            endTime: endTimeStr || undefined
                        };
                        targetEntry.overrides = overrides;
                    } else {
                        targetEntry.time = startTimeStr;
                        targetEntry.endTime = endTimeStr || undefined;
                    }
                    reminderTimes[reminderIndex] = targetEntry;
                } else {
                    let targetEntry = typeof entry === 'string' ? { time: entry } : { ...entry };
                    targetEntry.time = `${startDateStr}T${startTimeStr}`;
                    targetEntry.endTime = endTimeStr ? `${endDateStr}T${endTimeStr}` : undefined;
                    reminderTimes[reminderIndex] = targetEntry;
                }

                patchRepeatInstanceState(originalReminder, instanceDate, { reminderTimes: reminderTimes });

                await saveReminders(this.plugin, reminderData);
                if (this.plugin?.updateMobileNotification) {
                    try {
                        await this.plugin.updateMobileNotification(originalReminder);
                    } catch (e) {
                        console.warn("Failed to update recurring reminder mobile notifications:", e);
                    }
                }
            } else {
                const reminder = reminderData[originalReminderId || sourceEventId || info.event.id];
                if (!reminder) {
                    throw new Error(i18n("reminderDataNotExist"));
                }

                const reminderTimesSource = reminder.reminderTimes;
                const reminderTimes = Array.isArray(reminderTimesSource) ? JSON.parse(JSON.stringify(reminderTimesSource)) : [];

                if (!reminderTimes[reminderIndex]) {
                    throw new Error(i18n("reminderIndexMissing"));
                }

                const entry = reminderTimes[reminderIndex];
                const isEveryDay = typeof entry === 'object' && entry !== null ? !!entry.everyDay : false;

                if (isEveryDay) {
                    const isAlreadyOverridden = typeof entry === 'object' && entry !== null && entry.overrides?.[startDateStr];
                    let result: 'single' | 'all' | 'cancel' = 'single';
                    if (!isAlreadyOverridden) {
                        result = await this.askApplyToAllDays();
                        if (result === 'cancel') {
                            info.revert();
                            return;
                        }
                    }

                    let targetEntry = typeof entry === 'string' ? { time: entry, everyDay: true } : { ...entry };
                    if (result === 'single') {
                        const overrides = targetEntry.overrides ? { ...targetEntry.overrides } : {};
                        overrides[startDateStr] = {
                            time: startTimeStr,
                            endTime: endTimeStr || undefined
                        };
                        targetEntry.overrides = overrides;
                    } else {
                        targetEntry.time = startTimeStr;
                        targetEntry.endTime = endTimeStr || undefined;
                    }
                    reminderTimes[reminderIndex] = targetEntry;
                } else {
                    let targetEntry = typeof entry === 'string' ? { time: entry } : { ...entry };
                    targetEntry.time = `${startDateStr}T${startTimeStr}`;
                    targetEntry.endTime = endTimeStr ? `${endDateStr}T${endTimeStr}` : undefined;
                    reminderTimes[reminderIndex] = targetEntry;
                }

                reminder.reminderTimes = reminderTimes;
                await saveReminders(this.plugin, reminderData);
                if (this.plugin?.updateMobileNotification) {
                    try {
                        await this.plugin.updateMobileNotification(reminder);
                    } catch (e) {
                        console.warn("Failed to update reminder mobile notifications:", e);
                    }
                }
            }

            await this.refreshEvents();
            window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'calendar' } }));
            showMessage(i18n("instanceTimeUpdated") || '提醒时间已更新');
        } catch (error) {
            console.error("Failed to update reminder time:", error);
            showMessage(i18n("operationFailed"));
            info.revert();
        }
    }

    private async deleteReminderTimeEvent(calendarEvent: any) {
        const reminderIndex = this.getReminderTimeEventIndex(calendarEvent);
        if (reminderIndex < 0) return;

        try {
            let reminderData = await getAllReminders(this.plugin);
            const originalReminderId = calendarEvent.extendedProps.originalId;
            const sourceEventId = calendarEvent.extendedProps.sourceEventId || '';
            const isRepeated = !!calendarEvent.extendedProps.isRepeated;
            const { dateStr } = getLocalDateTime(calendarEvent.start);

            let isEveryDay = false;
            let reminder: any = null;
            let originalReminder: any = null;
            let reminderTimes: any[] = [];
            let instanceDate = '';

            if (isRepeated) {
                originalReminder = reminderData[originalReminderId];
                if (originalReminder) {
                    const parsedSource = parseReminderInstanceId(sourceEventId);
                    instanceDate = parsedSource?.instanceDate || calendarEvent.extendedProps.date;
                    if (instanceDate) {
                        const existingState = getRepeatInstanceState(originalReminder, instanceDate);
                        const reminderTimesSource = getInstanceField(existingState, 'reminderTimes', originalReminder.reminderTimes);
                        reminderTimes = Array.isArray(reminderTimesSource) ? JSON.parse(JSON.stringify(reminderTimesSource)) : [];
                        const entry = reminderTimes[reminderIndex];
                        isEveryDay = typeof entry === 'object' && entry !== null ? !!entry.everyDay : false;
                    }
                }
            } else {
                reminder = reminderData[originalReminderId || sourceEventId || calendarEvent.id];
                if (reminder) {
                    const reminderTimesSource = reminder.reminderTimes;
                    reminderTimes = Array.isArray(reminderTimesSource) ? JSON.parse(JSON.stringify(reminderTimesSource)) : [];
                    const entry = reminderTimes[reminderIndex];
                    isEveryDay = typeof entry === 'object' && entry !== null ? !!entry.everyDay : false;
                }
            }

            const performDelete = async (shouldDeleteAll: boolean) => {
                // 确认框打开期间可能有其他编辑；重读数据并确认仍在删除同一个提醒时间。
                const latestData = await getAllReminders(this.plugin);
                const latestReminder = latestData[originalReminderId || sourceEventId || calendarEvent.id];
                const latestState = isRepeated ? getRepeatInstanceState(latestReminder, instanceDate) : undefined;
                const latestTimes = isRepeated
                    ? getInstanceField(latestState, 'reminderTimes', latestReminder?.reminderTimes)
                    : latestReminder?.reminderTimes;
                if (!latestReminder || !Array.isArray(latestTimes) ||
                    JSON.stringify(latestTimes[reminderIndex]) !== JSON.stringify(reminderTimes[reminderIndex])) {
                    showMessage(i18n("operationFailed"));
                    return;
                }
                reminderData = latestData;
                originalReminder = isRepeated ? latestReminder : null;
                reminder = isRepeated ? null : latestReminder;
                reminderTimes = JSON.parse(JSON.stringify(latestTimes));
                const undo = new TaskActionUndo(this.plugin, reminderData);
                if (isRepeated) {
                    if (!originalReminder) return;
                    if (shouldDeleteAll) {
                        reminderTimes.splice(reminderIndex, 1);
                    } else {
                        const entry = reminderTimes[reminderIndex];
                        let targetEntry = typeof entry === 'string' ? { time: entry, everyDay: true } : { ...entry };
                        const overrides = targetEntry.overrides ? { ...targetEntry.overrides } : {};
                        overrides[dateStr] = { deleted: true };
                        targetEntry.overrides = overrides;
                        reminderTimes[reminderIndex] = targetEntry;
                    }

                    patchRepeatInstanceState(originalReminder, instanceDate, { reminderTimes: reminderTimes });
                    await undo.save(reminderData);
                    if (this.plugin?.updateMobileNotification) {
                        try {
                            await this.plugin.updateMobileNotification(originalReminder);
                        } catch (e) {
                            console.warn("Failed to update mobile notifications after deleting recurring reminder:", e);
                        }
                    }
                } else {
                    if (!reminder) return;
                    if (shouldDeleteAll) {
                        reminderTimes.splice(reminderIndex, 1);
                        if (reminderTimes.length > 0) {
                            reminder.reminderTimes = reminderTimes;
                        } else {
                            delete reminder.reminderTimes;
                        }
                    } else {
                        const entry = reminderTimes[reminderIndex];
                        let targetEntry = typeof entry === 'string' ? { time: entry, everyDay: true } : { ...entry };
                        const overrides = targetEntry.overrides ? { ...targetEntry.overrides } : {};
                        overrides[dateStr] = { deleted: true };
                        targetEntry.overrides = overrides;
                        reminderTimes[reminderIndex] = targetEntry;
                        reminder.reminderTimes = reminderTimes;
                    }

                    await undo.save(reminderData);
                    if (this.plugin?.updateMobileNotification) {
                        try {
                            await this.plugin.updateMobileNotification(reminder);
                        } catch (e) {
                            console.warn("Failed to update mobile notifications after deleting reminder:", e);
                        }
                    }
                }

                const targetEvent = this.calendar.getEventById(calendarEvent.id);
                if (targetEvent) {
                    targetEvent.remove();
                }

                await this.refreshEvents();
                window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'calendar' } }));
                undo.show(i18n("deleteSuccess"));
            };

            if (isEveryDay) {
                const result = await this.askDeleteEveryDayReminder();
                if (result === 'cancel') return;
                await performDelete(result === 'all');
            } else {
                await confirm(
                    i18n("deleteReminderTime") || "删除此提醒时间",
                    i18n("confirmDeleteReminder", { title: calendarEvent.title }),
                    async () => {
                        await performDelete(true);
                    }
                );
            }

        } catch (error) {
            console.error("Failed to delete reminder time:", error);
            showMessage(i18n("operationFailed"));
        }
    }

    private isMobileCalendarClient(): boolean {
        return getFrontend().endsWith('mobile') || this.plugin?.isInMobileApp === true;
    }

    private triggerMobileTouchHaptic(): void {
        if (!this.isMobileCalendarClient()) return;
        try {
            if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
                navigator.vibrate(10);
            }
        } catch {
            // ignore vibration errors
        }
    }

    private cancelMobileEventContextMenuTimer(): void {
        if (this.mobileEventContextTimer) {
            this.lifecycle.clearTimeout(this.mobileEventContextTimer);
            this.mobileEventContextTimer = 0;
        }
        const session = this.mobileEventTouchSession;
        // 长按后松手仍可能合成 click，避免按住超过菜单抑制时间后又弹出信息卡。
        if (session?.menuOpened) this.suppressCalendarClickUntil = Date.now() + 600;
        this.mobileEventTouchSession = null;
        session?.cleanupTarget?.();
    }

    private getSelectedCalendarEventInstanceId(): string {
        return (this.calendar as any)?.currentData?.eventSelection || '';
    }

    private keepMobileEventSelected(eventId: string, durationMs = 6000): void {
        if (!eventId) return;
        this.mobileSelectedEventId = eventId;
        this.mobileSelectedEventUntil = Date.now() + durationMs;
        if (this.mobileSelectionExpireTimer) {
            this.lifecycle.clearTimeout(this.mobileSelectionExpireTimer);
            this.mobileSelectionExpireTimer = 0;
        }
        this.mobileSelectionExpireTimer = this.lifecycle.timeout(() => {
            this.mobileSelectionExpireTimer = 0;
            if (this.mobileSelectedEventId !== eventId || this.isDragging) return;
            this.clearMobileEventSelection(true);
        }, durationMs);
    }

    private clearMobileEventSelection(unselectInCalendar = false): void {
        if (this.mobileSelectionExpireTimer) {
            this.lifecycle.clearTimeout(this.mobileSelectionExpireTimer);
            this.mobileSelectionExpireTimer = 0;
        }
        this.mobileSelectedEventId = null;
        this.mobileSelectedEventUntil = 0;
        if (unselectInCalendar) {
            const context = (this.calendar as any)?.currentData;
            if (context?.dispatch && context.eventSelection) {
                context.dispatch({ type: 'UNSELECT_EVENT' });
            }
        }
    }

    private restoreMobileEventSelectionIfActive(): void {
        if (!this.mobileSelectedEventId) return;
        if (Date.now() >= this.mobileSelectedEventUntil) {
            this.clearMobileEventSelection();
            return;
        }
        const ev = this.calendar?.getEventById(this.mobileSelectedEventId);
        const instanceId = (ev as any)?._instance?.instanceId;
        if (!ev || !instanceId) return;
        if (this.getSelectedCalendarEventInstanceId() !== instanceId) {
            const context = (ev as any)._context || (this.calendar as any)?.currentData;
            context?.dispatch?.({ type: 'SELECT_EVENT', eventInstanceId: instanceId });
        }
    }

    private selectCalendarEventForTouchResize(calendarEvent: any): boolean {
        const context = calendarEvent?._context || (this.calendar as any)?.currentData;
        const instanceId = calendarEvent?._instance?.instanceId;
        if (!context?.dispatch || !instanceId) return false;
        context.dispatch({ type: 'SELECT_EVENT', eventInstanceId: instanceId });
        if (this.isMobileCalendarClient() && calendarEvent?.id) {
            this.keepMobileEventSelected(calendarEvent.id);
        }
        return true;
    }

    /** 时间轴短按选中后拖动，静止长按只弹菜单。 */
    private setupMobileEventTouchInteractions(calendarEl: HTMLElement): void {
        const moveThresholdPx = this.mobileEventMoveThresholdPx;
        calendarEl.classList.toggle('tn-touch-timegrid', this.isMobileCalendarClient());
        if (this.isMobileCalendarClient()) {
            this.lifecycle.listen(document, 'pointerdown', (event: PointerEvent) => {
                if (this.tooltip && !this.tooltip.contains(event.target as Node)) this.forceHideTooltip();
            }, true);
            this.lifecycle.listen(calendarEl, 'scroll', () => this.forceHideTooltip(), true);
        }

        this.lifecycle.listen(calendarEl, 'touchstart', (event: TouchEvent) => {
            this.cancelMobileEventContextMenuTimer();
            this.forceHideTooltip();
            if (this.disposed || event.touches.length !== 1) return;
            const target = event.target instanceof Element ? event.target : (event.target as Node | null)?.parentElement;
            if (!target) return;
            const touchedEventEl = target.closest<HTMLElement>('.fc-event');
            if (!touchedEventEl || !calendarEl.contains(touchedEventEl)) {
                this.clearMobileEventSelection();
                return;
            }
            const isTimeGridEvent = touchedEventEl.classList.contains('fc-v-event');
            if (target.closest('.fc-event-resizer')) {
                if (this.mobileSelectedEventId) this.keepMobileEventSelected(this.mobileSelectedEventId);
                // 时间轴上下手柄也支持静止长按，实际拖动时由 eventResizeStart 取消计时。
                if (!isTimeGridEvent) return;
            }
            if (target.closest('button, input, textarea, select, .reminder-calendar-event-checkbox, .task-title-link')) return;
            // FullCalendar 的事件节点本身就是 <a class="fc-event">，仅排除事件内部的普通链接
            const link = target.closest('a');
            if (link && !link.classList.contains('fc-event')) return;
            const eventEl = touchedEventEl;
            let calendarEvent = this.calendarEventElMap.get(eventEl);
            if (!calendarEvent) {
                const eventId = eventEl.querySelector('[data-event-id]')?.getAttribute('data-event-id') || eventEl.getAttribute('data-event-id');
                if (eventId) calendarEvent = this.calendar?.getEventById(eventId);
            }
            if (!calendarEvent || calendarEvent.extendedProps?.type === 'pomodoroDailySummary') return;

            const touch = event.touches[0];
            const onTargetMove = (moveEvent: TouchEvent) => {
                // 菜单弹出后，同一次按压的后续移动不能再交给 FullCalendar。
                if (session.menuOpened) moveEvent.stopImmediatePropagation();
                else handleMoveEvent(moveEvent);
            };
            const onTargetEnd = () => this.cancelMobileEventContextMenuTimer();
            const rawTarget = event.target as EventTarget | null;
            // 在原始 touchstart 目标上直接监听 touchmove/touchend/touchcancel，避免 FullCalendar 拖拽重绘导致节点脱离 DOM 后 document 收不到后续事件
            rawTarget?.addEventListener?.('touchmove', onTargetMove as EventListener, { passive: true });
            rawTarget?.addEventListener?.('touchend', onTargetEnd, { passive: true });
            rawTarget?.addEventListener?.('touchcancel', onTargetEnd, { passive: true });

            const session = {
                menuOpened: false,
                touchId: touch.identifier,
                startX: touch.clientX,
                startY: touch.clientY,
                point: { clientX: touch.clientX, clientY: touch.clientY },
                event: calendarEvent,
                cleanupTarget: () => {
                    rawTarget?.removeEventListener?.('touchmove', onTargetMove as EventListener);
                    rawTarget?.removeEventListener?.('touchend', onTargetEnd);
                    rawTarget?.removeEventListener?.('touchcancel', onTargetEnd);
                },
            };
            this.mobileEventTouchSession = session;
            const contextMenuDelayMs = isTimeGridEvent ? 550 : 850;
            this.mobileEventContextTimer = this.lifecycle.timeout(() => {
                this.mobileEventContextTimer = 0;
                if (this.mobileEventTouchSession !== session || this.disposed) return;
                const menuPoint = { ...session.point };
                const targetEvent = session.event;
                session.menuOpened = true;
                this.clearMobileEventSelection(true);
                this.suppressCalendarClickUntil = Date.now() + 600;
                this.showEventContextMenu(menuPoint, targetEvent).catch((err) => {
                    console.error("Failed to show event context menu:", err);
                });
            }, contextMenuDelayMs);
        }, { capture: true, passive: true });

        const handleMoveEvent = (event: TouchEvent) => {
            const session = this.mobileEventTouchSession;
            if (!session || !this.mobileEventContextTimer) return;
            const touch = Array.from(event.touches).find(item => item.identifier === session.touchId);
            if (event.touches.length !== 1 || !touch) {
                this.cancelMobileEventContextMenuTimer();
                return;
            }
            session.point = { clientX: touch.clientX, clientY: touch.clientY };
            if (Math.hypot(touch.clientX - session.startX, touch.clientY - session.startY) > moveThresholdPx) {
                this.cancelMobileEventContextMenuTimer();
            }
        };

        this.lifecycle.listen(document, 'touchmove', handleMoveEvent, { capture: true, passive: true });
        this.lifecycle.listen(document, 'pointermove', (event: PointerEvent) => {
            const session = this.mobileEventTouchSession;
            if (!session || !this.mobileEventContextTimer) return;
            if (Math.hypot(event.clientX - session.startX, event.clientY - session.startY) > moveThresholdPx) {
                this.cancelMobileEventContextMenuTimer();
            }
        }, { capture: true, passive: true });

        this.lifecycle.listen(document, 'touchend', () => this.cancelMobileEventContextMenuTimer(), { capture: true, passive: true });
        this.lifecycle.listen(document, 'touchcancel', () => this.cancelMobileEventContextMenuTimer(), { capture: true, passive: true });
        this.lifecycle.listen(document, 'pointerup', () => this.cancelMobileEventContextMenuTimer(), { capture: true, passive: true });
        this.lifecycle.listen(document, 'pointercancel', () => this.cancelMobileEventContextMenuTimer(), { capture: true, passive: true });
        this.lifecycle.listen(calendarEl, 'scroll', () => this.cancelMobileEventContextMenuTimer(), { capture: true, passive: true });
        this.lifecycle.listen(window, 'blur', () => this.cancelMobileEventContextMenuTimer());
        this.lifecycle.listen(document, 'visibilitychange', () => {
            if (document.hidden) this.cancelMobileEventContextMenuTimer();
        });
        this.lifecycle.listen(calendarEl, 'click', (event: Event) => {
            if (Date.now() < this.suppressCalendarClickUntil) {
                if (event.cancelable) event.preventDefault();
                event.stopImmediatePropagation();
            }
        }, true);
    }

    private async showEventContextMenu(event: MouseEvent | { clientX: number; clientY: number }, calendarEvent: any) {
        this.forceHideTooltip();

        const menu = new Menu("calendarEventContextMenu");

        const originalEventType = calendarEvent.extendedProps.type;
        const rawCalendarEvent = calendarEvent;
        let reminderTimeDate: string | undefined = undefined;
        if ((originalEventType === 'reminderTime' || originalEventType === 'completedTaskTime') && rawCalendarEvent.start) {
            reminderTimeDate = getLocalDateString(rawCalendarEvent.start);
        }

        // Handle Pomodoro events specifically
        if (calendarEvent.extendedProps.type === 'pomodoro') {
            const relatedEventId = calendarEvent.extendedProps.eventId || "";
            const isHabitPomodoro = typeof relatedEventId === 'string' && relatedEventId.startsWith('habit');
            menu.addItem({
                icon: "iconEdit",
                label: i18n("editPomodoro") || "编辑番茄钟",
                click: () => {
                    this.editPomodoroRecordFromCalendar(calendarEvent);
                }
            });

            menu.addItem({
                icon: "iconEdit",
                label: isHabitPomodoro ? (i18n("viewPomodoroHabit") || "查看所属习惯") : i18n("viewPomodoroTask"),
                click: async () => {
                    try {
                        let eventId = calendarEvent.extendedProps.eventId;
                        if (!eventId) return;

                        if (isHabitPomodoro) {
                            const habitData = await this.plugin.loadHabitData();
                            const habit = habitData?.[eventId];
                            if (!habit) {
                                showMessage(i18n("noHabits") || "未找到习惯");
                                return;
                            }
                            await this.openHabitEditDialog(eventId);
                            return;
                        }

                        const reminderData = await getAllReminders(this.plugin);
                        let reminder = reminderData[eventId];
                        let instanceDate: string | undefined = undefined;
                        let isInstance = false;

                        // 如果是重复任务实例ID，提取原任务ID和实例日期 (格式为 {id}_{date})
                        if (!reminder) {
                            const idx = eventId.lastIndexOf('_');
                            if (idx !== -1) {
                                const possibleDate = eventId.slice(idx + 1);
                                if (/^\d{4}-\d{2}-\d{2}$/.test(possibleDate)) {
                                    instanceDate = possibleDate;
                                    const originalId = eventId.slice(0, idx);
                                    const originalReminder = reminderData[originalId];
                                    if (originalReminder) {
                                        // 构造实例对象，保持原始任务的属性，但使用实例ID和日期
                                        reminder = {
                                            ...originalReminder,
                                            id: eventId, // 使用实例ID
                                            originalId: originalId,
                                            date: instanceDate,
                                            isInstance: true
                                        };
                                        isInstance = true;
                                    }
                                }
                            }
                        }

                        if (reminder) {
                            const dialog = new QuickReminderDialog(
                                instanceDate || reminder.date,
                                reminder.time,
                                undefined,
                                undefined,
                                {
                                    reminder: reminder,
                                    mode: 'edit', // Allow edit as user might want to adjust the task
                                    plugin: this.plugin,
                                    isInstanceEdit: isInstance || !!instanceDate,
                                    instanceDate: instanceDate,
                                    onSaved: () => {
                                        this.refreshEvents();
                                        window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'calendar' } }));
                                    }
                                }
                            );
                            dialog.show();
                        } else {
                            showMessage(i18n("reminderNotExist"));
                        }
                    } catch (e) {
                        console.error(e);
                    }
                }
            });

            if (isHabitPomodoro) {
                menu.addItem({
                    icon: "iconTNStatistic",
                    label: i18n("viewStatsMenuItem") || "查看统计",
                    click: async () => {
                        await this.openHabitStatsDialog(relatedEventId);
                    }
                });
            }


            menu.addItem({
                icon: "iconTrashcan",
                label: i18n("deletePomodoroRecord"),
                click: async () => {
                    const session = this.getPomodoroSessionFromCalendarEvent(calendarEvent);
                    const sessionTitle = String(
                        session?.eventTitle
                        || calendarEvent.extendedProps.eventTitle
                        || calendarEvent.title
                        || i18n("unnamedTask")
                    ).replace(/^🍅\s*/, '');
                    const sessionDuration = Math.max(0, Math.round(Number(session?.duration ?? calendarEvent.extendedProps.duration) || 0));
                    const durationText = sessionDuration > 0
                        ? `<p style="color: var(--b3-theme-on-surface-light); font-size: 12px; margin: 8px 0 0;">${i18n("duration") || "持续时长"}：${sessionDuration} ${i18n("minutes") || "分钟"}</p>`
                        : "";

                    confirm(
                        "⚠️ " + (i18n("deletePomodoroRecord") || "删除番茄钟记录"),
                        `<div style="padding: 16px;">
                            <p>${i18n("confirmDeletePomodoro") || "确定要删除这个番茄钟记录吗？"}</p>
                            <p style="font-weight: 600; margin: 8px 0 0;">${i18n("pomodoroTimer") || "番茄钟"}：${this.escapeHtml(sessionTitle)}</p>
                            ${durationText}
                        </div>`,
                        async (dialog) => {
                            dialog?.destroy?.();
                            const pomodoroManager = this.pomodoroRecordManager;
                            // session id format in prompt: pomodoro-ID
                            const sessionId = calendarEvent.id.replace('pomodoro-', '');
                            await pomodoroManager.deleteSession(sessionId);
                            await this.refreshEvents();
                            window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'calendar' } }));
                        });
                }
            });

            menu.open({
                x: event.clientX,
                y: event.clientY
            });
            return;
        }

        // Handle completed task time events - convert to normal task event and continue with normal menu
        if (calendarEvent.extendedProps.type === 'completedTaskTime') {
            // 构造一个与普通任务类似的事件对象，复用普通任务的右键菜单逻辑
            const originalEventId = calendarEvent.extendedProps.originalId || calendarEvent.extendedProps.eventId;
            const isRepeated = calendarEvent.extendedProps.isRepeated || false;

            // 修改 calendarEvent 以模拟普通任务
            calendarEvent = {
                ...calendarEvent,
                id: originalEventId,
                title: calendarEvent.extendedProps.eventTitle || calendarEvent.title,
                extendedProps: {
                    ...calendarEvent.extendedProps,
                    type: undefined, // 清除类型以走普通任务逻辑
                    completed: true,
                    isRepeated: isRepeated,
                    originalId: calendarEvent.extendedProps.originalId,
                    date: calendarEvent.extendedProps.completedInstanceDate || calendarEvent.extendedProps.date
                }
            };
            // 继续执行后续普通任务的菜单逻辑，不 return
        }

        if (originalEventType === 'reminderTime') {
            calendarEvent = this.normalizeReminderTimeTaskEvent(calendarEvent);
        }

        if (calendarEvent.extendedProps.isHabit) {
            const habitId = calendarEvent.extendedProps.habitId;
            const habitDate = calendarEvent.extendedProps.date || getLogicalDateString();
            const habitData = await this.plugin.loadHabitData();
            const habit = habitData?.[habitId];
            if (!habit) {
                showMessage(i18n("noHabits") || "未找到习惯");
                return;
            }
            menu.addItem({
                icon: "iconCheck",
                label: i18n("checkInMenuItem") || "打卡",
                submenu: this.createHabitCheckInSubmenu(habit, habitDate)
            });
            menu.addItem({
                icon: "iconCalendar",
                label: i18n("editDayCheckInData") || "编辑当天打卡数据",
                click: async () => {
                    await this.openHabitDayDialog(calendarEvent.extendedProps.habitId, habitDate);
                }
            });
            menu.addItem({
                icon: "iconEdit",
                label: i18n("editHabitMenuItem") || "编辑习惯",
                click: async () => {
                    await this.openHabitEditDialog(calendarEvent.extendedProps.habitId);
                }
            });
            menu.addItem({
                icon: "iconTNStatistic",
                label: i18n("viewStatsMenuItem") || "查看统计",
                click: async () => {
                    await this.openHabitStatsDialog(calendarEvent.extendedProps.habitId);
                }
            });
            menu.open({
                x: event.clientX,
                y: event.clientY
            });
            return;
        }

        if (calendarEvent.extendedProps.isSubscribed && !isWritableSubscriptionType(calendarEvent.extendedProps.subscriptionType)) {
            menu.addItem({
                icon: "iconInfo",
                label: i18n("subscribedTaskReadOnly"),
                disabled: true
            });

            menu.addItem({
                icon: "iconEye",
                label: i18n("viewTasks") || "查看任务",
                click: () => {
                    this.showTimeEditDialog(calendarEvent);
                }
            });

            if (calendarEvent.extendedProps.projectId) {
                menu.addItem({
                    icon: "iconTNProject",
                    label: i18n("openProjectKanban"),
                    click: () => {
                        this.openProjectKanban(calendarEvent.extendedProps.projectId);
                    }
                });
            }

            menu.addSeparator();

            const pomodoroDirectStart = this.plugin?.settings?.pomodoroDirectStart;
            menu.addItem({
                icon: "iconTNPomodoro",
                label: i18n("startPomodoro"),
                ...(pomodoroDirectStart
                    ? { click: () => this.startPomodoro(calendarEvent) }
                    : { submenu: this.createPomodoroStartSubmenu(calendarEvent) })
            });

            menu.addItem({
                icon: "iconTNStopwatch",
                label: i18n("startCountUp"),
                click: () => {
                    this.startPomodoroCountUp(calendarEvent);
                }
            });

            menu.addItem({
                icon: "iconTNStatistic",
                label: i18n("viewPomodoros") || "查看番茄钟",
                click: () => {
                    void this.showPomodoroSessions(calendarEvent);
                }
            });

            menu.open({
                x: event.clientX,
                y: event.clientY
            });
            return;
        }

        const isEditable = !calendarEvent.extendedProps.isSubscribed || (isWritableSubscriptionType(calendarEvent.extendedProps.subscriptionType) && calendarEvent.extendedProps.caldavEditable);
        const isDeletable = !calendarEvent.extendedProps.isSubscribed || (isWritableSubscriptionType(calendarEvent.extendedProps.subscriptionType) && calendarEvent.extendedProps.caldavDeletable);

        if (isEditable) {
            const startDateStr = calendarEvent.extendedProps.date || calendarEvent.extendedProps.originalDate;
            const endDateStr = calendarEvent.extendedProps.endDate || calendarEvent.extendedProps.originalEndDate || startDateStr;
            const isCrossDay = startDateStr && endDateStr && startDateStr !== endDateStr;

            const viewType = this.calendar?.view?.type;
            const isSingleDayView = viewType === 'timeGridDay' ||
                viewType === 'dayGridDay' ||
                viewType === 'listDay';

            if (isCrossDay) {
                // 只有跨天任务需要查询每日完成和忽略状态。本地任务无需合并订阅数据。
                const reminderId = calendarEvent.extendedProps.originalId || calendarEvent.id;
                const reminderData = calendarEvent.extendedProps.isSubscribed
                    ? await getAllReminders(this.plugin)
                    : await this.plugin.loadReminderData();
                const reminder = reminderData?.[reminderId];
                const isGloballyCompleted = reminder ? reminder.completed === true : calendarEvent.extendedProps.completed;
                const targetDate = reminderTimeDate || (isSingleDayView ? getLocalDateString(this.calendar.getDate()) : getLogicalDateString());
                const isTodayCompleted = !!(reminder && reminder.dailyCompletions && reminder.dailyCompletions[targetDate] === true);

                menu.addItem({
                    icon: isGloballyCompleted ? "iconUndo" : "iconCheck",
                    label: isGloballyCompleted ? (i18n("markAsUncompleted") || "取消完成") : (i18n("markAsCompleted") || "完成任务"),
                    click: () => {
                        this.toggleEventCompleted(calendarEvent, 'global');
                    }
                });

                menu.addItem({
                    icon: isTodayCompleted ? "iconUndo" : "iconCheck",
                    label: isTodayCompleted ? (i18n("unmarkTodayCompleted") || "取消今日已完成") : (i18n("markTodayCompleted") || "今日已完成"),
                    click: () => {
                        this.toggleEventCompleted(calendarEvent, 'today', targetDate);
                    }
                });

                const todayStr = getLogicalDateString();
                if (targetDate === todayStr) {
                    const isIgnoredToday = reminder && Array.isArray(reminder.todayIgnored) && reminder.todayIgnored.includes(todayStr);
                    menu.addItem({
                        icon: isIgnoredToday ? "iconUndo" : "iconTNSkip",
                        label: isIgnoredToday ? (i18n("undoDailyDessertIgnore") || "取消今日忽略") : (i18n("todayIgnored") ? i18n("todayIgnored").replace('⭕ ', '') : i18n("ignoreForToday")),
                        click: () => {
                            this.toggleEventTodayIgnored(calendarEvent, todayStr);
                        }
                    });
                }
            } else {
                const isGloballyCompleted = calendarEvent.extendedProps.completed;
                menu.addItem({
                    icon: isGloballyCompleted ? "iconUndo" : "iconCheck",
                    label: isGloballyCompleted ? i18n("markAsUncompleted") : i18n("markAsCompleted"),
                    click: () => {
                        this.toggleEventCompleted(calendarEvent);
                    }
                });
            }

            menu.addSeparator();

            if (!calendarEvent.extendedProps.blockId) {
                menu.addItem({
                    icon: "iconLink",
                    label: i18n("bindToBlock"),
                    submenu: [
                        {
                            icon: "iconLink",
                            label: i18n("bindToBlock"),
                            click: () => this.showBindToBlockDialog(calendarEvent, 'bind')
                        },
                        {
                            icon: "iconH1",
                            label: i18n("newHeading"),
                            click: () => this.showBindToBlockDialog(calendarEvent, 'heading')
                        },
                        {
                            icon: "iconFile",
                            label: i18n("newDocument"),
                            click: () => this.showBindToBlockDialog(calendarEvent, 'document')
                        }
                    ]
                });
                menu.addSeparator();
            } else {
                menu.addItem({
                    icon: "iconNotebook",
                    label: i18n("openNote"),
                    click: () => {
                        this.handleEventClick({ event: calendarEvent });
                    }
                });
            }

            // 对于重复事件实例，提供特殊选项
            if (calendarEvent.extendedProps.isRepeated) {
                if (!(calendarEvent.extendedProps.isSubscribed && !isWritableSubscriptionType(calendarEvent.extendedProps.subscriptionType))) {
                    menu.addItem({
                        icon: "iconEdit",
                        label: i18n("modifyThisInstance"),
                        click: () => {
                            this.showInstanceEditDialog(calendarEvent);
                        }
                    });

                    menu.addItem({
                        icon: "iconEdit",
                        label: i18n("modifyAllInstances"),
                        click: () => {
                            this.showTimeEditDialogForSeries(calendarEvent);
                        }
                    });
                }
            } else if (calendarEvent.extendedProps.repeat?.enabled) {
                // 对于周期原始事件，提供与实例一致的选项
                menu.addItem({
                    icon: "iconEdit",
                    label: i18n("modifyThisInstance"),
                    click: () => {
                        this.splitRecurringEvent(calendarEvent);
                    }
                });

                menu.addItem({
                    icon: "iconEdit",
                    label: i18n("modifyAllInstances"),
                    click: () => {
                        this.showTimeEditDialog(calendarEvent);
                    }
                });
            } else {
                menu.addItem({
                    icon: "iconEdit",
                    label: i18n("modify"),
                    click: () => {
                        this.showTimeEditDialog(calendarEvent);
                    }
                });
            }

        } else {
            menu.addItem({
                icon: "iconEye",
                label: i18n("viewTasks") || "查看任务",
                click: () => {
                    this.showTimeEditDialog(calendarEvent);
                }
            });
            if (calendarEvent.extendedProps.blockId) {
                menu.addItem({
                    icon: "iconNotebook",
                    label: i18n("openNote"),
                    click: () => {
                        this.handleEventClick({ event: calendarEvent });
                    }
                });
            }
        }

        // 添加创建子任务选项 (订阅任务不允许创建子任务)
        if (!calendarEvent.extendedProps.isSubscribed) {
            if (originalEventType === 'reminderTime') {
                menu.addItem({
                    icon: 'iconTNConvert',
                    label: i18n('convertReminderTimeToSubtask'),
                    click: () => { void this.convertReminderTimeEvent(rawCalendarEvent); }
                });
            }
            menu.addItem({
                icon: "iconAdd",
                label: i18n("createSubtask"),
                click: () => {
                    this.showCreateSubtaskDialog(calendarEvent);
                }
            });
        }

        // 如果是子任务，添加查看父任务选项
        if (calendarEvent.extendedProps.parentId) {
            menu.addItem({
                icon: "iconEye",
                label: i18n("viewParentTask"),
                click: () => {
                    this.showParentTaskDialog(calendarEvent);
                }
            });
        }

        if (isEditable) {
            menu.addSeparator();

            // 快速调整日期
            menu.addItem({
                icon: "iconCalendar",
                label: i18n("quickReschedule") || "快速调整日期",
                submenu: this.createQuickDateContextMenuItems(calendarEvent, calendarEvent.extendedProps.isRepeated)
            });

            // 添加提醒时间
            menu.addItem({
                icon: "iconTNNotification",
                label: i18n("addReminderTime") || "添加提醒时间",
                click: () => {
                    showAddTaskReminderTimeDialog(
                        this.plugin,
                        calendarEvent.extendedProps.originalId || calendarEvent.id,
                        reminderTimeDate || calendarEvent.extendedProps.date,
                        () => {
                            this.refreshEvents();
                            window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'calendar' } }));
                        }
                    );
                }
            });

            // 添加优先级设置子菜单
            const priorityMenuItems = [];
            const priorities = [
                { key: 'high', label: i18n("high"), color: '#e74c3c', icon: 'iconTNPriorityHigh' },
                { key: 'medium', label: i18n("medium"), color: '#f39c12', icon: 'iconTNPriorityMedium' },
                { key: 'low', label: i18n("low"), color: '#3498db', icon: 'iconTNPriorityLow' },
                { key: 'none', label: i18n("none"), color: '#8f8f8f', icon: 'iconTNPriorityNone' }
            ];

            priorities.forEach(priority => {
                priorityMenuItems.push({
                    icon: priority.icon,
                    label: priority.label,
                    click: () => {
                        this.setPriority(calendarEvent, priority.key);
                    }
                });
            });

            menu.addItem({
                icon: "iconTNPriority",
                label: i18n("setPriority"),
                submenu: priorityMenuItems
            });

            if (originalEventType !== 'reminderTime') {
                menu.addItem({
                    icon: calendarEvent.allDay ? "iconTNNotification" : "iconCalendar",
                    label: calendarEvent.allDay ? i18n("changeToTimed") : i18n("changeToAllDay"),
                    click: () => {
                        this.toggleAllDayEvent(calendarEvent);
                    }
                });
            }
        }

        menu.addSeparator();

        // 添加复制块引选项 - 只对已绑定块的事件显示，排除未绑定块的事项和快速提醒
        if (calendarEvent.extendedProps.blockId) {
            menu.addItem({
                icon: "iconCopy",
                label: i18n("copyBlockRef"),
                click: () => {
                    this.copyBlockRef(calendarEvent);
                }
            });
        }

        // 添加复制事件标题菜单项
        menu.addItem({
            icon: "iconCopy",
            label: i18n("copyEventTitle"),
            click: () => {
                this.copyEventTitle(calendarEvent);
            }
        });

        // 添加创建副本菜单项
        menu.addItem({
            icon: "iconCopy",
            label: i18n("createCopy"),
            click: () => {
                this.createCopy(calendarEvent);
            }
        });

        menu.addSeparator();

        // 添加项目管理选项（仅当任务有projectId时显示）
        if (calendarEvent.extendedProps.projectId) {
            menu.addItem({
                icon: "iconTNProject",
                label: i18n("openProjectKanban"),
                click: () => {
                    this.openProjectKanban(calendarEvent.extendedProps.projectId);
                }
            });
            menu.addSeparator();
        }

        // 添加番茄钟选项
        const pomodoroDirectStart2 = this.plugin?.settings?.pomodoroDirectStart;
        menu.addItem({
            icon: "iconTNPomodoro",
            label: i18n("startPomodoro"),
            ...(pomodoroDirectStart2
                ? { click: () => this.startPomodoro(calendarEvent) }
                : { submenu: this.createPomodoroStartSubmenu(calendarEvent) })
        });

        menu.addItem({
            icon: "iconTNStopwatch",
            label: i18n("startCountUp"),
            click: () => {
                this.startPomodoroCountUp(calendarEvent);
            }
        });

        menu.addItem({
            icon: "iconTNStatistic",
            label: i18n("viewPomodoros") || "查看番茄钟",
            click: () => {
                void this.showPomodoroSessions(calendarEvent);
            }
        });

        if (isDeletable) {
            menu.addSeparator();

            if (originalEventType === 'reminderTime') {
                menu.addItem({
                    icon: "iconTrashcan",
                    label: i18n("deleteReminderTime") || "删除此提醒时间",
                    click: () => {
                        this.deleteReminderTimeEvent(rawCalendarEvent);
                    }
                });
            }

            if (calendarEvent.extendedProps.isRepeated) {
                menu.addItem({
                    icon: "iconTrashcan",
                    label: i18n("deleteThisInstance"),
                    click: () => {
                        this.deleteInstanceOnly(calendarEvent);
                    }
                });

                menu.addItem({
                    icon: "iconTrashcan",
                    label: i18n("deleteAllInstances"),
                    click: () => {
                        this.deleteEvent(calendarEvent);
                    }
                });
            } else if (calendarEvent.extendedProps.repeat?.enabled) {
                // 对于周期原始事件，提供与实例一致的删除选项
                menu.addItem({
                    icon: "iconTrashcan",
                    label: i18n("deleteThisInstance"),
                    click: () => {
                        this.skipFirstOccurrence(calendarEvent);
                    }
                });

                menu.addItem({
                    icon: "iconTrashcan",
                    label: i18n("deleteAllInstances"),
                    click: () => {
                        this.deleteEvent(calendarEvent);
                    }
                });
            } else {
                menu.addItem({
                    icon: "iconTrashcan",
                    label: i18n("deleteReminder"),
                    click: () => {
                        this.deleteEvent(calendarEvent);
                    }
                });
            }
        }

        menu.open({
            x: event.clientX,
            y: event.clientY
        });
    }

    private async setReminderBaseDate(reminderId: string, newDate: string | null) {
        const reminderData = await getAllReminders(this.plugin);
        const reminder = reminderData[reminderId];
        if (!reminder) {
            showMessage(i18n("reminderNotExist"));
            return;
        }

        try {
            const oldDate: string | undefined = reminder.date;
            const oldEndDate: string | undefined = reminder.endDate;

            if (newDate === null) {
                // 清除日期及相关结束日期/时间
                delete reminder.date;
                delete reminder.time;
                delete reminder.endDate;
                delete reminder.endTime;
            } else {
                reminder.date = newDate;
                if (oldEndDate && oldDate) {
                    const span = getDaysDifference(oldDate, oldEndDate);
                    reminder.endDate = addDaysToDate(newDate, span);
                }
            }

            await saveReminders(this.plugin, reminderData);

            if (reminder.blockId) {
                try { await updateBindBlockAtrrs(reminder.blockId, this.plugin); } catch (e) { /* ignore */ }
            }

            await this.refreshEvents();
            window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'calendar' } }));
        } catch (err) {
            console.error("Failed to set base date:", err);
            showMessage(i18n("operationFailed"));
        }
    }

    private async setReminderEndDate(reminderId: string, newDate: string) {
        const reminderData = await getAllReminders(this.plugin);
        const reminder = reminderData[reminderId];
        if (!reminder) {
            showMessage(i18n("reminderNotExist"));
            return;
        }

        try {
            const startDate = reminder.date || reminder.endDate;
            if (startDate && compareDateStrings(newDate, startDate) < 0) {
                reminder.endDate = startDate;
                showMessage(i18n('endDateAdjusted') || '结束日期已自动调整为开始日期');
            } else {
                reminder.endDate = newDate;
            }

            await saveReminders(this.plugin, reminderData);

            if (reminder.blockId) {
                try { await updateBindBlockAtrrs(reminder.blockId, this.plugin); } catch (e) { /* ignore */ }
            }

            await this.refreshEvents();
            window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'calendar' } }));
        } catch (err) {
            console.error("Failed to set end date:", err);
            showMessage(i18n("operationFailed"));
        }
    }

    private async setInstanceDate(originalId: string, instanceDate: string, newDate: string | null) {
        const reminderData = await getAllReminders(this.plugin);
        const originalReminder = reminderData[originalId];
        if (!originalReminder || !originalReminder.repeat?.enabled) {
            showMessage(i18n("reminderNotExist"));
            return;
        }

        try {
            if (newDate === null) {
                const state = patchRepeatInstanceState(originalReminder, instanceDate, { date: null });
                delete state.endDate;
            } else {
                const patch: any = { date: newDate };
                if (originalReminder.endDate && originalReminder.date) {
                    patch.endDate = addDaysToDate(newDate, getDaysDifference(originalReminder.date, originalReminder.endDate));
                }
                patchRepeatInstanceState(originalReminder, instanceDate, patch);
            }

            await saveReminders(this.plugin, reminderData);

            await this.refreshEvents();
            window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'calendar' } }));
            showMessage(i18n("instanceTimeUpdated") || "实例时间已更新");
        } catch (err) {
            console.error("Failed to set instance date:", err);
            showMessage(i18n("operationFailed"));
        }
    }

    private async setInstanceEndDate(originalId: string, instanceDate: string, newDate: string) {
        const reminderData = await getAllReminders(this.plugin);
        const originalReminder = reminderData[originalId];
        if (!originalReminder || !originalReminder.repeat?.enabled) {
            showMessage(i18n("reminderNotExist"));
            return;
        }

        try {
            const state = getRepeatInstanceState(originalReminder, instanceDate);
            const modifiedDate = getInstanceField(state, 'date', undefined);
            const startDate = modifiedDate ?? instanceDate;
            if (startDate && compareDateStrings(newDate, startDate) < 0) {
                patchRepeatInstanceState(originalReminder, instanceDate, { endDate: startDate });
                showMessage(i18n('endDateAdjusted') || '结束日期已自动调整为开始日期');
            } else {
                patchRepeatInstanceState(originalReminder, instanceDate, { endDate: newDate });
            }

            await saveReminders(this.plugin, reminderData);
            await this.refreshEvents();
            window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'calendar' } }));
            showMessage(i18n("instanceTimeUpdated") || "实例时间已更新");
        } catch (err) {
            console.error("Failed to set instance end date:", err);
            showMessage(i18n("operationFailed"));
        }
    }

    private createQuickDateContextMenuItems(calendarEvent: any, onlyThisInstance: boolean = false): any[] {
        const props = calendarEvent.extendedProps;
        const startDateStr = props.date || props.originalDate;

        const getOriginalInstanceDate = () => {
            const parsedInstance = props.isRepeated ? parseReminderInstanceId(calendarEvent.id) : null;
            return parsedInstance?.instanceDate || startDateStr;
        };

        const applyStartDate = async (newDate: string | null) => {
            try {
                if (props.isRepeated && onlyThisInstance) {
                    await this.setInstanceDate(props.originalId, getOriginalInstanceDate(), newDate);
                } else {
                    const targetId = props.isRepeated ? props.originalId : calendarEvent.id;
                    await this.setReminderBaseDate(targetId, newDate);
                }
            } catch (err) {
                console.error("Failed to quickly adjust start date:", err);
                showMessage(i18n("operationFailed"));
            }
        };

        const applyEndDate = async (newDate: string) => {
            try {
                if (props.isRepeated && onlyThisInstance) {
                    await this.setInstanceEndDate(props.originalId, getOriginalInstanceDate(), newDate);
                } else {
                    const targetId = props.isRepeated ? props.originalId : calendarEvent.id;
                    await this.setReminderEndDate(targetId, newDate);
                }
            } catch (err) {
                console.error("Failed to quickly adjust end date:", err);
                showMessage(i18n("operationFailed"));
            }
        };

        const targetTask = {
            ...props,
            id: calendarEvent.id,
            title: calendarEvent.title,
            date: startDateStr,
            endDate: props.endDate || props.originalEndDate,
            isRepeatInstance: !!props.isRepeated,
            originalId: props.originalId
        };

        return buildQuickDateMenuItems({
            plugin: this.plugin,
            targetTask,
            onlyThisInstance,
            eventSource: 'calendar',
            onApplyStartDate: applyStartDate,
            onApplyEndDate: applyEndDate,
            onSaved: async () => {
                await this.refreshEvents();
                window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'calendar' } }));
            }
        });
    }

    private getPomodoroSessionFromCalendarEvent(calendarEvent: any): PomodoroSession | null {
        const session = calendarEvent?.extendedProps?.originalSession;
        if (session && session.id) {
            return session as PomodoroSession;
        }

        const sessionId = String(calendarEvent?.id || '').replace(/^pomodoro-/, '');
        if (!sessionId) return null;

        const records = (this.pomodoroRecordManager as any)?.records || {};
        for (const date in records) {
            const found = records[date]?.sessions?.find((item: PomodoroSession) => item.id === sessionId);
            if (found) return found;
        }

        return null;
    }

    private formatDateTimeLocalInputValue(date: Date): string {
        return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}T${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
    }

    private async updatePomodoroRecordTimeEvent(info: any, isResize: boolean) {
        try {
            if (info.event.allDay) {
                throw new Error(i18n("pomodoroCannotMoveToAllDay"));
            }

            const session = this.getPomodoroSessionFromCalendarEvent(info.event);
            if (!session) {
                throw new Error(i18n("pomodoroRecordMissing"));
            }

            let nextStartTime = info.event.start ? new Date(info.event.start) : null;
            if (!nextStartTime || Number.isNaN(nextStartTime.getTime())) {
                throw new Error(i18n("pomodoroStartMissing"));
            }
            nextStartTime = this.snapToMinutes(nextStartTime, 5);

            let nextEndTime = info.event.end ? new Date(info.event.end) : null;
            if (nextEndTime && !Number.isNaN(nextEndTime.getTime())) {
                nextEndTime = this.snapToMinutes(nextEndTime, 5);
            } else {
                const fallbackDuration = Math.max(1, Math.round(Number(session.duration) || 1));
                nextEndTime = new Date(nextStartTime.getTime() + fallbackDuration * 60000);
            }

            if (nextEndTime.getTime() <= nextStartTime.getTime()) {
                const fallbackDuration = Math.max(1, Math.round(Number(session.duration) || 1));
                nextEndTime = new Date(nextStartTime.getTime() + fallbackDuration * 60000);
            }

            const duration = Math.max(1, Math.round((nextEndTime.getTime() - nextStartTime.getTime()) / 60000));
            const plannedDuration = session.isCountUp
                ? Math.max(1, Math.round(Number(session.plannedDuration) || duration))
                : duration;
            const updatedSession: PomodoroSession = {
                ...session,
                startTime: nextStartTime.toISOString(),
                endTime: nextEndTime.toISOString(),
                duration,
                plannedDuration,
                inProgress: false
            };

            if (updatedSession.type === 'work' && updatedSession.isCountUp) {
                const base = Math.max(1, Math.round(Number(updatedSession.plannedDuration) || 25));
                updatedSession.count = Math.max(1, Math.round(duration / base));
            }

            const success = await this.pomodoroRecordManager.updateSession(updatedSession);
            if (!success) {
                throw new Error(i18n("savePomodoroRecordFailed"));
            }

            info.event.setStart(nextStartTime);
            info.event.setEnd(nextEndTime);
            info.event.setExtendedProp('duration', duration);
            info.event.setExtendedProp('originalSession', updatedSession);

            showMessage(i18n("pomodoroUpdated") || (isResize ? "番茄钟时长已更新" : "番茄钟时间已更新"));
            this.refreshEvents();
            window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'calendar' } }));
        } catch (error) {
            console.error(isResize ? "Failed to adjust pomodoro duration:" : "Failed to update pomodoro time:", error);
            showMessage(i18n("operationFailed"));
            info.revert?.();
        }
    }

    private editPomodoroRecordFromCalendar(calendarEvent: any) {
        const session = this.getPomodoroSessionFromCalendarEvent(calendarEvent);
        if (!session) {
            showMessage(i18n("pomodoroRecordNotFound") || "未找到番茄钟记录", 3000, "error");
            return;
        }

        const startTime = new Date(session.startTime);
        const elapsedMinutes = Math.max(1, Math.round((Date.now() - startTime.getTime()) / 60000));
        const initialDuration = session.inProgress && session.duration <= 0 ? elapsedMinutes : Math.max(1, Math.round(Number(session.duration) || 1));

        const editDialog = new Dialog({
            title: "✏️ " + (i18n("editPomodoro") || "编辑番茄钟"),
            content: `
                <div class="edit-pomodoro-dialog" style="padding: 16px;">
                    <div class="b3-form__group">
                        <label class="b3-form__label">${i18n("sessionType") || "会话类型"}</label>
                        <select id="calendarEditSessionType" class="b3-select" style="width: 100%;">
                            <option value="work">${i18n("pomodoroWorkType")}</option>
                            <option value="shortBreak">${i18n("pomodoroShortBreakType")}</option>
                            <option value="longBreak">${i18n("pomodoroLongBreakType")}</option>
                        </select>
                    </div>
                    <div class="b3-form__group">
                        <label class="b3-form__label">${i18n("startTime") || "开始时间"}</label>
                        <input type="datetime-local" id="calendarEditSessionStartTime" class="b3-text-field" style="width: 100%;" required>
                    </div>
                    <div class="b3-form__group">
                        <label class="b3-form__label">${i18n("duration") || "持续时长"} (${i18n("minutes") || "分钟"})</label>
                        <input type="number" id="calendarEditSessionDuration" class="b3-text-field" min="1" style="width: 100%;" required>
                    </div>
                    <div class="b3-form__group">
                        <label class="b3-form__label">${i18n("pomodoroNote") || "番茄备注"}</label>
                        <textarea id="calendarEditSessionNote" class="b3-text-field" rows="3" style="width: 100%; resize: vertical;" placeholder="${i18n("pomodoroNotePlaceholder")}">${this.escapeHtml(session.note || "")}</textarea>
                    </div>
                    <div class="b3-dialog__action">
                        <button class="b3-button b3-button--cancel">${i18n("cancel")}</button>
                        <button class="b3-button b3-button--primary" id="calendarConfirmEditPomodoro">${i18n("save")}</button>
                    </div>
                </div>
            `,
            width: "400px"
        });

        const typeSelect = editDialog.element.querySelector("#calendarEditSessionType") as HTMLSelectElement;
        const startTimeInput = editDialog.element.querySelector("#calendarEditSessionStartTime") as HTMLInputElement;
        const durationInput = editDialog.element.querySelector("#calendarEditSessionDuration") as HTMLInputElement;
        const noteInput = editDialog.element.querySelector("#calendarEditSessionNote") as HTMLTextAreaElement;

        typeSelect.value = session.type;
        startTimeInput.value = this.formatDateTimeLocalInputValue(startTime);
        durationInput.value = String(initialDuration);

        editDialog.element.querySelector(".b3-button--cancel")?.addEventListener("click", () => {
            editDialog.destroy();
        });

        editDialog.element.querySelector("#calendarConfirmEditPomodoro")?.addEventListener("click", async () => {
            const type = typeSelect.value as 'work' | 'shortBreak' | 'longBreak';
            const startTimeStr = startTimeInput.value;
            const duration = Math.max(1, Math.round(Number(durationInput.value) || 0));
            const note = noteInput.value.trim();

            if (!startTimeStr || !duration) {
                showMessage(i18n("pleaseEnterValidInfo") || "请输入有效信息", 3000, "error");
                return;
            }

            try {
                const nextStartTime = new Date(startTimeStr);
                if (Number.isNaN(nextStartTime.getTime())) {
                    showMessage(i18n("pleaseEnterValidInfo") || "请输入有效信息", 3000, "error");
                    return;
                }

                const nextEndTime = new Date(nextStartTime.getTime() + duration * 60000);
                const nextPlannedDuration = session.isCountUp
                    ? Math.max(1, Math.round(Number(session.plannedDuration) || duration))
                    : duration;
                const updatedSession: PomodoroSession = {
                    ...session,
                    type,
                    startTime: nextStartTime.toISOString(),
                    endTime: nextEndTime.toISOString(),
                    duration,
                    plannedDuration: nextPlannedDuration,
                    completed: true,
                    inProgress: false,
                    note
                };

                if (updatedSession.type === 'work' && updatedSession.isCountUp) {
                    const base = Math.max(1, Math.round(Number(updatedSession.plannedDuration) || 25));
                    updatedSession.count = Math.max(1, Math.round(duration / base));
                }

                const success = await this.pomodoroRecordManager.updateSession(updatedSession);
                if (!success) {
                    showMessage("❌ " + (i18n("editPomodoroFailed") || "修改番茄钟失败"), 3000, "error");
                    return;
                }

                showMessage("✅ " + (i18n("editPomodoroSuccess") || "修改番茄钟成功"), 3000, "info");
                editDialog.destroy();
                await this.refreshEvents();
                window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'calendar' } }));
            } catch (error) {
                console.error("Failed to modify pomodoro timer:", error);
                showMessage("❌ " + (i18n("editPomodoroFailed") || "修改番茄钟失败"), 3000, "error");
            }
        });
    }

    private async openHabitEditDialog(habitId?: string) {
        try {
            if (!habitId) {
                showMessage(i18n("operationFailed") || "操作失败");
                return;
            }
            const habitData = await this.plugin.loadHabitData();
            const habit = habitData?.[habitId];
            if (!habit) {
                showMessage(i18n("noHabits") || "未找到习惯");
                return;
            }

            const oldHabitSnapshot = JSON.parse(JSON.stringify(habit));
            const dialog = new HabitEditDialog(habit, async (updatedHabit) => {
                const data = await this.plugin.loadHabitData();
                if (oldHabitSnapshot?.id && oldHabitSnapshot.id !== updatedHabit.id) {
                    delete data[oldHabitSnapshot.id];
                }
                data[updatedHabit.id] = updatedHabit;
                await this.plugin.saveHabitData(data);

                try {
                    if (this.plugin && typeof this.plugin.updateMobileNotification === 'function') {
                        await this.plugin.updateMobileNotification(updatedHabit, oldHabitSnapshot, 7);
                    }
                } catch (e) {
                    console.warn("Failed to update habit mobile notifications:", e);
                }

                window.dispatchEvent(new CustomEvent('habitUpdated'));
                await this.refreshEvents(true);
            }, this.plugin);
            await dialog.show();
        } catch (error) {
            console.error("Failed to open habit editor:", error);
            showMessage(i18n("habitSaveFailed") || "保存习惯失败", 3000, 'error');
        }
    }

    private async openHabitStatsDialog(habitId?: string) {
        try {
            if (!habitId) {
                showMessage(i18n("operationFailed") || "操作失败");
                return;
            }
            const habitData = await this.plugin.loadHabitData();
            const habit = habitData?.[habitId];
            if (!habit) {
                showMessage(i18n("noHabits") || "未找到习惯");
                return;
            }

            const dialog = new HabitStatsDialog(habit, async (updatedHabit) => {
                const data = await this.plugin.loadHabitData();
                data[updatedHabit.id] = updatedHabit;
                await this.plugin.saveHabitData(data);
                window.dispatchEvent(new CustomEvent('habitUpdated'));
                await this.refreshEvents(true);
            }, this.plugin);
            dialog.show();
        } catch (error) {
            console.error("Failed to open habit statistics:", error);
            showMessage(i18n("operationFailed") || "操作失败", 3000, 'error');
        }
    }

    private async openHabitDayDialog(habitId?: string, dateStr?: string) {
        try {
            if (!habitId || !dateStr) {
                showMessage(i18n("operationFailed") || "操作失败");
                return;
            }

            const habitData = await this.plugin.loadHabitData();
            const habit = habitData?.[habitId];
            if (!habit) {
                showMessage(i18n("noHabits") || "未找到习惯");
                return;
            }

            const habitCopy = JSON.parse(JSON.stringify(habit));
            const dialog = new HabitDayDialog(habitCopy, dateStr, async (updatedHabit) => {
                const data = await this.plugin.loadHabitData();
                data[updatedHabit.id] = updatedHabit;
                await this.plugin.saveHabitData(data);
                window.dispatchEvent(new CustomEvent('habitUpdated'));
                window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'calendar' } }));
                await this.refreshEvents(true);
            }, this.plugin);
            dialog.show();
        } catch (error) {
            console.error("Failed to open today's habit check-in data:", error);
            showMessage(i18n("operationFailed") || "操作失败", 3000, 'error');
        }
    }

    private createHabitCheckInSubmenu(habit: any, targetDate: string): any[] {
        const submenu: any[] = [];
        const checkInEmojis = Array.isArray(habit?.checkInEmojis) ? habit.checkInEmojis : [];
        if (!checkInEmojis.length) {
            submenu.push({
                label: i18n("openCheckInMenuFailed") || "没有可用的打卡选项",
                disabled: true
            });
            return submenu;
        }

        // 这里的逻辑与 HabitPanel.ts 保持高度一致，以解决相同 emoji 不同分组时的显示问题
        const filterDate = targetDate || getLogicalDateString();
        const dayCheckIn = habit.checkIns?.[filterDate];
        const checkedEmojisToday = new Set<string>();
        const checkedGroupsToday = new Set<string>();
        const emojiToGroupsMap = new Map<string, Set<string>>();

        // 收集本日已打卡信息
        if (Array.isArray(dayCheckIn?.entries)) {
            dayCheckIn.entries.forEach((entry: any) => {
                if (entry?.emoji) {
                    checkedEmojisToday.add(entry.emoji);
                    const group = (entry.group || '').trim();
                    if (group) checkedGroupsToday.add(group);
                }
            });
        } else if (Array.isArray(dayCheckIn?.status)) {
            dayCheckIn.status.forEach((emoji: string) => {
                if (emoji) checkedEmojisToday.add(emoji);
            });
        }

        // 构建 Emoji 到分组的多对多映射（兼容处理）
        checkInEmojis.forEach((config: any) => {
            const groupName = (config.group || '').trim();
            if (groupName) {
                if (!emojiToGroupsMap.has(config.emoji)) {
                    emojiToGroupsMap.set(config.emoji, new Set());
                }
                emojiToGroupsMap.get(config.emoji)!.add(groupName);
            }
        });

        // 如果是旧数据只有 status 没有 group，尝试补全 checkedGroupsToday
        if (dayCheckIn && !dayCheckIn.entries && dayCheckIn.status) {
            checkedEmojisToday.forEach(emoji => {
                const groups = emojiToGroupsMap.get(emoji);
                if (groups) groups.forEach(g => checkedGroupsToday.add(g));
            });
        }

        checkInEmojis.forEach((emojiConfig: any) => {
            const groupName = (emojiConfig.group || '').trim();

            if (habit.hideCheckedToday) {
                if (groupName) {
                    // 如果有分组，只要该分组已打卡，则隐藏
                    if (checkedGroupsToday.has(groupName)) return;
                } else {
                    // 如果没分组，按 emoji 隐藏
                    if (checkedEmojisToday.has(emojiConfig.emoji)) return;
                }
            }

            submenu.push({
                label: `${emojiConfig.emoji} ${emojiConfig.meaning || ''}`.trim(),
                click: async () => {
                    await this.checkInHabitOnDate(habit, emojiConfig, targetDate);
                }
            });
        });

        if (!submenu.length) {
            submenu.push({
                label: i18n("openCheckInMenuFailed") || "没有可用的打卡选项",
                disabled: true
            });
        }

        return submenu;
    }

    private async checkInHabitOnDate(habit: any, emojiConfig: any, targetDate: string) {
        try {
            const now = new Date();
            const updatedAt = getLocalDateTimeString(now);
            if (!habit.checkIns) {
                habit.checkIns = {};
            }
            if (!habit.checkIns[targetDate]) {
                habit.checkIns[targetDate] = {
                    count: 0,
                    status: [],
                    timestamp: updatedAt,
                    entries: []
                };
            }

            const checkIn = habit.checkIns[targetDate];
            let note: string | undefined = undefined;
            let customTimestamp: string = updatedAt;
            let cancelled = false;

            if (emojiConfig?.promptNote) {
                let resolveFn: (() => void) | null = null;
                const promise = new Promise<void>((resolve) => { resolveFn = resolve; });
                const nowHours = String(now.getHours()).padStart(2, '0');
                const nowMinutes = String(now.getMinutes()).padStart(2, '0');
                const datetimeLocalValue = `${targetDate}T${nowHours}:${nowMinutes}`;

                const inputDialog = new Dialog({
                    title: i18n("checkInInfo"),
                    content: `<div class="b3-dialog__content"><div class="ft__breakword" style="padding:12px">
                        <div style="margin-bottom:12px;">
                            <label style="display:block;margin-bottom:4px;font-weight:bold;">${i18n("checkInTimeLabel")}</label>
                            <input type="datetime-local" id="__calendar_habits_time_input" value="${datetimeLocalValue}" style="width:100%;padding:8px;box-sizing:border-box;border:1px solid var(--b3-theme-surface-lighter);border-radius:4px;background:var(--b3-theme-background);" />
                        </div>
                        <div>
                            <label style="display:block;margin-bottom:4px;font-weight:bold;">${i18n("checkInNoteLabel")}</label>
                            <textarea id="__calendar_habits_note_input" placeholder="${i18n("checkInNotePlaceholder")}" style="width:100%;height:100px;box-sizing:border-box;resize:vertical;padding:8px;border:1px solid var(--b3-theme-surface-lighter);border-radius:4px;background:var(--b3-theme-background);"></textarea>
                        </div>
                    </div></div><div class="b3-dialog__action"><button class="b3-button b3-button--cancel">${i18n("cancel")}</button><div class="fn__space"></div><button class="b3-button b3-button--text" id="__calendar_habits_note_confirm">${i18n("save")}</button></div>`,
                    width: '520px',
                    height: '360px',
                    destroyCallback: () => {
                        if (resolveFn) resolveFn();
                    }
                });

                const timeInputEl = inputDialog.element.querySelector('#__calendar_habits_time_input') as HTMLInputElement;
                const noteInputEl = inputDialog.element.querySelector('#__calendar_habits_note_input') as HTMLTextAreaElement;
                const cancelBtn = inputDialog.element.querySelector('.b3-button.b3-button--cancel') as HTMLButtonElement;
                const okBtn = inputDialog.element.querySelector('#__calendar_habits_note_confirm') as HTMLButtonElement;

                okBtn.addEventListener('click', () => {
                    note = noteInputEl.value.trim();
                    const timeValue = timeInputEl.value;
                    if (timeValue) {
                        customTimestamp = getLocalDateTimeString(new Date(timeValue));
                    }
                    cancelled = false;
                    inputDialog.destroy();
                });
                cancelBtn.addEventListener('click', () => {
                    cancelled = true;
                    inputDialog.destroy();
                });
                inputDialog.element.addEventListener('keydown', (e: KeyboardEvent) => {
                    if (e.key === 'Escape') {
                        cancelled = true;
                        inputDialog.destroy();
                    }
                });

                await promise;
                if (cancelled) return;
            }

            checkIn.entries = checkIn.entries || [];
            const entry: HabitMemoCheckInEntry = {
                emoji: emojiConfig.emoji,
                timestamp: customTimestamp,
                note,
                meaning: emojiConfig.meaning,
                group: (emojiConfig.group || '').trim() || undefined
            };
            await syncHabitMemoBlock({
                habit,
                entry,
                emojiConfig: emojiConfig as HabitMemoEmojiConfig
            });
            checkIn.entries.push(entry);
            checkIn.count = (checkIn.count || 0) + 1;
            checkIn.status = (checkIn.status || []).concat([emojiConfig.emoji]);
            checkIn.timestamp = customTimestamp;

            habit.totalCheckIns = (habit.totalCheckIns || 0) + 1;
            habit.updatedAt = updatedAt;

            const habitData = await this.plugin.loadHabitData();
            habitData[habit.id] = habit;
            await this.plugin.saveHabitData(habitData);
            if (this.plugin?.playTaskCompleteSound) {
                this.plugin.playTaskCompleteSound();
            }
            window.dispatchEvent(new CustomEvent('habitUpdated'));
            await this.refreshEvents(true);
            showMessage(`${i18n("checkInSuccess")}${emojiConfig.emoji}` + (note ? ` - ${note}` : ''));
        } catch (error) {
            console.error("Habit check-in failed in calendar view:", error);
            showMessage(i18n("checkInFailed") || "打卡失败", 3000, 'error');
        }
    }

    private async showInstanceEditDialog(calendarEvent: any) {
        // 为重复事件实例显示编辑对话框
        const originalId = calendarEvent.extendedProps.originalId;
        // 事件 id 使用格式: <reminder.id>_<originalKey>
        const parsedInstance = parseReminderInstanceId(calendarEvent.id);
        const instanceDate = parsedInstance?.instanceDate || calendarEvent.extendedProps.date;

        try {
            const reminderData = await getAllReminders(this.plugin);
            const originalReminder = reminderData[originalId];

            if (!originalReminder) {
                showMessage(i18n("reminderDataNotExist"));
                return;
            }

            // 检查实例级别的修改（包括备注）
            const instanceState = getRepeatInstanceState(originalReminder, instanceDate);

            // 创建实例数据，包含当前实例的特定信息
            const instanceData = {
                ...originalReminder,
                id: calendarEvent.id,
                date: calendarEvent.extendedProps.date,
                endDate: calendarEvent.extendedProps.endDate,
                time: calendarEvent.extendedProps.time,
                endTime: calendarEvent.extendedProps.endTime,
                ...resolveExpandedInstanceNoteFields(originalReminder, instanceState, instanceDate),
                isInstance: true,
                originalId: originalId,
                instanceDate: instanceDate
            };

            const editDialog = new QuickReminderDialog(
                instanceData.date,
                instanceData.time,
                undefined,
                undefined,
                {
                    reminder: instanceData,
                    mode: 'edit',
                    onSaved: async () => {
                        await this.refreshEvents();
                        window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'calendar' } }));
                    },
                    plugin: this.plugin,
                    isInstanceEdit: true
                }
            );
            editDialog.show();
        } catch (error) {
            console.error("Failed to open instance edit dialog:", error);
            showMessage(i18n("openModifyDialogFailed"));
        }
    }

    private async deleteInstanceOnly(calendarEvent: any) {
        // 删除重复事件的单个实例
        await confirm(
            i18n("deleteThisInstance"),
            i18n("confirmDeleteInstance"),
            async () => {
                try {
                    const originalId = calendarEvent.extendedProps.originalId;
                    // 从 event.id 提取原始实例键，优先使用它作为排除键
                    const parsedInstance = parseReminderInstanceId(calendarEvent.id);
                    const instanceDate = parsedInstance?.instanceDate || calendarEvent.extendedProps.date;

                    // 立即从 UI 中移除原事件和关联的已完成任务时间事件
                    const targetId = calendarEvent.id;
                    this.calendar.getEvents().forEach(event => {
                        if (event.id === targetId) {
                            event.remove();
                        }
                        // 同时移除关联的已完成任务时间事件
                        if (event.extendedProps.type === 'completedTaskTime') {
                            const completedEventId = event.extendedProps.eventId;
                            if (completedEventId === targetId || completedEventId === `${originalId}_${instanceDate}`) {
                                event.remove();
                            }
                        }
                    });

                    const undo = await this.addExcludedDate(originalId, instanceDate);

                    undo.show(i18n("instanceDeleted"));
                    window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'calendar' } }));
                } catch (error) {
                    console.error("Failed to delete repeat instance:", error);
                    showMessage(i18n("deleteInstanceFailed"));
                }
            }
        );
    }
    private async addExcludedDate(originalId: string, excludeDate: string): Promise<TaskActionUndo> {
        const reminderData = await getAllReminders(this.plugin);
        const undo = await saveExcludedTaskInstance(this.plugin, reminderData, originalId, excludeDate);
        await this.refreshRecurringMobileNotifications(reminderData, [originalId]);
        return undo;
    }
    // 添加复制块引功能
    private async copyBlockRef(calendarEvent: any) {
        try {
            // 检查是否有绑定的块ID
            if (!calendarEvent.extendedProps.blockId) {
                showMessage(i18n("unboundReminder") + i18n("bindBlockFirstSuffix"));
                return;
            }

            // 获取块ID
            const blockId = calendarEvent.extendedProps.blockId;

            if (!blockId) {
                showMessage(i18n("cannotGetDocumentId"));
                return;
            }

            // 获取事件标题（移除可能存在的分类图标前缀）
            let title = calendarEvent.title || i18n("unnamedNote");

            // 移除分类图标（如果存在）
            // 移除分类图标（如果存在）
            if (calendarEvent.extendedProps.categoryId) {
                const categoryIds = calendarEvent.extendedProps.categoryId.split(',');
                for (const id of categoryIds) {
                    const category = this.categoryManager.getCategoryById(id);
                    if (category && category.icon) {
                        const iconPrefix = `${category.icon} `;
                        if (title.startsWith(iconPrefix)) {
                            title = title.substring(iconPrefix.length);
                            break;
                        }
                    }
                }
            }

            // 生成静态锚文本块引格式
            const blockRef = `((${blockId} "${title}"))`;

            // 复制到剪贴板
            await platformUtils.writeText(blockRef);
            // showMessage("块引已复制到剪贴板");

        } catch (error) {
            console.error("Failed to copy block reference:", error);
            showMessage(i18n("operationFailed"));
        }
    }

    // 添加复制事件标题功能
    private async copyEventTitle(calendarEvent: any) {
        try {
            // 获取事件标题（移除可能存在的分类图标前缀）
            let title = calendarEvent.title || i18n("unnamedNote");

            // 移除分类图标（如果存在）
            // 移除分类图标（如果存在）
            if (calendarEvent.extendedProps.categoryId) {
                const categoryIds = calendarEvent.extendedProps.categoryId.split(',');
                for (const id of categoryIds) {
                    const category = this.categoryManager.getCategoryById(id);
                    if (category && category.icon) {
                        const iconPrefix = `${category.icon} `;
                        if (title.startsWith(iconPrefix)) {
                            title = title.substring(iconPrefix.length);
                            break;
                        }
                    }
                }
            }

            // 复制到剪贴板
            await platformUtils.writeText(title);
            showMessage(i18n("eventTitleCopied") || "事件标题已复制到剪贴板");

        } catch (error) {
            console.error("Failed to copy event title:", error);
            showMessage(i18n("operationFailed"));
        }
    }

    // 添加创建明日副本功能
    private async createCopy(calendarEvent: any, targetDate?: Date) {
        try {
            // 获取事件的原始信息
            const props = calendarEvent.extendedProps;
            const originalId = (props.isRepeated || props.repeat?.enabled) ? props.originalId : calendarEvent.id;

            const reminderData = await this.plugin.loadReminderData();
            const originalReminder = reminderData[originalId];

            if (!originalReminder) {
                showMessage(i18n("operationFailed"));
                return;
            }

            // 如果没有指定目标日期，则使用原事件日期
            let dateStr: string;
            if (targetDate) {
                dateStr = getLocalDateString(targetDate);
            } else {
                dateStr = props.date || originalReminder.date;
            }

            // 构造新提醒对象
            const newReminderId = `reminder_${Date.now()}_${Math.random().toString(36).substr(2, 9)} `;

            // 复制字段，排除管理字段和实例特有字段
            const newReminder: any = {
                ...originalReminder,
                id: newReminderId,
                date: dateStr,
                completed: false, // 复制出来的始终是未完成
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
                notifiedTime: false,
                repeat: undefined, // 复制为普通副本，不继承重复性
                parentId: originalReminder.parentId || null
            };

            // 删除实例特有属性和不必要的管理字段
            delete newReminder.isRepeated;
            delete newReminder.originalId;
            delete newReminder.instanceDate;
            delete newReminder.completedTime;
            delete newReminder.notified;

            // 处理跨天事件的时间位移
            if (originalReminder.endDate && targetDate) {
                const originalStart = new Date(originalReminder.date);
                const originalEnd = new Date(originalReminder.endDate);
                const dayDiff = Math.round((originalEnd.getTime() - originalStart.getTime()) / (1000 * 60 * 60 * 24)); // Wait, 1000*1000 is wrong, it should be 1000*60*60*24

                const newEnd = new Date(targetDate);
                newEnd.setDate(newEnd.getDate() + dayDiff);
                newReminder.endDate = getLocalDateString(newEnd);
            }

            // 保存数据
            reminderData[newReminderId] = newReminder;
            await this.plugin.saveReminderData(reminderData);

            // 如果有绑定块，更新块的书签状态
            if (newReminder.blockId) {
                await updateBindBlockAtrrs(newReminder.blockId, this.plugin);
            }

            // 刷新日历事件
            await this.refreshEvents();
            showMessage(i18n("copyCreated") || "副本已创建");

        } catch (error) {
            console.error("Failed to create duplicate:", error);
            showMessage(i18n("operationFailed"));
        }
    }


    private async setPriority(calendarEvent: any, priority: string) {
        try {
            // 对于重复事件实例，优先修改单个实例的优先级
            if (calendarEvent.extendedProps.isRepeated) {
                // 从 ID 中提取原始实例日期键（格式为 <id>_<date>）
                const parsedInstance = parseReminderInstanceId(calendarEvent.id);
                const originalInstanceDate = parsedInstance?.instanceDate || calendarEvent.extendedProps.date;
                await this.setInstancePriority(calendarEvent.extendedProps.originalId, originalInstanceDate, priority);
                return;
            }

            const reminderId = calendarEvent.id;
            const reminderData = await getAllReminders(this.plugin);

            if (reminderData[reminderId]) {
                reminderData[reminderId].priority = priority;
                await saveReminders(this.plugin, reminderData);

                // 触发更新事件
                window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'calendar' } }));

                // 立即刷新事件显示
                await this.refreshEvents();

                const priorityNames = {
                    'high': i18n("high"),
                    'medium': i18n("medium"),
                    'low': i18n("low"),
                    'none': i18n("none")
                };
                showMessage(i18n("prioritySet", { priority: priorityNames[priority] }));
            }
        } catch (error) {
            console.error("Failed to set priority:", error);
            showMessage(i18n("setPriorityFailed"));
        }
    }

    /**
     * 设置重复实例的优先级
     */
    private async setInstancePriority(originalId: string, instanceDate: string, priority: string) {
        try {
            const reminderData = await getAllReminders(this.plugin);
            const originalReminder = reminderData[originalId];

            if (!originalReminder) {
                showMessage(i18n("reminderNotExist"));
                return;
            }

            setRepeatInstanceOverride(originalReminder, instanceDate, 'priority', priority);

            await saveReminders(this.plugin, reminderData);

            // 刷新界面显示并通知其他面板
            await this.refreshEvents();
            window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'calendar' } }));

            showMessage(i18n("instanceModified") || "实例已修改");
        } catch (error) {
            console.error("Failed to set instance priority:", error);
            showMessage(i18n("operationFailed"));
        }
    }

    private async deleteEvent(calendarEvent: any) {
        const actualId = calendarEvent.id.includes('_block_') ? calendarEvent.id.split('_block_')[0] : calendarEvent.id;
        const props = calendarEvent.extendedProps;
        if (props.isRepeated || props.repeat?.enabled) {
            const reminderId = props.isRepeated ? props.originalId : actualId;
            showDeleteRepeatTaskDialog({
                title: calendarEvent.title,
                onConfirm: keepCompletedInstances => this.performDeleteEvent(reminderId, keepCompletedInstances)
            });
        } else {
            await confirm(
                i18n("deleteReminder"),
                i18n("confirmDelete", { title: calendarEvent.title }),
                () => {
                    this.performDeleteEvent(actualId);
                }
            );
        }
    }

    private async performDeleteEvent(reminderId: string, keepCompletedInstances: boolean = false) {
        // 1. 立即从日历 UI 中移除 (Optimistic UI)
        this.calendar.getEvents().forEach(event => {
            if (keepCompletedInstances && event.extendedProps.completed &&
                (event.extendedProps.originalId === reminderId ||
                    event.extendedProps.eventId?.startsWith(`${reminderId}_`))) {
                return;
            }
            if (event.id === reminderId || event.extendedProps.originalId === reminderId) {
                event.remove();
            }
            // 同时移除关联的已完成任务时间事件
            if (event.extendedProps.type === 'completedTaskTime') {
                const completedEventId = event.extendedProps.eventId;
                const completedOriginalId = event.extendedProps.originalId;
                if (completedEventId === reminderId || completedOriginalId === reminderId ||
                    (completedEventId && completedEventId.startsWith(`${reminderId}_`))) {
                    event.remove();
                }
            }
        });

        // 2. 后台处理数据保存和同步
        await (async () => {
            try {
                const reminderData = await getAllReminders(this.plugin);
                const undo = new TaskActionUndo(this.plugin, reminderData);

                if (reminderData[reminderId]) {
                    const reminder = reminderData[reminderId];
                    const completedReminders = keepCompletedInstances
                        ? createCompletedInstanceReminders(reminder, {
                            settings: this.reminderSkipSettings || this.plugin?.settings,
                            holidayData: this.holidays as HolidayData
                        })
                        : {};
                    const blockIds = new Set<string>([reminder.blockId, ...Object.values(completedReminders).map(instance => instance.blockId)].filter(Boolean));
                    // 取消移动端通知
                    await this.plugin.cancelMobileNotification(reminderId);
                    if (reminder.isSubscribed && isWritableSubscriptionType(reminder.subscriptionType)) {
                        const { deleteSubscriptionReminderTask } = await import('../../utils/icsSubscription');
                        await deleteSubscriptionReminderTask(this.plugin, reminder);
                    }
                    delete reminderData[reminderId];
                    Object.assign(reminderData, completedReminders);
                    // 保存数据到存储
                    await undo.save(reminderData);
                    if (keepCompletedInstances) {
                        await this.refreshEvents();
                    }
                    // 保存成功后再通知，确保其它日历实例刷新时读取到最新数据
                    window.dispatchEvent(new CustomEvent('reminderUpdated', {
                        detail: { source: 'calendar', instanceId: this.calendarViewInstanceId }
                    }));

                    // 后台更新块属性
                    for (const blockId of blockIds) {
                        try {
                            await updateBindBlockAtrrs(blockId, this.plugin);
                        } catch (err) {
                            console.error("Failed to update block attributes in background:", err);
                        }
                    }


                    undo.show(i18n("reminderDeleted"));
                }
            } catch (error) {
                console.error("Error deleting reminder in background:", error);
                showMessage(i18n("deleteReminderFailed"));
                // 失败时同步数据回滚显示
                await this.refreshEvents();
            }
        })();
    }

    private async refreshTaskMobileNotification(reminder: any, reminderIdForFallback?: string): Promise<void> {
        if (!reminder) return;
        if (this.plugin?.updateMobileNotification) {
            try {
                await this.plugin.updateMobileNotification(reminder);
            } catch (e) {
                console.warn("Failed to refresh task mobile notifications in calendar:", reminder?.id || reminderIdForFallback, e);
            }
            return;
        }

        // 兼容兜底：无 updateMobileNotification 时，至少清理通知避免继续提醒
        const fallbackId = reminder?.id || reminderIdForFallback;
        if (fallbackId && this.plugin?.cancelMobileNotification) {
            try {
                await this.plugin.cancelMobileNotification(fallbackId);
            } catch (e) {
                console.warn("Failed to cancel task mobile notifications in calendar:", fallbackId, e);
            }
        }
    }

    private async refreshRecurringMobileNotifications(reminderData: any, originalIds: Iterable<string>): Promise<void> {
        const uniqueIds = Array.from(new Set(Array.from(originalIds || []).filter(Boolean)));
        for (const originalId of uniqueIds) {
            await this.refreshTaskMobileNotification(reminderData?.[originalId], originalId);
        }
    }

    private renderEventContent(eventInfo) {
        const { event, timeText } = eventInfo;
        const props = event.extendedProps;
        if (props.type === 'pomodoroDailySummary') {
            const summary = document.createElement('div');
            summary.className = 'fc-event-main-frame pomodoro-daily-summary-content';
            summary.innerHTML = renderTaskMetadataIcon('tomato');
            const text = document.createElement('span');
            text.className = 'pomodoro-daily-summary-text';
            text.textContent = event.title;
            summary.appendChild(text);
            return { domNodes: [summary] };
        }

        const isEmptySelectionMirror = eventInfo.isMirror === true &&
            eventInfo.isDragging !== true &&
            eventInfo.isResizing !== true &&
            !String(event.title || '').trim() &&
            !props.type;

        if (isEmptySelectionMirror) {
            const mainFrame = document.createElement('div');
            mainFrame.className = 'fc-event-main-frame reminder-selection-mirror-frame';

            if (timeText) {
                const timeEl = document.createElement('div');
                timeEl.className = 'fc-event-time reminder-selection-mirror-time';
                timeEl.textContent = timeText;
                mainFrame.appendChild(timeEl);
            }

            return { domNodes: [mainFrame] };
        }

        const isReminderTimeEvent = props.type === 'reminderTime';

        // Special rendering for Pomodoro events
        if (props.type === 'pomodoro') {
            const mainFrame = document.createElement('div');
            mainFrame.className = 'fc-event-main-frame';
            mainFrame.style.cssText = `
                padding: 2px 4px;
                height: 100%;
                box-sizing: border-box;
                display: flex;
                flex-direction: column;
                min-height: 0;
                overflow: hidden;
            `;

            const titleEl = document.createElement('div');
            titleEl.className = 'fc-event-title';
            titleEl.style.cssText = `
                flex: 0 0 auto;
                min-height: 1.2em;
                line-height: 1.2;
                white-space: nowrap;
                overflow: hidden;
                text-overflow: clip;
            `;
            const phase = props.originalSession?.type;
            titleEl.innerHTML = props.originalSession?.inProgress
                ? renderTaskMetadataIcon('hourglass')
                : renderPomodoroIcons(phase === 'longBreak' ? '🧘' : phase === 'shortBreak' ? '🍵' : '🍅');
            titleEl.appendChild(document.createTextNode(' ' + event.title.replace(/^(?:🍅|⏳)\s*/u, '')));
            mainFrame.appendChild(titleEl);

            if (timeText) {
                const timeEl = document.createElement('div');
                timeEl.className = 'fc-event-time';
                timeEl.style.cssText = `
                    flex: 0 0 auto;
                    line-height: 1.2;
                    white-space: nowrap;
                    overflow: hidden;
                    text-overflow: clip;
                `;
                timeEl.textContent = timeText;
                mainFrame.appendChild(timeEl);
            }

            const durationMinutes = Math.max(0, Math.round(Number(props.duration) || 0));
            if (durationMinutes > 0) {
                const durationEl = document.createElement('div');
                durationEl.className = 'pomodoro-event-duration';
                durationEl.style.cssText = `
                    flex: 0 0 auto;
                    font-size: 0.85em;
                    opacity: 0.85;
                    margin-top: 2px;
                    line-height: 1.2;
                    white-space: nowrap;
                    overflow: hidden;
                    text-overflow: clip;
                `;
                setTaskMetadataText(durationEl, `⏱ ${durationMinutes} ${i18n("minutes") || "分钟"}`);
                mainFrame.appendChild(durationEl);
            }

            const note = String(props.note || '').trim();
            if (note) {
                const noteEl = document.createElement('div');
                noteEl.className = 'reminder-event-note';
                noteEl.style.cssText = `
                    flex: 1 1 auto;
                    min-height: 0;
                    margin-top: 2px;
                    overflow: hidden;
                    display: -webkit-box;
                    -webkit-line-clamp: 2;
                    -webkit-box-orient: vertical;
                    line-height: 1.2;
                    font-size: 0.85em;
                `;
                noteEl.innerHTML = this.lute ? this.lute.Md2HTML(note) : this.escapeHtml(note);
                noteEl.querySelectorAll('p, ul, ol, blockquote').forEach((el: HTMLElement) => {
                    el.style.margin = '0';
                });
                mainFrame.appendChild(noteEl);
            }

            return { domNodes: [mainFrame] };
        }

        // Special rendering for completed task time events
        if (props.type === 'completedTaskTime') {
            const mainFrame = document.createElement('div');
            mainFrame.className = 'fc-event-main-frame';
            mainFrame.style.padding = '2px 4px';

            // 只显示完成时间（结束时间），不显示时间段
            if (props.completedTime) {
                const completedDate = new Date(props.completedTime);
                const formattedTime = completedDate.toLocaleTimeString(getLocaleTag(), { hour: '2-digit', minute: '2-digit', hour12: false });
                const timeEl = document.createElement('div');
                timeEl.className = 'fc-event-time';
                timeEl.textContent = formattedTime;
                mainFrame.appendChild(timeEl);
            }

            const titleEl = document.createElement('div');
            titleEl.className = 'fc-event-title';
            renderTaskTitleContent(titleEl, event.title, props.blockId || props.docId, true);
            titleEl.style.textDecoration = 'line-through';
            mainFrame.appendChild(titleEl);

            return { domNodes: [mainFrame] };
        }

        // 创建主容器
        const mainFrame = document.createElement('div');
        mainFrame.className = 'fc-event-main-frame';
        mainFrame.setAttribute('data-event-id', event.id);

        // 顶部行：放置复选框和任务标题（同一行）
        const topRow = document.createElement('div');
        topRow.className = 'reminder-event-top-row';

        // 1. 复选框 or 只读图标
        if (props.isSubscribed || props.isHabit) {
            const subIcon = document.createElement('span');
            const isHabit = !!props.isHabit;
            const customIcon = isHabit ? props.icon : null;
            const customColor = isHabit ? props.color : null;

            subIcon.innerHTML = customIcon || (isHabit ? '🌱' : renderTaskMetadataIcon('calendar', 10));
            subIcon.classList.add('ariaLabel'); subIcon.setAttribute('aria-label', isHabit
                ? (i18n("habitPanelTitle") || "习惯")
                : (i18n("subscribedTaskReadOnly") || "订阅任务（只读）"));
            subIcon.style.width = '14px';
            subIcon.style.height = '14px';
            subIcon.style.display = 'flex';
            subIcon.style.alignItems = 'center';
            subIcon.style.justifyContent = 'center';
            subIcon.style.fontSize = '10px';
            subIcon.style.backgroundColor = customColor || (isHabit ? '#2e7d32' : 'var(--b3-theme-primary)');
            subIcon.style.borderRadius = '50%';
            subIcon.style.lineHeight = '1';
            subIcon.style.flexShrink = '0';
            topRow.appendChild(subIcon);
        } else if (this.showEventCheckbox && !isReminderTimeEvent) {
            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.className = 'reminder-calendar-event-checkbox';
            checkbox.checked = props.completed || false;
            checkbox.addEventListener('click', (e) => {
                e.stopPropagation();
                this.toggleEventCompleted(event);
            });
            topRow.appendChild(checkbox);
        }

        // 2. 任务标题（与复选框同行）
        const titleEl = document.createElement('div');
        titleEl.className = 'fc-event-title';
        const titleText = isReminderTimeEvent ? event.title.replace(/^⏰\s*/u, '') : event.title;
        const boundBlockId = !props.isHabit ? (props.blockId || props.docId) : undefined;
        if (boundBlockId) {
            const textSpan = document.createElement('span');
            renderTaskTitleContent(textSpan, titleText, boundBlockId, true);
            textSpan.style.display = 'inline-block';
            textSpan.style.boxSizing = 'border-box';
            textSpan.style.paddingBottom = '2px';
            textSpan.style.borderBottom = `2px dashed currentColor `;
            textSpan.style.cursor = 'pointer';
            textSpan.setAttribute('data-type', 'a');
            textSpan.setAttribute('data-href', `siyuan://blocks/${boundBlockId}`);
            textSpan.classList.add('ariaLabel'); textSpan.setAttribute('aria-label', i18n("boundToBlock"));

            titleEl.appendChild(textSpan);
        } else {
            renderTaskTitleContent(titleEl, titleText, undefined, true);
        }
        if (isReminderTimeEvent) {
            const alarmIcon = document.createElement('span');
            alarmIcon.innerHTML = renderTaskMetadataIcon('alarm');
            titleEl.prepend(alarmIcon, ' ');
        }

        // 实际打卡时间事件在标题前显示本次打卡 emoji，左侧仍保留习惯自身图标
        if (props.type === 'habitCheckInTime' && props.checkInEmoji) {
            const checkInEmoji = document.createElement('span');
            checkInEmoji.className = 'habit-check-in-emoji';
            checkInEmoji.textContent = props.checkInEmoji;
            checkInEmoji.classList.add('ariaLabel');
            checkInEmoji.setAttribute('aria-label', i18n("habitCheckinLabel") || "打卡");
            titleEl.prepend(checkInEmoji, document.createTextNode(' '));
        }

        // 重复图标 (移动到标题前)
        if (props.isRepeated || props.repeat?.enabled) {
            const repeatIcon = document.createElement('span');
            repeatIcon.className = 'reminder-event-icon';
            repeatIcon.style.flexShrink = '0';
            if (props.isRepeated) {
                repeatIcon.innerHTML = renderTaskMetadataIcon('repeat');
                repeatIcon.classList.add('ariaLabel'); repeatIcon.setAttribute('aria-label', i18n("repeatInstance"));
            } else {
                repeatIcon.innerHTML = renderTaskMetadataIcon('repeat');
                repeatIcon.classList.add('ariaLabel'); repeatIcon.setAttribute('aria-label', i18n("repeatSeries"));
            }
            topRow.appendChild(repeatIcon);
        }

        topRow.appendChild(titleEl);

        mainFrame.appendChild(topRow);

        // 月视图已在习惯标题前显示打卡 emoji，不再额外占用一行重复显示
        if (props.type === 'habitCheckInTime' && eventInfo.view?.type !== 'dayGridMonth') {
            const checkInEmoji = props.checkInEmoji;
            if (checkInEmoji) {
                const checkInLine = document.createElement('div');
                checkInLine.className = 'reminder-event-habit-checkins';
                checkInLine.style.cssText = `
                    margin-top: 2px;
                    font-size: 11px;
                    line-height: 1.2;
                    opacity: 0.9;
                    overflow: hidden;
                    text-overflow: ellipsis;
                    white-space: nowrap;
                `;
                checkInLine.textContent = `${i18n("habitCheckinLabel") || "打卡"}：${checkInEmoji}`;
                mainFrame.appendChild(checkInLine);
            }
        }

        // 3. 指标行：放置状态图标
        const indicatorsRow = document.createElement('div');
        indicatorsRow.className = 'reminder-event-indicators-row';
        if (!props.isSubscribed && !props.isHabit && (!this.showEventCheckbox || isReminderTimeEvent)) {
            indicatorsRow.style.paddingLeft = '0';
        }

        // 分类图标 (订阅图标已移至顶部复选框位置)
        // 分类图标 (订阅图标已移至顶部复选框位置)
        if (this.showCategoryAndProject && !props.isSubscribed && !props.isHabit && props.categoryId) {
            const categoryIds = props.categoryId.split(',');
            categoryIds.forEach(id => {
                const category = this.categoryManager.getCategoryById(id);
                if (category && category.icon) {
                    const catIcon = document.createElement('span');
                    catIcon.className = 'reminder-event-icon';
                    catIcon.innerHTML = category.icon;
                    catIcon.classList.add('ariaLabel'); catIcon.setAttribute('aria-label', category.name);
                    indicatorsRow.appendChild(catIcon);
                }
            });
        }

        // 只有当有图标时才添加指标行
        if (indicatorsRow.children.length > 0) {
            mainFrame.appendChild(indicatorsRow);
        }

        // 4. 显示标签：项目名、自定义分组名、文档名或父任务名
        let labelText = '';
        let labelColor = '';

        // 如果是子任务，优先显示父任务信息
        if (props.parentId && props.parentTitle) {
            labelText = i18n("parentTaskWithArrow", { title: String(props.parentTitle) });
        }

        if (this.showCategoryAndProject) {
            if (props.projectId) {
                // 如果有项目，显示项目名（带📂图标）
                const project = this.projectManager.getProjectById(props.projectId);
                if (project) {
                    const projectText = `📂 ${project.name} `;
                    labelColor = this.projectManager.getProjectColor(props.projectId);

                    // 如果有自定义分组，显示"项目/自定义分组"（使用预加载的名称）
                    if (props.customGroupId && props.customGroupName) {
                        labelText = `📂 ${project.name} / ${props.customGroupName}`;
                    } else {
                        labelText = projectText;
                    }
                }
            } else if (props.docTitle && props.docId && props.blockId && props.docId !== props.blockId) {
                // 如果没有项目，且绑定块是块而不是文档，显示文档名（带📄图标）
                labelText = `📄 ${props.docTitle}`;
            }
        }

        if (labelText) {
            const labelEl = document.createElement('div');
            labelEl.className = 'reminder-event-label';
            labelEl.textContent = labelText;

            // 如果有项目颜色，应用颜色样式
            if (labelColor) {
                labelEl.style.cssText = `
                    background-color: ${colorWithOpacity(labelColor, 0.3)};
                    color: white;
                    padding: 2px 6px;
                    border-radius: 3px;
                    display: -webkit-box;
                    -webkit-line-clamp: 3;
                    -webkit-box-orient: vertical;
                    overflow: hidden;
                    word-break: break-all;
                    font-size: 11px;
                    margin-top: 2px;
                    line-height: 1.2;
                `;
            }

            mainFrame.appendChild(labelEl);
        }

        // 5. 时间 (使用内置类名和 timeText) - 放在标题之后，空间不足时自动隐藏
        if (!event.allDay && timeText) {
            const timeEl = document.createElement('div');
            timeEl.className = 'fc-event-time';
            timeEl.textContent = timeText;
            mainFrame.appendChild(timeEl);
        }

        // 6. 备注（拆分正文按需加载）
        const shouldRenderEventNote = (!props.isSubscribed && hasTaskNote(props))
            || (props.isSubscribed && props.showNoteInCalendar === true && hasTaskNote(props));
        if (shouldRenderEventNote) {
            const noteEl = document.createElement('div');
            noteEl.className = 'reminder-event-note';
            const renderCalendarNote = (md: string) => {
                noteEl.innerHTML = this.lute ? this.lute.Md2HTML(md) : md;
                const imgTags = noteEl.querySelectorAll('img');
                imgTags.forEach(img => {
                    const src = img.getAttribute('src');
                    if (src && src.startsWith('/data/storage/petal/siyuan-plugin-task-note-management/assets/')) {
                        import('../../api').then(({ getFileBlob }) => {
                            getFileBlob(src).then(blob => {
                                if (blob) {
                                    img.src = URL.createObjectURL(blob);
                                }
                            });
                        });
                    }
                });
            };

            const noteRef = resolveTaskNoteRef({ ...props, id: props.eventId || event.id });
            const immediateNote = noteRef.inlineNote
                ?? getCachedTaskNote(noteRef.noteId)
                ?? (noteRef.fallbackNoteId ? getCachedTaskNote(noteRef.fallbackNoteId) : undefined);

            if (immediateNote !== undefined) {
                if (immediateNote.trim()) {
                    renderCalendarNote(immediateNote);
                    mainFrame.appendChild(noteEl);
                }
            } else {
                if (noteRef.summary) {
                    noteEl.textContent = noteRef.summary;
                }
                const loadToken = `${noteRef.noteId}:${Date.now()}:${Math.random()}`;
                noteEl.dataset.noteLoadToken = loadToken;
                void loadTaskNote(this.plugin, { ...props, id: props.eventId || event.id }).then((loaded) => {
                    if (noteEl.dataset.noteLoadToken !== loadToken) return;
                    if (loaded && loaded.trim()) {
                        renderCalendarNote(loaded);
                    } else if (!noteRef.summary) {
                        noteEl.remove();
                    }
                });
                mainFrame.appendChild(noteEl);
            }
        }

        return { domNodes: [mainFrame] };
    }

    // ...existing code...

    private async toggleEventCompleted(event, action?: 'global' | 'today', targetDate?: string) {
        try {
            const reminderData = await getAllReminders(this.plugin);

            if (event.extendedProps.isRepeated) {
                // 处理重复事件实例
                const originalId = event.extendedProps.originalId;
                const parsedInstance = parseReminderInstanceId(event.id);
                const instanceDate = parsedInstance?.instanceDate || event.extendedProps.date;

                if (reminderData[originalId]) {
                    const originalReminder = reminderData[originalId];
                    const isInstanceCompleted = isRepeatInstanceCompleted(originalReminder, instanceDate);
                    setRepeatInstanceCompletion(originalReminder, instanceDate, !isInstanceCompleted);

                    await saveReminders(this.plugin, reminderData);
                    await this.refreshRecurringMobileNotifications(reminderData, [originalId]);

                    // 更新块的书签状态
                    const blockId = reminderData[originalId].blockId;
                    if (blockId) {
                        await updateBindBlockAtrrs(blockId, this.plugin);
                    }

                    // 触发更新事件
                    window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'calendar' } }));

                    // 立即刷新事件显示
                    await this.refreshEvents();
                }
            } else {
                // 处理普通事件
                const reminderId = event.id;

                if (reminderData[reminderId]) {
                    const blockId = reminderData[reminderId].blockId;
                    const reminder = reminderData[reminderId];

                    const startDateStr = reminder.date || reminder.endDate;
                    const endDateStr = reminder.endDate || startDateStr;
                    const isCrossDay = startDateStr && endDateStr && startDateStr !== endDateStr;

                    const viewType = this.calendar?.view?.type;
                    const isSingleDayView = viewType === 'timeGridDay' ||
                        viewType === 'dayGridDay' ||
                        viewType === 'listDay';

                    const settings = this.reminderSkipSettings || this.plugin?.settings || {};
                    const checkboxAction = settings.checkboxActionForSpanningAndDessert || 'global';

                    const useTodayAction = action === 'today' || (action === undefined && isCrossDay && isSingleDayView && checkboxAction === 'today');

                    if (useTodayAction && this.calendar) {
                        const viewDate = targetDate || (isSingleDayView ? getLocalDateString(this.calendar.getDate()) : getLogicalDateString());

                        if (reminder.completed) {
                            // 如果是全局完成的，取消全局完成状态
                            reminder.completed = false;
                            delete reminder.completedTime;

                            await saveReminders(this.plugin, reminderData);
                            await this.refreshTaskMobileNotification(reminder, reminderId);

                            if (blockId) {
                                await updateBindBlockAtrrs(blockId, this.plugin);
                            }

                            if (event && typeof event.setExtendedProp === 'function') {
                                event.setExtendedProp('completed', false);
                            }
                            window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'calendar' } }));
                            await this.refreshEvents();
                        } else {
                            if (!reminder.dailyCompletions) {
                                reminder.dailyCompletions = {};
                            }
                            if (!reminder.dailyCompletionsTimes) {
                                reminder.dailyCompletionsTimes = {};
                            }

                            const isCurrentlyCompleted = reminder.dailyCompletions[viewDate] === true;
                            const newCompletedState = !isCurrentlyCompleted;

                            if (newCompletedState) {
                                reminder.dailyCompletions[viewDate] = true;
                                reminder.dailyCompletionsTimes[viewDate] = getLocalDateTimeString(new Date());
                            } else {
                                delete reminder.dailyCompletions[viewDate];
                                delete reminder.dailyCompletionsTimes[viewDate];
                            }

                            await saveReminders(this.plugin, reminderData);
                            await this.refreshTaskMobileNotification(reminder, reminderId);

                            if (blockId) {
                                await updateBindBlockAtrrs(blockId, this.plugin);
                            }

                            if (event && typeof event.setExtendedProp === 'function') {
                                event.setExtendedProp('completed', newCompletedState);
                            }
                            window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'calendar' } }));
                            await this.refreshEvents();
                        }
                    } else {
                        const newCompletedState = !reminder.completed;
                        reminder.completed = newCompletedState;

                        // 记录或清除完成时间
                        if (newCompletedState) {
                            reminder.completedTime = getLocalDateTimeString(new Date());
                        } else {
                            delete reminder.completedTime;
                        }

                        await saveReminders(this.plugin, reminderData);
                        await this.refreshTaskMobileNotification(reminderData[reminderId], reminderId);

                        // 更新块的书签状态
                        if (blockId) {
                            await updateBindBlockAtrrs(blockId, this.plugin);
                        }

                        // 更新事件的显示状态
                        if (event && typeof event.setExtendedProp === 'function') {
                            event.setExtendedProp('completed', newCompletedState);
                        }

                        // 触发更新事件
                        window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'calendar' } }));

                        // 立即刷新事件显示
                        await this.refreshEvents();
                    }
                }
            }
        } catch (error) {
            console.error("Failed to toggle event completion:", error);
            showMessage(i18n("toggleCompletionFailed"));
        }
    }

    private async toggleEventTodayIgnored(event: any, targetDate: string) {
        try {
            const reminderData = await getAllReminders(this.plugin);
            const reminderId = event.extendedProps?.originalId || event.id;
            const reminder = reminderData[reminderId];
            if (reminder) {
                if (!Array.isArray(reminder.todayIgnored)) {
                    reminder.todayIgnored = [];
                }
                const isCurrentlyIgnored = reminder.todayIgnored.includes(targetDate);
                if (isCurrentlyIgnored) {
                    reminder.todayIgnored = reminder.todayIgnored.filter((d: string) => d !== targetDate);
                } else {
                    reminder.todayIgnored.push(targetDate);
                }
                await saveReminders(this.plugin, reminderData);

                const blockId = reminder.blockId;
                if (blockId) {
                    try { await updateBindBlockAtrrs(blockId, this.plugin); } catch (e) { /* ignore */ }
                }

                window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'calendar' } }));
                await this.refreshEvents();
                showMessage(isCurrentlyIgnored ? (i18n("undoDailyDessertIgnore") || "已取消今日忽略") : i18n("taskIgnoredToday"));
            }
        } catch (e) {
            console.error("Failed to toggle ignore-today state", e);
            showMessage(i18n("operationFailed"));
        }
    }

    private startAllDayDragTracking(info: any) {
        const event = info.event;
        if (!event.allDay) return;

        this.forceHideTooltip();

        this.allDayDragState = {
            draggedEvent: event,
            targetEvent: null,
            isAbove: false,
            date: getLocalDateString(event.start)
        };

        this.allDayDragListener = (e: MouseEvent | TouchEvent) => this.handleAllDayDragMove(e);
        window.addEventListener('mousemove', this.allDayDragListener);
        window.addEventListener('touchmove', this.allDayDragListener, { passive: true });
    }

    private async stopAllDayDragTracking(info?: any) {
        if (!this.allDayDragState) return;

        // 1. 立即移除监听器，切断未来的所有输入流
        if (this.allDayDragListener) {
            window.removeEventListener('mousemove', this.allDayDragListener);
            window.removeEventListener('touchmove', this.allDayDragListener);
            this.allDayDragListener = null;
        }

        // 2. 最后一次同步释放点
        if (info && info.jsEvent) {
            try {
                this.handleAllDayDragMove(info.jsEvent);
            } catch (err) {
                console.warn('Final drag sync failed:', err);
            }
        }

        // 3. 彻底锁定状态并显示层断开
        this.allDayDragState.isLocked = true;
        this.hideDropIndicator();

        const stateToProcess = { ...this.allDayDragState };

        // 未经过其他全天任务发生重排时，直接结束，避免无意义保存与 refreshEvents 清掉移动端选中调整框
        if (!stateToProcess.targetEvent) {
            this.allDayDragState = null;
            this.isDragging = false;
            return;
        }

        // 4. 执行异步重排序
        const reorderPromise = this.handleAllDayReorder(stateToProcess);
        this.allDayReorderPromise = reorderPromise;
        try {
            await reorderPromise;
        } finally {
            if (this.allDayReorderPromise === reorderPromise) {
                this.allDayReorderPromise = null;
            }
            this.allDayDragState = null;
            this.isDragging = false;
            if (this.refreshPendingDuringDrag) {
                this.refreshPendingDuringDrag = false;
                this.refreshEvents();
            }
        }
    }

    private handleAllDayDragMove(e: MouseEvent | TouchEvent) {
        // 如果状态已锁定或监听器已移除，停止处理，确保位置不再变化
        if (!this.allDayDragState || this.allDayDragState.isLocked) return;
        // 如果不是在 stop 阶段主动调用的同步，且监听器已不存在，则返回
        if (!this.allDayDragListener && (!this.isDragging)) return;

        let clientX: number | undefined;
        let clientY: number | undefined;
        if ('touches' in e) {
            const touch = e.touches[0] || e.changedTouches?.[0];
            if (!touch) return;
            clientX = touch.clientX;
            clientY = touch.clientY;
        } else {
            clientX = e.clientX;
            clientY = e.clientY;
        }
        if (typeof clientX !== 'number' || typeof clientY !== 'number') return;

        // 查找指针下的事件 harness
        const el = document.elementFromPoint(clientX, clientY);
        const harness = el?.closest('.fc-daygrid-event-harness') as HTMLElement;

        if (harness) {
            const mainFrame = harness.querySelector('.fc-event-main-frame');
            const eventId = mainFrame?.getAttribute('data-event-id');

            // 排除正在拖动的事件自身
            if (eventId && eventId !== this.allDayDragState.draggedEvent.id) {
                const rect = harness.getBoundingClientRect();
                const isAbove = clientY < rect.top + rect.height / 2;

                const dayCell = harness.closest('.fc-daygrid-day') as HTMLElement;
                const cellDate = dayCell?.getAttribute('data-date');

                if (cellDate) {
                    this.allDayDragState.targetEvent = { id: eventId, el: harness };
                    this.allDayDragState.isAbove = isAbove;
                    this.allDayDragState.date = cellDate;

                    this.showAllDayDropIndicator(harness, isAbove);
                    return;
                }
            }
        }

        // 如果不在 harness 上，检查是否在日期单元格上
        const dayCell = el?.closest('.fc-daygrid-day') as HTMLElement;
        const cellDate = dayCell?.getAttribute('data-date');
        if (cellDate) {
            this.allDayDragState.date = cellDate;
        }

        this.allDayDragState.targetEvent = null;
        this.hideDropIndicator();
    }

    private showAllDayDropIndicator(harness: HTMLElement, isAbove: boolean) {
        // 如果已锁定或状态已清理，严禁显示指示器
        if (!this.allDayDragState || this.allDayDragState.isLocked) return;

        if (!this.dropIndicator) {
            this.dropIndicator = document.createElement('div');
            this.dropIndicator.className = 'calendar-drop-indicator all-day-reorder-indicator';
            document.body.appendChild(this.dropIndicator);
        }

        const rect = harness.getBoundingClientRect();
        this.dropIndicator.style.display = 'block';
        this.dropIndicator.style.width = `${rect.width}px`;
        this.dropIndicator.style.height = '2px';
        this.dropIndicator.style.backgroundColor = 'var(--b3-theme-primary)';
        this.dropIndicator.style.position = 'fixed';
        this.dropIndicator.style.left = `${rect.left}px`;
        this.dropIndicator.style.top = isAbove ? `${rect.top}px` : `${rect.bottom}px`;
        this.dropIndicator.style.zIndex = '10000';
    }

    /**
     * 合并通用的事件排序逻辑
     */
    private compareEventsForOrder(a: any, b: any) {
        // 完成的任务时间按完成时间排序并集中放置在最后
        const typeA = a.extendedProps?.type;
        const typeB = b.extendedProps?.type;
        if (typeA === 'pomodoroDailySummary' || typeB === 'pomodoroDailySummary') {
            if (typeA !== typeB) {
                return typeA === 'pomodoroDailySummary' ? -1 : 1;
            }
        }
        if (typeA === 'completedTaskTime' && typeB === 'completedTaskTime') {
            const timeA = a.extendedProps?.completedTime || '';
            const timeB = b.extendedProps?.completedTime || '';
            if (timeA !== timeB) {
                return timeA.localeCompare(timeB);
            }
        } else if (typeA === 'completedTaskTime' || typeB === 'completedTaskTime') {
            return typeA === 'completedTaskTime' ? 1 : -1;
        }
        // 0. 全天任务置顶，定时任务其次
        if (a.allDay !== b.allDay) {
            return a.allDay ? -1 : 1;
        }

        // 0.1. 如果是定时任务，优先按时间排序（除非时间一样）
        if (!a.allDay) {
            const timeA = a.extendedProps?.time || '';
            const timeB = b.extendedProps?.time || '';
            if (timeA !== timeB) {
                if (!timeA) return 1;
                if (!timeB) return -1;
                return timeA.localeCompare(timeB);
            }
        }

        // 0.2. 订阅日历置顶
        const isSubA = a.extendedProps?.isSubscribed || false;
        const isSubB = b.extendedProps?.isSubscribed || false;
        if (isSubA !== isSubB) {
            return isSubA ? -1 : 1;
        }

        // 1.5 习惯事件次级置顶（在任务之前，订阅之后）
        const isHabitA = a.extendedProps?.isHabit || false;
        const isHabitB = b.extendedProps?.isHabit || false;
        if (isHabitA !== isHabitB) {
            return isHabitA ? -1 : 1;
        }
        if (isHabitA && isHabitB) {
            const habitOrderA = typeof a.extendedProps?.habitOrder === 'number' ? a.extendedProps.habitOrder : Number.MAX_SAFE_INTEGER;
            const habitOrderB = typeof b.extendedProps?.habitOrder === 'number' ? b.extendedProps.habitOrder : Number.MAX_SAFE_INTEGER;
            if (habitOrderA !== habitOrderB) {
                return habitOrderA - habitOrderB;
            }
        }

        // 如果都是订阅日历，则按照订阅日历本身的排序进行 (ics-subscriptions.json 中的顺序)
        if (isSubA && isSubB) {
            const subIdA = a.extendedProps?.subscriptionId;
            const subIdB = b.extendedProps?.subscriptionId;
            if (subIdA && subIdB && subIdA !== subIdB) {
                const orderA = this.subscriptionOrderMap.get(subIdA) ?? Infinity;
                const orderB = this.subscriptionOrderMap.get(subIdB) ?? Infinity;
                if (orderA !== orderB) return orderA - orderB;
            }
        }

        // 全天任务先显示未完成项，同一完成状态内沿用原有排序
        if (a.allDay && !isSubA && !isSubB && !isHabitA && !isHabitB) {
            const completedA = a.extendedProps?.completed === true;
            const completedB = b.extendedProps?.completed === true;
            if (completedA !== completedB) {
                return completedA ? 1 : -1;
            }
        }

        // 1. 优先根据优先级排序
        const priorityMap: { [key: string]: number } = {
            'high': 0,
            'medium': 1,
            'low': 2,
            'none': 3
        };

        const pA = a.extendedProps?.priority || 'none';
        const pB = b.extendedProps?.priority || 'none';

        const scoreA = priorityMap[pA] ?? 3;
        const scoreB = priorityMap[pB] ?? 3;

        if (scoreA !== scoreB) {
            return scoreA - scoreB;
        }

        // 2. 同优先级内根据 sort 字段排序
        const orderA = typeof a.extendedProps?.sort === 'number' ? a.extendedProps.sort : 0;
        const orderB = typeof b.extendedProps?.sort === 'number' ? b.extendedProps.sort : 0;
        if (orderA !== orderB) {
            return orderA - orderB;
        }

        // 3. 最后根据标题排序，确保稳定性
        const titleA = a.title || '';
        const titleB = b.title || '';
        return titleA.localeCompare(titleB);
    }

    private async handleAllDayReorder(state: any) {
        try {
            const reminderData = await getAllReminders(this.plugin);
            const targetDate = state.date;
            const draggedEvent = state.draggedEvent;

            if (!draggedEvent) return;

            // 提取拖拽任务的 ID 信息
            const draggedId = draggedEvent.id;

            // 获取该日期所有的全天事件（排除当前正在拖拽的）
            const otherEvents = this.calendar.getEvents().filter(e => {
                return e.allDay && getLocalDateString(e.start) === targetDate && e.id !== draggedId &&
                    e.extendedProps?.type !== 'pomodoroDailySummary';
            });

            // 按当前展示顺序排序
            otherEvents.sort((a, b) => this.compareEventsForOrder(a, b));

            // 构造新列表并确定被拖拽任务的新位置
            let newList: any[] = [];
            let draggedPriority: string | null = null;
            if (state.targetEvent) {
                const targetId = state.targetEvent.id;
                const targetIndex = otherEvents.findIndex(e => e.id === targetId);

                if (targetIndex !== -1) {
                    const insertPos = state.isAbove ? targetIndex : targetIndex + 1;
                    newList = [...otherEvents.slice(0, insertPos), draggedEvent, ...otherEvents.slice(insertPos)];

                    // --- 核心改进：根据落点自动调整优先级 ---
                    // 使被拖拽的任务优先级与它落点周围的任务一致
                    const neighbor = otherEvents[targetIndex];
                    if (neighbor) {
                        draggedPriority = neighbor.extendedProps?.priority || 'none';
                    }
                } else {
                    newList = [...otherEvents, draggedEvent];
                }
            } else {
                newList = [...otherEvents, draggedEvent];
            }

            // 更新所有该日期任务在 reminderData 中的 sort 值
            let currentPriority = '';
            let prioritySort = 0;

            for (const event of newList) {
                const templateId = event.extendedProps?.originalId || event.id;
                const reminder = reminderData[templateId];
                if (!reminder) continue;

                const priority = event.id === draggedId && draggedPriority !== null
                    ? draggedPriority
                    : event.extendedProps?.priority || 'none';
                if (priority !== currentPriority) {
                    currentPriority = priority;
                    prioritySort = 0;
                }

                const newSortValue = prioritySort++;

                // 判断是否为此日期的实例
                if (event.extendedProps?.isRepeated) {
                    const instanceDate = getRepeatInstanceOriginalKey({ id: event.id });
                    if (instanceDate) {
                        setRepeatInstanceOverride(reminder, instanceDate, 'sort', newSortValue);

                        // 如果是被拖拽的任务，仅更新排序和优先级。
                        // 实际日期由 eventDrop / updateSingleInstance 统一保存。
                        if (event.id === draggedId) {
                            setRepeatInstanceOverride(reminder, instanceDate, 'priority', priority);
                        }
                    }
                } else {
                    // 非重复任务，更新模板
                    reminder.sort = newSortValue;

                    if (event.id === draggedId) {
                        reminder.priority = priority;
                    }
                }
            }

            await saveReminders(this.plugin, reminderData);
            await this.refreshEvents();
            window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'calendar' } }));

        } catch (error) {
            console.error("Failed to reorder all-day events:", error);
            showMessage(i18n("operationFailed"));
        }
    }

    private async handleEventClick(info: any) {
        this.cancelMobileEventContextMenuTimer();
        if (info.event.extendedProps?.type === 'pomodoroDailySummary') return;

        // 如果正在拖动或刚弹出移动端长按菜单，不触发点击事件
        if (this.isDragging || Date.now() < this.suppressCalendarClickUntil) {
            return;
        }

        const currentTime = Date.now();
        const eventId = info.event.id;
        const timeDiff = currentTime - this.lastEventClickTime;
        const isSameEvent = this.lastEventClickId === eventId;

        if (this.eventClickTimeout) {
            this.lifecycle.clearTimeout(this.eventClickTimeout);
            this.eventClickTimeout = null;
        }

        const doubleClickDelayMs = 400;
        if (timeDiff < doubleClickDelayMs && isSameEvent) {
            // 双击：打开编辑弹窗
            this.forceHideTooltip();
            this.lastEventClickTime = 0;
            this.lastEventClickId = null;
            await this.openEventEditDialog(info.event);
            return;
        }

        // 移动端短按未选中的可调整事件时，直接进入选中态以显示上下/左右边框时间长度调整手柄
        const props = info.event.extendedProps || {};
        const isMobile = this.isMobileCalendarClient();
        const canSelectForTouchResize = isMobile
            && props.type !== 'pomodoro'
            && (!props.isSubscribed || (isWritableSubscriptionType(props.subscriptionType) && props.caldavEditable))
            && (!props.isHabit || props.type === 'habitReminderTime' || props.type === 'habitCheckInTime');
        const instanceId = info.event?._instance?.instanceId;
        if (canSelectForTouchResize && instanceId && this.getSelectedCalendarEventInstanceId() !== instanceId) {
            this.selectCalendarEventForTouchResize(info.event);
        }

        this.lastEventClickTime = currentTime;
        this.lastEventClickId = eventId;
        if (isMobile && info.jsEvent) {
            void this.showEventTooltip(info.jsEvent, info.event, info.el);
            return;
        }
        // 桌面单击或菜单调用仍执行原来的打开笔记操作。
        this.eventClickTimeout = this.lifecycle.timeout(async () => {
            this.lastEventClickTime = 0;
            this.lastEventClickId = null;
            this.eventClickTimeout = null;
            await this.executeSingleClickEventAction(info);
        }, isMobile ? doubleClickDelayMs : 250);
    }

    private async openEventEditDialog(calendarEvent: any) {
        if (!calendarEvent) return;

        if (calendarEvent.extendedProps?.type === 'pomodoro') {
            this.editPomodoroRecordFromCalendar(calendarEvent);
            return;
        }

        if (calendarEvent.extendedProps?.isHabit) {
            const habitId = calendarEvent.extendedProps.habitId;
            if (habitId) {
                await this.openHabitEditDialog(habitId);
            }
            return;
        }

        if (calendarEvent.extendedProps?.isRepeated) {
            await this.showInstanceEditDialog(calendarEvent);
            return;
        }

        await this.showTimeEditDialog(calendarEvent);
    }

    private async executeSingleClickEventAction(info: any) {
        // Pomodoro events should act as read-only in click handler
        // Right-click context menu is available for them
        if (info.event.extendedProps.type === 'pomodoro') {
            return;
        }

        // Habit events are read-only in CalendarView
        if (info.event.extendedProps.isHabit) {
            return;
        }

        // Handle completed task time events - open the original task
        if (info.event.extendedProps.type === 'completedTaskTime') {
            const originalEventId = info.event.extendedProps.originalId || info.event.extendedProps.eventId;
            const reminderData = await getAllReminders(this.plugin);
            const originalReminder = reminderData[originalEventId];

            const blockId = originalReminder?.blockId || originalReminder?.docId;
            if (blockId) {
                try {
                    openBlock(blockId);
                } catch (error) {
                    console.error("Failed to open note:", error);
                    showMessage(i18n("openNoteFailed"));
                }
            }
            return;
        }

        const reminder = info.event.extendedProps;
        const actualEventId = info.event.id.includes('_block_') ? info.event.id.split('_block_')[0] : info.event.id;
        const boundBlockId = reminder.blockId || reminder.docId;
        const blockId = boundBlockId || actualEventId; // 兼容旧数据格式

        // 如果没有绑定块，提示用户绑定块 (订阅任务除外)
        if (!boundBlockId) {
            if (reminder.isSubscribed) {
                this.showTimeEditDialog(info.event);
            }
            return;
        }

        try {
            openBlock(blockId);
        } catch (error) {
            console.error("Failed to open note:", error);
            const deleteReminderId = info.event.extendedProps?.type === 'reminderTime'
                ? (info.event.extendedProps.originalId || info.event.id)
                : info.event.id;

            // 询问用户是否删除无效的提醒
            await confirm(
                i18n("openNoteFailedDelete"),
                i18n("noteBlockDeleted"),
                async () => {
                    // 删除当前提醒
                    await this.performDeleteEvent(deleteReminderId);
                },
                () => {
                    showMessage(i18n("openNoteFailed"));
                }
            );
        }
    }

    private addCalendarDuration(
        baseDate: Date | null | undefined,
        duration?: { years?: number; months?: number; days?: number; milliseconds?: number } | null
    ): Date | null {
        if (!baseDate) return null;
        const next = new Date(baseDate.getTime());
        if (!duration) return next;
        if (duration.years) next.setFullYear(next.getFullYear() + duration.years);
        if (duration.months) next.setMonth(next.getMonth() + duration.months);
        if (duration.days) next.setDate(next.getDate() + duration.days);
        if (duration.milliseconds) next.setTime(next.getTime() + duration.milliseconds);
        return next;
    }

    /**
     * FullCalendar 在拖拽/调整跨天事件期间若底层 eventStore 曾被刷新导致 defId 失效，
     * handleDragEnd 构造出的 info.event._def 可能为 undefined（访问 extendedProps 直接抛 TypeError）。
     * 这里从有效的 info.oldEvent 与 delta 还原出完整的事件起止时间与元数据。
     */
    private normalizeCalendarMutationInfo(info: any, mode: 'resize' | 'drop'): any | null {
        if (!info) return null;
        if (info.event && info.event._def) {
            return info;
        }
        const fallback = (info.oldEvent && info.oldEvent._def) ? info.oldEvent : null;
        if (!fallback) {
            return null;
        }

        const baseStart: Date | null = fallback.start ? new Date(fallback.start.getTime()) : null;
        let baseEnd: Date | null = fallback.end ? new Date(fallback.end.getTime()) : null;
        if (!baseEnd && baseStart) {
            baseEnd = fallback.allDay
                ? this.addCalendarDuration(baseStart, { days: 1 })
                : this.addCalendarDuration(baseStart, { milliseconds: 60 * 60 * 1000 });
        }

        const start = mode === 'resize'
            ? this.addCalendarDuration(baseStart, info.startDelta)
            : this.addCalendarDuration(baseStart, info.delta);
        const end = mode === 'resize'
            ? this.addCalendarDuration(baseEnd, info.endDelta)
            : (fallback.end ? this.addCalendarDuration(baseEnd, info.delta) : null);

        const recoveredEvent = {
            id: fallback.id,
            title: fallback.title,
            allDay: fallback.allDay,
            start,
            end,
            extendedProps: { ...(fallback.extendedProps || {}) },
            _def: fallback._def,
            _instance: fallback._instance,
        };

        return {
            ...info,
            event: recoveredEvent,
            revert: () => {
                try { info.revert?.(); } catch { /* ignore */ }
                void this.refreshEvents(true);
            },
        };
    }

    private async handleEventDrop(rawInfo) {
        const info = this.normalizeCalendarMutationInfo(rawInfo, 'drop');
        if (!info) {
            void this.refreshEvents(true);
            return;
        }
        // 全天重排序在 eventDragStop 中先执行；这里等待它完成后再保存实际日期，避免相互覆盖。
        if (info.event.allDay && this.allDayReorderPromise) {
            await this.allDayReorderPromise;
        }

        if (info.event.extendedProps.type === 'pomodoro') {
            await this.updatePomodoroRecordTimeEvent(info, false);
            return;
        }

        if (info.event.extendedProps.type === 'habitReminderTime') {
            await this.updateHabitReminderTimeEvent(info);
            return;
        }

        if (info.event.extendedProps.type === 'habitCheckInTime') {
            await this.updateHabitCheckInTimeEvent(info);
            return;
        }

        if (info.event.extendedProps.type === 'completedTaskTime') {
            await this.updateCompletedTaskTimeEvent(info);
            return;
        }

        if (info.event.extendedProps.type === 'reminderTime') {
            await this.updateReminderTimeEvent(info);
            return;
        }

        const reminderId = info.event.id;
        const originalReminder = info.event.extendedProps;

        // 如果是重复事件实例
        if (originalReminder.isRepeated) {
            const originalId = originalReminder.originalId;
            const parsedInstance = parseReminderInstanceId(info.event.id);
            const instanceDate = parsedInstance?.instanceDate || originalReminder.date;

            const reminderData = await getAllReminders(this.plugin);
            const originalEvent = reminderData[originalId];
            const isAlreadyModified = !!getRepeatInstanceState(originalEvent, instanceDate);

            // 按完成日期重复只有一个待办实例，移动该实例时仍由实际完成日期决定下一次。
            if (isAlreadyModified || originalEvent?.repeat?.type === 'after-completion') {
                await this.updateSingleInstance(info, false);
                return;
            }

            // 否则询问用户如何应用更改
            const result = await this.askApplyToAllInstances();

            if (result === 'cancel') {
                info.revert();
                return;
            }

            if (result === 'single') {
                // 只更新当前实例
                await this.updateSingleInstance(info, false);
                return;
            }

            if (result === 'all') {
                // 更新此实例及所有未来实例
                await this.updateRecurringEventSeries(info, false);
                return;
            }
        } else {
            // 非重复事件，或重复事件的原始事件，直接更新
            await this.updateEventTime(reminderId, info, false);
            try { window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'calendar' } })); } catch (err) { /* ignore */ }
        }
    }

    private async handleEventResize(rawInfo) {
        const info = this.normalizeCalendarMutationInfo(rawInfo, 'resize');
        if (!info) {
            void this.refreshEvents(true);
            return;
        }
        if (info.event.extendedProps.type === 'pomodoro') {
            await this.updatePomodoroRecordTimeEvent(info, true);
            return;
        }

        if (info.event.extendedProps.type === 'habitReminderTime') {
            await this.updateHabitReminderTimeEvent(info);
            return;
        }

        if (info.event.extendedProps.type === 'habitCheckInTime') {
            await this.updateHabitCheckInTimeEvent(info);
            return;
        }

        if (info.event.extendedProps.type === 'reminderTime') {
            await this.updateReminderTimeEvent(info);
            return;
        }

        const reminderId = info.event.id;
        const originalReminder = info.event.extendedProps;

        // 如果是重复事件实例
        if (originalReminder.isRepeated) {
            const originalId = originalReminder.originalId;
            const parsedInstance = parseReminderInstanceId(info.event.id);
            const instanceDate = parsedInstance?.instanceDate || originalReminder.date;

            const reminderData = await getAllReminders(this.plugin);
            const originalEvent = reminderData[originalId];
            const isAlreadyModified = !!getRepeatInstanceState(originalEvent, instanceDate);

            if (isAlreadyModified || originalEvent?.repeat?.type === 'after-completion') {
                await this.updateSingleInstance(info, true);
                return;
            }

            // 否则询问用户如何应用更改
            const result = await this.askApplyToAllInstances();

            if (result === 'cancel') {
                info.revert();
                return;
            }

            if (result === 'single') {
                // 只更新当前实例
                await this.updateSingleInstance(info, true);
                return;
            }

            if (result === 'all') {
                // 更新此实例及所有未来实例
                await this.updateRecurringEventSeries(info, true);
                return;
            }
        } else {
            // 非重复事件，或重复事件的原始事件，直接更新
            await this.updateEventTime(reminderId, info, true);
            try { window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'calendar' } })); } catch (err) { /* ignore */ }
        }
    }

    /**
     * 处理事件移动和调整大小时的吸附逻辑
     * 当任务拖动到当前时间附近时，自动吸附到当前时间
     */
    private handleEventAllow(dropInfo: any, draggedEvent: any): boolean {
        const view = this.calendar.view;

        // 只在周视图和日视图中启用当前时间吸附
        if (view.type !== 'timeGridWeek' && view.type !== 'timeGridDay' && view.type !== 'timeGridMultiDays') {
            return true;
        }

        // 全天事件不需要吸附到当前时间
        if (draggedEvent.allDay) {
            return true;
        }

        const now = new Date();
        const dropStart = dropInfo.start;

        // 计算拖动目标时间与当前时间的差值（毫秒）
        const timeDiff = Math.abs(dropStart.getTime() - now.getTime());
        const minutesDiff = timeDiff / (1000 * 60);

        // 如果差值小于10分钟，吸附到当前时间
        if (minutesDiff < 10) {
            // 计算事件的持续时间
            const duration = draggedEvent.end ? draggedEvent.end.getTime() - draggedEvent.start.getTime() : 0;

            // 修改dropInfo的开始时间为当前时间
            dropInfo.start = new Date(now);

            // 如果有结束时间，保持持续时间不变
            if (duration > 0) {
                dropInfo.end = new Date(now.getTime() + duration);
            }
        }

        return true;
    }

    /**
     * 添加滚轮缩放监听器
     * 支持在周视图和日视图中按住Ctrl+滚轮放大缩小时间刻度
     * 缩放时以鼠标位置为中心,保持鼠标所在时间点的相对位置不变
     */
    private addWheelZoomListener(calendarEl: HTMLElement) {
        const slotDurations = ['00:05:00', '00:15:00', '00:30:00', '01:00:00']; // 5分钟、15分钟、30分钟、1小时
        let currentSlotIndex = 1; // 默认15分钟

        calendarEl.addEventListener('wheel', (e: WheelEvent) => {
            // 只在按住Ctrl键时处理
            if (!e.ctrlKey) {
                return;
            }

            const view = this.calendar.view;

            // 只在周视图和日视图中启用缩放
            if (view.type !== 'timeGridWeek' && view.type !== 'timeGridDay' && view.type !== 'timeGridMultiDays') {
                return;
            }

            e.preventDefault();

            // 获取时间网格滚动容器
            const timeGridScroller = calendarEl.querySelector('.fc-scroller.fc-scroller-liquid-absolute') as HTMLElement;
            if (!timeGridScroller) {
                console.warn("Time grid scroll container not found");
                return;
            }

            // 获取缩放前的滚动位置和鼠标相对位置
            const scrollTop = timeGridScroller.scrollTop;
            const mouseY = e.clientY;
            const scrollerRect = timeGridScroller.getBoundingClientRect();
            const relativeMouseY = mouseY - scrollerRect.top + scrollTop;

            // 根据滚轮方向调整时间刻度
            const oldSlotIndex = currentSlotIndex;
            if (e.deltaY < 0) {
                // 向上滚动 - 放大（减小时间间隔）
                if (currentSlotIndex > 0) {
                    currentSlotIndex--;
                }
            } else {
                // 向下滚动 - 缩小（增大时间间隔）
                if (currentSlotIndex < slotDurations.length - 1) {
                    currentSlotIndex++;
                }
            }

            // 如果刻度没有变化,直接返回
            if (oldSlotIndex === currentSlotIndex) {
                return;
            }

            // 更新日历的时间刻度
            this.calendar.setOption('slotDuration', slotDurations[currentSlotIndex]);

            // 使用双重 requestAnimationFrame 确保 DOM 完全更新后再调整滚动位置
            this.lifecycle.frame(() => {
                this.lifecycle.frame(() => {
                    const newTimeGridScroller = calendarEl.querySelector('.fc-scroller.fc-scroller-liquid-absolute') as HTMLElement;
                    if (!newTimeGridScroller) return;

                    // 计算缩放比例 (注意: 时间间隔越小,内容高度越大,所以是反比关系)
                    const oldDuration = this.parseDuration(slotDurations[oldSlotIndex]);
                    const newDuration = this.parseDuration(slotDurations[currentSlotIndex]);
                    const zoomRatio = oldDuration / newDuration; // 反比关系

                    // 计算新的滚动位置,使鼠标位置对应的时间点保持在相同的相对位置
                    const newScrollTop = relativeMouseY * zoomRatio - (mouseY - scrollerRect.top);

                    newTimeGridScroller.scrollTop = newScrollTop;
                });
            });
        }, { passive: false });
    }

    /**
     * 解析时间字符串为分钟数
     * @param duration 格式如 '00:15:00'
     */
    private parseDuration(duration: string): number {
        const parts = duration.split(':');
        const hours = parseInt(parts[0], 10);
        const minutes = parseInt(parts[1], 10);
        return hours * 60 + minutes;
    }

    /**
     * 将日期的分钟数吸附到指定步长（默认5分钟）
     * @param date 要吸附的日期
     * @param step 分钟步长，默认为5
     */
    private snapToMinutes(date: Date, step: number = 5): Date {
        try {
            const d = new Date(date);
            const minutes = d.getMinutes();
            const snapped = Math.round(minutes / step) * step;
            d.setMinutes(snapped, 0, 0);
            return d;
        } catch (err) {
            return date;
        }
    }

    private shouldKeepSingleDayEndDate(info: any): boolean {
        // 同日的结束日期也是显式时间段信息，拖动和拉伸都应保留。
        const props = info?.oldEvent?.extendedProps || info?.event?.extendedProps || {};
        return !!props.endDate;
    }

    private async updateRecurringEventSeries(info: any, isResize: boolean = false) {
        try {
            const originalId = info.event.extendedProps.originalId;
            const reminderData = await getAllReminders(this.plugin);
            const originalReminder = reminderData[originalId];

            if (!originalReminder) {
                throw new Error('Original reminder not found.');
            }

            const oldInstanceDateStr = info.oldEvent.startStr.split('T')[0];
            const originalSeriesStartDate = new Date(originalReminder.date + 'T00:00:00Z');
            const movedInstanceOriginalDate = new Date(oldInstanceDateStr + 'T00:00:00Z');

            // 如果用户拖动了系列中的第一个事件，我们将更新整个系列的开始日期
            if (originalSeriesStartDate.getTime() === movedInstanceOriginalDate.getTime()) {
                await this.updateEventTime(originalId, info, isResize);
                return;
            }

            // 用户拖动了后续实例。我们必须"分割"系列。
            // 1. 在拖动实例原始日期的前一天结束原始系列。
            const untilDate = new Date(oldInstanceDateStr + 'T12:00:00Z'); // 使用中午以避免夏令时问题
            untilDate.setUTCDate(untilDate.getUTCDate() - 1);
            const newEndDateStr = getLocalDateString(untilDate);

            // 根据用户反馈，使用 `repeat.endDate` 而不是 `repeat.until` 来终止系列。
            // 保存原始 series 的原始 endDate（如果有）以便在新系列中保留
            const originalSeriesEndDate = originalReminder.repeat?.endDate;
            if (!originalReminder.repeat) { originalReminder.repeat = {}; }
            originalReminder.repeat.endDate = newEndDateStr;

            // 2. 为新的、修改过的系列创建一个新的重复事件。
            const newReminder = JSON.parse(JSON.stringify(originalReminder));

            // 清理新提醒以开始新的生命周期。
            // 对于新系列，保留原始系列的 endDate（如果有），以避免丢失用户设置的结束日期。
            if (originalSeriesEndDate) {
                newReminder.repeat.endDate = originalSeriesEndDate;
            } else {
                delete newReminder.repeat.endDate;
            }
            // 同时清除旧系列的实例特定数据。
            delete newReminder.repeat.excludeDates;
            delete newReminder.repeat.instances;

            // 使用生成新的提醒ID
            const newId = `reminder_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
            newReminder.id = newId;

            // 3. 根据拖放信息更新这个新系列的日期/时间。
            const newStart = info.event.start;
            const newEnd = info.event.end;
            const keepSingleDayEndDate = this.shouldKeepSingleDayEndDate(info);

            const { dateStr, timeStr } = getLocalDateTime(newStart);
            newReminder.date = dateStr; // 这是新系列的开始日期

            if (info.event.allDay) {
                delete newReminder.time;
                delete newReminder.endTime;
                delete newReminder.endDate; // 重置并在下面重新计算
            } else {
                newReminder.time = timeStr || null;
            }

            if (newEnd) {
                if (info.event.allDay) {
                    const inclusiveEnd = new Date(newEnd);
                    inclusiveEnd.setDate(inclusiveEnd.getDate() - 1);
                    const { dateStr: endDateStr } = getLocalDateTime(inclusiveEnd);
                    if (endDateStr !== newReminder.date) {
                        newReminder.endDate = endDateStr;
                    } else if (keepSingleDayEndDate) {
                        newReminder.endDate = endDateStr;
                    } else if (isResize) {
                        // resize操作保留endDate
                        newReminder.endDate = endDateStr;
                    }
                } else {
                    const { dateStr: endDateStr, timeStr: endTimeStr } = getLocalDateTime(newEnd);
                    if (endDateStr !== newReminder.date) {
                        newReminder.endDate = endDateStr;
                    } else if (keepSingleDayEndDate) {
                        newReminder.endDate = endDateStr;
                    } else if (isResize) {
                        // resize操作保留endDate
                        newReminder.endDate = endDateStr;
                    } else {
                        delete newReminder.endDate;
                    }
                    newReminder.endTime = endTimeStr || null;
                }
            } else {
                if (keepSingleDayEndDate) {
                    newReminder.endDate = dateStr;
                } else {
                    delete newReminder.endDate;
                }
                delete newReminder.endTime;
            }

            // 4. 保存修改后的原始提醒和新的提醒。
            reminderData[originalId] = originalReminder;
            reminderData[newId] = newReminder;
            await saveReminders(this.plugin, reminderData);

            window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'calendar' } }));

        } catch (error) {
            console.error("Failed to update recurring event series:", error);
            showMessage(i18n("operationFailed"));
            info.revert();
        }
    }

    private async askDeleteEveryDayReminder(): Promise<'single' | 'all' | 'cancel'> {
        return new Promise((resolve) => {
            const dialog = new Dialog({
                title: i18n("deleteEveryDayReminder") || "删除每日提醒时间",
                content: `
                    <div class="b3-dialog__content">
                        <div style="margin-bottom: 16px;">${i18n("howToApplyEveryDayDelete") || "请选择如何删除此提醒时间："}</div>
                        <div class="fn__flex fn__flex-justify-center" style="gap: 8px;">
                            <button class="b3-button" id="btn-delete-single">${i18n("onlyDeleteThisDay") || "仅删除当天"}</button>
                            <button class="b3-button b3-button--primary" id="btn-delete-all">${i18n("deleteAllDays") || "删除所有天"}</button>
                            <button class="b3-button b3-button--cancel" id="btn-delete-cancel">${i18n("cancel") || "取消"}</button>
                        </div>
                    </div>
                `,
                width: "400px",
                height: "auto"
            });

            // 等待对话框渲染完成后添加事件监听器
            setTimeout(() => {
                const singleBtn = dialog.element.querySelector('#btn-delete-single');
                const allBtn = dialog.element.querySelector('#btn-delete-all');
                const cancelBtn = dialog.element.querySelector('#btn-delete-cancel');

                if (singleBtn) {
                    singleBtn.addEventListener('click', () => {
                        dialog.destroy();
                        resolve('single');
                    });
                }

                if (allBtn) {
                    allBtn.addEventListener('click', () => {
                        dialog.destroy();
                        resolve('all');
                    });
                }

                if (cancelBtn) {
                    cancelBtn.addEventListener('click', () => {
                        dialog.destroy();
                        resolve('cancel');
                    });
                }

                // 处理对话框关闭事件
                const closeBtn = dialog.element.querySelector('.b3-dialog__close');
                if (closeBtn) {
                    closeBtn.addEventListener('click', () => {
                        dialog.destroy();
                        resolve('cancel');
                    });
                }
            }, 100);
        });
    }

    private async askApplyToAllDays(): Promise<'single' | 'all' | 'cancel'> {
        return new Promise((resolve) => {
            const dialog = new Dialog({
                title: i18n("modifyEveryDayReminder") || "修改每日提醒时间",
                content: `
                    <div class="b3-dialog__content">
                        <div style="margin-bottom: 16px;">${i18n("howToApplyEveryDayChanges") || "请选择如何应用对此提醒时间的修改："}</div>
                        <div class="fn__flex fn__flex-justify-center" style="gap: 8px;">
                            <button class="b3-button" id="btn-single-day">${i18n("onlyThisDay") || "仅修改当天"}</button>
                            <button class="b3-button b3-button--primary" id="btn-all-days">${i18n("allDays") || "修改所有天"}</button>
                            <button class="b3-button b3-button--cancel" id="btn-cancel-days">${i18n("cancel") || "取消"}</button>
                        </div>
                    </div>
                `,
                width: "400px",
                height: "auto"
            });

            // 等待对话框渲染完成后添加事件监听器
            setTimeout(() => {
                const singleBtn = dialog.element.querySelector('#btn-single-day');
                const allBtn = dialog.element.querySelector('#btn-all-days');
                const cancelBtn = dialog.element.querySelector('#btn-cancel-days');

                if (singleBtn) {
                    singleBtn.addEventListener('click', () => {
                        dialog.destroy();
                        resolve('single');
                    });
                }

                if (allBtn) {
                    allBtn.addEventListener('click', () => {
                        dialog.destroy();
                        resolve('all');
                    });
                }

                if (cancelBtn) {
                    cancelBtn.addEventListener('click', () => {
                        dialog.destroy();
                        resolve('cancel');
                    });
                }

                // 处理对话框关闭事件
                const closeBtn = dialog.element.querySelector('.b3-dialog__close');
                if (closeBtn) {
                    closeBtn.addEventListener('click', () => {
                        dialog.destroy();
                        resolve('cancel');
                    });
                }
            }, 100);
        });
    }

    private async askApplyToAllInstances(): Promise<'single' | 'all' | 'cancel'> {
        return new Promise((resolve) => {
            const dialog = new Dialog({
                title: i18n("modifyRepeatEvent"),
                content: `
                    <div class="b3-dialog__content">
                        <div style="margin-bottom: 16px;">${i18n("howToApplyChanges")}</div>
                        <div class="fn__flex fn__flex-justify-center" style="gap: 8px;">
                            <button class="b3-button" id="btn-single">${i18n("onlyThisInstance")}</button>
                            <button class="b3-button b3-button--primary" id="btn-all">${i18n("allInstances")}</button>
                            <button class="b3-button b3-button--cancel" id="btn-cancel">${i18n("cancel")}</button>
                        </div>
                    </div>
                `,
                width: "400px",
                height: "auto"
            });

            // 等待对话框渲染完成后添加事件监听器
            setTimeout(() => {
                const singleBtn = dialog.element.querySelector('#btn-single');
                const allBtn = dialog.element.querySelector('#btn-all');
                const cancelBtn = dialog.element.querySelector('#btn-cancel');

                if (singleBtn) {
                    singleBtn.addEventListener('click', () => {
                        dialog.destroy();
                        resolve('single');
                    });
                }

                if (allBtn) {
                    allBtn.addEventListener('click', () => {
                        dialog.destroy();
                        resolve('all');
                    });
                }

                if (cancelBtn) {
                    cancelBtn.addEventListener('click', () => {
                        dialog.destroy();
                        resolve('cancel');
                    });
                }

                // 处理对话框关闭事件
                const closeBtn = dialog.element.querySelector('.b3-dialog__close');
                if (closeBtn) {
                    closeBtn.addEventListener('click', () => {
                        dialog.destroy();
                        resolve('cancel');
                    });
                }
            }, 100);
        });
    }

    private async updateSingleInstance(info, isResize: boolean = false) {
        try {
            const originalId = info.event.extendedProps.originalId;
            // 从 instanceId 提取原始日期（格式：originalId_YYYY-MM-DD）
            const parsedInstance = parseReminderInstanceId(info.event.id);
            const originalInstanceDate = parsedInstance?.instanceDate || info.event.extendedProps.date;
            let newStartDate = info.event.start;
            let newEndDate = info.event.end;

            // 吸附到5分钟步长，避免出现诸如 19:03 的时间
            if (newStartDate && !info.event.allDay) {
                newStartDate = this.snapToMinutes(newStartDate, 5);
            }
            if (newEndDate && !info.event.allDay) {
                newEndDate = this.snapToMinutes(newEndDate, 5);
            }

            // 检查是否需要重置通知状态
            const shouldResetNotified = this.shouldResetNotification(newStartDate, info.event.allDay);

            // 创建实例修改数据
            const instanceModification: any = {
                title: info.event.title.replace(/^🔄 /, ''), // 移除重复标识
                priority: info.event.extendedProps.priority,
                note: info.event.extendedProps.note,
                notified: shouldResetNotified ? false : info.event.extendedProps.notified
            };

            // 使用本地时间处理日期和时间
            const { dateStr: startDateStr, timeStr: startTimeStr } = getLocalDateTime(newStartDate);
            const keepSingleDayEndDate = this.shouldKeepSingleDayEndDate(info);

            if (newEndDate) {
                if (info.event.allDay) {
                    // 全天事件：FullCalendar 的结束日期是排他的，需要减去一天
                    const endDate = new Date(newEndDate);
                    endDate.setDate(endDate.getDate() - 1);
                    const { dateStr: endDateStr } = getLocalDateTime(endDate);

                    instanceModification.date = startDateStr;
                    if (endDateStr !== startDateStr) {
                        instanceModification.endDate = endDateStr;
                    } else if (keepSingleDayEndDate) {
                        instanceModification.endDate = endDateStr;
                    } else if (isResize) {
                        // resize操作显式设置endDate，覆盖原始事件的跨天endDate
                        instanceModification.endDate = startDateStr;
                    }
                } else {
                    // 定时事件
                    const { dateStr: endDateStr, timeStr: endTimeStr } = getLocalDateTime(newEndDate);

                    instanceModification.date = startDateStr;
                    if (startTimeStr) {
                        instanceModification.time = startTimeStr;
                    }

                    if (endDateStr !== startDateStr) {
                        instanceModification.endDate = endDateStr;
                        if (endTimeStr) {
                            instanceModification.endTime = endTimeStr;
                        }
                    } else if (keepSingleDayEndDate) {
                        instanceModification.endDate = endDateStr;
                        if (endTimeStr) {
                            instanceModification.endTime = endTimeStr;
                        }
                    } else if (isResize) {
                        // resize操作显式设置endDate，覆盖原始事件的跨天endDate
                        instanceModification.endDate = startDateStr;
                        if (endTimeStr) {
                            instanceModification.endTime = endTimeStr;
                        }
                    } else {
                        if (endTimeStr) {
                            instanceModification.endTime = endTimeStr;
                        }
                    }
                }
            } else {
                // 单日事件
                instanceModification.date = startDateStr;
                if (keepSingleDayEndDate) {
                    instanceModification.endDate = startDateStr;
                }
                if (!info.event.allDay && startTimeStr) {
                    instanceModification.time = startTimeStr;
                }
            }

            // 保存实例修改
            await this.saveInstanceModification({
                originalId,
                instanceDate: originalInstanceDate, // 使用从 instanceId 提取的原始日期
                ...instanceModification
            });

            showMessage(i18n("instanceTimeUpdated"));
            window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'calendar' } }));

        } catch (error) {
            console.error("Failed to update single instance:", error);
            showMessage(i18n("updateInstanceFailed"));
            info.revert();
        }
    }

    private async updateEventTime(reminderId: string, info, isResize: boolean) {
        try {
            const reminderData = await getAllReminders(this.plugin);
            const actualReminderId = reminderId.includes('_block_') ? reminderId.split('_block_')[0] : reminderId;

            if (reminderData[actualReminderId]) {
                const targetReminder = reminderData[actualReminderId];
                const originalProps = info.event.extendedProps || {};

                if (originalProps.isSplitBlock) {
                    const splitIndex = originalProps.splitIndex ?? 0;
                    const splitTotal = originalProps.splitTotal ?? 1;

                    if (isResize) {
                        if (splitIndex === 0) {
                            // First block: only allow resizing start date
                            const oldEnd = info.oldEvent.end || new Date(info.oldEvent.start.getTime() + 24 * 60 * 60 * 1000);
                            const newEnd = info.event.end || new Date(info.event.start.getTime() + 24 * 60 * 60 * 1000);
                            if (oldEnd && newEnd && oldEnd.getTime() !== newEnd.getTime()) {
                                info.revert();
                                return;
                            }

                            const oldStart = info.oldEvent.start;
                            const newStart = info.event.start;
                            const deltaMs = newStart.getTime() - oldStart.getTime();

                            const origStartDt = new Date(originalProps.originalDate + 'T00:00:00');
                            const shiftedStartDt = new Date(origStartDt.getTime() + deltaMs);
                            const { dateStr: newStartDateStr, timeStr: newStartTimeStr } = getLocalDateTime(shiftedStartDt);

                            targetReminder.date = newStartDateStr;
                            if (targetReminder.time && !info.event.allDay) {
                                targetReminder.time = newStartTimeStr;
                            }
                        } else if (splitIndex === splitTotal - 1) {
                            // Last block: only allow resizing end date
                            const oldStart = info.oldEvent.start;
                            const newStart = info.event.start;
                            if (oldStart && newStart && oldStart.getTime() !== newStart.getTime()) {
                                info.revert();
                                return;
                            }

                            const oldEnd = info.oldEvent.end || new Date(info.oldEvent.start.getTime() + 24 * 60 * 60 * 1000);
                            const newEnd = info.event.end || new Date(info.event.start.getTime() + 24 * 60 * 60 * 1000);
                            const deltaMs = newEnd.getTime() - oldEnd.getTime();

                            if (originalProps.originalEndDate) {
                                const origEndDt = new Date(originalProps.originalEndDate + 'T00:00:00');
                                const shiftedEndDt = new Date(origEndDt.getTime() + deltaMs);
                                const { dateStr: newEndDateStr, timeStr: newEndTimeStr } = getLocalDateTime(shiftedEndDt);
                                targetReminder.endDate = newEndDateStr;
                                if (targetReminder.endTime && !info.event.allDay) {
                                    targetReminder.endTime = newEndTimeStr;
                                }
                            }
                        } else {
                            // Middle blocks cannot be resized at all
                            info.revert();
                            return;
                        }
                    } else {
                        // Drag & Drop: shift the entire task by the dragged block's start delta
                        const oldStart = info.oldEvent.start;
                        const newStart = info.event.start;
                        const deltaMs = newStart.getTime() - oldStart.getTime();

                        // Shift original start date
                        const origStartDt = new Date(originalProps.originalDate + 'T00:00:00');
                        const shiftedStartDt = new Date(origStartDt.getTime() + deltaMs);
                        const { dateStr: newStartDateStr } = getLocalDateTime(shiftedStartDt);

                        targetReminder.date = newStartDateStr;

                        // Shift original end date
                        if (originalProps.originalEndDate) {
                            const origEndDt = new Date(originalProps.originalEndDate + 'T00:00:00');
                            const shiftedEndDt = new Date(origEndDt.getTime() + deltaMs);
                            const { dateStr: newEndDateStr } = getLocalDateTime(shiftedEndDt);
                            targetReminder.endDate = newEndDateStr;
                        }

                        // Shift start/end times if they exist and we are not in allDay
                        if (targetReminder.time && !info.event.allDay) {
                            const { timeStr } = getLocalDateTime(newStart);
                            targetReminder.time = timeStr;
                        }
                        if (targetReminder.endTime && info.event.end && !info.event.allDay) {
                            const { timeStr } = getLocalDateTime(info.event.end);
                            targetReminder.endTime = timeStr;
                        }
                    }

                    // Clear notified status if needed
                    const newStart = info.event.start;
                    const shouldResetNotified = this.shouldResetNotification(newStart, info.event.allDay);
                    if (shouldResetNotified) {
                        delete targetReminder.notified;
                        delete targetReminder.notifiedEnd;
                    }

                    await saveReminders(this.plugin, reminderData);
                    try { window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'calendar' } })); } catch (err) { /* ignore */ }
                    return;
                }

                let newStartDate = info.event.start;
                let newEndDate = info.event.end;

                // 吸附到5分钟步长，避免出现诸如 19:03 的时间
                if (newStartDate && !info.event.allDay) {
                    newStartDate = this.snapToMinutes(newStartDate, 5);
                }
                if (newEndDate && !info.event.allDay) {
                    newEndDate = this.snapToMinutes(newEndDate, 5);
                }

                // 如果是将全天事件拖动为定时事件，FullCalendar 可能不会提供 end。
                // 在这种情况下默认使用 1 小时时长，避免刷新后事件变短。
                if (!newEndDate && !info.event.allDay && info.oldEvent && info.oldEvent.allDay) {
                    newEndDate = new Date(newStartDate.getTime() + 60 * 60 * 1000); // 默认 1 小时
                    newEndDate = this.snapToMinutes(newEndDate, 5);
                }

                // 使用本地时间处理日期和时间
                const { dateStr: startDateStr, timeStr: startTimeStr } = getLocalDateTime(newStartDate);
                const keepSingleDayEndDate = this.shouldKeepSingleDayEndDate(info);

                // 检查是否需要重置通知状态
                const shouldResetNotified = this.shouldResetNotification(newStartDate, info.event.allDay);

                if (newEndDate) {
                    if (info.event.allDay) {
                        // 全天事件：FullCalendar 的结束日期是排他的，需要减去一天
                        const endDate = new Date(newEndDate);
                        endDate.setDate(endDate.getDate() - 1);
                        const { dateStr: endDateStr } = getLocalDateTime(endDate);

                        reminderData[reminderId].date = startDateStr;

                        if (endDateStr !== startDateStr) {
                            reminderData[reminderId].endDate = endDateStr;
                        } else if (keepSingleDayEndDate) {
                            reminderData[reminderId].endDate = endDateStr;
                        } else if (isResize) {
                            // resize操作保留endDate，用户只是调整结束边界
                            reminderData[reminderId].endDate = endDateStr;
                        } else {
                            delete reminderData[reminderId].endDate;
                        }

                        // 全天事件删除时间信息
                        delete reminderData[reminderId].time;
                        delete reminderData[reminderId].endTime;
                    } else {
                        // 定时事件：使用本地时间处理
                        const { dateStr: endDateStr, timeStr: endTimeStr } = getLocalDateTime(newEndDate);

                        reminderData[reminderId].date = startDateStr;

                        if (startTimeStr) {
                            reminderData[reminderId].time = startTimeStr;
                        }

                        if (endDateStr !== startDateStr) {
                            // 跨天的定时事件
                            reminderData[reminderId].endDate = endDateStr;
                            if (endTimeStr) {
                                reminderData[reminderId].endTime = endTimeStr;
                            }
                        } else if (keepSingleDayEndDate) {
                            reminderData[reminderId].endDate = endDateStr;
                            if (endTimeStr) {
                                reminderData[reminderId].endTime = endTimeStr;
                            } else {
                                delete reminderData[reminderId].endTime;
                            }
                        } else if (isResize) {
                            // resize操作保留endDate，用户只是调整结束边界
                            reminderData[reminderId].endDate = endDateStr;
                            if (endTimeStr) {
                                reminderData[reminderId].endTime = endTimeStr;
                            } else {
                                delete reminderData[reminderId].endTime;
                            }
                        } else {
                            // 同一天的定时事件（拖放操作）
                            delete reminderData[reminderId].endDate;
                            if (endTimeStr) {
                                reminderData[reminderId].endTime = endTimeStr;
                            } else {
                                delete reminderData[reminderId].endTime;
                            }
                        }
                    }
                } else {
                    // 单日事件
                    reminderData[reminderId].date = startDateStr;
                    if (keepSingleDayEndDate) {
                        reminderData[reminderId].endDate = startDateStr;
                    } else {
                        delete reminderData[reminderId].endDate;
                    }
                    delete reminderData[reminderId].endTime;

                    if (!info.event.allDay && startTimeStr) {
                        reminderData[reminderId].time = startTimeStr;
                    } else if (info.event.allDay) {
                        delete reminderData[reminderId].time;
                    }
                }

                // 细化重置通知状态：按字段重置（如果事件时间被修改并且新的时间在未来，则重置对应的字段级已提醒）
                if (shouldResetNotified) {
                    try {
                        const now = new Date();
                        const r = reminderData[reminderId];

                        if (info.event.allDay) {
                            // 全日事件，重置时间相关标志
                            r.notifiedTime = false;
                        } else {
                            if (startTimeStr) {
                                const newDT = new Date(`${startDateStr}T${startTimeStr}`);
                                if (newDT > now) {
                                    r.notifiedTime = false;
                                }
                            }
                        }

                        // 重新计算总体 notified
                        const hasTime = !!r.time;
                        const nt = !!r.notifiedTime;
                        r.notified = hasTime ? nt : false;
                    } catch (err) {
                        reminderData[reminderId].notified = false;
                    }
                }

                await saveReminders(this.plugin, reminderData);

            } else {
                throw new Error(i18n("reminderDataMissing"));
            }
        } catch (error) {
            console.error(isResize ? "Failed to resize event:" : "Failed to update event time:", error);
            showMessage(i18n("operationFailed"));
            if (info?.revert) info.revert();
        }
    }

    private async updateCompletedTaskTimeEvent(info) {
        try {
            const props = info.event.extendedProps || {};
            const reminderId = props.originalId || props.eventId;
            if (!reminderId) {
                throw new Error(i18n("taskIdMissing"));
            }

            const reminderData = await getAllReminders(this.plugin);
            const reminder = reminderData[reminderId];
            if (!reminder) {
                throw new Error(i18n("reminderDataMissing"));
            }

            let newCompletedDate = info.event.end || info.event.start;
            if (!newCompletedDate) {
                throw new Error(i18n("completionTimeMissing"));
            }
            newCompletedDate = this.snapToMinutes(newCompletedDate, 5);
            const newCompletedTime = getLocalDateTimeString(newCompletedDate);

            if (props.isRepeated && props.completedInstanceDate) {
                setRepeatInstanceCompletion(reminder, props.completedInstanceDate, true, newCompletedTime);
            } else {
                reminder.completedTime = newCompletedTime;
            }

            await saveReminders(this.plugin, reminderData);
            if (reminder.repeat?.type === 'after-completion') {
                await this.refreshRecurringMobileNotifications(reminderData, [reminderId]);
            }

            const blockId = reminder.blockId;
            if (blockId) {
                await updateBindBlockAtrrs(blockId, this.plugin);
            }

            info.event.setExtendedProp('completedTime', newCompletedTime);
            await this.refreshEvents();
            window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'calendar' } }));
            showMessage(i18n("operationSuccess") || "操作成功");
        } catch (error) {
            console.error("Failed to update completion time:", error);
            showMessage(i18n("operationFailed"));
            if (info?.revert) info.revert();
        }
    }

    private shouldResetNotification(newStartDate: Date, isAllDay: boolean): boolean {
        try {
            const now = new Date();

            // 对于全天事件，只比较日期；对于定时事件，比较完整的日期时间
            if (isAllDay) {
                const newDateOnly = new Date(newStartDate.getFullYear(), newStartDate.getMonth(), newStartDate.getDate());
                const todayOnly = new Date(now.getFullYear(), now.getMonth(), now.getDate());
                return newDateOnly >= todayOnly;
            } else {
                return newStartDate > now;
            }
        } catch (error) {
            console.error("Failed to check notification reset conditions:", error);
            return false;
        }
    }

    private async saveInstanceModification(instanceData: any) {
        // 保存重复事件实例的修改
        try {
            const originalId = instanceData.originalId;
            const instanceDate = instanceData.instanceDate;

            const reminderData = await getAllReminders(this.plugin);
            const originalReminder = reminderData[originalId];

            if (!originalReminder) {
                throw new Error(i18n("originalEventMissing"));
            }

            // 如果修改了日期，需要清理可能存在的中间修改记录
            // 例如：原始日期 12-01 改为 12-03，再改为 12-06
            // 应该只保留 12-01 的修改记录，删除 12-03 的记录
            if (instanceData.date !== instanceDate) {
                const instances = originalReminder.repeat?.instances;
                if (instances) {
                    for (const key in instances) {
                        if (key !== instanceDate && getInstanceField(instances[key], 'date', key) === instanceData.date) {
                            deleteRepeatInstanceState(originalReminder, key);
                        }
                    }
                }
            }

            // 保存此实例的修改数据（始终使用原始实例日期作为键）
            patchRepeatInstanceState(originalReminder, instanceDate, {
                title: instanceData.title,
                date: instanceData.date,
                endDate: instanceData.endDate,
                time: instanceData.time,
                endTime: instanceData.endTime,
                note: instanceData.note,
                priority: instanceData.priority,
                notified: instanceData.notified // 添加通知状态
            } as any);

            await saveReminders(this.plugin, reminderData);

        } catch (error) {
            console.error("Failed to save instance changes:", error);
            throw error;
        }
    }


    private async updateDropIndicator(pointX: number, pointY: number, calendarEl: HTMLElement): Promise<void> {
        try {
            if (!this.dropIndicator) {
                const ind = document.createElement('div');
                ind.className = 'reminder-drop-indicator';
                ind.style.position = 'fixed';
                ind.style.pointerEvents = 'none';
                ind.style.zIndex = '9999';
                ind.style.transition = 'all 0.08s linear';
                document.body.appendChild(ind);
                this.dropIndicator = ind;
            }

            const dateEls = Array.from(calendarEl.querySelectorAll('[data-date]')) as HTMLElement[];
            if (dateEls.length === 0) {
                this.hideDropIndicator();
                return;
            }

            let dateEl: HTMLElement | null = null;
            for (const d of dateEls) {
                const r = d.getBoundingClientRect();
                if (pointX >= r.left && pointX <= r.right && pointY >= r.top && pointY <= r.bottom) {
                    dateEl = d;
                    break;
                }
            }

            if (!dateEl) {
                let minDist = Infinity;
                for (const d of dateEls) {
                    const r = d.getBoundingClientRect();
                    const cx = (r.left + r.right) / 2;
                    const cy = (r.top + r.bottom) / 2;
                    const dx = cx - pointX;
                    const dy = cy - pointY;
                    const dist = Math.sqrt(dx * dx + dy * dy);
                    if (dist < minDist) {
                        minDist = dist;
                        dateEl = d;
                    }
                }
            }

            if (!dateEl) {
                this.hideDropIndicator();
                return;
            }

            const elAtPoint = document.elementFromPoint(pointX, pointY) as HTMLElement | null;
            const inTimeGrid = !!(elAtPoint && elAtPoint.closest('.fc-timegrid'));
            const rect = dateEl.getBoundingClientRect();

            if (inTimeGrid) {
                const top = Math.max(rect.top, Math.min(rect.bottom, pointY));
                this.dropIndicator.style.left = rect.left + 'px';
                this.dropIndicator.style.top = (top - 1) + 'px';
                this.dropIndicator.style.width = rect.width + 'px';
                this.dropIndicator.style.height = '2px';
                this.dropIndicator.style.background = 'var(--b3-theme-primary)';
                this.dropIndicator.style.borderRadius = '2px';
                this.dropIndicator.style.boxShadow = '0 0 6px var(--b3-theme-primary)';
                this.dropIndicator.style.opacity = '1';
            } else {
                this.dropIndicator.style.left = rect.left + 'px';
                this.dropIndicator.style.top = rect.top + 'px';
                this.dropIndicator.style.width = rect.width + 'px';
                this.dropIndicator.style.height = rect.height + 'px';
                this.dropIndicator.style.background = 'rgba(0,128,255,0.06)';
                this.dropIndicator.style.border = '2px dashed rgba(0,128,255,0.18)';
                this.dropIndicator.style.borderRadius = '6px';
                this.dropIndicator.style.boxShadow = 'none';
                this.dropIndicator.style.opacity = '1';
            }
        } catch (err) {
            console.error('updateDropIndicator error', err);
        }
    }

    private hideDropIndicator(): void {
        try {
            if (this.dropIndicator) {
                this.dropIndicator.remove();
                this.dropIndicator = null;
            }
        } catch (err) {
            // ignore
        }
    }

    private async showTimeEditDialog(calendarEvent: any) {
        try {
            calendarEvent = this.normalizeReminderTimeTaskEvent(calendarEvent);
            // 对于重复事件实例，需要使用原始ID来获取原始提醒数据
            let reminderId = calendarEvent.extendedProps.isRepeated ?
                calendarEvent.extendedProps.originalId :
                calendarEvent.id;
            if (reminderId.includes('_block_')) {
                reminderId = reminderId.split('_block_')[0];
            }

            const reminderData = await getAllReminders(this.plugin);

            if (reminderData[reminderId]) {
                const reminder = reminderData[reminderId];

                const editDialog = new QuickReminderDialog(
                    reminder.date,
                    reminder.time,
                    undefined,
                    undefined,
                    {
                        reminder: reminder,
                        mode: 'edit',
                        onSaved: async () => {
                            // 刷新日历事件
                            await this.refreshEvents();

                            // 触发全局更新事件
                            window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'calendar' } }));
                        },
                        plugin: this.plugin
                    }
                );

                editDialog.show();
            } else {
                showMessage(i18n("reminderDataNotExist"));
            }
        } catch (error) {
            console.error("Failed to open modification dialog:", error);
            showMessage(i18n("openModifyDialogFailed"));
        }
    }

    private async showTimeEditDialogForSeries(calendarEvent: any) {
        try {
            calendarEvent = this.normalizeReminderTimeTaskEvent(calendarEvent);
            // 获取原始重复事件的ID
            const originalId = calendarEvent.extendedProps.isRepeated ?
                calendarEvent.extendedProps.originalId :
                calendarEvent.id;

            const reminderData = await getAllReminders(this.plugin);

            if (reminderData[originalId]) {
                const reminder = reminderData[originalId];

                const editDialog = new QuickReminderDialog(
                    reminder.date,
                    reminder.time,
                    undefined,
                    undefined,
                    {
                        reminder: reminder,
                        mode: 'edit',
                        onSaved: async () => {
                            // 刷新日历事件
                            await this.refreshEvents();

                            // 触发全局更新事件
                            window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'calendar' } }));
                        },
                        plugin: this.plugin
                    }
                );

                editDialog.show();
            } else {
                showMessage(i18n("reminderDataNotExist"));
            }
        } catch (error) {
            console.error("Failed to open series modification dialog:", error);
            showMessage(i18n("openModifyDialogFailed"));
        }
    }

    private async toggleAllDayEvent(calendarEvent: any) {
        try {
            // 获取正确的提醒ID - 对于重复事件实例，使用原始ID
            const reminderId = calendarEvent.extendedProps.isRepeated ?
                calendarEvent.extendedProps.originalId :
                calendarEvent.id;

            const reminderData = await getAllReminders(this.plugin);

            if (reminderData[reminderId]) {
                if (calendarEvent.allDay) {
                    // 从全天改为定时：添加默认时间
                    reminderData[reminderId].time = "09:00";
                    delete reminderData[reminderId].endTime;
                } else {
                    // 从定时改为全天：删除时间信息
                    delete reminderData[reminderId].time;
                    delete reminderData[reminderId].endTime;
                }

                await saveReminders(this.plugin, reminderData);

                // 触发更新事件
                window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'calendar' } }));

                // 立即刷新事件显示
                await this.refreshEvents();

                showMessage(calendarEvent.allDay ? i18n("changedToTimed") : i18n("changedToAllDay"));
            }
        } catch (error) {
            console.error("Failed to toggle all-day event:", error);
            showMessage(i18n("toggleAllDayFailed"));
        }
    }

    private handleDateClick(info) {
        if (this.openedFromHabitPanel) {
            return;
        }
        // 实现双击检测逻辑
        const currentTime = Date.now();
        const timeDiff = currentTime - this.lastClickTime;

        // 清除之前的单击超时
        if (this.clickTimeout) {
            this.lifecycle.clearTimeout(this.clickTimeout);
            this.clickTimeout = null;
        }

        // 如果两次点击间隔小于500ms，认为是双击
        if (timeDiff < 500) {
            // 双击事件 - 创建快速提醒
            this.createQuickReminder(info);
            this.lastClickTime = 0; // 重置点击时间
        } else {
            // 单击事件 - 设置延迟，如果在延迟期间没有第二次点击，则不执行任何操作
            this.lastClickTime = currentTime;
            this.clickTimeout = this.lifecycle.timeout(() => {
                // 单击事件不执行任何操作（原来是创建快速提醒，现在改为双击才创建）
                this.lastClickTime = 0;
                this.clickTimeout = null;
            }, 500);
        }
    }

    private createQuickReminder(info) {
        // 双击日期，创建快速提醒
        const clickedDate = info.date ? getLocalDateString(info.date) : info.dateStr;

        // 获取点击的时间（如果是时间视图且不是all day区域）
        let clickedTime = null;
        if (info.date && this.calendar.view.type !== 'dayGridMonth') {
            // 在周视图或日视图中，检查是否点击在all day区域
            // 通过检查点击的时间是否为整点且分钟为0来判断是否在all day区域
            // 或者通过检查info.allDay属性（如果存在）
            const isAllDayClick = info.allDay ||
                (info.date.getHours() === 0 && info.date.getMinutes() === 0) ||
                // 检查点击位置是否在all day区域（通过DOM元素类名判断）
                this.isClickInAllDayArea(info.jsEvent);

            if (!isAllDayClick) {
                // 只有在非all day区域点击时才设置具体时间
                const hours = info.date.getHours();
                const minutes = info.date.getMinutes();
                clickedTime = `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`;
            }
        }

        // 创建快速提醒对话框，传递默认项目ID和默认分类ID
        const quickDialog = new QuickReminderDialog(clickedDate, clickedTime, async () => {
            // 刷新日历事件
            await this.refreshEvents();
        }, {
            isTimeRange: true,
            endDate: clickedDate
        }, {
            defaultProjectId: (!this.currentProjectFilter.has('all') && !this.currentProjectFilter.has('none') && this.currentProjectFilter.size === 1) ? Array.from(this.currentProjectFilter)[0] : undefined,
            defaultCategoryId: (!this.currentCategoryFilter.has('all') && !this.currentCategoryFilter.has('none') && this.currentCategoryFilter.size === 1) ? Array.from(this.currentCategoryFilter)[0] : undefined,
            plugin: this.plugin // 传入plugin实例
        });

        quickDialog.show();
    }

    /**
     * 检测点击是否在all day区域
     * @param jsEvent 原生JavaScript事件对象
     * @returns 是否在all day区域点击
     */
    private isClickInAllDayArea(jsEvent: MouseEvent): boolean {
        if (!jsEvent || !jsEvent.target) {
            return false;
        }
        const target = jsEvent.target as HTMLElement;

        // 检查点击的元素或其父元素是否包含all day相关的类名
        let element = target;
        let depth = 0;
        const maxDepth = 10; // 限制向上查找的深度，避免无限循环

        while (element && depth < maxDepth) {
            const className = element.className || '';

            // FullCalendar的all day区域通常包含这些类名
            if (typeof className === 'string' && (
                className.includes('fc-timegrid-slot-lane') ||
                className.includes('fc-timegrid-col-frame') ||
                className.includes('fc-daygrid') ||
                className.includes('fc-scrollgrid-section-header') ||
                className.includes('fc-col-header') ||
                className.includes('fc-timegrid-divider') ||
                className.includes('fc-timegrid-col-bg')
            )) {
                // 如果包含时间网格相关类名，进一步检查是否在all day区域
                if (className.includes('fc-timegrid-slot-lane') ||
                    className.includes('fc-timegrid-col-frame')) {
                    // 检查Y坐标是否在all day区域（通常在顶部）
                    const rect = element.getBoundingClientRect();
                    const clickY = jsEvent.clientY;

                    // 如果点击位置在元素的上半部分，可能是all day区域
                    return clickY < rect.top + (rect.height * 0.2);
                }

                // 其他all day相关的类名直接返回true
                if (className.includes('fc-daygrid') ||
                    className.includes('fc-scrollgrid-section-header') ||
                    className.includes('fc-col-header')) {
                    return true;
                }
            }

            element = element.parentElement;
            depth++;
        }

        return false;
    }

    private handleDateSelect(selectInfo) {
        if (this.openedFromHabitPanel) {
            this.calendar.unselect();
            return;
        }
        // 强制隐藏提示框，防止在创建新提醒时它仍然可见
        this.forceHideTooltip();
        // 处理拖拽选择时间段创建事项
        const startDate = selectInfo.start;
        const endDate = selectInfo.end;

        // 格式化开始日期
        const { dateStr: startDateStr, timeStr: startTimeStr } = getLocalDateTime(startDate);

        let endDateStr = null;
        let endTimeStr = null;

        // 处理结束日期和时间
        if (endDate) {
            if (selectInfo.allDay) {
                // 全天事件：FullCalendar 的结束日期是排他的，需要减去一天
                const adjustedEndDate = new Date(endDate);
                adjustedEndDate.setDate(adjustedEndDate.getDate() - 1);
                const { dateStr } = getLocalDateTime(adjustedEndDate);

                // 单日选择也显式填充结束日期，避免快速创建时只有开始日期。
                endDateStr = dateStr;
            } else {
                // 定时事件
                const { dateStr: endDtStr, timeStr: endTmStr } = getLocalDateTime(endDate);
                endDateStr = endDtStr;
                endTimeStr = endTmStr;
            }
        }

        if (selectInfo.allDay && !endDateStr) {
            endDateStr = startDateStr;
        }

        // 对于all day选择，不传递时间信息
        const finalStartTime = selectInfo.allDay ? null : startTimeStr;
        const finalEndTime = selectInfo.allDay ? null : endTimeStr;

        // 创建快速提醒对话框，传递时间段信息和默认项目ID
        const quickDialog = new QuickReminderDialog(
            startDateStr,
            finalStartTime,
            async () => {
                // 刷新日历事件
                await this.refreshEvents();
            },
            {
                endDate: endDateStr,
                endTime: finalEndTime,
                isTimeRange: true
            },
            {
                defaultProjectId: !this.currentProjectFilter.has('all') && !this.currentProjectFilter.has('none') && this.currentProjectFilter.size === 1 ? Array.from(this.currentProjectFilter)[0] : undefined,
                defaultCategoryId: !this.currentCategoryFilter.has('all') && !this.currentCategoryFilter.has('none') && this.currentCategoryFilter.size === 1 ? Array.from(this.currentCategoryFilter)[0] : undefined,
                plugin: this.plugin // 传入plugin实例
            }
        );

        quickDialog.show();

        // 清除选择
        this.calendar.unselect();
    }

    /** 事件数据之外，项目标签、分类图标与订阅顺序也会影响渲染。按 ID 复用本轮查询。 */
    private getEventRenderKeys(events: any[]): Map<string, unknown> {
        const projects = new Map<string, unknown>();
        const categories = new Map<string, unknown>();
        const keys = new Map<string, unknown>();
        const today = getLogicalDateString();
        for (const event of events) {
            const props = event.extendedProps || {};
            if (this.showCategoryAndProject && props.projectId && !projects.has(props.projectId)) {
                const project = this.projectManager.getProjectById(props.projectId);
                projects.set(props.projectId, project ? {
                    name: project.name, color: this.projectManager.getProjectColor(props.projectId),
                } : null);
            }
            const categoryIds = this.showCategoryAndProject ? String(props.categoryId || '').split(',').filter(Boolean) : [];
            for (const id of categoryIds) {
                if (categories.has(id)) continue;
                const category = this.categoryManager.getCategoryById(id);
                categories.set(id, category ? { name: category.name, icon: category.icon } : null);
            }
            keys.set(String(event.id ?? ''), {
                today,
                project: projects.get(props.projectId),
                categories: categoryIds.map(id => categories.get(id)),
                subscriptionOrder: this.subscriptionOrderMap.get(props.subscriptionId),
            });
        }
        return keys;
    }

    private async refreshEvents(force: boolean = false, incremental: boolean = false) {
        if (this.disposed) return;
        this.refreshVersion++;
        this.refreshPending = true;
        this.refreshPendingForce ||= force;
        this.refreshPendingIncremental &&= incremental;
        if (this.isDragging) {
            this.refreshPendingDuringDrag = true;
            return;
        }

        // 加载中的请求使旧结果失效，结束后只处理合并后的最新请求。
        if (this.isRefreshingEvents) return;

        // 清除之前的刷新超时
        if (this.refreshTimeout) {
            this.lifecycle.clearTimeout(this.refreshTimeout);
        }

        // 使用防抖机制，避免频繁刷新
        this.refreshTimeout = this.lifecycle.timeout(async () => {
            this.refreshTimeout = null;
            if (this.disposed) return;
            if (this.isDragging) {
                this.refreshPendingDuringDrag = true;
                return;
            }

            // 再次检查，因为 setTimeout 期间可能已经有其他刷新在执行
            if (this.isRefreshingEvents) return;

            const version = this.refreshVersion;
            const readForce = this.refreshPendingForce;
            const dataOnly = this.refreshPendingIncremental;
            this.refreshPending = false;
            this.refreshPendingForce = false;
            this.refreshPendingIncremental = true;
            this.isRefreshingEvents = true;
            const isCurrent = () => !this.disposed && version === this.refreshVersion;

            // 1. 记录当前所有滚动容器的位置 (特别是月视图或时间轴视图中的滚动条)
            const scrollerStates = Array.from(this.container.querySelectorAll('.fc-scroller')).map((el: HTMLElement) => ({
                el,
                scrollTop: el.scrollTop,
                scrollLeft: el.scrollLeft
            }));

            try {
                // 刷新番茄数据以确保统计准确
                if ((this.showTasks && this.showPomodoro) || (this.showPomodoroDuration && !this.openedFromHabitPanel)) {
                    await this.pomodoroRecordManager.refreshData();
                }

                // 先获取新的事件数据
                const events = await this.getEvents(readForce);
                if (!isCurrent()) return;
                const changed = this.eventReconciler.sync(this.calendar, events, dataOnly, this.getEventRenderKeys(events));

                // 强制重新渲染日历并更新大小
                if (changed && this.isCalendarVisible()) {
                    this.calendar.updateSize();
                    // FullCalendar 的 render() 会强制重跑所有自定义内容；数据变化由事件 API 自动绘制。
                    if (!dataOnly) this.calendar.render();
                    this.restoreMobileEventSelectionIfActive();

                    // 2. 恢复滚动位置
                    // 注意：FullCalendar 重新渲染可能会保留部分 DOM 结构，如果 el 还在文档中则直接恢复
                    // 如果 DOM 被完全销毁并重建，则需要通过索引或类名重新匹配。
                    // 实践中 FC v6 调用 render() 往往会重用 scroller 容器。
                    this.lifecycle.frame(() => {
                        if (!isCurrent()) return;
                        // 如果最近刚刚点击了"今天"按钮（2秒内），则不要恢复之前的滚动位置
                        // 防止滚动到"今天"后被重置回之前的位置
                        if (Date.now() - this.lastNavigatedToTodayAt < 2000) {
                            const targetDate = getDayStartAdjustedDate(new Date());
                            const todayEl = this.container.querySelector('.fc-day-today') ||
                                this.container.querySelector('.fc-today-custom') ||
                                this.container.querySelector(`[data-date="${getLocalDateString(targetDate)}"]`);
                            if (todayEl) {
                                todayEl.scrollIntoView({ behavior: 'auto', block: 'center', inline: 'nearest' });
                            }
                        } else {
                            scrollerStates.forEach(state => {
                                if (state.el && this.container.contains(state.el)) {
                                    state.el.scrollTop = state.scrollTop;
                                    state.el.scrollLeft = state.scrollLeft;
                                } else {
                                    // 如果旧的 el 已经失效，则根据索引恢复新 scroller 的位置
                                    // 这是一个备选方案
                                    const newScrollers = this.container.querySelectorAll('.fc-scroller');
                                    newScrollers.forEach((newEl: HTMLElement, index) => {
                                        if (scrollerStates[index] && !this.container.contains(scrollerStates[index].el)) {
                                            newEl.scrollTop = scrollerStates[index].scrollTop;
                                            newEl.scrollLeft = scrollerStates[index].scrollLeft;
                                        }
                                    });
                                }
                            });
                        }
                    });
                }
            } catch (error) {
                console.error("Failed to refresh events:", error);
            } finally {
                this.isRefreshingEvents = false;
                if (this.refreshPending && !this.disposed) {
                    // 旧请求未提交时，强制读取或完整渲染的要求必须传给下一轮。
                    this.refreshPendingForce ||= readForce;
                    this.refreshPendingIncremental &&= dataOnly;
                    void this.refreshEvents(this.refreshPendingForce, this.refreshPendingIncremental);
                }
            }
        }, 100); // 100ms 防抖延迟
    }

    private getDailyPomodoroSummaryEvents(startDate: string, endDate: string) {
        const events = [];
        // 使用记录所属的逻辑日期，与番茄钟统计页保持一致；activeEnd 为不含当天的边界。
        for (let date = startDate; date < endDate; date = addDaysToDate(date, 1)) {
            const duration = this.pomodoroRecordManager.getDaySummary(date)?.workTimeFromSessions || 0;
            events.push({
                id: `pomodoro-daily-summary-${date}`,
                title: `${i18n('totalFocusDurationTitle')}${this.pomodoroRecordManager.formatTime(duration)}`,
                start: date,
                allDay: true,
                editable: false,
                startEditable: false,
                durationEditable: false,
                classNames: ['pomodoro-event', 'pomodoro-daily-summary-event'],
                backgroundColor: '#f23145',
                borderColor: 'transparent',
                textColor: 'var(--b3-theme-on-background)',
                extendedProps: { type: 'pomodoroDailySummary', duration }
            });
        }
        return events;
    }

    private async getEvents(force: boolean = false) {
        try {
            try {
                this.reminderSkipSettings = await this.plugin.loadSettings() || {};
            } catch (error) {
                this.reminderSkipSettings = this.plugin?.settings || {};
            }
            try {
                this.holidays = await loadHolidays(this.plugin);
            } catch (error) {
                this.holidays = {};
            }

            // 加载订阅日历排序
            const subscriptionData = await loadSubscriptions(this.plugin);
            this.subscriptionOrderMap.clear();
            if (subscriptionData?.subscriptions) {
                // 按顺序存储订阅 ID，Object.values 通常保持 JSON 中的顺序
                const subArray = Object.values(subscriptionData.subscriptions);
                subArray.forEach((sub: any, index) => {
                    this.subscriptionOrderMap.set(sub.id, index);
                });
            }

            const reminderData = this.showTasks ? await getAllReminders(this.plugin, undefined, force) : {};
            const events = [];

            // 获取当前视图的日期范围
            const currentView = this.calendar?.view;
            let startDate, endDate;
            if (currentView) {
                startDate = getLocalDateString(currentView.activeStart);
                endDate = getLocalDateString(currentView.activeEnd);
            } else {
                const now = new Date();
                const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
                const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0);
                startDate = getLocalDateString(monthStart);
                endDate = getLocalDateString(monthEnd);
            }

            // 每日总时长独立于任务筛选和专注时间线开关，包含当天的全部工作记录。
            if (this.showPomodoroDuration && !this.openedFromHabitPanel) {
                events.push(...this.getDailyPomodoroSummaryEvents(startDate, endDate));
            }

            // 获取项目数据用于分类过滤继承
            const projectData = await this.plugin.loadProjectData() || {};

            // 转换为数组并过滤
            const allReminders = this.showTasks ? (Object.values(reminderData) as any[]) : [];
            let filteredReminders = allReminders.filter(reminder => {
                if (!reminder || typeof reminder !== 'object') return false;
                // 普通放弃任务不显示；重复系列任务交由实例级规则处理
                if (this.isAbandonedReminder(reminder) && !reminder.repeat?.enabled) return false;

                // 不在日历视图显示的任务过滤
                // 如果任务或父任务被标记为隐藏，且未开启强制显示，则过滤掉
                if (!this.showHiddenTasks) {
                    // 检查任务本身是否被标记为隐藏
                    if (reminder.hideInCalendar) return false;
                    // 检查父任务是否被标记为隐藏（子任务继承父任务的隐藏设置）
                    if (reminder.parentId && reminderData[reminder.parentId]?.hideInCalendar) return false;
                }

                // 子任务过滤
                if (!this.showSubtasks && reminder.parentId) return false;

                // 重复任务过滤
                if (!this.showRepeatTasks && reminder.repeat?.enabled) return false;

                // 跨天任务过滤
                const durationDays = getDaysDifference(reminder.date, reminder.endDate || reminder.date);
                if (durationDays > 0) {
                    if (!this.showCrossDayTasks) return false;
                    if (this.crossDayThreshold === 0) return false;
                    if (this.crossDayThreshold > 0 && (durationDays + 1) > this.crossDayThreshold) return false;
                    // crossDayThreshold === -1 means no limit
                }

                if (!this.passesCategoryFilter(reminder, projectData)) return false;
                if (!this.passesProjectFilter(reminder)) return false;

                // For repeat tasks, we allow them to pass the initial filter because their instances have different completion statuses.
                // Actual filtering will be performed when generating instances.
                // 当显示完成时间功能开启时，已完成任务仍然需要在原始日期位置显示，
                // 以便与完成时间事件独立共存。但如果只显示未完成任务，则不保留已完成任务。
                if (!reminder.repeat?.enabled && !this.passesCompletionFilter(reminder)) {
                    // 如果开启了显示完成时间，已完成的任务仍然保留在事件列表中
                    if (this.currentCompletionFilter === 'incomplete' || !(this.showCompletedTaskTime && reminder.completed)) {
                        return false;
                    }
                }
                return true;
            });

            // 过滤已归档分组的未完成任务
            filteredReminders = await this.filterArchivedGroupTasks(filteredReminders);

            // 批量预加载所有需要的文档标题
            await this.batchLoadDocTitles(filteredReminders);

            // 批量预加载自定义分组信息
            await this.batchLoadCustomGroupNames(filteredReminders);

            // 预处理父任务信息映射（一次性构建，避免重复查找）
            const parentInfoMap = new Map<string, { title: string; blockId: string }>();
            for (const reminder of filteredReminders) {
                if (reminder.parentId && reminderData[reminder.parentId]) {
                    const parentReminder = reminderData[reminder.parentId];
                    parentInfoMap.set(reminder.parentId, {
                        title: parentReminder?.title || '',
                        blockId: parentReminder?.blockId || parentReminder?.id
                    });
                }
            }

            // 处理提醒数据
            for (const reminder of filteredReminders) {
                // 注入父任务信息
                if (reminder.parentId && parentInfoMap.has(reminder.parentId)) {
                    const parentInfo = parentInfoMap.get(reminder.parentId);
                    reminder.parentTitle = parentInfo.title;
                }

                // If repeat settings exist, do not display the original event (only display instances); otherwise, display the original event
                if (!reminder.repeat?.enabled) {
                    const startDateStr = reminder.date;
                    const endDateStr = reminder.endDate || startDateStr;
                    const isCrossDay = startDateStr && endDateStr && startDateStr !== endDateStr;

                    if (isCrossDay) {
                        const hasSkipSettings = getReminderSkipWeekendsEffective(reminder, this.reminderSkipSettings) ||
                            getReminderSkipHolidaysEffective(reminder, this.reminderSkipSettings);
                        const hasIgnoredDates = Array.isArray(reminder.todayIgnored) && reminder.todayIgnored.length > 0;

                        if (hasSkipSettings || hasIgnoredDates) {
                            const activeBlocks = this.getActiveBlocks(startDateStr, endDateStr, reminder, startDate, endDate);
                            const hasBefore = startDateStr < startDate;
                            const hasAfter = endDateStr > endDate;

                            if (activeBlocks.length > 1 || (activeBlocks.length === 1 && (hasBefore || hasAfter))) {
                                const totalBlocks = activeBlocks.length + (hasBefore ? 1 : 0) + (hasAfter ? 1 : 0);
                                for (let i = 0; i < activeBlocks.length; i++) {
                                    const block = activeBlocks[i];
                                    const splitIndex = i + (hasBefore ? 1 : 0);
                                    const blockReminder = {
                                        ...reminder,
                                        date: block.start,
                                        endDate: block.end,
                                        isSplitBlock: true,
                                        originalDate: reminder.date,
                                        originalEndDate: reminder.endDate,
                                        splitIndex: splitIndex,
                                        splitTotal: totalBlocks
                                    };
                                    const uniqueId = `${reminder.id}_block_${splitIndex}`;
                                    this.addEventToList(events, blockReminder, uniqueId, false, reminder.id);
                                }
                            } else if (activeBlocks.length === 1) {
                                const block = activeBlocks[0];
                                const blockReminder = {
                                    ...reminder,
                                    date: block.start,
                                    endDate: block.end
                                };
                                this.addEventToList(events, blockReminder, reminder.id, false);
                            }
                        } else {
                            // 没有勾选跳过周末或节假日，且没有忽略日期，直接渲染为单个连续块，不进行分割与显示锯齿
                            this.addEventToList(events, reminder, reminder.id, false);
                        }
                    } else {
                        // Check if the single-day task itself is skipped
                        const isSkipped = startDateStr && (shouldSkipReminderOnDate(
                            reminder,
                            startDateStr,
                            this.reminderSkipSettings || this.plugin?.settings,
                            this.holidays as HolidayData
                        ) || (Array.isArray(reminder.todayIgnored) && reminder.todayIgnored.includes(startDateStr)));
                        if (!isSkipped) {
                            this.addEventToList(events, reminder, reminder.id, false);
                        }
                    }
                    this.addReminderTimeEventsToList(events, reminder, reminder.id, false);
                } else if (this.showRepeatTasks) {
                    // Generate repeat event instances
                    let repeatInstances = generateRepeatInstances(reminder, startDate, endDate, 100, {
                        settings: this.reminderSkipSettings || this.plugin?.settings,
                        holidayData: this.holidays as HolidayData
                    })
                        .filter(instance => this.shouldDisplayRepeatInstance(instance, reminder));

                    const isOriginalAbandoned = this.isAbandonedReminder(reminder);

                    // Used to track processed instances (using original date key)
                    const processedInstances = new Set<string>();
                    let incompleteCount = 0;

                    // 批量处理实例，减少重复计算
                    for (const instance of repeatInstances) {
                        const originalKey = getRepeatInstanceOriginalKey(instance);

                        // 标记此实例已处理
                        processedInstances.add(originalKey);

                        const isInstanceCompleted = !!instance.completed;

                        // Apply instance quantity limit to incomplete instances
                        if (!isInstanceCompleted) {
                            if (this.repeatInstanceLimit !== -1 && incompleteCount >= this.repeatInstanceLimit) {
                                continue;
                            }
                            incompleteCount++;
                        }

                        const instanceReminder = {
                            ...reminder,
                            ...instance
                        };

                        const isInstanceAbandoned = this.isAbandonedReminder(instanceReminder);
                        // 规则：
                        // 1) 原始任务放弃：仅显示已完成实例
                        // 2) 原始任务未放弃：放弃实例不显示
                        if (isOriginalAbandoned) {
                            if (!isInstanceCompleted) {
                                continue;
                            }
                            (instanceReminder as any)._allowAbandonedDisplay = true;
                        } else if (isInstanceAbandoned) {
                            continue;
                        }

                        // Apply completion filter to instances
                        // 当显示完成时间功能开启时，已完成实例仍保留显示（除非只显示未完成任务）
                        if (!this.passesCompletionFilter(instanceReminder)) {
                            if (this.currentCompletionFilter === 'incomplete' || !(this.showCompletedTaskTime && isInstanceCompleted)) {
                                continue;
                            }
                        }

                        // 事件 id 应使用原始实例键，以便后续的拖拽/保存逻辑能够基于原始实例键进行修改，避免产生重复的实例状态条目
                        const uniqueInstanceId = `${reminder.id}_${originalKey}`;
                        this.addEventToList(events, instanceReminder, uniqueInstanceId, true, instance.originalId);
                        this.addReminderTimeEventsToList(events, instanceReminder, uniqueInstanceId, true, reminder);
                    }

                    // 处理被移动到当前视图范围内但原始日期不在范围内的实例
                    // 这些实例不会被 generateRepeatInstances 返回，因为它只检查符合重复规则的日期
                    const legacyInstanceKeys = reminder.repeat.type === 'after-completion' ? [] : Object.keys(reminder.repeat.instances || {});
                    for (const originalDateKey of legacyInstanceKeys) {
                        const state = getRepeatInstanceState(reminder, originalDateKey);
                        // 如果此实例已经被处理过，或是已删除状态，跳过
                        if (processedInstances.has(originalDateKey) || state?.deleted) {
                            continue;
                        }

                        // 检查修改后的日期是否在当前视图范围内
                        const modifiedDate = getInstanceField(state, 'date', originalDateKey);
                        if (compareDateStrings(modifiedDate, startDate) >= 0 &&
                            compareDateStrings(modifiedDate, endDate) <= 0) {

                            // 检查是否在排除列表中
                            const excludeDates = reminder.repeat?.excludeDates || [];
                            if (excludeDates.includes(originalDateKey)) {
                                continue;
                            }

                            // 检查此实例是否已完成
                            const isInstanceCompleted = isRepeatInstanceCompleted(reminder, originalDateKey);

                            // Apply instance quantity limit to incomplete instances
                            if (!isInstanceCompleted) {
                                if (this.repeatInstanceLimit !== -1 && incompleteCount >= this.repeatInstanceLimit) {
                                    continue;
                                }
                                incompleteCount++;
                            }

                            // 计算结束日期（如果有）
                            const stateEndDate = getInstanceField(state, 'endDate', undefined);
                            let modifiedEndDate = stateEndDate;
                            if (!modifiedEndDate && reminder.endDate && reminder.date) {
                                const daysDiff = getDaysDifference(reminder.date, reminder.endDate);
                                modifiedEndDate = addDaysToDate(modifiedDate, daysDiff);
                            }

                            const instanceReminder = {
                                ...reminder,
                                date: modifiedDate,
                                endDate: modifiedEndDate || reminder.endDate,
                                time: getInstanceField(state, 'time', reminder.time),
                                endTime: getInstanceField(state, 'endTime', reminder.endTime),
                                reminderTimes: resolveRepeatReminderTimes(
                                    getInstanceField(state, 'reminderTimes', reminder.reminderTimes),
                                    modifiedDate,
                                    modifiedEndDate || reminder.endDate,
                                    reminder.date,
                                    reminder.endDate
                                ),
                                completed: isInstanceCompleted,
                                title: getInstanceField(state, 'title', reminder.title),
                                ...resolveExpandedInstanceNoteFields(reminder, state, originalDateKey),
                                priority: getInstanceField(state, 'priority', reminder.priority || 'none'),
                                categoryId: getInstanceField(state, 'categoryId', reminder.categoryId),
                                projectId: getInstanceField(state, 'projectId', reminder.projectId),
                                customGroupId: getInstanceField(state, 'customGroupId', reminder.customGroupId),
                                kanbanStatus: getInstanceField(state, 'kanbanStatus', reminder.kanbanStatus),
                                tagIds: getInstanceField(state, 'tagIds', reminder.tagIds),
                                milestoneId: getInstanceField(state, 'milestoneId', reminder.milestoneId),
                                reminderSkipWeekendMode: normalizeReminderSkipWeekendMode(getInstanceField(state, 'reminderSkipWeekendMode', undefined)) ||
                                    normalizeReminderSkipWeekendMode(getInstanceField(state, 'reminderSkipWeekends', undefined)) ||
                                    normalizeReminderSkipWeekendMode(reminder.reminderSkipWeekendMode) ||
                                    normalizeReminderSkipWeekendMode(reminder.reminderSkipWeekends) ||
                                    normalizeReminderSkipWeekendMode(reminder.repeat?.reminderSkipWeekendMode) ||
                                    normalizeReminderSkipWeekendMode(reminder.repeat?.reminderSkipWeekends),
                                reminderSkipHolidays: getInstanceField(state, 'reminderSkipHolidays', reminder.reminderSkipHolidays !== undefined ? reminder.reminderSkipHolidays : reminder.repeat?.reminderSkipHolidays),
                                sort: getInstanceField(state, 'sort', reminder.sort || 0)
                            };

                            if (!this.shouldDisplayRepeatInstance(instanceReminder, reminder)) {
                                continue;
                            }

                            const isInstanceAbandoned = this.isAbandonedReminder(instanceReminder);
                            // 规则同上：原始放弃仅显示已完成实例；原始未放弃时放弃实例不显示
                            if (isOriginalAbandoned) {
                                if (!isInstanceCompleted) {
                                    continue;
                                }
                                (instanceReminder as any)._allowAbandonedDisplay = true;
                            } else if (isInstanceAbandoned) {
                                continue;
                            }

                            // Apply completion filter to modified instances
                            // 当显示完成时间功能开启时，已完成实例仍保留显示（除非只显示未完成任务）
                            if (!this.passesCompletionFilter(instanceReminder)) {
                                if (this.currentCompletionFilter === 'incomplete' || !(this.showCompletedTaskTime && isInstanceCompleted)) {
                                    continue;
                                }
                            }

                            const uniqueInstanceId = `${reminder.id}_${originalDateKey}`;
                            this.addEventToList(events, instanceReminder, uniqueInstanceId, true, reminder.id);
                            this.addReminderTimeEventsToList(events, instanceReminder, uniqueInstanceId, true, reminder);
                        }
                    }
                }
            }

            // 添加习惯事件
            const showHabitsOnlyInTimeline = this.calendarConfigManager.getShowHabitsOnlyInTimeline();
            if (this.showHabits && (!showHabitsOnlyInTimeline || currentView?.type.startsWith('timeGrid'))) {
                await this.addHabitEventsToList(events, startDate, endDate, !showHabitsOnlyInTimeline);
            }

            // Add Pomodoro records if enabled and in Day/Week view
            if (this.showTasks && this.showPomodoro && this.calendar && this.calendar.view) {
                const viewType = this.calendar.view.type;
                if (viewType === 'timeGridDay' || viewType === 'timeGridWeek' || viewType === 'timeGridMultiDays') {
                    const pomodoroManager = this.pomodoroRecordManager;
                    const sessions = await pomodoroManager.getDateRangeSessions(startDate, endDate);
                    const pomodoroSettings = await this.plugin.getPomodoroSettings?.() || {};
                    const defaultWorkDuration = Math.max(1, Number(pomodoroSettings.workDuration || 25));

                    for (const session of sessions) {
                        // Ensure session has necessary data
                        if (!session.startTime || !session.endTime) continue;

                        // 如果不显示休息时间，则跳过休息类型的 session
                        if (!this.showPomodoroBreakTime && (session.type === 'shortBreak' || session.type === 'longBreak')) {
                            continue;
                        }

                        // 筛选项目和分类
                        let reminder = session.eventId ? reminderData[session.eventId] : null;

                        // 如果关联了任务但没在 reminderData 中找到，尝试作为重复任务实例处理
                        if (!reminder && session.eventId) {
                            const sid = session.eventId;
                            const idx = sid.lastIndexOf('_');
                            if (idx !== -1) {
                                const possibleDate = sid.slice(idx + 1);
                                if (/^\d{4}-\d{2}-\d{2}$/.test(possibleDate)) {
                                    reminder = reminderData[sid.slice(0, idx)];
                                }
                            }
                        }

                        // 执行过滤逻辑
                        if (reminder) {
                            if (this.isAbandonedReminder(reminder)) continue;
                            if (!this.passesProjectFilter(reminder)) continue;
                            if (!this.passesCategoryFilter(reminder, projectData)) continue;
                        } else {
                            // 如果是休息记录或关联的任务已彻底删除且无法找回，则视为“无项目”和“无分类”进行过滤
                            const virtualReminder = { projectId: null, categoryId: null };
                            if (!this.passesProjectFilter(virtualReminder)) continue;
                            if (!this.passesCategoryFilter(virtualReminder, projectData)) continue;
                        }

                        // Construct title: "<TomatoIcon> TaskName"
                        const prefix = session.inProgress ? '⏳' : '🍅';
                        const title = `${prefix} ${session.eventTitle || i18n('unnamedTask')}`;

                        // Determine colors based on session type
                        let backgroundColor = '#f23145'; // Default to work type
                        if (session.type === 'shortBreak' || session.type === 'longBreak') {
                            backgroundColor = '#00b36b';
                        } else if (this.pomodoroUseTaskColor && reminder) {
                            // 使用任务的上色方式
                            const colors = this.getEventColors(reminder);
                            backgroundColor = colors.backgroundColor;
                        }

                        let sessionStart = session.startTime;
                        let sessionEnd = session.endTime;
                        const startMs = new Date(sessionStart).getTime();
                        const endMs = new Date(sessionEnd).getTime();

                        // 进行中或无结束时长的番茄钟：根据计划时长或全局番茄钟时长计算临时占位截止时间
                        const planned = Number(session.plannedDuration);
                        const durationMinutes = (planned && planned > 0) ? planned : defaultWorkDuration;

                        if (session.inProgress || Number.isNaN(endMs) || endMs <= startMs) {
                            if (!Number.isNaN(startMs)) {
                                sessionEnd = new Date(startMs + durationMinutes * 60 * 1000).toISOString();
                            }
                        }

                        const eventObj = {
                            id: `pomodoro-${session.id}`,
                            title: title,
                            start: sessionStart,
                            end: sessionEnd,
                            backgroundColor: backgroundColor,
                            borderColor: 'transparent', // Match border to background
                            textColor: 'var(--b3-theme-on-background)',
                            className: 'pomodoro-event',
                            editable: true,
                            startEditable: true,
                            durationEditable: true,
                            allDay: false,
                            extendedProps: {
                                type: 'pomodoro',
                                eventId: session.eventId, // Associated Task ID
                                eventTitle: session.eventTitle,
                                duration: session.duration > 0 ? session.duration : durationMinutes,
                                note: session.note || '',
                                parentId: session.eventId, // Map associated task ID to parentId for easy access
                                originalSession: session
                            }
                        };
                        events.push(eventObj);
                    }
                }
            }

            // Add completed task times if enabled and in Day/Week view
            if (this.showTasks && this.showCompletedTaskTime && this.currentCompletionFilter !== 'incomplete' && this.calendar && this.calendar.view) {
                const viewType = this.calendar.view.type;
                if (viewType === 'timeGridDay' || viewType === 'timeGridWeek' || viewType === 'timeGridMultiDays' || viewType === 'dayGridDay') {
                    //  || viewType === 'dayGridWeek' || viewType === 'dayGridMultiDays 周看板暂时不显示完成时间避免卡死
                    const completedTaskEvents = await this.getCompletedTaskTimeEvents(startDate, endDate, reminderData, projectData);
                    events.push(...completedTaskEvents);
                }
            }

            return events;
        } catch (error) {
            console.error("Failed to get event data:", error);
            showMessage(i18n("loadReminderDataFailed"));
            throw error;
        }
    }

    private shouldCheckHabitOnDate(habit: any, date: string): boolean {
        if (habit.abandoned) return false;
        const scheduleOptions = { holidayData: this.holidays as HolidayData };
        if (!isHabitActiveOnDate(habit, date, scheduleOptions)) return false;
        return shouldCheckInOnDateUtil(habit, date, scheduleOptions);
    }

    private getHabitProgressInfoOnDate(habit: any, date: string) {
        const progress = getHabitProgressOnDate(habit, date, {
            getPomodoroFocusMinutes: (habitId: string, logicalDate: string) => {
                const manager = PomodoroRecordManager.getInstance(this.plugin);
                const direct = manager.getEventFocusTime(habitId, logicalDate) || 0;
                const linked = getLinkedTaskPomodoroStatsByDate(this.linkedHabitPomodoroStats, habitId, logicalDate).focusMinutes;
                return direct + linked;
            }
        });
        const goalType = getHabitGoalType(habit);
        return {
            current: progress.current,
            target: progress.target,
            completed: progress.current >= progress.target,
            goalType,
            countProgress: progress.count.current,
            countTarget: progress.count.target,
            pomodoroProgress: progress.pomodoro.current,
            pomodoroTarget: progress.pomodoro.target
        };
    }

    private getHabitCheckInEmojisOnDate(habit: any, date: string): string[] {
        const checkIn = habit?.checkIns?.[date];
        if (!checkIn) return [];

        const emojis: string[] = [];
        if (Array.isArray(checkIn.entries) && checkIn.entries.length > 0) {
            checkIn.entries.forEach((entry: any) => {
                if (entry?.emoji) emojis.push(entry.emoji);
            });
        } else if (Array.isArray(checkIn.status) && checkIn.status.length > 0) {
            emojis.push(...checkIn.status.filter(Boolean));
        }
        return emojis;
    }

    private getHabitCheckInTimeEntriesOnDate(habit: any, date: string): Array<{ emoji?: string; time: string; note?: string; timestamp?: string }> {
        const checkIn = habit?.checkIns?.[date];
        if (!checkIn) return [];

        const entries: Array<{ emoji?: string; time: string; note?: string; timestamp?: string }> = [];
        const extractTime = (timestamp?: string): string | null => {
            if (!timestamp || typeof timestamp !== 'string') return null;
            const match = timestamp.match(/(\d{1,2}):(\d{2})/);
            if (!match) return null;
            const hour = Math.max(0, Math.min(23, parseInt(match[1], 10) || 0));
            const minute = Math.max(0, Math.min(59, parseInt(match[2], 10) || 0));
            return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
        };

        if (Array.isArray(checkIn.entries) && checkIn.entries.length > 0) {
            checkIn.entries.forEach((entry: any) => {
                const time = extractTime(entry?.timestamp || checkIn.timestamp);
                if (!time) return;
                entries.push({
                    emoji: entry?.emoji,
                    time,
                    note: entry?.note,
                    timestamp: entry?.timestamp || checkIn.timestamp
                });
            });
            return entries;
        }

        const legacyTime = extractTime(checkIn.timestamp);
        if (!legacyTime) return entries;

        entries.push({
            emoji: Array.isArray(checkIn.status) && checkIn.status.length === 1 ? checkIn.status[0] : undefined,
            time: legacyTime,
            timestamp: checkIn.timestamp
        });

        return entries;
    }

    private sortHabitsInGroupForCalendar(habits: any[]): any[] {
        return [...habits].sort((a, b) => {
            const sa = typeof a?.sort === 'number' ? a.sort : 0;
            const sb = typeof b?.sort === 'number' ? b.sort : 0;
            if (sa !== sb) return sa - sb;
            return (a?.title || '').localeCompare(b?.title || '', 'zh-CN', { sensitivity: 'base' });
        });
    }

    private async getOrderedHabitsForCalendar(habits: any[]): Promise<any[]> {
        if (!habits.length) return [];

        const groupedHabits = new Map<string, any[]>();
        habits.forEach((habit: any) => {
            const groupId = habit?.groupId || 'none';
            if (!groupedHabits.has(groupId)) {
                groupedHabits.set(groupId, []);
            }
            groupedHabits.get(groupId)!.push(habit);
        });

        const ordered: any[] = [];
        try {
            const groupManager = HabitGroupManager.getInstance();
            await groupManager.initialize();
            const sortedGroups = groupManager.getAllGroups();

            sortedGroups.forEach((group) => {
                if (!groupedHabits.has(group.id)) return;
                ordered.push(...this.sortHabitsInGroupForCalendar(groupedHabits.get(group.id)!));
                groupedHabits.delete(group.id);
            });
        } catch (e) {
            console.warn("Failed to initialize habit groups; using default group order:", e);
        }

        if (groupedHabits.has('none')) {
            ordered.push(...this.sortHabitsInGroupForCalendar(groupedHabits.get('none')!));
            groupedHabits.delete('none');
        }

        groupedHabits.forEach((list) => {
            ordered.push(...this.sortHabitsInGroupForCalendar(list));
        });

        return ordered;
    }

    private async addHabitEventsToList(events: any[], startDate: string, endDate: string, showAllDayHabits: boolean = true) {
        try {
            const habitData = await this.plugin.loadHabitData();
            const habits = await this.getOrderedHabitsForCalendar(Object.values(habitData || {}) as any[]);
            if (!habits.length) return;
            if (habits.some(habit => hasHabitPomodoroGoal(habit))) {
                await this.pomodoroRecordManager.initialize();
                await this.pomodoroRecordManager.refreshData();
                const reminderData = (await this.plugin.loadReminderData()) || {};
                this.linkedHabitPomodoroStats = buildLinkedHabitPomodoroData(
                    reminderData,
                    this.pomodoroRecordManager.getDailySummaries() || {},
                    session => this.pomodoroRecordManager.calculateSessionCount(session)
                ).statsByHabit;
            } else {
                this.linkedHabitPomodoroStats.clear();
            }
            const today = getLogicalDateString();
            const habitOrderMap = new Map<string, number>();
            habits.forEach((habit, index) => {
                if (habit?.id) {
                    habitOrderMap.set(habit.id, index);
                }
            });

            const start = new Date(startDate + 'T00:00:00');
            const scanStart = new Date(start);
            scanStart.setDate(scanStart.getDate() - 1);
            const end = new Date(endDate + 'T00:00:00');

            for (const habit of habits) {
                if (!habit || !habit.id) continue;

                for (const current = new Date(scanStart); current <= end; current.setDate(current.getDate() + 1)) {
                    const dateStr = getLocalDateString(current);
                    const isBeforeViewport = compareDateStrings(dateStr, startDate) < 0;
                    const progressInfo = this.getHabitProgressInfoOnDate(habit, dateStr);
                    const completed = progressInfo.completed;
                    const checkedEmojis = this.getHabitCheckInEmojisOnDate(habit, dateStr);
                    const isDue = this.shouldCheckHabitOnDate(habit, dateStr);

                    // 如果既不是该日期的任务，也没有任何打卡记录，则跳过
                    if (!isDue && !completed && checkedEmojis.length === 0) continue;

                    const reminderTimes = getHabitReminderTimesForDate(habit, dateStr);
                    const hasCrossDayIntoActiveWindow = reminderTimes.some((entry) => {
                        if (!isHabitReminderTimeCrossDay(entry)) return false;
                        const range = resolveHabitReminderTimeRange(dateStr, entry, 15);
                        return !!range && compareDateStrings(range.endDate, isBeforeViewport ? startDate : today) >= 0;
                    });

                    // 视口前一天仅用于补全跨日进入当前视图的习惯提醒时间事件
                    if (isBeforeViewport && !hasCrossDayIntoActiveWindow) continue;

                    // 过去日期：未完成且无打卡记录不显示；有打卡记录或跨入今日的跨日提醒则保留
                    if (
                        !this.alwaysShowHabitReminderTime &&
                        compareDateStrings(dateStr, today) < 0 &&
                        !completed &&
                        checkedEmojis.length === 0 &&
                        !hasCrossDayIntoActiveWindow
                    ) continue;

                    if (this.currentCompletionFilter === 'completed' && !completed) continue;
                    if (this.currentCompletionFilter === 'incomplete' && completed) continue;

                    // 无提醒时间的习惯在允许显示全天习惯时作为全天事件显示。
                    if (!isBeforeViewport && showAllDayHabits && !reminderTimes.length) {
                        events.push({
                            id: `habit-${habit.id}-${dateStr}`,
                            title: habit.title || i18n("unnamedTask"),
                            start: dateStr,
                            allDay: true,
                            display: 'block',
                            backgroundColor: completed ? 'rgba(46, 125, 50, 0.62)' : '#43a047',
                            borderColor: completed ? '#1b5e20' : '#2e7d32',
                            textColor: 'var(--b3-theme-on-background)',
                            className: `habit-calendar-event${completed ? ' completed' : ''}`,
                            editable: false,
                            startEditable: false,
                            durationEditable: false,
                            extendedProps: {
                                type: 'habit',
                                isHabit: true,
                                habitId: habit.id,
                                icon: habit.icon,
                                color: habit.color,
                                date: dateStr,
                                completed,
                                checkedEmojis,
                                note: habit.note || '',
                                target: progressInfo.target,
                                currentProgress: progressInfo.current,
                                goalType: progressInfo.goalType,
                                countProgress: progressInfo.countProgress,
                                countTarget: progressInfo.countTarget,
                                pomodoroProgress: progressInfo.pomodoroProgress,
                                pomodoroTarget: progressInfo.pomodoroTarget,
                                frequency: habit.frequency,
                                habitOrder: habitOrderMap.get(habit.id) ?? Number.MAX_SAFE_INTEGER
                            }
                        });
                    }

                    const checkInTimeEntries = !isBeforeViewport && this.showHabitCheckInTime
                        ? this.getHabitCheckInTimeEntriesOnDate(habit, dateStr)
                        : [];
                    checkInTimeEntries.forEach((entry, index) => {
                        const startTime = new Date(`${dateStr}T${entry.time}:00`);
                        if (Number.isNaN(startTime.getTime())) return;

                        const endTime = new Date(startTime.getTime() + 15 * 60 * 1000);
                        const endDateStr = getLocalDateString(endTime);
                        const endTimeStr = endTime.toTimeString().substring(0, 5);
                        const entryNote = entry.note || habit.note || '';

                        events.push({
                            id: `habit-${habit.id}-${dateStr}__checkin__${index}`,
                            title: habit.title || i18n("unnamedTask"),
                            start: `${dateStr}T${entry.time}:00`,
                            end: `${endDateStr}T${endTimeStr}:00`,
                            allDay: false,
                            display: 'block',
                            backgroundColor: completed ? 'rgba(46, 125, 50, 0.62)' : '#43a047',
                            borderColor: completed ? '#1b5e20' : '#2e7d32',
                            textColor: 'var(--b3-theme-on-background)',
                            className: `habit-calendar-event habit-check-in-time-event${completed ? ' completed' : ''}`,
                            editable: true,
                            startEditable: true,
                            durationEditable: false,
                            extendedProps: {
                                type: 'habitCheckInTime',
                                isHabit: true,
                                habitId: habit.id,
                                icon: habit.icon,
                                color: habit.color,
                                date: dateStr,
                                completed,
                                checkedEmojis,
                                checkInEmoji: entry.emoji,
                                checkInTimestamp: entry.timestamp,
                                checkInIndex: index,
                                note: entryNote,
                                target: progressInfo.target,
                                currentProgress: progressInfo.current,
                                goalType: progressInfo.goalType,
                                countProgress: progressInfo.countProgress,
                                countTarget: progressInfo.countTarget,
                                pomodoroProgress: progressInfo.pomodoroProgress,
                                pomodoroTarget: progressInfo.pomodoroTarget,
                                frequency: habit.frequency,
                                habitOrder: habitOrderMap.get(habit.id) ?? Number.MAX_SAFE_INTEGER,
                                time: entry.time,
                                endTime: endTimeStr
                            }
                        });
                    });

                    // 如果设置了不显示提醒时间，则跳过
                    if (!this.showReminderTime) continue;

                    if (!reminderTimes.length) continue;

                    reminderTimes.forEach((entry, index) => {
                        const range = resolveHabitReminderTimeRange(dateStr, entry, 15);
                        if (!range) return;
                        if (isBeforeViewport && compareDateStrings(range.endDate, startDate) < 0) return;
                        if (compareDateStrings(range.startDate, endDate) > 0) return;
                        if (!this.alwaysShowHabitReminderTime && compareDateStrings(range.endDate, today) < 0) return;

                        events.push({
                            id: `habit-${habit.id}-${dateStr}__reminder__${index}`,
                            title: habit.title || i18n("unnamedTask"),
                            start: `${range.startDate}T${range.startTime}:00`,
                            end: `${range.endDate}T${range.endTime}:00`,
                            allDay: false,
                            display: 'block',
                            backgroundColor: completed ? 'rgba(46, 125, 50, 0.62)' : '#43a047',
                            borderColor: completed ? '#1b5e20' : '#2e7d32',
                            textColor: 'var(--b3-theme-on-background)',
                            className: `habit-calendar-event habit-reminder-time-event${completed ? ' completed' : ''}`,
                            editable: !completed,
                            startEditable: !completed,
                            durationEditable: !completed,
                            extendedProps: {
                                type: 'habitReminderTime',
                                isHabit: true,
                                habitId: habit.id,
                                icon: habit.icon,
                                color: habit.color,
                                date: dateStr,
                                endDate: range.isCrossDay ? range.endDate : null,
                                isCrossDayReminder: range.isCrossDay,
                                completed,
                                checkedEmojis,
                                note: entry.note || habit.note || '',
                                target: progressInfo.target,
                                currentProgress: progressInfo.current,
                                goalType: progressInfo.goalType,
                                countProgress: progressInfo.countProgress,
                                countTarget: progressInfo.countTarget,
                                pomodoroProgress: progressInfo.pomodoroProgress,
                                pomodoroTarget: progressInfo.pomodoroTarget,
                                frequency: habit.frequency,
                                habitOrder: habitOrderMap.get(habit.id) ?? Number.MAX_SAFE_INTEGER,
                                reminderAt: entry.time,
                                reminderEndAt: entry.endTime,
                                reminderTimeNote: entry.note,
                                reminderTimeIndex: index,
                                time: range.startTime,
                                endTime: entry.endTime ? range.endTime : null
                            }
                        });
                    });
                }
            }
        } catch (error) {
            console.error("Failed to load habit events:", error);
        }
    }

    /**
     * 获取已完成任务时间事件列表
     */
    private async getCompletedTaskTimeEvents(startDate: string, endDate: string, reminderData: any, projectData: any): Promise<any[]> {
        const completedTaskEvents: any[] = [];
        const allReminders = Object.values(reminderData) as any[];

        for (const reminder of allReminders) {
            if (!reminder || typeof reminder !== 'object') continue;
            if (this.isAbandonedReminder(reminder)) continue;

            // 处理普通已完成任务
            if (reminder.completed && reminder.completedTime) {
                const completedDateStr = reminder.completedTime.substring(0, 10); // YYYY-MM-DD

                // 检查完成时间是否在视图范围内
                if (compareDateStrings(completedDateStr, startDate) < 0 ||
                    compareDateStrings(completedDateStr, endDate) > 0) {
                    continue;
                }

                // 根据任务类型和对应开关过滤
                const hasDate = !!(reminder.date || reminder.endDate);
                const hasTime = !!reminder.time;
                if (!hasDate && !this.showCompletedTaskTimeNoDate) continue;
                if (hasDate && !hasTime && !this.showCompletedTaskTimeAllDay) continue;
                if (hasDate && hasTime && !this.showCompletedTaskTimeTimed) continue;

                // 筛选项目和分类
                if (!this.passesProjectFilter(reminder)) continue;
                if (!this.passesCategoryFilter(reminder, projectData)) continue;

                // 解析完成时间
                const completedDate = new Date(reminder.completedTime);
                // 默认显示30分钟，向前推（从完成时间往前推30分钟作为开始时间）
                const startTimeDate = new Date(completedDate.getTime() - 30 * 60000);
                const startTime = startTimeDate.toISOString();
                const endTime = completedDate.toISOString();

                // 获取任务颜色
                let backgroundColor = '#27ae60'; // 默认绿色表示完成
                if (this.completedTaskTimeUseTaskColor) {
                    const colors = this.getEventColors(reminder);
                    backgroundColor = colors.backgroundColor;
                } else if (this.colorBy === 'priority') {
                    switch (reminder.priority) {
                        case 'high': backgroundColor = '#27ae60'; break;
                        case 'medium': backgroundColor = '#2ecc71'; break;
                        case 'low': backgroundColor = '#58d68d'; break;
                        default: backgroundColor = '#27ae60';
                    }
                } else if (this.colorBy === 'category' && reminder.categoryId) {
                    const firstCategoryId = reminder.categoryId.split(',')[0];
                    const categoryStyle = this.categoryManager.getCategoryStyle(firstCategoryId);
                    backgroundColor = categoryStyle.backgroundColor || '#27ae60';
                } else if (this.colorBy === 'project' && reminder.projectId) {
                    backgroundColor = this.projectManager.getProjectColor(reminder.projectId) || '#27ae60';
                }

                const eventObj = {
                    id: `completed-${reminder.id}`,
                    title: `✅ ${reminder.title || i18n('unnamedTask')}`,
                    start: startTime,
                    end: endTime,
                    backgroundColor: backgroundColor,
                    borderColor: 'transparent',
                    textColor: 'var(--b3-theme-on-background)',
                    className: 'completed-task-time-event',
                    editable: !reminder.isSubscribed || (isWritableSubscriptionType(reminder.subscriptionType) && reminder.caldavEditable),
                    startEditable: !reminder.isSubscribed || (isWritableSubscriptionType(reminder.subscriptionType) && reminder.caldavEditable),
                    durationEditable: false,
                    allDay: false,
                    extendedProps: {
                        type: 'completedTaskTime',
                        eventId: reminder.id,
                        eventTitle: reminder.title,
                        completedTime: reminder.completedTime,
                        priority: reminder.priority,
                        categoryId: reminder.categoryId,
                        projectId: reminder.projectId,
                        blockId: reminder.blockId,
                        note: reminder.note,
                        notes: reminder.notes,
                        noteId: reminder.noteId,
                        noteSummary: reminder.noteSummary,
                        noteAssets: reminder.noteAssets,
                        // 复制普通任务的所有属性以便右键菜单正常工作
                        completed: true,
                        endDate: reminder.endDate,
                        time: reminder.time,
                        endTime: reminder.endTime,
                        date: reminder.date,
                        sort: reminder.sort || 0,
                        isSubscribed: reminder.isSubscribed || false,
                        subscriptionId: reminder.subscriptionId,
                        subscriptionType: reminder.subscriptionType,
                        caldavEditable: reminder.caldavEditable,
                        caldavDeletable: reminder.caldavDeletable,
                        repeat: reminder.repeat,
                        parentId: reminder.parentId || null,
                        parentTitle: reminder.parentTitle || null
                    }
                };
                completedTaskEvents.push(eventObj);
            }

            // 处理重复任务的已完成实例
            if (reminder.repeat?.enabled && reminder.repeat.instances) {
                for (const instanceDate of Object.keys(reminder.repeat.instances)) {
                    if (!isRepeatInstanceCompleted(reminder, instanceDate)) continue;
                    const completedTimeStr = getRepeatInstanceCompletedTime(reminder, instanceDate);
                    if (!completedTimeStr) continue;

                    const completedDateStr = completedTimeStr.substring(0, 10); // YYYY-MM-DD

                    // 检查完成时间是否在视图范围内
                    if (compareDateStrings(completedDateStr, startDate) < 0 ||
                        compareDateStrings(completedDateStr, endDate) > 0) {
                        continue;
                    }

                    // 筛选项目和分类（使用原始任务的设置）
                    if (!this.passesProjectFilter(reminder)) continue;
                    if (!this.passesCategoryFilter(reminder, projectData)) continue;

                    // 根据任务类型和对应开关过滤
                    const hasDate = !!(reminder.date || reminder.endDate);
                    const hasTime = !!reminder.time;
                    if (!hasDate && !this.showCompletedTaskTimeNoDate) continue;
                    if (hasDate && !hasTime && !this.showCompletedTaskTimeAllDay) continue;
                    if (hasDate && hasTime && !this.showCompletedTaskTimeTimed) continue;

                    // 解析完成时间
                    const completedDate = new Date(completedTimeStr);
                    // 默认显示30分钟，向前推
                    const startTimeDate = new Date(completedDate.getTime() - 30 * 60000);
                    const startTime = startTimeDate.toISOString();
                    const endTime = completedDate.toISOString();

                    // 获取任务颜色
                    let backgroundColor = '#27ae60';
                    if (this.completedTaskTimeUseTaskColor) {
                        const colors = this.getEventColors(reminder);
                        backgroundColor = colors.backgroundColor;
                    } else if (this.colorBy === 'priority') {
                        switch (reminder.priority) {
                            case 'high': backgroundColor = '#27ae60'; break;
                            case 'medium': backgroundColor = '#2ecc71'; break;
                            case 'low': backgroundColor = '#58d68d'; break;
                            default: backgroundColor = '#27ae60';
                        }
                    } else if (this.colorBy === 'category' && reminder.categoryId) {
                        const firstCategoryId = reminder.categoryId.split(',')[0];
                        const categoryStyle = this.categoryManager.getCategoryStyle(firstCategoryId);
                        backgroundColor = categoryStyle.backgroundColor || '#27ae60';
                    } else if (this.colorBy === 'project' && reminder.projectId) {
                        backgroundColor = this.projectManager.getProjectColor(reminder.projectId) || '#27ae60';
                    }

                    const uniqueInstanceId = `${reminder.id}_${instanceDate}`;
                    const instanceNoteFields = resolveExpandedInstanceNoteFields(
                        reminder,
                        reminder.repeat?.instances?.[instanceDate],
                        instanceDate
                    );
                    const eventObj = {
                        id: `completed-${uniqueInstanceId}`,
                        title: `✅ ${reminder.title || i18n('unnamedTask')}`,
                        start: startTime,
                        end: endTime,
                        backgroundColor: backgroundColor,
                        borderColor: 'transparent',
                        textColor: 'var(--b3-theme-on-background)',
                        className: 'completed-task-time-event',
                        editable: !reminder.isSubscribed || (isWritableSubscriptionType(reminder.subscriptionType) && reminder.caldavEditable),
                        startEditable: !reminder.isSubscribed || (isWritableSubscriptionType(reminder.subscriptionType) && reminder.caldavEditable),
                        durationEditable: false,
                        allDay: false,
                        extendedProps: {
                            type: 'completedTaskTime',
                            eventId: uniqueInstanceId,
                            originalId: reminder.id,
                            eventTitle: reminder.title,
                            completedTime: completedTimeStr,
                            completedInstanceDate: instanceDate,
                            priority: reminder.priority,
                            categoryId: reminder.categoryId,
                            projectId: reminder.projectId,
                            blockId: reminder.blockId,
                            note: instanceNoteFields.note,
                            notes: instanceNoteFields.notes,
                            noteId: instanceNoteFields.noteId,
                            noteSummary: instanceNoteFields.noteSummary,
                            noteAssets: instanceNoteFields.noteAssets,
                            // 复制普通任务的所有属性以便右键菜单正常工作
                            completed: true,
                            date: instanceDate,
                            isRepeated: true,
                            sort: reminder.sort || 0,
                            isSubscribed: reminder.isSubscribed || false,
                            subscriptionId: reminder.subscriptionId,
                            subscriptionType: reminder.subscriptionType,
                            caldavEditable: reminder.caldavEditable,
                            caldavDeletable: reminder.caldavDeletable,
                            repeat: reminder.repeat,
                            parentId: reminder.parentId || null,
                            parentTitle: reminder.parentTitle || null
                        }
                    };
                    completedTaskEvents.push(eventObj);
                }
            }
        }

        return completedTaskEvents;
    }

    /**
     * 批量加载文档标题（性能优化版本）
     */
    private async batchLoadDocTitles(reminders: any[]) {
        try {
            // 收集所有需要查询的blockId和docId
            const blockIdsToQuery = new Set<string>();
            const docIdsToQuery = new Set<string>();

            for (const reminder of reminders) {
                if (reminder.docTitle) continue; // 已有标题，跳过

                const blockId = reminder.blockId || reminder.id;
                const docId = reminder.docId;

                // 收集需要查询docId的blockId
                if (!docId && blockId) {
                    blockIdsToQuery.add(blockId);
                } else if (docId && docId !== blockId) {
                    docIdsToQuery.add(docId);
                }
            }

            // 批量查询文档标题
            const docIdToTitle = new Map<string, string>();
            if (docIdsToQuery.size > 0) {
                const docIds = Array.from(docIdsToQuery);
                const batchSize = 100;
                for (let i = 0; i < docIds.length; i += batchSize) {
                    const batchIds = docIds.slice(i, i + batchSize);
                    const sqlScript = `select id, content from blocks where id in (${batchIds.map(id => `'${id}'`).join(',')})`;
                    try {
                        const results = await sql(sqlScript);
                        if (results && Array.isArray(results)) {
                            for (const row of results) {
                                if (row && row.id && row.content) {
                                    docIdToTitle.set(row.id, row.content.trim());
                                }
                            }
                        }
                    } catch (err) {
                        console.warn(`Failed to fetch document titles in batch (${i}-${i + batchSize}):`, err);
                    }
                }
            }

            // 应用结果到reminders
            for (const reminder of reminders) {
                if (reminder.docTitle) continue;

                const blockId = reminder.blockId || reminder.id;
                let docId = reminder.docId;

                // 设置文档标题
                if (docId && docId !== blockId && docIdToTitle.has(docId)) {
                    reminder.docTitle = docIdToTitle.get(docId);
                } else {
                    reminder.docTitle = '';
                }
            }
        } catch (error) {
            console.warn("Failed to load document titles in batch:", error);
            // 失败时设置空标题，避免后续重复尝试
            for (const reminder of reminders) {
                if (!reminder.docTitle) {
                    reminder.docTitle = '';
                }
            }
        }
    }

    /**
     * 批量加载自定义分组名称
     */
    private async batchLoadCustomGroupNames(reminders: any[]) {
        try {
            // 收集所有需要查询的项目ID
            const projectIds = new Set<string>();
            for (const reminder of reminders) {
                if (reminder.projectId && reminder.customGroupId) {
                    projectIds.add(reminder.projectId);
                }
            }

            // 批量加载所有项目的自定义分组
            const projectCustomGroups = new Map<string, any[]>();
            const promises = Array.from(projectIds).map(async (projectId) => {
                try {
                    const customGroups = await this.projectManager.getProjectCustomGroups(projectId);
                    projectCustomGroups.set(projectId, customGroups);
                } catch (err) {
                    console.warn(`Failed to get custom groups for project ${projectId}:`, err);
                    projectCustomGroups.set(projectId, []);
                }
            });
            await Promise.all(promises);

            // 应用结果到reminders
            for (const reminder of reminders) {
                if (reminder.projectId && reminder.customGroupId) {
                    const customGroups = projectCustomGroups.get(reminder.projectId);
                    if (customGroups) {
                        const customGroup = customGroups.find(g => g.id === reminder.customGroupId);
                        if (customGroup) {
                            reminder.customGroupName = customGroup.name;
                        }
                    }
                }
            }
        } catch (error) {
            console.warn("Failed to load custom group names in batch:", error);
        }
    }




    passesCategoryFilter(reminder: any, projectData: any = {}): boolean {
        // 如果没有选择任何分类（取消全选），不显示任何任务
        if (this.currentCategoryFilter.size === 0) {
            return false;
        }

        if (this.currentCategoryFilter.has('all')) {
            return true;
        }

        // 确定生效的分类 ID
        let effectiveCategoryId = reminder.categoryId;

        // 如果任务本身没分类，但属于某个项目，则尝试继承项目的分类
        if (!effectiveCategoryId && reminder.projectId && projectData[reminder.projectId]) {
            effectiveCategoryId = projectData[reminder.projectId].categoryId;
        }

        if (!effectiveCategoryId) {
            return this.currentCategoryFilter.has('none');
        }

        // Handle multiple categories
        const categoryIds = effectiveCategoryId.split(',');
        return categoryIds.some(id => this.currentCategoryFilter.has(id));
    }

    passesProjectFilter(reminder: any): boolean {
        // 如果没有选择任何项目（取消全选），不显示任何任务
        if (this.currentProjectFilter.size === 0) {
            return false;
        }

        if (this.currentProjectFilter.has('all')) {
            return true;
        }

        if (!reminder.projectId) {
            return this.currentProjectFilter.has('none');
        }

        return this.currentProjectFilter.has(reminder.projectId);
    }

    private isAbandonedReminder(reminder: any): boolean {
        return reminder?.kanbanStatus === 'abandoned';
    }

    passesCompletionFilter(reminder: any): boolean {
        const viewType = this.calendar?.view?.type;
        const isSingleDayView = viewType === 'timeGridDay' ||
            viewType === 'dayGridDay' ||
            viewType === 'listDay';

        let isCompleted = reminder.completed === true;
        if (!isCompleted && isSingleDayView && this.calendar) {
            const startDateStr = reminder.date || reminder.endDate;
            const endDateStr = reminder.endDate || startDateStr;
            const isCrossDay = startDateStr && endDateStr && startDateStr !== endDateStr;
            if (isCrossDay) {
                const viewDate = getLocalDateString(this.calendar.getDate());
                if (reminder.dailyCompletions && reminder.dailyCompletions[viewDate] === true) {
                    isCompleted = true;
                }
            }
        }

        if (this.currentCompletionFilter === 'all') {
            return true;
        }

        if (this.currentCompletionFilter === 'completed') {
            return isCompleted;
        }

        if (this.currentCompletionFilter === 'incomplete') {
            return !isCompleted;
        }

        return true;
    }

    /**
     * 过滤已归档分组的未完成任务
     */
    private async filterArchivedGroupTasks(reminders: any[]): Promise<any[]> {
        try {
            // 收集所有涉及的项目ID
            const projectIds = new Set<string>();
            reminders.forEach(r => {
                if (r.projectId) {
                    projectIds.add(r.projectId);
                }
            });

            // 获取所有项目的分组信息，构建已归档分组的ID集合
            const archivedGroupIds = new Set<string>();

            for (const projectId of projectIds) {
                try {
                    const groups = await this.projectManager.getProjectCustomGroups(projectId);
                    groups.forEach((g: any) => {
                        if (g.archived) {
                            archivedGroupIds.add(g.id);
                        }
                    });
                } catch (e) {
                    console.warn(`Failed to get group information for project ${projectId}`, e);
                }
            }

            // 过滤：如果任务属于已归档分组且未完成，则过滤掉
            return reminders.filter(r => {
                if (r.customGroupId && archivedGroupIds.has(r.customGroupId) && !r.completed) {
                    return false;
                }
                return true;
            });
        } catch (error) {
            console.error("Failed to filter tasks in archived groups", error);
            return reminders;
        }
    }

    private getEventColors(reminder: any): { backgroundColor: string; borderColor: string } {
        const priority = reminder.priority || 'none';
        const cacheKey = `${this.colorBy}-${reminder.projectId || ''}-${reminder.categoryId || ''}-${priority}`;
        let colors = this.colorCache.get(cacheKey);

        if (!colors) {
            let backgroundColor: string;
            let borderColor: string;

            let priorityBorderColor: string;
            switch (priority) {
                case 'high':
                    priorityBorderColor = '#ff0000';
                    break;
                case 'medium':
                    priorityBorderColor = '#e67e22';
                    break;
                case 'low':
                    priorityBorderColor = '#2980b9';
                    break;
                default:
                    priorityBorderColor = '';
                    break;
            }

            if (this.colorBy === 'project') {
                if (reminder.projectId) {
                    const color = this.projectManager.getProjectColor(reminder.projectId);
                    backgroundColor = color;
                    borderColor = priorityBorderColor || color;
                } else {
                    backgroundColor = '#8f8f8f';
                    borderColor = priorityBorderColor || '#7f8c8d';
                }
            } else if (this.colorBy === 'category') {
                if (reminder.categoryId) {
                    const firstCategoryId = reminder.categoryId.split(',')[0];
                    const categoryStyle = this.categoryManager.getCategoryStyle(firstCategoryId);
                    backgroundColor = categoryStyle.backgroundColor;
                    borderColor = priorityBorderColor || categoryStyle.borderColor;
                } else {
                    backgroundColor = '#8f8f8f';
                    borderColor = priorityBorderColor || '#7f8c8d';
                }
            } else {
                switch (priority) {
                    case 'high':
                        backgroundColor = '#ff0000';
                        borderColor = '#ff0000';
                        break;
                    case 'medium':
                        backgroundColor = '#f39c12';
                        borderColor = '#e67e22';
                        break;
                    case 'low':
                        backgroundColor = '#3498db';
                        borderColor = '#2980b9';
                        break;
                    default:
                        backgroundColor = '#8f8f8f';
                        borderColor = '#7f8c8d';
                        break;
                }
            }

            colors = { backgroundColor, borderColor };
            this.colorCache.set(cacheKey, colors);
        }

        return colors;
    }

    private parseReminderTimeToDateTime(reminderTimeStr: string, fallbackDate?: string): { date: string; time: string } | null {
        if (!reminderTimeStr) return null;

        const value = String(reminderTimeStr).trim();
        let datePart: string | undefined;
        let timePart: string | undefined;

        if (value.includes('T')) {
            const [date, time = ''] = value.split('T');
            datePart = date;
            timePart = time;
        } else if (value.includes(' ')) {
            const [first, ...rest] = value.split(' ');
            if (/^\d{4}-\d{2}-\d{2}$/.test(first)) {
                datePart = first;
                timePart = rest.join(' ');
            } else {
                timePart = value;
            }
        } else if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
            datePart = value;
        } else {
            timePart = value;
        }

        const normalizedTime = timePart?.match(/^\d{1,2}:\d{2}/)?.[0];
        const effectiveDate = datePart || fallbackDate;

        if (!effectiveDate || !normalizedTime) {
            return null;
        }

        return {
            date: effectiveDate,
            time: normalizedTime.padStart(5, '0')
        };
    }

    private addReminderTimeEventsToList(
        events: any[],
        reminder: any,
        sourceEventId: string,
        isRepeated: boolean,
        series?: any
    ) {
        if (!this.showReminderTime) return;
        const allowAbandonedDisplay = !!(reminder && reminder._allowAbandonedDisplay);
        if (this.isAbandonedReminder(reminder) && !allowAbandonedDisplay) return;

        const instanceDate = series ? parseReminderInstanceId(sourceEventId)?.instanceDate : undefined;
        const instanceState = instanceDate ? getRepeatInstanceState(series, instanceDate) : undefined;
        const parent = series || reminder;
        const times = getInstanceField(instanceState, 'reminderTimes', parent.reminderTimes);
        const reminderTimeSource = JSON.stringify([times, parent.customReminderTime]);
        const reminderEntries: Array<{ entry: TaskReminderTime; index: number; legacy?: boolean }> = [];
        if (Array.isArray(times)) {
            times.forEach((item, index) => {
                let entry = typeof item === 'string' ? { time: item } : item;
                if (typeof entry?.time !== 'string' || !entry.time.trim()) return;
                if (series && !instanceState?.preservedFromSeriesEdit && !entry.everyDay) {
                    [entry] = resolveRepeatReminderTimes([entry], reminder.date, reminder.endDate, series.date, series.endDate) || [];
                    if (!entry) return;
                }
                reminderEntries.push({ entry, index });
            });
        }
        if (!reminderEntries.length && !Array.isArray(instanceState?.reminderTimes) &&
            typeof parent.customReminderTime === 'string' && parent.customReminderTime.trim()) {
            reminderEntries.push({ entry: { time: parent.customReminderTime.trim() }, index: 0, legacy: true });
        }
        if (!reminderEntries.length) return;

        const fallbackDate = reminder.date || reminder.endDate;
        const hasEveryDay = reminderEntries.some(({ entry }) => entry.everyDay);
        const hasExplicitDateInEntries = reminderEntries.some(({ entry }) => entry.time.includes('T'));
        if (!fallbackDate && !hasEveryDay && !hasExplicitDateInEntries) return;

        const isCrossDay = !!(reminder.date && reminder.endDate && reminder.endDate > reminder.date);
        const colors = this.getEventColors(reminder);
        const priority = reminder.priority || 'none';
        const baseTitle = reminder.title || i18n("unnamedNote");

        reminderEntries.forEach(({ entry, index, legacy }) => {
            // everyDay 项：为日期范围内（或至任务完成、至视图结束）每一天生成事件
            if (entry.everyDay) {
                const timeOnly = entry.time.trim().replace(/^\d{4}-\d{2}-\d{2}[T ]/, '');
                const timeMatch = timeOnly.match(/^\d{1,2}:\d{2}/);
                if (!timeMatch) return;
                const normalizedTime = timeMatch[0].padStart(5, '0');

                const currentView = this.calendar?.view;
                const activeStart = currentView ? getLocalDateString(currentView.activeStart) : undefined;
                const activeEnd = currentView ? getLocalDateString(currentView.activeEnd) : undefined;
                const todayStr = getLocalDateString(new Date());

                const hasExplicitTaskDate = !!(reminder.date || reminder.endDate);
                const isOpenEndedStartTask = isOpenEndedStartDateTask(reminder, this.plugin?.settings);
                let startStr = reminder.date || reminder.endDate || activeStart || todayStr;
                let endStr = reminder.endDate || reminder.date;

                // Dateless tasks OR open-ended start-date tasks (start date set, no end date, treatStartDateOnlyAsOverdue is false):
                // everyDay reminder time continues until completed or activeEnd
                if (!hasExplicitTaskDate || (!isRepeated && isOpenEndedStartTask)) {
                    if (reminder.completed) {
                        endStr = reminder.completedTime ? reminder.completedTime.substring(0, 10) : (startStr || todayStr);
                        if (startStr > endStr) {
                            endStr = startStr;
                        }
                    } else {
                        endStr = activeEnd || todayStr;
                        if (startStr > endStr) {
                            endStr = startStr;
                        }
                    }
                } else if (!isCrossDay) {
                    // Single-day tasks (start date set and treated as deadline/overdue when past, or start and end date on same day): only display on that single day
                    endStr = startStr;
                }

                const startParts = startStr.split('-').map(Number);
                const endParts = endStr.split('-').map(Number);
                const startDateObj = new Date(startParts[0], startParts[1] - 1, startParts[2]);
                const endDateObj = new Date(endParts[0], endParts[1] - 1, endParts[2]);

                let dayIndex = 0;
                for (let d = new Date(startDateObj); d <= endDateObj; d.setDate(d.getDate() + 1), dayIndex++) {
                    const dateStr = getLocalDateString(new Date(d));
                    const isSkipped = shouldSkipReminderOnDate(
                        reminder,
                        dateStr,
                        this.reminderSkipSettings || this.plugin?.settings,
                        this.holidays as HolidayData
                    ) || (Array.isArray(reminder.todayIgnored) && reminder.todayIgnored.includes(dateStr));
                    if (isSkipped) continue;

                    // 如果是跨天事件且在该日期已完成，依然显示提醒时间，只不过提醒时间变暗
                    const isCompletedOnDate = !!(reminder.completed || (isCrossDay && reminder.dailyCompletions && reminder.dailyCompletions[dateStr] === true));

                    const override = entry.overrides?.[dateStr];
                    if (override && override.deleted) continue;

                    let activeTime = normalizedTime;
                    let activeEndTime = entry.endTime;
                    if (override && override.time) {
                        const timeOnlyOverride = override.time.includes('T') ? override.time.split('T')[1]?.split(':').slice(0, 2).join(':') || override.time : override.time;
                        const timeMatchOverride = timeOnlyOverride.match(/^\d{1,2}:\d{2}/);
                        if (timeMatchOverride) {
                            activeTime = timeMatchOverride[0].padStart(5, '0');
                        }
                        activeEndTime = override.endTime;
                    }

                    const eventStart = new Date(`${dateStr}T${activeTime}:00`);
                    if (Number.isNaN(eventStart.getTime())) continue;

                    let eventEnd = new Date(eventStart.getTime() + 15 * 60 * 1000);
                    const parsedEnd = activeEndTime
                        ? this.parseReminderTimeToDateTime(activeEndTime, dateStr)
                        : null;
                    if (parsedEnd) {
                        const explicitEndDate = new Date(`${parsedEnd.date}T${parsedEnd.time}:00`);
                        if (!Number.isNaN(explicitEndDate.getTime()) && explicitEndDate > eventStart) {
                            eventEnd = explicitEndDate;
                        }
                    }
                    const isExpired = !isCompletedOnDate && eventEnd.getTime() < Date.now();
                    const endDateStr2 = getLocalDateString(eventEnd);
                    const endTimeStr2 = eventEnd.toTimeString().substring(0, 5);

                    events.push({
                        id: `${sourceEventId}__reminder__${index}_d${dayIndex}`,
                        title: `⏰ ${baseTitle}`,
                        start: `${dateStr}T${activeTime}:00`,
                        end: `${endDateStr2}T${endTimeStr2}:00`,
                        backgroundColor: colorWithOpacity(colors.backgroundColor, 0.22),
                        borderColor: colors.borderColor,
                        textColor: 'var(--b3-theme-on-background)',
                        className: `reminder-time-event reminder-priority-${priority}${isRepeated ? ' reminder-repeated' : ''}${isCompletedOnDate || isExpired ? ' completed' : ''}`,
                        editable: !reminder.isSubscribed || (isWritableSubscriptionType(reminder.subscriptionType) && reminder.caldavEditable),
                        startEditable: !reminder.isSubscribed || (isWritableSubscriptionType(reminder.subscriptionType) && reminder.caldavEditable),
                        durationEditable: !reminder.isSubscribed || (isWritableSubscriptionType(reminder.subscriptionType) && reminder.caldavEditable),
                        allDay: false,
                        display: 'block',
                        extendedProps: {
                            type: 'reminderTime',
                            eventTitle: baseTitle,
                            sourceEventId: sourceEventId,
                            reminderTimeSource,
                            legacyReminderTime: legacy,
                            reminderAt: activeTime,
                            reminderEndAt: activeEndTime,
                            isExpiredReminderTime: isExpired,
                            reminderTimeNote: entry.note,
                            completed: isCompletedOnDate || false,
                            note: (typeof entry.note === 'string' && entry.note.trim()) ? entry.note : (reminder.note || getTaskNotePreviewText(reminder) || ''),
                            taskNote: reminder.note || getTaskNotePreviewText(reminder) || '',
                            notes: reminder.notes,
                            noteId: reminder.noteId,
                            noteSummary: reminder.noteSummary,
                            noteAssets: reminder.noteAssets,
                            date: reminder.date,
                            endDate: reminder.endDate || null,
                            time: reminder.time || null,
                            endTime: reminder.endTime || null,
                            priority: priority,
                            categoryId: reminder.categoryId,
                            projectId: reminder.projectId,
                            customGroupId: reminder.customGroupId,
                            customGroupName: reminder.customGroupName,
                            sort: typeof reminder.sort === 'number' ? reminder.sort : 0,
                            blockId: reminder.blockId || null,
                            docId: reminder.docId,
                            docTitle: reminder.docTitle,
                            parentId: reminder.parentId || null,
                            parentTitle: reminder.parentTitle || null,
                            isRepeated: isRepeated,
                            originalId: parent.id,
                            repeat: reminder.repeat,
                            isSubscribed: reminder.isSubscribed || false,
                            subscriptionId: reminder.subscriptionId,
                            subscriptionType: reminder.subscriptionType,
                            caldavEditable: reminder.caldavEditable,
                            caldavDeletable: reminder.caldavDeletable,
                            showNoteInCalendar: reminder.showNoteInCalendar
                        }
                    });
                }
                return;
            }

            const parsed = this.parseReminderTimeToDateTime(entry.time, fallbackDate);
            if (!parsed) return;

            // 如果是跨天事件且在该日期已完成，依然显示提醒时间，只不过提醒时间变暗
            const isCompletedOnDate = !!(reminder.completed || (isCrossDay && reminder.dailyCompletions && reminder.dailyCompletions[parsed.date] === true));

            const isSkipped = shouldSkipReminderOnDate(
                reminder,
                parsed.date,
                this.reminderSkipSettings || this.plugin?.settings,
                this.holidays as HolidayData
            ) || (Array.isArray(reminder.todayIgnored) && reminder.todayIgnored.includes(parsed.date));
            if (isSkipped) return;

            const startDate = new Date(`${parsed.date}T${parsed.time}:00`);
            if (Number.isNaN(startDate.getTime())) return;

            let endDate = new Date(startDate.getTime() + 15 * 60 * 1000);
            const parsedEnd = entry.endTime
                ? this.parseReminderTimeToDateTime(entry.endTime, parsed.date)
                : null;
            if (parsedEnd) {
                const explicitEndDate = new Date(`${parsedEnd.date}T${parsedEnd.time}:00`);
                if (!Number.isNaN(explicitEndDate.getTime()) && explicitEndDate > startDate) {
                    endDate = explicitEndDate;
                }
            }
            const isExpiredReminderTime = !isCompletedOnDate && endDate.getTime() < Date.now();
            const endDateStr = getLocalDateString(endDate);
            const endTimeStr = endDate.toTimeString().substring(0, 5);

            events.push({
                id: `${sourceEventId}__reminder__${index}`,
                title: `⏰ ${baseTitle}`,
                start: `${parsed.date}T${parsed.time}:00`,
                end: `${endDateStr}T${endTimeStr}:00`,
                backgroundColor: colorWithOpacity(colors.backgroundColor, 0.22),
                borderColor: colors.borderColor,
                textColor: 'var(--b3-theme-on-background)',
                className: `reminder-time-event reminder-priority-${priority}${isRepeated ? ' reminder-repeated' : ''}${isCompletedOnDate || isExpiredReminderTime ? ' completed' : ''}`,
                editable: !reminder.isSubscribed || (isWritableSubscriptionType(reminder.subscriptionType) && reminder.caldavEditable),
                startEditable: !reminder.isSubscribed || (isWritableSubscriptionType(reminder.subscriptionType) && reminder.caldavEditable),
                durationEditable: !reminder.isSubscribed || (isWritableSubscriptionType(reminder.subscriptionType) && reminder.caldavEditable),
                allDay: false,
                display: 'block',
                extendedProps: {
                    type: 'reminderTime',
                    eventTitle: baseTitle,
                    sourceEventId: sourceEventId,
                    reminderTimeSource,
                    legacyReminderTime: legacy,
                    reminderAt: entry.time,
                    reminderEndAt: entry.endTime,
                    isExpiredReminderTime,
                    reminderTimeNote: entry.note,
                    completed: isCompletedOnDate || false,
                    note: (typeof entry.note === 'string' && entry.note.trim()) ? entry.note : (reminder.note || getTaskNotePreviewText(reminder) || ''),
                    taskNote: reminder.note || getTaskNotePreviewText(reminder) || '',
                    notes: reminder.notes,
                    noteId: reminder.noteId,
                    noteSummary: reminder.noteSummary,
                    noteAssets: reminder.noteAssets,
                    date: reminder.date,
                    endDate: reminder.endDate || null,
                    time: reminder.time || null,
                    endTime: reminder.endTime || null,
                    priority: priority,
                    categoryId: reminder.categoryId,
                    projectId: reminder.projectId,
                    customGroupId: reminder.customGroupId,
                    customGroupName: reminder.customGroupName,
                    sort: typeof reminder.sort === 'number' ? reminder.sort : 0,
                    blockId: reminder.blockId || null,
                    docId: reminder.docId,
                    docTitle: reminder.docTitle,
                    parentId: reminder.parentId || null,
                    parentTitle: reminder.parentTitle || null,
                    isRepeated: isRepeated,
                    originalId: parent.id,
                    repeat: reminder.repeat,
                    isSubscribed: reminder.isSubscribed || false,
                    subscriptionId: reminder.subscriptionId,
                    subscriptionType: reminder.subscriptionType,
                    caldavEditable: reminder.caldavEditable,
                    caldavDeletable: reminder.caldavDeletable,
                    showNoteInCalendar: reminder.showNoteInCalendar
                }
            });
        });
    }

    private getActiveBlocks(
        startDateStr: string,
        endDateStr: string,
        reminder: any,
        viewStartDateStr?: string,
        viewEndDateStr?: string
    ): Array<{ start: string; end: string }> {
        let startLimit = startDateStr;
        if (viewStartDateStr && viewStartDateStr > startLimit) {
            startLimit = viewStartDateStr;
        }
        let endLimit = endDateStr;
        if (viewEndDateStr && viewEndDateStr < endLimit) {
            endLimit = viewEndDateStr;
        }

        if (startLimit > endLimit) {
            return [];
        }

        const blocks: Array<{ start: string; end: string }> = [];
        let currentBlockStart: string | null = null;
        let currentBlockEnd: string | null = null;

        let currentDate = new Date(startLimit + 'T00:00:00');
        const finalDate = new Date(endLimit + 'T00:00:00');

        while (currentDate <= finalDate) {
            const currentDateStr = `${currentDate.getFullYear()}-${String(currentDate.getMonth() + 1).padStart(2, '0')}-${String(currentDate.getDate()).padStart(2, '0')}`;
            const isSkipped = shouldSkipReminderOnDate(
                reminder,
                currentDateStr,
                this.reminderSkipSettings || this.plugin?.settings,
                this.holidays as HolidayData
            ) || (Array.isArray(reminder.todayIgnored) && reminder.todayIgnored.includes(currentDateStr));

            if (!isSkipped) {
                if (currentBlockStart === null) {
                    currentBlockStart = currentDateStr;
                }
                currentBlockEnd = currentDateStr;
            } else {
                if (currentBlockStart !== null && currentBlockEnd !== null) {
                    blocks.push({ start: currentBlockStart, end: currentBlockEnd });
                    currentBlockStart = null;
                    currentBlockEnd = null;
                }
            }

            currentDate.setDate(currentDate.getDate() + 1);
        }

        if (currentBlockStart !== null && currentBlockEnd !== null) {
            blocks.push({ start: currentBlockStart, end: currentBlockEnd });
        }

        return blocks;
    }

    private addEventToList(events: any[], reminder: any, eventId: string, isRepeated: boolean, originalId?: string) {
        const allowAbandonedDisplay = !!(reminder && reminder._allowAbandonedDisplay);
        if (this.isAbandonedReminder(reminder) && !allowAbandonedDisplay) return;
        const priority = reminder.priority || 'none';
        const colors = this.getEventColors(reminder);

        // 检查完成状态（简化逻辑）
        let isCompleted = reminder.completed || false;

        const viewType = this.calendar?.view?.type;
        const isSingleDayView = viewType === 'timeGridDay' ||
            viewType === 'dayGridDay' ||
            viewType === 'listDay';

        const startDateStr = reminder.date || reminder.endDate;
        const endDateStr = reminder.endDate || startDateStr;
        const isCrossDay = startDateStr && endDateStr && startDateStr !== endDateStr;

        if (!isCompleted && isCrossDay && isSingleDayView && this.calendar) {
            const viewDate = getLocalDateString(this.calendar.getDate());
            if (reminder.dailyCompletions && reminder.dailyCompletions[viewDate] === true) {
                isCompleted = true;
            }
        }

        // 构建 className（优化：减少数组分配，直接字符串拼接）
        let classNames = `reminder-priority-${priority}`;
        if (isRepeated) classNames += ' reminder-repeated';
        if (isCompleted) classNames += ' completed';
        // 仅根据是否存在 blockId 决定绑定样式，允许已绑定块的快速提醒显示绑定样式
        classNames += (!reminder.blockId) ? ' no-block-binding' : ' has-block-binding';

        if (reminder.isSplitBlock) {
            classNames += ' reminder-split-block';
            if (reminder.splitIndex === 0) {
                classNames += ' reminder-split-first';
            } else if (reminder.splitIndex === reminder.splitTotal - 1) {
                classNames += ' reminder-split-last';
            } else {
                classNames += ' reminder-split-middle';
            }
        }

        // 构建事件对象（优化：直接使用colors.backgroundColor和colors.borderColor）
        let baseTitle = reminder.title || i18n("unnamedNote");
        if (reminder.isSplitBlock) {
            const splitIndex = reminder.splitIndex ?? 0;
            const splitTotal = reminder.splitTotal ?? 1;
            if (splitIndex > 0) {
                baseTitle = '← ' + baseTitle;
            }
            if (splitIndex < splitTotal - 1) {
                baseTitle = baseTitle + ' →';
            }
        }

        const eventObj: any = {
            id: eventId,
            title: baseTitle,
            backgroundColor: colors.backgroundColor,
            borderColor: colors.borderColor,
            textColor: 'var(--b3-theme-on-background)',
            className: classNames,
            editable: !reminder.isSubscribed || (isWritableSubscriptionType(reminder.subscriptionType) && reminder.caldavEditable), // ICS订阅只读，CalDAV可写
            startEditable: !reminder.isSubscribed || (isWritableSubscriptionType(reminder.subscriptionType) && reminder.caldavEditable), // ICS订阅只读，CalDAV可写
            durationEditable: (!reminder.isSubscribed || (isWritableSubscriptionType(reminder.subscriptionType) && reminder.caldavEditable)) &&
                (!reminder.isSplitBlock || reminder.splitIndex === 0 || reminder.splitIndex === reminder.splitTotal - 1), // 第一和最后一个分割块允许缩放，中间的不行
            extendedProps: {
                completed: isCompleted,
                note: reminder.note || '',
                notes: reminder.notes,
                noteId: reminder.noteId,
                noteSummary: reminder.noteSummary,
                noteAssets: reminder.noteAssets,
                date: reminder.date,
                endDate: reminder.endDate || null,
                time: reminder.time || null,
                endTime: reminder.endTime || null,
                priority: priority,
                categoryId: reminder.categoryId,
                projectId: reminder.projectId,
                customGroupId: reminder.customGroupId,
                customGroupName: reminder.customGroupName,
                sort: typeof reminder.sort === 'number' ? reminder.sort : 0,
                blockId: reminder.blockId || null,
                docId: reminder.docId,
                docTitle: reminder.docTitle,
                parentId: reminder.parentId || null,
                parentTitle: reminder.parentTitle || null,
                isRepeated: isRepeated,
                originalId: originalId || reminder.id,
                repeat: reminder.repeat,
                isSubscribed: reminder.isSubscribed || false,
                subscriptionId: reminder.subscriptionId,
                subscriptionType: reminder.subscriptionType,
                caldavEditable: reminder.caldavEditable,
                caldavDeletable: reminder.caldavDeletable,
                showNoteInCalendar: reminder.showNoteInCalendar,
                isSplitBlock: reminder.isSplitBlock || false,
                splitIndex: reminder.splitIndex ?? null,
                splitTotal: reminder.splitTotal ?? null,
                originalDate: reminder.originalDate || null,
                originalEndDate: reminder.originalEndDate || null
            }
        };

        // 处理日期逻辑：优先使用 date 作为开始日期，如果没有 date 则使用 endDate
        const startDate = reminder.date || reminder.endDate;
        const endDate = reminder.endDate;

        // 处理跨天事件
        if (endDate && startDate !== endDate) {
            // 既有开始日期又有结束日期，且不相同，是跨天事件
            if (reminder.time && reminder.endTime) {
                eventObj.start = `${startDate}T${reminder.time}:00`;
                eventObj.end = `${endDate}T${reminder.endTime}:00`;
                eventObj.allDay = false;
            } else {
                eventObj.start = startDate;
                const endDateObj = new Date(endDate);
                endDateObj.setDate(endDateObj.getDate() + 1);
                eventObj.end = getLocalDateString(endDateObj);
                eventObj.allDay = true;

                if (reminder.time) {
                    const startMonthDay = startDate.length >= 10 ? startDate.substring(5) : startDate;
                    const endMonthDay = endDate.length >= 10 ? endDate.substring(5) : endDate;
                    eventObj.title = `${baseTitle} (${startMonthDay} ${reminder.time} - ${endMonthDay})`;
                }
            }
        } else if (endDate && !reminder.date) {
            // 只有结束日期，没有开始日期：在结束日期当天显示为单日事件
            if (reminder.endTime) {
                // 有结束时间，设置为定时事件（结束时间前30分钟开始）
                const endTimeDate = new Date(`${endDate}T${reminder.endTime}:00`);
                const startTimeDate = new Date(endTimeDate);
                startTimeDate.setMinutes(startTimeDate.getMinutes() - 30);

                // 如果开始时间到了前一天，则从当天00:00开始
                if (startTimeDate.getDate() !== endTimeDate.getDate()) {
                    startTimeDate.setDate(endTimeDate.getDate());
                    startTimeDate.setHours(0, 0, 0, 0);
                }

                const startTimeStr = startTimeDate.toTimeString().substring(0, 5);
                eventObj.start = `${endDate}T${startTimeStr}:00`;
                eventObj.end = `${endDate}T${reminder.endTime}:00`;
                eventObj.allDay = false;
            } else {
                // 没有结束时间，作为全天事件显示在结束日期
                eventObj.start = endDate;
                eventObj.allDay = true;
                eventObj.display = 'block';
            }
        } else {
            // 只有开始日期（或开始和结束日期相同）
            if (reminder.time) {
                eventObj.start = `${startDate}T${reminder.time}:00`;
                if (reminder.endTime) {
                    eventObj.end = `${startDate}T${reminder.endTime}:00`;
                } else {
                    // 对于只有开始时间的提醒，设置30分钟的默认持续时间，但确保不跨天
                    const startTime = new Date(`${startDate}T${reminder.time}:00`);
                    const endTime = new Date(startTime);
                    endTime.setMinutes(endTime.getMinutes() + 30);

                    // 检查是否跨天，如果跨天则设置为当天23:59
                    if (endTime.getDate() !== startTime.getDate()) {
                        endTime.setDate(startTime.getDate());
                        endTime.setHours(23, 59, 0, 0);
                    }

                    const endTimeStr = endTime.toTimeString().substring(0, 5);
                    eventObj.end = `${startDate}T${endTimeStr}:00`;
                }
                eventObj.allDay = false;
            } else {
                eventObj.start = startDate;
                eventObj.allDay = true;
                eventObj.display = 'block';
            }
        }

        if (!eventObj.allDay) {
            eventObj.display = 'block';
        }

        events.push(eventObj);
    }

    private async showEventTooltip(event: MouseEvent, calendarEvent: any, anchor?: HTMLElement) {
        const mobile = this.isMobileCalendarClient();
        const content = document.createElement('div');
        try {
            // 清除可能存在的隐藏超时
            if (this.hideTooltipTimeout) {
                this.lifecycle.clearTimeout(this.hideTooltipTimeout);
                this.hideTooltipTimeout = null;
            }

            // 创建提示框
            if (!this.tooltip) {
                this.tooltip = document.createElement('div');
                this.tooltip.className = 'reminder-event-tooltip';
                this.tooltip.style.cssText = `
                    position: fixed;
                    background: var(--b3-theme-surface);
                    border: 1px solid var(--b3-theme-border);
                    border-radius: 6px;
                    padding: 12px;
                    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
                    z-index: 9999;
                    min-width: 100px;
                    max-width: 300px;
                    font-size: 13px;
                    line-height: 1.4;
                    opacity: 0;
                    transition: opacity 0.2s ease-in-out;
                    word-wrap: break-word;
                    pointer-events: none; /* 关键修改：让鼠标事件穿透提示框 */
                `;

                document.body.appendChild(this.tooltip);
            }

            const latestCalendarEvent = this.resolveLatestCalendarEvent(calendarEvent);
            content.textContent = i18n("loading");
            this.tooltip.replaceChildren(content);
            this.tooltip.style.display = 'block';
            if (mobile) {
                this.setupMobileTooltip(this.tooltip, event, latestCalendarEvent, anchor);
            } else {
                this.updateTooltipPosition(event);
            }

            // 异步获取详细信息（使用当前日历中的最新事件对象，避免拖拽后读到旧引用）
            const tooltipContent = await this.buildTooltipContent(latestCalendarEvent);

            // 切换任务后，旧请求不能覆盖新卡片。
            if (this.tooltip?.contains(content) && this.tooltip.style.display !== 'none') {
                content.innerHTML = tooltipContent;
                this.tooltip.style.opacity = '1';

                // 处理私有图片路径渲染
                const imgTags = this.tooltip.querySelectorAll('img');
                imgTags.forEach(img => {
                    const src = img.getAttribute('src');
                    if (src && src.startsWith('/data/storage/petal/siyuan-plugin-task-note-management/assets/')) {
                        import('../../api').then(({ getFileBlob }) => {
                            getFileBlob(src).then(blob => {
                                if (blob) {
                                    img.src = URL.createObjectURL(blob);
                                }
                            });
                        });
                    }
                });
            }

        } catch (error) {
            console.error("Failed to show event tooltip:", error);
            if (this.tooltip?.contains(content)) this.forceHideTooltip();
        }
    }

    private setupMobileTooltip(tooltip: HTMLElement, event: MouseEvent, calendarEvent: any, anchor?: HTMLElement) {
        tooltip.classList.add('tn-mobile-event-tooltip');
        tooltip.style.pointerEvents = 'auto';
        tooltip.style.opacity = '1';
        tooltip.scrollTop = 0;
        // 优先避开任务和调整手柄。超长任务占满视口时，再以触点为锚点。
        const rect = anchor?.getBoundingClientRect();
        const height = window.innerHeight;
        const useBounds = rect && Math.max(rect.top, height - rect.bottom) >= 150;
        const top = useBounds ? rect.top : event.clientY;
        const bottom = useBounds ? rect.bottom : event.clientY;
        const above = top > height - bottom;
        tooltip.style.top = above ? 'auto' : `${bottom + 16}px`;
        tooltip.style.bottom = above ? `${height - top + 16}px` : 'auto';
        tooltip.style.setProperty('--tn-tooltip-space', `${(above ? top : height - bottom) - 60}px`);
        const close = document.createElement('button');
        close.type = 'button';
        close.className = 'tn-mobile-event-tooltip-close';
        close.setAttribute('aria-label', i18n("close"));
        close.textContent = '×';
        const actions = document.createElement('footer');
        actions.className = 'tn-mobile-event-tooltip-actions';
        const addAction = (icon: string, label: string) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.innerHTML = `<svg aria-hidden="true"><use xlink:href="#${icon}"></use></svg>`;
            button.append(label);
            actions.appendChild(button);
            return button;
        };
        const props = calendarEvent.extendedProps;
        const editLabel = props?.type === 'pomodoro' ? i18n("editPomodoro")
            : props?.isHabit ? i18n("edit") : i18n("editTask");
        const edit = addAction('iconEdit', editLabel);
        const more = addAction('iconMore', i18n("more"));
        tooltip.append(close, actions);
        const dismiss = (e: MouseEvent) => {
            e.preventDefault();
            e.stopPropagation();
            this.forceHideTooltip();
            this.lastEventClickId = null;
            this.lastEventClickTime = 0;
        };
        close.onclick = dismiss;
        actions.onclick = (e) => e.stopPropagation();
        tooltip.onclick = edit.onclick = (e) => {
            dismiss(e);
            void this.openEventEditDialog(this.resolveLatestCalendarEvent(calendarEvent));
        };
        more.onclick = (e) => {
            // 触摸点击直接使用触点，只有键盘激活时才需要测量按钮位置。
            const rect = e.detail === 0 ? more.getBoundingClientRect() : null;
            dismiss(e);
            const point = rect ? { clientX: rect.left, clientY: rect.bottom } : e;
            void this.showEventContextMenu(point, this.resolveLatestCalendarEvent(calendarEvent));
        };
    }

    private resolveLatestCalendarEvent(calendarEvent: any): any {
        try {
            const eventId = String(calendarEvent?.id || '');
            if (!eventId || !this.calendar) return calendarEvent;
            // FullCalendar 的 getEventById 会遍历事件。定义和实例均未替换时可直接复用。
            const { _def, _instance } = calendarEvent;
            const store = this.calendar.getCurrentData?.().eventStore;
            if (_def && _instance && store?.defs[_def.defId] === _def &&
                store.instances[_instance.instanceId] === _instance) {
                return calendarEvent;
            }
            return this.calendar.getEventById(eventId) || calendarEvent;
        } catch (error) {
            return calendarEvent;
        }
    }

    private hideEventTooltip() {
        if (this.tooltip) {
            this.tooltip.style.opacity = '0';
            setTimeout(() => {
                if (this.tooltip) {
                    this.tooltip.style.display = 'none';
                }
            }, 200);
        }
    }

    private forceHideTooltip() {
        // 强制隐藏提示框，清除所有相关定时器
        if (this.tooltipShowTimeout) {
            this.lifecycle.clearTimeout(this.tooltipShowTimeout);
            this.tooltipShowTimeout = null;
        }
        if (this.hideTooltipTimeout) {
            this.lifecycle.clearTimeout(this.hideTooltipTimeout);
            this.hideTooltipTimeout = null;
        }
        if (this.tooltip) {
            this.tooltip.style.display = 'none';
            this.tooltip.style.opacity = '0';
        }
    }

    private updateTooltipPosition(event: MouseEvent) {
        if (!this.tooltip) return;

        const tooltipRect = this.tooltip.getBoundingClientRect();
        const viewportWidth = window.innerWidth;
        const viewportHeight = window.innerHeight;

        // 计算基础位置（鼠标右下方）
        let left = event.clientX + 10;
        let top = event.clientY + 10;

        // 检查右边界
        if (left + tooltipRect.width > viewportWidth) {
            left = event.clientX - tooltipRect.width - 10;
        }

        // 检查下边界
        if (top + tooltipRect.height > viewportHeight) {
            top = event.clientY - tooltipRect.height - 10;
        }

        // 确保不超出左边界和上边界
        left = Math.max(10, left);
        top = Math.max(10, top);

        this.tooltip.style.left = `${left}px`;
        this.tooltip.style.top = `${top}px`;
    }

    /** 显示设置使用页面浮层，并在按钮上下较宽裕的一侧展开。 */
    private positionDisplaySettingsDropdown(dropdown: HTMLElement, anchor: HTMLElement) {
        const margin = 8;
        const gap = 4;
        const viewportWidth = window.innerWidth;
        const viewportHeight = window.innerHeight;
        const anchorRect = anchor.getBoundingClientRect();
        const width = Math.max(0, Math.min(340, viewportWidth - margin * 2));
        const belowTop = Math.max(margin, Math.min(anchorRect.bottom + gap, viewportHeight - margin));
        const aboveBottom = Math.max(margin, Math.min(viewportHeight - anchorRect.top + gap, viewportHeight - margin));
        const belowSpace = Math.max(0, viewportHeight - belowTop - margin);
        const aboveSpace = Math.max(0, viewportHeight - aboveBottom - margin);
        const openBelow = belowSpace >= Math.min(240, viewportHeight / 2) || belowSpace >= aboveSpace;

        dropdown.style.width = `${width}px`;
        dropdown.style.left = `${Math.max(margin, Math.min(anchorRect.left, viewportWidth - width - margin))}px`;
        dropdown.style.right = 'auto';
        dropdown.style.top = openBelow ? `${belowTop}px` : 'auto';
        dropdown.style.bottom = openBelow ? 'auto' : `${aboveBottom}px`;
        dropdown.style.setProperty('max-height', `${Math.min(viewportHeight * 0.75, openBelow ? belowSpace : aboveSpace)}px`, 'important');
    }

    /**
     * 将下拉菜单定位在锚点元素附近，并自动适配视口边界（主要用于移动端/小屏场景）。
     * 采用 position: fixed，避免被父容器 overflow:hidden 裁剪。
     */
    private positionDropdown(dropdown: HTMLElement, anchor: HTMLElement, preferWidth?: number) {
        const viewportWidth = window.innerWidth;
        const viewportHeight = window.innerHeight;
        const margin = 8;
        const anchorRect = anchor.getBoundingClientRect();

        // 确保元素可见以获取真实尺寸
        dropdown.style.display = 'block';

        const dropdownRect = dropdown.getBoundingClientRect();
        const naturalWidth = preferWidth || dropdownRect.width || 260;
        const naturalHeight = dropdownRect.height || 300;

        // 宽度适配：不超过视口可用宽度
        const width = Math.min(naturalWidth, viewportWidth - 2 * margin);

        // 水平方向：默认与锚点左对齐，超出右边界时改为右对齐
        let left = anchorRect.left;
        if (left + width > viewportWidth - margin) {
            left = anchorRect.right - width;
        }
        left = Math.max(margin, left);

        // 垂直方向：默认在锚点下方，超出下边界时向上展开
        let top = anchorRect.bottom + 4;
        if (top + naturalHeight > viewportHeight - margin) {
            top = anchorRect.top - naturalHeight - 4;
        }
        top = Math.max(margin, top);

        dropdown.style.left = `${left}px`;
        dropdown.style.top = `${top}px`;
        dropdown.style.width = `${width}px`;
        // 使用 !important 覆盖 SCSS 中 .filter-dropdown-menu 的默认 max-height
        dropdown.style.setProperty('max-height', `${Math.min(70 * viewportHeight / 100, viewportHeight - top - margin)}px`, 'important');
    }

    private parseReminderInstanceInfo(taskId?: string | null): { originalId: string; instanceDate: string | null } {
        if (!taskId) {
            return { originalId: '', instanceDate: null };
        }

        const match = taskId.match(/^(.*)_(\d{4}-\d{2}-\d{2})$/);
        if (!match) {
            return { originalId: taskId, instanceDate: null };
        }

        return {
            originalId: match[1],
            instanceDate: match[2]
        };
    }

    private async getTooltipSubtasks(calendarEvent: any): Promise<Array<{ id: string; title: string; completed: boolean; sort: number; depth: number }>> {
        const reminder = calendarEvent.extendedProps || {};
        const reminderData = await getAllReminders(this.plugin);
        const allReminders = Object.values(reminderData) as any[];
        const childrenMap = new Map<string, any[]>();

        allReminders.forEach((item: any) => {
            if (!item?.parentId) return;
            if (!childrenMap.has(item.parentId)) {
                childrenMap.set(item.parentId, []);
            }
            childrenMap.get(item.parentId)!.push(item);
        });

        const sortChildren = (items: any[]) => items.sort((a: any, b: any) => {
            const sortDiff = (a?.sort || 0) - (b?.sort || 0);
            if (sortDiff !== 0) return sortDiff;
            return String(a?.title || '').localeCompare(String(b?.title || ''), 'zh-CN');
        });

        const sourceTaskId =
            reminder.type === 'completedTaskTime'
                ? (reminder.eventId || calendarEvent.id)
                : reminder.type === 'reminderTime'
                    ? (reminder.sourceEventId || calendarEvent.id)
                    : calendarEvent.id;

        const { originalId: parsedOriginalId, instanceDate: parsedInstanceDate } = this.parseReminderInstanceInfo(sourceTaskId);
        const originalParentId = reminder.isRepeated ? (reminder.originalId || parsedOriginalId) : parsedOriginalId;
        const instanceDate = reminder.isRepeated
            ? (reminder.completedInstanceDate || reminder.date || parsedInstanceDate)
            : parsedInstanceDate;

        const subtasks: Array<{ id: string; title: string; completed: boolean; sort: number; depth: number }> = [];
        const visited = new Set<string>();

        const collectNormalChildren = (parentId: string, depth: number) => {
            const children = sortChildren([...(childrenMap.get(parentId) || [])]);
            children.forEach((child: any) => {
                if (visited.has(child.id)) return;
                visited.add(child.id);

                subtasks.push({
                    id: child.id,
                    title: child.title || i18n("unnamedTask") || "未命名任务",
                    completed: !!child.completed,
                    sort: typeof child.sort === 'number' ? child.sort : 0,
                    depth
                });

                collectNormalChildren(child.id, depth + 1);
            });
        };

        const collectRepeatedChildren = (currentParentId: string, currentOriginalParentId: string, depth: number) => {
            const candidates: Array<{
                id: string;
                title: string;
                completed: boolean;
                sort: number;
                depth: number;
                nextParentId: string;
                nextOriginalParentId: string | null;
            }> = [];

            const ghostChildren = sortChildren([...(childrenMap.get(currentOriginalParentId) || [])]);
            ghostChildren.forEach((child: any) => {
                const excludeDates = child.repeat?.excludeDates || [];
                if (excludeDates.includes(instanceDate)) return;

                const instanceState = getRepeatInstanceState(child, instanceDate);
                candidates.push({
                    id: `${child.id}_${instanceDate}`,
                    title: getInstanceField(instanceState, 'title', child.title || i18n("unnamedTask") || "未命名任务"),
                    completed: isRepeatInstanceCompleted(child, instanceDate),
                    sort: getInstanceField(instanceState, 'sort', child.sort || 0),
                    depth,
                    nextParentId: `${child.id}_${instanceDate}`,
                    nextOriginalParentId: child.id
                });
            });

            const realChildren = sortChildren([...(childrenMap.get(currentParentId) || [])]);
            realChildren.forEach((child: any) => {
                candidates.push({
                    id: child.id,
                    title: child.title || i18n("unnamedTask") || "未命名任务",
                    completed: !!child.completed,
                    sort: typeof child.sort === 'number' ? child.sort : 0,
                    depth,
                    nextParentId: child.id,
                    nextOriginalParentId: null
                });
            });

            candidates.sort((a, b) => {
                if (a.sort !== b.sort) return a.sort - b.sort;
                return a.title.localeCompare(b.title, 'zh-CN');
            });

            candidates.forEach((item) => {
                if (visited.has(item.id)) return;
                visited.add(item.id);
                subtasks.push(item);

                if (item.nextOriginalParentId) {
                    collectRepeatedChildren(item.nextParentId, item.nextOriginalParentId, depth + 1);
                } else {
                    collectNormalChildren(item.nextParentId, depth + 1);
                }
            });
        };

        if (reminder.isRepeated && originalParentId && instanceDate) {
            collectRepeatedChildren(sourceTaskId, originalParentId, 0);
        } else {
            collectNormalChildren(sourceTaskId, 0);
        }

        return subtasks;
    }

    private async buildTooltipContent(calendarEvent: any): Promise<string> {
        const reminder = calendarEvent.extendedProps;
        const realtimeDateTime = this.formatRealtimeEventDateTime(calendarEvent);

        // Special tooltip for Pomodoro events
        if (reminder.type === 'pomodoro') {
            const htmlParts: string[] = [];
            const title = reminder.eventTitle || i18n("unnamedTask");

            // Title
            htmlParts.push(
                `<div style="font-weight: 600; color: var(--b3-theme-on-surface); margin-bottom: 8px; font-size: 14px; text-align: left; width: 100%;">`,
                `${renderTaskMetadataIcon('tomato')} ${this.escapeHtml(title)}`,
                `</div>`
            );

            // Time & Duration
            if (calendarEvent.start && calendarEvent.end) {
                const startTime = calendarEvent.start.toLocaleTimeString(getLocaleTag(), { hour: '2-digit', minute: '2-digit' });
                const endTime = calendarEvent.end.toLocaleTimeString(getLocaleTag(), { hour: '2-digit', minute: '2-digit' });
                htmlParts.push(
                    `<div style="color: var(--b3-theme-on-surface); margin-bottom: 6px; display: flex; align-items: center; gap: 4px;">`,
                    `<span style="opacity: 0.7;">${renderTaskMetadataIcon('clock')}</span>`,
                    `<span>${startTime} - ${endTime} (${reminder.duration}m)</span>`,
                    `</div>`
                );
            }

            const note = String(reminder.note || '').trim();
            if (note) {
                htmlParts.push(
                    `<div style="color: var(--b3-theme-on-surface-light); margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--b3-theme-border); font-size: 12px;">`,
                    `<div style="margin-bottom: 4px; opacity: 0.7;">${i18n("pomodoroNote") || "番茄备注"}:</div>`,
                    `<div>${this.lute ? this.lute.Md2HTML(note) : this.escapeHtml(note)}</div>`,
                    `</div>`
                );
            }

            return htmlParts.join('');
        }

        // Special tooltip for completed task time events
        if (reminder.type === 'completedTaskTime') {
            const htmlParts: string[] = [];
            const title = reminder.eventTitle || i18n("unnamedTask");

            // Title
            htmlParts.push(
                `<div style="font-weight: 600; color: var(--b3-theme-success); margin-bottom: 8px; font-size: 14px; text-align: left; width: 100%;">`,
                `${renderTaskMetadataIcon('check')} ${this.escapeHtml(title)}`,
                `</div>`
            );

            // Parent task info (if subtask)
            if (reminder.parentId && reminder.parentTitle) {
                htmlParts.push(
                    `<div style="color: var(--b3-theme-on-surface); margin-bottom: 6px; display: flex; align-items: center; gap: 4px;">`,
                    `<span style="opacity: 0.7;">${renderTaskMetadataIcon('parent')}</span>`,
                    `<span style="font-size: 13px;">${i18n("parentTask") || '父任务'}: ${this.escapeHtml(reminder.parentTitle)}</span>`,
                    `</div>`
                );
            }

            // Completed time info - only show completion time, not duration
            if (reminder.completedTime) {
                const completedDate = new Date(reminder.completedTime);
                const formattedTime = completedDate.toLocaleTimeString(getLocaleTag(), { hour: '2-digit', minute: '2-digit', hour12: false });
                const formattedDate = completedDate.toLocaleDateString(getLocaleTag(), { month: 'short', day: 'numeric' });
                htmlParts.push(
                    `<div style="color: var(--b3-theme-on-surface); margin-bottom: 6px; display: flex; align-items: center; gap: 4px;">`,
                    `<span style="opacity: 0.7;">${renderTaskMetadataIcon('check')}</span>`,
                    `<span>${i18n("completedAt") || "完成于"} ${formattedDate} ${formattedTime}</span>`,
                    `</div>`
                );
            }

            const subtasks = await this.getTooltipSubtasks(calendarEvent);
            if (subtasks.length > 0) {
                const completedCount = subtasks.filter(item => item.completed).length;
                const visibleSubtasks = subtasks.slice(0, 12);
                htmlParts.push(
                    `<div style="color: var(--b3-theme-on-surface-light); margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--b3-theme-border); font-size: 12px;">`,
                    `<div style="margin-bottom: 6px; opacity: 0.7;">${this.escapeHtml(`${i18n("subtasks") || "子任务"} (${completedCount}/${subtasks.length})`)}</div>`,
                    `<div style="display: flex; flex-direction: column; gap: 4px; max-height: 180px; overflow-y: auto;">`
                );

                visibleSubtasks.forEach(item => {
                    htmlParts.push(
                        `<div style="display: flex; align-items: flex-start; gap: 6px; color: var(--b3-theme-on-surface); padding-left: ${item.depth * 16}px;">`,
                        `<span>${item.completed ? renderTaskMetadataIcon('check') : renderTaskMetadataIcon('unchecked')}</span>`,
                        `<span style="${item.completed ? 'opacity: 0.7; text-decoration: line-through;' : ''}">${this.escapeHtml(item.title)}</span>`,
                        `</div>`
                    );
                });

                if (subtasks.length > visibleSubtasks.length) {
                    htmlParts.push(
                        `<div style="opacity: 0.7;">${this.escapeHtml(i18n("moreItems", { count: String(subtasks.length - visibleSubtasks.length) }))}</div>`
                    );
                }

                htmlParts.push(`</div>`, `</div>`);
            }



            return htmlParts.join('');
        }

        if (reminder.type === 'habit' || reminder.isHabit) {
            const htmlParts: string[] = [];
            const title = calendarEvent.title || i18n("habitPanelTitle");
            htmlParts.push(
                `<div style="font-weight: 600; color: var(--b3-theme-on-surface); margin-bottom: 8px; font-size: 14px; text-align: left; width: 100%;">`,
                `${reminder.icon || '🌱'} ${this.escapeHtml(title)}`,
                `</div>`
            );
            if (realtimeDateTime) {
                htmlParts.push(
                    `<div style="color: var(--b3-theme-on-surface); margin-bottom: 6px; display: flex; align-items: center; gap: 4px;">`,
                    `<span style="opacity: 0.7;">${renderTaskMetadataIcon('alarm')}</span>`,
                    `<span>${this.escapeHtml(realtimeDateTime)}</span>`,
                    `</div>`
                );
            } else {
                const dateText = reminder.date
                    ? (reminder.endDate && reminder.endDate !== reminder.date ? `${reminder.date} ~ ${reminder.endDate}` : reminder.date)
                    : '';
                if (dateText) {
                    htmlParts.push(
                        `<div style="color: var(--b3-theme-on-surface); margin-bottom: 6px; display: flex; align-items: center; gap: 4px;">`,
                        `<span style="opacity: 0.7;">${renderTaskMetadataIcon('calendar')}</span>`,
                        `<span>${this.escapeHtml(dateText)}</span>`,
                        `</div>`
                    );
                }
                if (reminder.time) {
                    const timeText = formatHabitReminderTimeDisplay(
                        { time: reminder.time, endTime: reminder.endTime || undefined },
                        i18n("habitReminderNextDayPrefix") || "次日"
                    );
                    htmlParts.push(
                        `<div style="color: var(--b3-theme-on-surface); margin-bottom: 6px; display: flex; align-items: center; gap: 4px;">`,
                        `<span style="opacity: 0.7;">${renderTaskMetadataIcon('alarm')}</span>`,
                        `<span>${this.escapeHtml(timeText)}</span>`,
                        `</div>`
                    );
                }
            }
            htmlParts.push(
                `<div style="color: ${reminder.completed ? 'var(--b3-theme-success)' : 'var(--b3-theme-on-surface-light)'}; margin-bottom: 6px; display: flex; align-items: center; gap: 4px;">`,
                `<span style="opacity: 0.8;">${reminder.completed ? renderTaskMetadataIcon('check') : renderTaskMetadataIcon('hourglass')}</span>`,
                `<span>${(() => {
                    const statusText = reminder.completed ? (i18n("completed") || "已完成") : (i18n("uncompleted") || "未完成");
                    if (reminder.goalType === 'either') {
                        return this.escapeHtml(`${statusText}（${i18n("habitEitherProgress", {
                            count: String(reminder.countProgress || 0),
                            countTarget: String(reminder.countTarget || 1),
                            duration: `${reminder.pomodoroProgress || 0}m`,
                            durationTarget: `${reminder.pomodoroTarget || 0}m`
                        })}）`);
                    } else if (reminder.goalType === 'pomodoro') {
                        const current = reminder.currentProgress || 0;
                        const target = reminder.target || 0;
                        return this.escapeHtml(`${statusText}（${current}m/${target}m）`);
                    } else {
                        const target = Math.max(1, Number(reminder.target) || 1);
                        const current = reminder.currentProgress !== undefined
                            ? reminder.currentProgress
                            : (Array.isArray(reminder.checkedEmojis) ? reminder.checkedEmojis.length : 0);
                        return this.escapeHtml(`${statusText}（${current}/${target}）`);
                    }
                })()}</span>`,
                `</div>`
            );
            if (Array.isArray(reminder.checkedEmojis) && reminder.checkedEmojis.length > 0) {
                const emojiText = reminder.checkedEmojis.join(' ');
                htmlParts.push(
                    `<div style="color: var(--b3-theme-on-surface); margin-bottom: 6px; display: flex; align-items: center; gap: 4px;">`,
                    `<span>${this.escapeHtml((i18n("habitCheckinLabel") || "打卡") + "：" + emojiText)}</span>`,
                    `</div>`
                );
            }
            return htmlParts.join('');
        }

        // 优化：使用数组收集HTML片段，最后一次性join，减少字符串拼接开销
        const htmlParts: string[] = [];

        try {
            // 1. 显示标签：项目名、自定义分组名或文档名
            let labelText = '';
            let labelIcon = '';

            if (reminder.projectId) {
                // 如果有项目，显示项目名
                const project = this.projectManager.getProjectById(reminder.projectId);
                if (project) {
                    labelIcon = renderTaskMetadataIcon('project');
                    labelText = project.name;

                    // 如果有自定义分组，显示"项目-自定义分组"
                    if (reminder.customGroupId) {
                        try {
                            const customGroups = await this.projectManager.getProjectCustomGroups(reminder.projectId);
                            const customGroup = customGroups.find(g => g.id === reminder.customGroupId);
                            if (customGroup) {
                                labelText = `${project.name} - ${customGroup.name}`;
                            }
                        } catch (error) {
                            console.warn("Failed to get custom groups:", error);
                        }
                    }
                }
            } else if (reminder.docTitle && reminder.docId && reminder.blockId && reminder.docId !== reminder.blockId) {
                // 如果没有项目，且绑定块是块而不是文档，显示文档名
                labelIcon = renderTaskMetadataIcon('document');
                labelText = reminder.docTitle;
            }

            if (labelText) {
                htmlParts.push(
                    `<div style="color: var(--b3-theme-on-background); font-size: 12px; margin-bottom: 6px; display: flex; align-items: center; gap: 4px; text-align: left;">`,
                    `<span>${labelIcon}</span>`,
                    `<span class="ariaLabel" aria-label="${i18n("belongsToDocument")}">${this.escapeHtml(labelText)}</span>`,
                    `</div>`
                );
            }

            // 2. 事项名称
            let eventTitle = calendarEvent.title || i18n("unnamedNote");
            if (reminder.categoryId) {
                const categoryIds = reminder.categoryId.split(',');
                for (const id of categoryIds) {
                    const category = this.categoryManager.getCategoryById(id);
                    if (category?.icon) {
                        const iconPrefix = `${category.icon} `;
                        if (eventTitle.startsWith(iconPrefix)) {
                            eventTitle = eventTitle.substring(iconPrefix.length);
                            break;
                        }
                    }
                }
            }
            htmlParts.push(
                `<div style="font-weight: 600; color: var(--b3-theme-on-surface); margin-bottom: 8px; font-size: 14px; text-align: left; width: 100%;">`,
                this.escapeHtml(eventTitle),
                `</div>`
            );

            // 3. 日期时间信息
            const dateTimeInfo = this.formatEventDateTime(reminder, calendarEvent);
            if (dateTimeInfo) {
                htmlParts.push(
                    `<div style="color: var(--b3-theme-on-surface); margin-bottom: 6px; display: flex; align-items: center; gap: 4px;">`,
                    `<span style="opacity: 0.7;">${renderTaskMetadataIcon('clock')}</span>`,
                    `<span>${dateTimeInfo}</span>`,
                    `</div>`
                );
            }

            // 3.1 父任务信息
            if (reminder.parentId && reminder.parentTitle) {
                htmlParts.push(
                    `<div style="color: var(--b3-theme-on-surface); margin-bottom: 6px; display: flex; align-items: center; gap: 4px;">`,
                    `<span style="opacity: 0.7;">${renderTaskMetadataIcon('parent')}</span>`,
                    `<span style="font-size: 13px;">${i18n("parentTask") || '父任务'}: ${this.escapeHtml(reminder.parentTitle)}</span>`,
                    `</div>`
                );
            }

            // 4. 优先级信息
            if (reminder.priority && reminder.priority !== 'none') {
                const priorityInfo = this.formatPriorityInfo(reminder.priority);
                if (priorityInfo) {
                    htmlParts.push(
                        `<div style="color: var(--b3-theme-on-surface); margin-bottom: 6px; display: flex; align-items: center; gap: 4px;">`,
                        priorityInfo,
                        `</div>`
                    );
                }
            }

            // 5. 分类信息
            // 5. 分类信息
            if (reminder.categoryId) {
                const categoryIds = reminder.categoryId.split(',');
                htmlParts.push(
                    `<div style="color: var(--b3-theme-on-surface); margin-bottom: 6px; display: flex; align-items: center; gap: 4px; flex-wrap: wrap;">`
                );

                categoryIds.forEach(id => {
                    const category = this.categoryManager.getCategoryById(id);
                    if (category) {
                        htmlParts.push(
                            `<span style="display: inline-flex; align-items: center; gap: 4px; padding: 2px 6px; background-color: ${category.color}; border-radius: 4px; color: white; font-size: 11px;">`
                        );
                        htmlParts.push(renderTaskMetadataIcon('tag'));
                        htmlParts.push(
                            `<span>${this.escapeHtml(category.name)}</span>`,
                            `</span>`
                        );
                    }
                });

                htmlParts.push(`</div>`);
            }

            // 6. 重复信息
            if (reminder.isRepeated) {
                htmlParts.push(
                    `<div style="color: var(--b3-theme-on-surface-light); margin-bottom: 6px; display: flex; align-items: center; gap: 4px; font-size: 12px;">`,
                    `<span>${renderTaskMetadataIcon('repeat')}</span>`,
                    `<span>${i18n("repeatInstance")}</span>`,
                    `</div>`
                );
            } else if (reminder.repeat?.enabled) {
                const repeatDescription = this.getRepeatDescription(reminder.repeat);
                if (repeatDescription) {
                    htmlParts.push(
                        `<div style="color: var(--b3-theme-on-surface-light); margin-bottom: 6px; display: flex; align-items: center; gap: 4px; font-size: 12px;">`,
                        `<span>${renderTaskMetadataIcon('repeat')}</span>`,
                        `<span>${repeatDescription}</span>`,
                        `</div>`
                    );
                }
            }

            // 7. 备注信息（悬浮提示时按需加载正文）
            let tooltipNote = typeof reminder.note === 'string' && reminder.note.trim() ? reminder.note : '';
            if (!tooltipNote && reminder.notes === true) {
                tooltipNote = await loadTaskNote(this.plugin, { ...reminder, id: reminder.eventId || calendarEvent.id });
            }
            if (tooltipNote.trim()) {
                htmlParts.push(
                    `<div style="color: var(--b3-theme-on-surface-light); margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--b3-theme-border); font-size: 12px;">`,
                    `<div style="margin-bottom: 4px; opacity: 0.7;">${i18n("note")}:</div>`,
                    `<div>${this.lute ? this.lute.Md2HTML(tooltipNote) : this.escapeHtml(tooltipNote)}</div>`,
                    `</div>`
                );
            }

            // 8. 完成状态和完成时间
            if (reminder.completed) {
                // 获取完成时间 - 修复逻辑
                let completedTime = null;

                try {
                    const reminderData = await getAllReminders(this.plugin);

                    if (reminder.isRepeated) {
                        // 重复事件实例的完成时间
                        const originalReminder = reminderData[reminder.originalId];
                        if (originalReminder) {
                            completedTime = getRepeatInstanceCompletedTime(originalReminder, reminder.date);
                        }
                    } else {
                        // 普通事件的完成时间
                        const currentReminder = reminderData[calendarEvent.id];
                        if (currentReminder) {
                            completedTime = currentReminder.completedTime;
                        }
                    }
                } catch (error) {
                    console.error("Failed to get completion time:", error);
                }

                htmlParts.push(
                    `<div style="color: var(--b3-theme-success); margin-top: 6px; display: flex; align-items: center; gap: 4px; font-size: 12px;">`,
                    `<span>${renderTaskMetadataIcon('check')}</span>`,
                    `<span>${i18n("completed")}</span>`
                );

                if (completedTime) {
                    const formattedCompletedTime = this.formatCompletedTimeForTooltip(completedTime);
                    htmlParts.push(`<span style="margin-left: 8px; opacity: 0.7;">${formattedCompletedTime}</span>`);
                }

                htmlParts.push(`</div>`);
            }

            const subtasks = await this.getTooltipSubtasks(calendarEvent);
            if (subtasks.length > 0) {
                const completedCount = subtasks.filter(item => item.completed).length;
                const visibleSubtasks = subtasks.slice(0, 12);
                htmlParts.push(
                    `<div style="color: var(--b3-theme-on-surface-light); margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--b3-theme-border); font-size: 12px;">`,
                    `<div style="margin-bottom: 6px; opacity: 0.7;">${this.escapeHtml(`${i18n("subtasks") || "子任务"} (${completedCount}/${subtasks.length})`)}</div>`,
                    `<div style="display: flex; flex-direction: column; gap: 4px; max-height: 180px; overflow-y: auto;">`
                );

                visibleSubtasks.forEach(item => {
                    htmlParts.push(
                        `<div style="display: flex; align-items: flex-start; gap: 6px; color: var(--b3-theme-on-surface); padding-left: ${item.depth * 16}px;">`,
                        `<span>${item.completed ? renderTaskMetadataIcon('check') : renderTaskMetadataIcon('unchecked')}</span>`,
                        `<span style="${item.completed ? 'opacity: 0.7; text-decoration: line-through;' : ''}">${this.escapeHtml(item.title)}</span>`,
                        `</div>`
                    );
                });

                if (subtasks.length > visibleSubtasks.length) {
                    htmlParts.push(
                        `<div style="opacity: 0.7;">${this.escapeHtml(i18n("moreItems", { count: String(subtasks.length - visibleSubtasks.length) }))}</div>`
                    );
                }

                htmlParts.push(`</div>`, `</div>`);
            }

            // 使用join一次性拼接所有HTML片段，比多次字符串拼接更高效
            return htmlParts.join('');

        } catch (error) {
            console.error("Failed to build tooltip content:", error);
            return `<div style="color: var(--b3-theme-error);">${i18n("loadFailed")}</div>`;
        }
    }

    /**
     * 格式化完成时间用于提示框显示
     */
    private formatCompletedTimeForTooltip(completedTime: string): string {
        try {
            const today = getLogicalDateString();
            const yesterdayStr = getRelativeDateString(-1);

            // 解析完成时间
            const completedDate = new Date(completedTime);
            const completedDateStr = getLocalDateString(completedDate);

            const timeStr = completedDate.toLocaleTimeString(getLocaleTag(), {
                hour: '2-digit',
                minute: '2-digit'
            });

            if (completedDateStr === today) {
                return `${i18n("completedToday")} ${timeStr}`;
            } else if (completedDateStr === yesterdayStr) {
                return `${i18n("completedYesterday")} ${timeStr}`;
            } else {
                const dateStr = completedDate.toLocaleDateString(getLocaleTag(), {
                    month: 'short',
                    day: 'numeric'
                });
                return `${dateStr} ${timeStr}`;
            }
        } catch (error) {
            console.error("Failed to format completion time:", error);
            return completedTime;
        }
    }
    /**
     * 格式化事件日期时间信息
     */
    private formatRealtimeEventDateTime(calendarEvent: any): string {
        if (!calendarEvent?.start || calendarEvent?.allDay) {
            return '';
        }

        const start = calendarEvent.start instanceof Date ? calendarEvent.start : new Date(calendarEvent.start);
        if (Number.isNaN(start.getTime())) {
            return '';
        }

        let end: Date | null = null;
        if (calendarEvent.end) {
            const parsedEnd = calendarEvent.end instanceof Date ? calendarEvent.end : new Date(calendarEvent.end);
            if (!Number.isNaN(parsedEnd.getTime())) {
                end = parsedEnd;
            }
        }

        const today = getLogicalDateString();
        const tomorrowStr = getRelativeDateString(1);
        const formatDate = (date: Date): string => {
            const dateText = getLocalDateString(date);
            if (dateText === today) return i18n("today");
            if (dateText === tomorrowStr) return i18n("tomorrow");
            return date.toLocaleDateString(getLocaleTag(), {
                year: 'numeric',
                month: 'short',
                day: 'numeric',
                weekday: 'short'
            });
        };
        const formatTime = (date: Date): string => {
            return date.toLocaleTimeString(getLocaleTag(), {
                hour: '2-digit',
                minute: '2-digit',
                hour12: false
            });
        };

        // 日期和跨天判断使用逻辑天，时分保留实际钟点。
        const startDay = getDayStartAdjustedDate(start);
        const startDateStr = formatDate(startDay);
        const startTimeStr = formatTime(start);
        if (!end) {
            return `${startDateStr} ${startTimeStr}`;
        }

        const endDay = getDayStartAdjustedDate(end);
        const endDateStr = formatDate(endDay);
        const endTimeStr = formatTime(end);
        if (getLocalDateString(startDay) === getLocalDateString(endDay)) {
            return `${startDateStr} ${startTimeStr} - ${endTimeStr}`;
        }

        return `${startDateStr} ${startTimeStr} → ${endDateStr} ${endTimeStr}`;
    }

    private formatEventDateTime(reminder: any, calendarEvent?: any): string {
        try {
            // 拖拽/拉伸后 extendedProps 可能尚未刷新，优先展示当前日历事件上的实时时间段。
            const realtimeDateTime = this.formatRealtimeEventDateTime(calendarEvent);
            if (realtimeDateTime) {
                return realtimeDateTime;
            }

            const today = getLogicalDateString();
            const tomorrowStr = getRelativeDateString(1);

            // 只有具体时间才需要换算逻辑天，全天日期保持原值。
            const taskDay = (date: string, time?: string) =>
                date && time ? getLogicalDateString(new Date(`${date}T${time}`)) : date;
            const endDay = reminder.endDate || (reminder.endTime ? reminder.date : undefined);
            const endDate = taskDay(endDay, reminder.endTime);
            const startDate = taskDay(reminder.date, reminder.time) || endDate;

            // 如果没有开始日期和结束日期，返回空字符串
            if (!startDate && !endDate) {
                return '';
            }

            let dateStr = '';
            if (startDate === today) {
                dateStr = i18n("today");
            } else if (startDate === tomorrowStr) {
                dateStr = i18n("tomorrow");
            } else {
                const reminderDate = new Date(startDate + 'T00:00:00');

                dateStr = reminderDate.toLocaleDateString(getLocaleTag(), {
                    year: 'numeric',
                    month: 'short',
                    day: 'numeric',
                    weekday: 'short'
                });
            }

            // 处理跨天事件（既有开始日期又有结束日期，且不相同）
            if (endDate && endDate !== startDate && reminder.date) {
                let endDateStr = '';
                if (endDate === today) {
                    endDateStr = i18n("today");
                } else if (endDate === tomorrowStr) {
                    endDateStr = i18n("tomorrow");
                } else {
                    const endReminderDate = new Date(endDate + 'T00:00:00');
                    endDateStr = endReminderDate.toLocaleDateString(getLocaleTag(), {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                        weekday: 'short'
                    });
                }

                if (reminder.time || reminder.endTime) {
                    const timeStr = reminder.time ? ` ${reminder.time}` : '';
                    const endTimeStr = reminder.endTime ? ` ${reminder.endTime}` : '';
                    return `${dateStr}${timeStr} → ${endDateStr}${endTimeStr}`;
                } else {
                    return `${dateStr} → ${endDateStr}`;
                }
            }

            // 只有结束日期（没有开始日期）的情况，显示为 "截止: 日期"
            if (endDate && !reminder.date) {
                if (reminder.endTime) {
                    return `${i18n("deadline")}: ${dateStr} ${reminder.endTime}`;
                } else {
                    return `${i18n("deadline")}: ${dateStr}`;
                }
            }

            // 单日事件
            if (reminder.time) {
                if (reminder.endTime && reminder.endTime !== reminder.time) {
                    return `${dateStr} ${reminder.time} - ${reminder.endTime}`;
                } else {
                    return `${dateStr} ${reminder.time}`;
                }
            }

            return dateStr;

        } catch (error) {
            console.error("Failed to format date/time:", error);
            return reminder.date || reminder.endDate || '';
        }
    }

    /**
     * 格式化优先级信息
     */
    private formatPriorityInfo(priority: string): string {
        const priorityMap = {
            'high': { label: i18n("high"), color: '#e74c3c' },
            'medium': { label: i18n("medium"), color: '#f39c12' },
            'low': { label: i18n("low"), color: '#3498db' }
        };

        const priorityInfo = priorityMap[priority];
        if (!priorityInfo) return '';

        return `<span style="color: ${priorityInfo.color};">${renderTaskMetadataIcon('flag')}</span>
                <span style="color: ${priorityInfo.color};">${priorityInfo.label}</span>`;
    }

    /**
     * 获取重复描述
     */
    private getRepeatDescription(repeat: any): string {
        if (!repeat || !repeat.enabled) return '';

        try {
            switch (repeat.type) {
                case 'after-completion':
                    return getRepeatDescription(repeat);
                case 'daily':
                    return repeat.interval === 1 ? i18n("dailyRepeat") : i18n("everyNDaysRepeat", { n: repeat.interval });
                case 'weekly':
                    return repeat.interval === 1 ? i18n("weeklyRepeat") : i18n("everyNWeeksRepeat", { n: repeat.interval });
                case 'monthly':
                    return repeat.interval === 1 ? i18n("monthlyRepeat") : i18n("everyNMonthsRepeat", { n: repeat.interval });
                case 'yearly':
                    return repeat.interval === 1 ? i18n("yearlyRepeat") : i18n("everyNYearsRepeat", { n: repeat.interval });
                case 'lunar-monthly':
                    return i18n("lunarMonthlyRepeat");
                case 'lunar-yearly':
                    return i18n("lunarYearlyRepeat");
                case 'custom':
                    return i18n("customRepeat");
                case 'ebbinghaus':
                    return i18n("ebbinghausRepeat");
                default:
                    return i18n("repeatEvent");
            }
        } catch (error) {
            console.error("Failed to get repeat description:", error);
            return i18n("repeatEvent");
        }
    }

    /**
     * HTML转义函数
     */
    private escapeHtml(text: string): string {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }


    // 添加销毁方法
    destroy() {
        if (this.disposed) return;
        this.disposed = true;
        this.lifecycle.dispose();
        this.refreshVersion++;
        this.refreshPending = false;
        this.eventReconciler.clear();
        // 清理提示框显示延迟超时
        if (this.tooltipShowTimeout) {
            this.lifecycle.clearTimeout(this.tooltipShowTimeout);
            this.tooltipShowTimeout = null;
        }

        // 清理提示框超时
        if (this.hideTooltipTimeout) {
            this.lifecycle.clearTimeout(this.hideTooltipTimeout);
            this.hideTooltipTimeout = null;
        }

        // 清理双击检测超时
        if (this.clickTimeout) {
            this.lifecycle.clearTimeout(this.clickTimeout);
            this.clickTimeout = null;
        }

        // 清理刷新防抖超时
        if (this.refreshTimeout) {
            this.lifecycle.clearTimeout(this.refreshTimeout);
            this.refreshTimeout = null;
        }

        // 清理提示框
        if (this.tooltip) {
            this.tooltip.remove();
            this.tooltip = null;
        }



        // 清理缓存
        this.colorCache.clear();

        // 调用清理函数
        this.resizeCleanup?.();
        if ((this.container as any)._calendarCleanup === this.resizeCleanup) {
            delete (this.container as any)._calendarCleanup;
        }
        this.resizeCleanup = undefined;

        // 移除事件监听器
        if (this.externalReminderUpdatedHandler) {
            window.removeEventListener('reminderUpdated', this.externalReminderUpdatedHandler);
            this.externalReminderUpdatedHandler = null;
        }
        if (this.externalCalendarConfigUpdatedHandler) {
            window.removeEventListener(CALENDAR_CONFIG_UPDATED_EVENT, this.externalCalendarConfigUpdatedHandler);
            this.externalCalendarConfigUpdatedHandler = null;
        }
        if (this.allDayDragListener) window.removeEventListener('mousemove', this.allDayDragListener);
        this.allDayDragListener = null;
        this.allDayDragState = null;
        this.isDraggingCollapseEnd = false;
        this.isResizingAllDay = false;
        this.dragHandleEl?.remove();
        this.dragHandleEl = null;

        // 销毁日历实例
        if (this.calendar) {
            this.calendar.destroy();
        }

        // 清理容器
        if (this.container) {
            this.container.innerHTML = '';
        }
    }

    /**
     * 分割重复事件系列 - 修改原始事件并创建新系列
     */
    private async splitRecurringEvent(calendarEvent: any) {
        try {
            const reminderData = await getAllReminders(this.plugin);
            const originalReminder = reminderData[calendarEvent.id];

            if (!originalReminder || !originalReminder.repeat?.enabled) {
                showMessage(i18n("operationFailed"));
                return;
            }

            // 计算下一个周期日期
            const nextDate = this.calculateNextDate(originalReminder.date, originalReminder.repeat);
            if (!nextDate) {
                showMessage(i18n("operationFailed") + ": " + i18n("invalidRepeatConfig"));
                return;
            }
            const nextDateStr = getLocalDateTime(nextDate).dateStr;

            // 创建用于编辑的临时数据
            const editData = {
                ...originalReminder,
                isSplitOperation: true,
                originalId: calendarEvent.id,
                nextCycleDate: nextDateStr,
                nextCycleEndDate: originalReminder.endDate ? this.calculateEndDateForSplit(originalReminder, nextDate) : undefined
            };

            // 打开编辑对话框
            const editDialog = new QuickReminderDialog(
                editData.date,
                editData.time,
                undefined,
                undefined,
                {
                    reminder: editData,
                    mode: 'edit',
                    onSaved: async (modifiedReminder) => {
                        await this.performSplitOperation(originalReminder, modifiedReminder);
                    },
                    plugin: this.plugin
                }
            );
            editDialog.show();

        } catch (error) {
            console.error("Failed to split recurring event series:", error);
            showMessage(i18n("operationFailed"));
        }
    }

    /**
     * 执行分割操作
     */
    private async performSplitOperation(originalReminder: any, modifiedReminder: any) {
        try {
            const reminderData = await getAllReminders(this.plugin);

            // 1. 修改原始事件为单次事件
            const singleReminder = {
                ...originalReminder,
                title: modifiedReminder.title,
                date: modifiedReminder.date,
                time: modifiedReminder.time,
                endDate: modifiedReminder.endDate,
                endTime: modifiedReminder.endTime,
                note: modifiedReminder.note,
                priority: modifiedReminder.priority,
                repeat: undefined
            };

            // 2. 创建新的重复事件系列
            const newReminder = JSON.parse(JSON.stringify(originalReminder));

            // 清理新提醒的重复历史数据，同时保留原始系列的 endDate
            const originalEndDate = originalReminder.repeat?.endDate;
            if (originalEndDate) {
                newReminder.repeat.endDate = originalEndDate;
            } else {
                delete newReminder.repeat.endDate;
            }
            delete newReminder.repeat.excludeDates;
            delete newReminder.repeat.instances;

            // 生成新的提醒ID
            const newId = `reminder_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
            newReminder.id = newId;

            // 3. 设置新系列从下一个周期开始
            newReminder.date = modifiedReminder.nextCycleDate;
            newReminder.endDate = modifiedReminder.nextCycleEndDate;
            newReminder.time = originalReminder.time;
            newReminder.endTime = originalReminder.endTime;
            newReminder.title = originalReminder.title;
            if (originalReminder.notes === true) {
                const copiedMeta = await copyTaskNote(this.plugin, originalReminder.id, newId);
                applyTaskNoteMetadata(newReminder, copiedMeta);
            } else {
                newReminder.note = originalReminder.note;
            }
            newReminder.priority = originalReminder.priority;

            // 应用重复设置
            if (modifiedReminder.repeat && modifiedReminder.repeat.enabled) {
                newReminder.repeat = { ...modifiedReminder.repeat };
                // 如果用户没有在新的重复设置中指定 endDate，则保留原始系列的 endDate（如果有）
                if (!newReminder.repeat.endDate && originalEndDate) {
                    newReminder.repeat.endDate = originalEndDate;
                }
            } else {
                newReminder.repeat = { ...originalReminder.repeat };
                // 保留原始系列的 endDate（如果有）
                if (!newReminder.repeat.endDate && originalEndDate) {
                    newReminder.repeat.endDate = originalEndDate;
                }
            }

            // 4. 保存修改
            reminderData[originalReminder.id] = singleReminder;
            reminderData[newId] = newReminder;
            await saveReminders(this.plugin, reminderData);

            // 5. 更新界面
            await this.refreshEvents();
            window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'calendar' } }));
            showMessage(i18n("seriesSplitSuccess"));

        } catch (error) {
            console.error("Failed to execute recurring event series split:", error);
            showMessage(i18n("operationFailed"));
        }
    }

    /**
     * 跳过首次发生 - 为原始事件添加排除日期
     */

    private async skipFirstOccurrence(reminder: any) {
        await confirm(
            i18n("deleteThisInstance"),
            i18n("confirmSkipFirstOccurrence"),
            async () => {
                try {
                    const reminderData = await getAllReminders(this.plugin);
                    const undo = new TaskActionUndo(this.plugin, reminderData);
                    const originalReminder = reminderData[reminder.id];

                    if (!originalReminder || !originalReminder.repeat?.enabled) {
                        showMessage(i18n("operationFailed"));
                        return;
                    }

                    // 计算下一个周期的日期
                    const nextDate = this.calculateNextDate(originalReminder.date, originalReminder.repeat);
                    if (!nextDate) {
                        showMessage(i18n("operationFailed") + ": " + i18n("invalidRepeatConfig"));
                        return;
                    }

                    // 将周期事件的开始日期更新为下一个周期
                    originalReminder.date = getLocalDateString(nextDate);

                    // 如果是跨天事件，也需要更新结束日期
                    if (originalReminder.endDate) {
                        const originalStart = new Date(reminder.date + 'T12:00:00');
                        const originalEnd = new Date(originalReminder.endDate + 'T12:00:00');
                        const daysDiff = Math.floor((originalEnd.getTime() - originalStart.getTime()) / (1000 * 60 * 60 * 24));

                        const newEndDate = new Date(nextDate);
                        newEndDate.setDate(newEndDate.getDate() + daysDiff);
                        originalReminder.endDate = getLocalDateString(newEndDate);
                    }

                    // 清理可能存在的首次发生相关的历史数据
                    deleteRepeatInstanceState(originalReminder, reminder.date);

                    if (originalReminder.repeat.excludeDates) {
                        const firstOccurrenceIndex = originalReminder.repeat.excludeDates.indexOf(reminder.date);
                        if (firstOccurrenceIndex > -1) {
                            originalReminder.repeat.excludeDates.splice(firstOccurrenceIndex, 1);
                        }
                    }

                    await undo.save(reminderData);
                    await this.refreshRecurringMobileNotifications(reminderData, [reminder.id]);
                    undo.show(i18n("firstOccurrenceSkipped"));
                    window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'calendar' } }));
                } catch (error) {
                    console.error("Failed to skip first occurrence:", error);
                    showMessage(i18n("operationFailed"));
                }
            }
        );
    }

    /**
     * 计算下一个周期日期
     */
    private calculateNextDate(startDateStr: string, repeat: any): Date {
        const startDate = new Date(startDateStr + 'T12:00:00');
        if (isNaN(startDate.getTime())) {
            console.error("Invalid start date for cycle calculation:", startDateStr);
            return null;
        }

        if (!repeat || !repeat.enabled) {
            return null;
        }

        switch (repeat.type) {
            case 'daily':
                return this.calculateDailyNext(startDate, repeat.interval || 1);
            case 'weekly':
                return this.calculateWeeklyNext(startDate, repeat.interval || 1);
            case 'monthly':
                if (repeat.monthlyRepeatMode === 'weekday') {
                    return this.calculateMonthlyWeekdayNext(startDate, repeat);
                }
                return this.calculateMonthlyNext(startDate, repeat.interval || 1);
            case 'yearly':
                return this.calculateYearlyNext(startDate, repeat.interval || 1);
            case 'lunar-monthly':
                return this.calculateLunarMonthlyNext(startDateStr, repeat.lunarDay);
            case 'lunar-yearly':
                return this.calculateLunarYearlyNext(startDateStr, repeat.lunarMonth, repeat.lunarDay);
            default:
                console.error("Unknown repeat type:", repeat.type);
                return null;
        }
    }

    /**
     * 计算每日重复的下一个日期
     */
    private calculateDailyNext(startDate: Date, interval: number): Date {
        const nextDate = new Date(startDate);
        nextDate.setDate(nextDate.getDate() + interval);
        return nextDate;
    }

    /**
     * 计算每周重复的下一个日期
     */
    private calculateWeeklyNext(startDate: Date, interval: number): Date {
        const nextDate = new Date(startDate);
        nextDate.setDate(nextDate.getDate() + (7 * interval));
        return nextDate;
    }

    /**
     * 计算每月重复的下一个日期
     */
    private calculateMonthlyNext(startDate: Date, interval: number): Date {
        const nextDate = new Date(startDate);
        nextDate.setMonth(nextDate.getMonth() + interval);

        // 处理月份溢出
        if (nextDate.getDate() !== startDate.getDate()) {
            nextDate.setDate(0); // 设置为前一个月的最后一天
        }

        return nextDate;
    }

    /**
     * 计算“每月第几个星期几”的下一个日期
     */
    private calculateMonthlyWeekdayNext(startDate: Date, repeat: any): Date {
        const interval = Math.max(1, Math.floor(Number(repeat.interval) || 1));
        const rules = getMonthlyWeekRules(repeat);

        if (rules.length === 0) {
            return this.calculateMonthlyNext(startDate, interval);
        }

        const startTime = startDate.getTime();
        for (let i = 0; i < 120; i++) {
            const targetMonth = new Date(startDate.getFullYear(), startDate.getMonth() + (i * interval), 1, 12, 0, 0, 0);
            const candidates = rules
                .map(rule => {
                    const targetDay = getMonthlyWeekdayDate(targetMonth.getFullYear(), targetMonth.getMonth(), rule.order, rule.weekday);
                    if (targetDay === null) return null;
                    return new Date(
                        targetMonth.getFullYear(),
                        targetMonth.getMonth(),
                        targetDay,
                        startDate.getHours(),
                        startDate.getMinutes(),
                        startDate.getSeconds(),
                        startDate.getMilliseconds()
                    );
                })
                .filter((date): date is Date => !!date && date.getTime() > startTime)
                .sort((a, b) => a.getTime() - b.getTime());

            if (candidates.length > 0) {
                return candidates[0];
            }
        }

        return this.calculateMonthlyNext(startDate, interval);
    }

    /**
     * 计算每年重复的下一个日期
     */
    private calculateYearlyNext(startDate: Date, interval: number): Date {
        const nextDate = new Date(startDate);
        nextDate.setFullYear(nextDate.getFullYear() + interval);

        // 处理闰年边界情况
        if (nextDate.getDate() !== startDate.getDate()) {
            nextDate.setDate(0); // 设置为前一个月的最后一天
        }

        return nextDate;
    }

    /**
     * 计算农历每月重复的下一个日期
     */
    private calculateLunarMonthlyNext(currentDateStr: string, lunarDay: number): Date {
        const nextDateStr = getNextLunarMonthlyDate(currentDateStr, lunarDay);
        if (nextDateStr) {
            return new Date(nextDateStr + 'T12:00:00');
        }
        // 如果计算失败，返回明天
        const nextDate = new Date(currentDateStr + 'T12:00:00');
        nextDate.setDate(nextDate.getDate() + 1);
        return nextDate;
    }

    /**
     * 计算农历每年重复的下一个日期
     */
    private calculateLunarYearlyNext(currentDateStr: string, lunarMonth: number, lunarDay: number): Date {
        const nextDateStr = getNextLunarYearlyDate(currentDateStr, lunarMonth, lunarDay);
        if (nextDateStr) {
            return new Date(nextDateStr + 'T12:00:00');
        }
        // 如果计算失败，返回明天
        const nextDate = new Date(currentDateStr + 'T12:00:00');
        nextDate.setDate(nextDate.getDate() + 1);
        return nextDate;
    }

    /**
     * 计算分割时的结束日期
     */
    private calculateEndDateForSplit(originalReminder: any, nextDate: Date): string {
        if (!originalReminder.endDate) {
            return undefined;
        }

        // 计算原始事件的持续天数
        const originalStart = new Date(originalReminder.date + 'T00:00:00');
        const originalEnd = new Date(originalReminder.endDate + 'T00:00:00');
        const durationDays = Math.round((originalEnd.getTime() - originalStart.getTime()) / (1000 * 60 * 60 * 24));

        // 为新系列计算结束日期
        const newEndDate = new Date(nextDate);
        newEndDate.setDate(newEndDate.getDate() + durationDays);

        return getLocalDateTime(newEndDate).dateStr;
    }

    /**
     * 显示绑定到块的对话框
     */
    private showBindToBlockDialog(calendarEvent: any, defaultTab: 'bind' | 'document' | 'heading' = 'bind') {
        const dialog = new BlockBindingDialog(
            this.plugin,
            async (blockId: string) => {
                try {
                    await this.bindReminderToBlock(calendarEvent, blockId);
                    showMessage(i18n("reminderBoundToBlock"));
                    // 刷新日历显示
                    await this.refreshEvents();
                } catch (error) {
                    console.error("Failed to bind reminder to block:", error);
                    showMessage(i18n("bindToBlockFailed"));
                }
            },
            {
                title: i18n("bindReminderToBlock"),
                defaultTab: defaultTab,
                reminder: calendarEvent,
                defaultTitle: calendarEvent.title || ''
            }
        );
        dialog.show();
    }


    /**
     * 将提醒绑定到指定的块
     */
    private async bindReminderToBlock(calendarEvent: any, blockId: string) {
        try {
            const reminderData = await getAllReminders(this.plugin);
            const reminderId = calendarEvent.id;

            if (reminderData[reminderId]) {
                // 获取块信息
                await refreshSql();
                const block = await getBlockByID(blockId);
                if (!block) {
                    throw new Error(i18n("targetBlockMissing"));
                }

                // 更新提醒数据
                reminderData[reminderId].blockId = blockId;
                reminderData[reminderId].docId = block.root_id || blockId;

                await saveReminders(this.plugin, reminderData);

                // 将绑定的块添加项目ID属性 custom-task-projectId
                const projectId = reminderData[reminderId].projectId;
                if (projectId) {
                    const { addBlockProjectId } = await import('../../api');
                    await addBlockProjectId(blockId, projectId);
                    console.debug("CalendarView: bindReminderToBlock - set project ID on block", blockId, projectId);
                }

                // 更新块的书签状态（添加⏰书签）
                await updateBindBlockAtrrs(blockId, this.plugin);

                // 触发更新事件（标记来源为日历，避免自我触发）
                window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'calendar' } }));
            } else {
                throw new Error(i18n("reminderMissing"));
            }
        } catch (error) {
            console.error("Failed to bind reminder to block:", error);
            throw error;
        }
    }

    // 添加番茄钟相关方法
    private createPomodoroStartSubmenu(calendarEvent: any): any[] {
        return createPomodoroStartSubmenu({
            source: calendarEvent,
            plugin: this.plugin,
            startPomodoro: (workDurationOverride?: number) => this.startPomodoro(calendarEvent, workDurationOverride)
        });
    }

    private resolvePomodoroTargetEventId(calendarEvent: any): string {
        const rawId = String(calendarEvent?.id || "").trim();
        const actualId = rawId.includes('_block_') ? rawId.split('_block_')[0] : rawId;
        if (actualId && /_(\d{4}-\d{2}-\d{2})$/.test(actualId)) {
            return actualId;
        }

        const extendedProps = calendarEvent?.extendedProps || {};
        const originalId = String(extendedProps.originalId || "").trim();
        const instanceDate = String(extendedProps.date || "").trim();
        if (extendedProps.isRepeated && originalId && /^\d{4}-\d{2}-\d{2}$/.test(instanceDate)) {
            return `${originalId}_${instanceDate}`;
        }

        return actualId || originalId;
    }

    private async showPomodoroSessions(calendarEvent: any) {
        const { PomodoroSessionsDialog } = await import("../dialog/PomodoroSessionsDialog");
        const reminderId = this.resolvePomodoroTargetEventId(calendarEvent);
        if (!reminderId) {
            showMessage(i18n("reminderNotExist") || "任务不存在");
            return;
        }

        const dialog = new PomodoroSessionsDialog(reminderId, this.plugin, () => {
            // 关闭后按需刷新，避免右键查看触发额外重载
        });
        dialog.show();
    }

    private startPomodoro(calendarEvent: any, workDurationOverride?: number) {
        if (!this.plugin) {
            showMessage(i18n("pomodoroUnavailable"));
            return;
        }

        // 检查是否已经有活动的番茄钟并且窗口仍然存在
        if (this.pomodoroManager.hasActivePomodoroTimer()) {
            // 获取当前番茄钟的状态
            const currentState = this.pomodoroManager.getCurrentState();
            const currentTitle = currentState.reminderTitle || i18n("currentTask");
            const newTitle = calendarEvent.title || i18n("newTaskTitle");

            let confirmMessage = i18n("switchPomodoroTaskConfirm", { current: String(currentTitle), next: String(newTitle) });

            // 如果当前番茄钟正在运行，先暂停并询问是否继承时间
            if (currentState.isRunning && !currentState.isPaused) {
                // 先暂停当前番茄钟
                if (!this.pomodoroManager.pauseCurrentTimer()) {
                    console.error("Failed to pause current pomodoro timer");
                }

                const timeDisplay = currentState.isWorkPhase ?
                    i18n("pomodoroWorkElapsed", { minutes: String(Math.floor(currentState.timeElapsed / 60)), seconds: String((currentState.timeElapsed % 60).toString().padStart(2, '0')) }) :
                    i18n("pomodoroBreakRemaining", { minutes: String(Math.floor(currentState.timeLeft / 60)), seconds: String((currentState.timeLeft % 60).toString().padStart(2, '0')) });

                confirmMessage += i18n("pomodoroSwitchCurrentState", { state: String(timeDisplay) });
            }

            // 显示确认对话框
            confirm(
                i18n("switchPomodoroTask"),
                confirmMessage,
                () => {
                    // 用户确认替换，传递当前状态
                    this.performStartPomodoro(calendarEvent, currentState, workDurationOverride);
                },
                () => {
                    // 用户取消，尝试恢复原番茄钟的运行状态
                    if (currentState.isRunning && !currentState.isPaused) {
                        if (!this.pomodoroManager.resumeCurrentTimer()) {
                            console.error("Failed to resume pomodoro timer");
                        }
                    }
                }
            );
        } else {
            // 没有活动番茄钟或窗口已关闭，清理引用并直接启动
            this.pomodoroManager.cleanupInactiveTimer();
            this.performStartPomodoro(calendarEvent, undefined, workDurationOverride);
        }
    }

    private startPomodoroCountUp(calendarEvent: any) {
        if (!this.plugin) {
            showMessage(i18n("pomodoroUnavailable"));
            return;
        }

        // 检查是否已经有活动的番茄钟并且窗口仍然存在
        if (this.pomodoroManager.hasActivePomodoroTimer()) {
            // 获取当前番茄钟的状态
            const currentState = this.pomodoroManager.getCurrentState();
            const currentTitle = currentState.reminderTitle || i18n("currentTask");
            const newTitle = calendarEvent.title || i18n("newTaskTitle");

            let confirmMessage = i18n("switchCountUpTaskConfirm", { current: String(currentTitle), next: String(newTitle) });

            // 如果当前番茄钟正在运行，先暂停并询问是否继承时间
            if (currentState.isRunning && !currentState.isPaused) {
                // 先暂停当前番茄钟
                if (!this.pomodoroManager.pauseCurrentTimer()) {
                    console.error("Failed to pause current pomodoro timer");
                }

                confirmMessage += i18n('pomodoroSwitchProgressHint');
            }

            // 显示确认对话框
            confirm(
                i18n("switchToStopwatch"),
                confirmMessage,
                () => {
                    // 用户确认替换，传递当前状态
                    this.performStartPomodoroCountUp(calendarEvent, currentState);
                },
                () => {
                    // 用户取消，尝试恢复番茄钟的运行状态
                    if (currentState.isRunning && !currentState.isPaused) {
                        if (!this.pomodoroManager.resumeCurrentTimer()) {
                            console.error("Failed to resume pomodoro timer");
                        }
                    }
                }
            );
        } else {
            // 没有活动番茄钟或窗口已关闭，清理引用并直接启动
            this.pomodoroManager.cleanupInactiveTimer();
            this.performStartPomodoroCountUp(calendarEvent);
        }
    }

    private async performStartPomodoro(calendarEvent: any, inheritState?: any, workDurationOverride?: number) {
        const settings = await this.plugin.getPomodoroSettings();
        const runtimeSettings = workDurationOverride && workDurationOverride > 0
            ? { ...settings, workDuration: workDurationOverride }
            : settings;

        // 检查是否已有独立窗口存在
        const hasStandaloneWindow = this.plugin && this.plugin.pomodoroWindowId;

        if (hasStandaloneWindow) {
            // 如果存在独立窗口，更新独立窗口中的番茄钟
            console.log("Standalone window detected; updating pomodoro timer in that window");

            // 构建提醒对象
            const reminder = {
                id: calendarEvent.id,
                title: calendarEvent.title,
                blockId: calendarEvent.extendedProps.blockId,
                isRepeatInstance: calendarEvent.extendedProps.isRepeated,
                originalId: calendarEvent.extendedProps.originalId
            };

            if (typeof this.plugin.openPomodoroWindow === 'function') {
                await this.plugin.openPomodoroWindow(reminder, runtimeSettings, false, inheritState);

                // 如果继承了状态且原来正在运行，显示继承信息
                if (inheritState && inheritState.isRunning && !inheritState.isPaused) {
                    const phaseText = inheritState.isWorkPhase ? i18n("workTime") : i18n("breakTime");
                    showMessage(i18n("switchedTaskPreservingProgress", { phase: String(phaseText) }), 2000);
                }
            }
        } else {
            // 没有独立窗口，在当前窗口显示番茄钟 Dialog（默认行为）

            // 如果已经有活动的番茄钟，先关闭它
            this.pomodoroManager.closeCurrentTimer();

            // 构建提醒对象
            const reminder = {
                id: calendarEvent.id,
                title: calendarEvent.title,
                blockId: calendarEvent.extendedProps.blockId,
                isRepeatInstance: calendarEvent.extendedProps.isRepeated,
                originalId: calendarEvent.extendedProps.originalId
            };

            const pomodoroTimer = new PomodoroTimer(reminder, runtimeSettings, false, inheritState, this.plugin);

            // 设置当前活动的番茄钟实例
            this.pomodoroManager.setCurrentPomodoroTimer(pomodoroTimer);

            pomodoroTimer.show();

            // 如果继承了状态且原来正在运行，显示继承信息
            if (inheritState && inheritState.isRunning && !inheritState.isPaused) {
                const phaseText = inheritState.isWorkPhase ? i18n("workTime") : i18n("breakTime");
                showMessage(i18n("switchedTaskPreservingProgress", { phase: String(phaseText) }), 2000);
            }
        }
    }

    private async performStartPomodoroCountUp(calendarEvent: any, inheritState?: any) {
        const settings = await this.plugin.getPomodoroSettings();

        // 检查是否已有独立窗口存在
        const hasStandaloneWindow = this.plugin && this.plugin.pomodoroWindowId;

        if (hasStandaloneWindow) {
            // 如果存在独立窗口，更新独立窗口中的番茄钟
            console.log("Standalone window detected; updating count-up pomodoro timer in that window");

            // 构建提醒对象
            const reminder = {
                id: calendarEvent.id,
                title: calendarEvent.title,
                blockId: calendarEvent.extendedProps.blockId,
                isRepeatInstance: calendarEvent.extendedProps.isRepeated,
                originalId: calendarEvent.extendedProps.originalId
            };

            if (typeof this.plugin.openPomodoroWindow === 'function') {
                await this.plugin.openPomodoroWindow(reminder, settings, true, inheritState);

                // 如果继承了状态且原来正在运行，显示继承信息
                if (inheritState && inheritState.isRunning && !inheritState.isPaused) {
                    const phaseText = inheritState.isWorkPhase ? i18n("workTime") : i18n("breakTime");
                    showMessage(i18n("switchedCountUpPreservingProgress", { phase: String(phaseText) }), 2000);
                } else {
                    showMessage(i18n("stopwatchStarted"), 2000);
                }
            }
        } else {
            // 没有独立窗口，在当前窗口显示番茄钟 Dialog（默认行为）
            console.log("No standalone window; showing count-up pomodoro dialog in current window");

            // 如果已经有活动的番茄钟，先关闭它
            this.pomodoroManager.closeCurrentTimer();

            // 构建提醒对象
            const reminder = {
                id: calendarEvent.id,
                title: calendarEvent.title,
                blockId: calendarEvent.extendedProps.blockId,
                isRepeatInstance: calendarEvent.extendedProps.isRepeated,
                originalId: calendarEvent.extendedProps.originalId
            };

            const pomodoroTimer = new PomodoroTimer(reminder, settings, true, inheritState, this.plugin);

            // 设置当前活动的番茄钟实例并直接切换到正计时模式
            this.pomodoroManager.setCurrentPomodoroTimer(pomodoroTimer);

            pomodoroTimer.show();

            // 如果继承了状态且原来正在运行，显示继承信息
            if (inheritState && inheritState.isRunning && !inheritState.isPaused) {
                const phaseText = inheritState.isWorkPhase ? i18n("workTime") : i18n("breakTime");
                showMessage(i18n("switchedCountUpPreservingProgress", { phase: String(phaseText) }), 2000);
            } else {
                showMessage(i18n("stopwatchStarted"), 2000);
            }
        }
    }



    /**
     * 打开项目看板
     * @param projectId 项目ID
     */
    private async openProjectKanban(projectId: string) {
        try {
            // 获取项目数据以获取项目标题
            const projectData = await this.plugin.loadProjectData();

            if (!projectData || !projectData[projectId]) {
                showMessage(i18n("projectNotExist"));
                return;
            }

            const project = projectData[projectId];

            // 使用openProjectKanbanTab打开项目看板
            this.plugin.openProjectKanbanTab(projectId, project.title);
        } catch (error) {
            console.error("Failed to open project kanban:", error);
            showMessage(i18n("openProjectKanbanFailed"));
        }
    }






    /**
     * 更新番茄钟按钮的可见性
     * 仅在时间轴视图（timeGrid...）中显示
     */
    private updatePomodoroButtonVisibility() {
        if (!this.pomodoroToggleBtn) return;

        const currentViewType = this.calendar?.view?.type;
        const isTimeGridView = currentViewType && (
            currentViewType === 'timeGridDay' ||
            currentViewType === 'timeGridWeek' ||
            currentViewType === 'timeGridMultiDays'
        );

        if (isTimeGridView) {
            this.pomodoroToggleBtn.style.display = 'inline-flex';
        } else {
            this.pomodoroToggleBtn.style.display = 'none';
        }
    }

    /**
     * 更新番茄钟按钮的激活状态样式
     */
    private updatePomodoroButtonState() {
        if (!this.pomodoroToggleBtn) return;

        if (this.showPomodoro) {
            this.pomodoroToggleBtn.classList.remove('b3-button--outline');
            this.pomodoroToggleBtn.classList.add('b3-button--primary');
            this.pomodoroToggleBtn.style.setProperty('background-color', 'rgba(255, 0, 0, 0.1)', 'important');
            this.pomodoroToggleBtn.style.setProperty('color', '#d23f31', 'important');
            this.pomodoroToggleBtn.style.setProperty('border-color', '#d23f31', 'important');
        } else {
            this.pomodoroToggleBtn.classList.remove('b3-button--primary');
            this.pomodoroToggleBtn.classList.add('b3-button--outline');
            this.pomodoroToggleBtn.style.backgroundColor = '';
            this.pomodoroToggleBtn.style.color = '';
            this.pomodoroToggleBtn.style.borderColor = '';
        }
    }

    /** 手机下拉框和桌面按钮共用周期切换逻辑。 */
    private async changeViewPeriod(period: CalendarViewPeriod) {
        const viewModes = {
            year: { timeline: 'multiMonthYear', kanban: 'multiMonthYear', list: 'listYear' },
            month: { timeline: 'dayGridMonth', kanban: 'dayGridMonth', list: 'listMonth' },
            week: { timeline: 'timeGridWeek', kanban: 'dayGridWeek', list: 'listWeek' },
            day: { timeline: 'timeGridDay', kanban: 'dayGridDay', list: 'listDay' },
            multiDays: { timeline: 'timeGridMultiDays', kanban: 'dayGridMultiDays', list: 'listMultiDays' }
        } as const;
        const viewMode = viewModes[period][this._getViewType()];
        await this._setViewMode(viewMode);
        if (period === 'multiDays') {
            // 保留多日视图以昨天为起点、今日为第二天的行为。
            this.calendar.changeView(viewMode, getRelativeDateString(-1));
        } else {
            this.calendar.changeView(viewMode);
        }
        this.updateViewButtonStates();
        this.updatePomodoroButtonVisibility();
    }

    /** 更新桌面按钮的激活状态及手机下拉框的当前选项。 */
    private updateViewButtonStates() {
        const currentViewMode = this._getViewMode();

        if (this.viewPeriodButton) {
            const period: CalendarViewPeriod = currentViewMode.endsWith('MultiDays') ? 'multiDays'
                : currentViewMode.endsWith('Year') ? 'year'
                : currentViewMode.endsWith('Month') ? 'month'
                : currentViewMode.endsWith('Week') ? 'week' : 'day';
            const labels = { year: i18n("year"), month: i18n("month"), week: i18n("week"), day: i18n("day"), multiDays: i18n("multiDays") };
            this.viewPeriodButton.dataset.period = period;
            const text = this.viewPeriodButton.querySelector('.filter-button-text');
            if (text) text.textContent = labels[period];
        }

        // 重置所有按钮样式
        this.monthBtn.classList.remove('b3-button--primary');
        this.weekBtn.classList.remove('b3-button--primary');
        this.dayBtn.classList.remove('b3-button--primary');
        this.yearBtn.classList.remove('b3-button--primary');
        if (this.multiDaysBtn) this.multiDaysBtn.classList.remove('b3-button--primary');

        // 根据当前视图模式设置激活按钮
        switch (currentViewMode) {
            case 'dayGridMonth':
                this.monthBtn.classList.add('b3-button--primary');
                break;
            case 'timeGridWeek':
            case 'dayGridWeek':
            case 'listWeek':
                this.weekBtn.classList.add('b3-button--primary');
                break;
            case 'timeGridDay':
            case 'dayGridDay':
            case 'listDay':
                this.dayBtn.classList.add('b3-button--primary');
                break;
            case 'multiMonthYear':
                this.yearBtn.classList.add('b3-button--primary');
                break;
            case 'timeGridMultiDays':
            case 'dayGridMultiDays':
            case 'listMultiDays':
                if (this.multiDaysBtn) this.multiDaysBtn.classList.add('b3-button--primary');
                break;
            case 'listMonth':
                this.monthBtn.classList.add('b3-button--primary');
                break;
            case 'listYear':
                this.yearBtn.classList.add('b3-button--primary');
                break;
        }
    }

    /**
     * 获取周开始日设置
     */
    private async getWeekStartDay(): Promise<number> {
        try {
            const settings = await this.plugin.loadSettings();
            let weekStartDay = settings.weekStartDay;

            // 如果以字符串形式存储（如"1"），尝试转换为数字
            if (typeof weekStartDay === 'string') {
                const parsed = parseInt(weekStartDay, 10);
                if (!isNaN(parsed)) {
                    weekStartDay = parsed;
                }
            }

            // 确保值在0-6范围内 (0=周日, 1=周一, ..., 6=周六)
            if (typeof weekStartDay === 'number' && weekStartDay >= 0 && weekStartDay <= 6) {
                return weekStartDay;
            }

            // 如果配置无效，返回默认值（周一）
            return 1;
        } catch (error) {
            console.error("Failed to get week start setting:", error);
            // 出错时返回默认值（周一）
            return 1;
        }
    }

    /**
     * 计算 ISO 8601 周数
     */
    private getISOWeekNumber(date: Date): number {
        const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
        const dayNum = d.getUTCDay() || 7;
        d.setUTCDate(d.getUTCDate() + 4 - dayNum);
        const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
        return Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
    }

    /**
     * 自定义日历工具栏标题格式
     */
    private formatCalendarTitle(arg: any): string {
        const viewType = this.calendar?.view?.type || '';
        const start: Date = arg.start?.marker;
        const end: Date = arg.end?.marker;
        const locale = arg.localeCodes?.[0] || 'zh-CN';

        if (!start) {
            return '';
        }

        let title = '';
        if (viewType.includes('Year')) {
            // 年视图：仅显示年份
            title = formatDate(start, { year: 'numeric', locale });
        } else if (viewType === 'dayGridMonth' || viewType === 'listMonth') {
            // 月视图：仅显示年月
            title = formatDate(start, { year: 'numeric', month: 'long', locale });
        } else if (viewType.includes('Day') && !viewType.includes('MultiDays')) {
            // 单日视图
            title = formatDate(start, { year: 'numeric', month: 'long', day: 'numeric', locale });
        } else {
            // 周/多日视图：显示日期区间
            title = formatRange(start, end || start, {
                year: 'numeric',
                month: 'long',
                day: 'numeric',
                locale,
                separator: ' – '
            });
        }

        // 周视图追加 ISO 周数
        if (viewType.includes('Week')) {
            const weekNum = this.getISOWeekNumber(start);
            title = i18n("calendarWeekTitle", { title: String(title), week: String(weekNum) });
        }

        return title;
    }

    /**
     * 获取一天起始时间设置（用于日历视图滚动位置）
     */
    private async getDayStartTime(): Promise<string> {
        try {
            const settings = await this.plugin.loadSettings();
            const dayStartTime = settings.dayStartTime;

            // 验证时间格式 (HH:MM)
            if (typeof dayStartTime === 'string' && /^\d{1,2}:\d{2}$/.test(dayStartTime)) {
                return dayStartTime;
            }

            // 如果配置无效，返回默认值
            return '06:00';
        } catch (error) {
            console.error("Failed to get day start time setting:", error);
            // 出错时返回默认值
            return '06:00';
        }
    }

    /**
     * 获取逻辑一天起始时间设置（todayStartTime）
     * 用于日历视图的时间范围显示
     */
    private async getTodayStartTime(): Promise<string> {
        try {
            const settings = await this.plugin.loadSettings();
            const todayStartTime = settings.todayStartTime;

            // 验证时间格式 (HH:MM)
            if (typeof todayStartTime === 'string' && /^\d{1,2}:\d{2}$/.test(todayStartTime)) {
                return todayStartTime;
            }

            // 如果配置无效，返回默认值
            return '00:00';
        } catch (error) {
            console.error("Failed to get logical day start time setting:", error);
            // 出错时返回默认值
            return '00:00';
        }
    }

    /**
     * 计算 slotMaxTime（一天的结束时间）
     * 如果 todayStartTime 是 03:00，则 slotMaxTime 应该是 27:00（次日 03:00）
     * 如果 todayStartTime 是 00:00，则 slotMaxTime 应该是 24:00（次日 00:00）
     */
    private calculateSlotMaxTime(todayStartTime: string): string {
        try {
            // 解析时间字符串
            const match = todayStartTime.match(/^(\d{1,2}):(\d{2})$/);
            if (!match) {
                return '24:00'; // 默认值
            }

            const hours = parseInt(match[1], 10);
            const minutes = parseInt(match[2], 10);

            // 计算下一天的同一时间（24小时后）
            const maxHours = 24 + hours;
            const maxMinutes = minutes;

            // 格式化为 HH:MM
            const formattedHours = maxHours.toString().padStart(2, '0');
            const formattedMinutes = maxMinutes.toString().padStart(2, '0');

            return `${formattedHours}:${formattedMinutes}`;
        } catch (error) {
            console.error("Failed to calculate slotMaxTime:", error);
            return '24:00';
        }
    }

    /**
     * 计算需要折叠（隐藏）的时段列表，传给 fork 版 FullCalendar 的原生 hiddenTimeRanges 选项。
     * 支持分段折叠：当折叠区间跨越逻辑一天起始时间时，顶部段与底部段可独立展开/折叠。
     * 返回值中的时间以 timegrid 的持续时间轴计量（可超过 24h，如底部段的 24:00-27:00）。
     */
    private computeHiddenTimeRanges(
        todayStartTime: string,
        collapseEnabled: boolean,
        isTopCollapsed: boolean,
        isBottomCollapsed: boolean,
        collapseStart: string,
        collapseEnd: string
    ): Array<{ start: { hours: number, minutes: number }, end: { hours: number, minutes: number } }> {
        if (!collapseEnabled || !collapseStart || !collapseEnd) {
            return [];
        }

        // 标准化时间格式为 HH:MM
        const parseToMinutes = (timeStr: string): number => {
            const parts = timeStr.split(':');
            let h = parseInt(parts[0] || '0', 10);
            let m = parseInt(parts[1] || '0', 10);
            if (h === 24) h = 0; // 将 24:00 视为 00:00 进行相对计算
            return h * 60 + m;
        };

        const toRange = (startMin: number, endMin: number) => ({
            start: { hours: Math.floor(startMin / 60), minutes: startMin % 60 },
            end: { hours: Math.floor(endMin / 60), minutes: endMin % 60 }
        });

        try {
            const logicalStartMin = parseToMinutes(todayStartTime);
            const cStartMin = parseToMinutes(collapseStart);
            const cEndMin = parseToMinutes(collapseEnd);

            if (cStartMin === cEndMin) {
                return [];
            }

            // 相对逻辑天起始时间的偏移（0 ~ 1440）
            const relStart = (cStartMin - logicalStartMin + 1440) % 1440;
            const relEnd = (cEndMin - logicalStartMin + 1440) % 1440;

            const ranges: Array<{ start: { hours: number, minutes: number }, end: { hours: number, minutes: number } }> = [];

            if (relStart > relEnd) {
                // 跨越逻辑天起始时间：
                // 顶部段隐藏时间轴开头的 [todayStartTime, collapseEnd]（如 03:00-08:00）
                // 底部段隐藏时间轴结尾的 [collapseStart, todayStartTime]（在时间轴上为 [collapseStart+24h, todayStartTime+24h]）
                if (isTopCollapsed && relEnd > 0) {
                    ranges.push(toRange(logicalStartMin, logicalStartMin + relEnd));
                }
                if (isBottomCollapsed && relStart < 1440) {
                    ranges.push(toRange(logicalStartMin + relStart, logicalStartMin + 1440));
                }
            } else if (relStart === 0) {
                // 折叠区间从逻辑天起始时间开始（顶部折叠）
                if (isTopCollapsed && relEnd > 0) {
                    ranges.push(toRange(logicalStartMin, logicalStartMin + relEnd));
                }
            } else if (relEnd === 0) {
                // 折叠区间到逻辑天结束时间结束（底部折叠）
                if (isBottomCollapsed) {
                    ranges.push(toRange(logicalStartMin + relStart, logicalStartMin + 1440));
                }
            } else {
                // 折叠区间位于一天中间（原生支持隐藏任意区间，统一由顶部段的折叠状态控制）
                if (isTopCollapsed) {
                    ranges.push(toRange(logicalStartMin + relStart, logicalStartMin + relEnd));
                }
            }

            return ranges;
        } catch (e) {
            console.error("Failed to calculate collapsed time ranges:", e);
            return [];
        }
    }

    /**
     * 折叠状态变更后的 UI 收尾：维护置灰时间轴（展开态可点击重新折叠）、
     * 折叠条 tooltip 与拖拽手柄。折叠条本身由 fork 版 FullCalendar 原生渲染。
     */
    private async handleCollapseUI() {
        if (this.disposed) return;
        if (!this.calendar || !this.calendar.view) return;

        const viewType = this.calendar.view.type;
        const isTimeGrid = viewType && viewType.startsWith('timeGrid');
        const settings = await this.plugin.loadSettings();
        if (this.disposed) return;
        const isCollapseEnabled = settings.calendarCollapseTimeRange === true;

        // 如果不是时间轴视图，或者未开启折叠时间区，则清除手柄与置灰轴
        if (!isTimeGrid || !isCollapseEnabled) {
            if (this.dragHandleEl) {
                this.dragHandleEl.remove();
                this.dragHandleEl = null;
            }
            await this.styleCollapseAxis('00:00');
            if (this.disposed) return;
            return;
        }

        const todayStartTime = await this.getTodayStartTime();
        if (this.disposed) return;
        const collapseStart = settings.calendarCollapseStartTime || '00:00';
        const collapseEnd = settings.calendarCollapseEndTime || '08:00';

        const parseToMinutes = (timeStr: string): number => {
            const parts = timeStr.split(':');
            return parseInt(parts[0] || '0', 10) * 60 + parseInt(parts[1] || '0', 10);
        };

        const dayStartMin = parseToMinutes(todayStartTime);
        const cStartMin = parseToMinutes(collapseStart);
        const cEndMin = parseToMinutes(collapseEnd);
        const relStart = (cStartMin - dayStartMin + 1440) % 1440;
        const relEnd = (cEndMin - dayStartMin + 1440) % 1440;

        // 为原生渲染的折叠条补充提示文案
        this.container.querySelectorAll('.fc-timegrid-hidden-bar').forEach(bar => {
            bar.setAttribute('title', i18n('clickToExpandThisPeriod') || '点击展开该时段');
        });

        if (this.isCollapseTimeRangeTemp) {
            // ================= 折叠状态 =================
            // 清理展开状态下显示的手柄
            if (this.dragHandleEl) {
                this.dragHandleEl.remove();
                this.dragHandleEl = null;
            }

            // 部分折叠时，对仍处于展开状态的段进行置灰，使其可以通过点击重新折叠
            if (relStart > relEnd) {
                const greyRanges: Array<{ start: string, end: string }> = [];
                if (!this.isTopCollapseTemp) {
                    // 顶部段已展开：置灰时间轴开头的 [todayStartTime, collapseEnd]
                    greyRanges.push({ start: todayStartTime, end: collapseEnd });
                }
                if (!this.isBottomCollapseTemp) {
                    // 底部段已展开：置灰时间轴结尾的 [collapseStart, todayStartTime]
                    greyRanges.push({ start: collapseStart, end: todayStartTime });
                }
                await this.styleCollapseAxis(greyRanges.length > 0 ? greyRanges : '00:00');
                if (this.disposed) return;
            } else {
                if (!this.isTopCollapseTemp || !this.isBottomCollapseTemp) {
                    await this.styleCollapseAxis(collapseEnd, collapseStart);
                    if (this.disposed) return;
                } else {
                    await this.styleCollapseAxis('00:00');
                    if (this.disposed) return;
                }
            }
        } else {
            // ================= 展开状态 =================
            // 置灰整个折叠区间的时间轴，并渲染拖拽手柄
            await this.styleCollapseAxis(collapseEnd, collapseStart);
            if (this.disposed) return;
            await this.updateDragHandle();
            if (this.disposed) return;
        }
    }

    /**
     * 动态置灰时间轴上特定折叠区间内的行，并添加 hover / 指针及 tooltip 等样式
     * @param ranges 折叠区间数组；也可传入单一终点字符串（兼容旧调用），此时起点使用设置中的 collapseStart
     * @param currentStartTime 当 ranges 为单一终点字符串时，可选的折叠区间起点覆盖
     */
    private async styleCollapseAxis(ranges: Array<{ start: string, end: string }> | string, currentStartTime?: string) {
        if (this.disposed) return;
        const settings = await this.plugin.loadSettings();
        if (this.disposed) return;
        const collapseStartSetting = settings.calendarCollapseStartTime || '00:00';

        let normalizedRanges: Array<{ start: string, end: string }>;
        if (typeof ranges === 'string') {
            const start = currentStartTime !== undefined ? currentStartTime : collapseStartSetting;
            normalizedRanges = [{ start, end: ranges }];
        } else {
            normalizedRanges = ranges;
        }

        const parseToMinutes = (timeStr: string): number => {
            const parts = timeStr.split(':');
            return parseInt(parts[0] || '0', 10) * 60 + parseInt(parts[1] || '0', 10);
        };

        const rangeEntries = normalizedRanges.map(r => {
            const startMin = parseToMinutes(r.start);
            const endMin = parseToMinutes(r.end);
            // 当终点为 "00:00" 时视为清理标志（兼容原清理调用 styleCollapseAxis('00:00')）
            const hasNoRange = (startMin === endMin) || (r.end === '00:00');
            return { startMin, endMin, hasNoRange };
        });

        const rows = Array.from(this.container.querySelectorAll('.fc-timegrid-slots tbody tr:not(.fc-timegrid-slot-hidden)')) as HTMLElement[];
        for (const row of rows) {
            const labelCell = row.querySelector('.fc-timegrid-slot-label') as HTMLElement;
            if (labelCell) {
                const timeStr = labelCell.getAttribute('data-time') || '';
                if (!timeStr) continue;

                const rowMin = parseToMinutes(timeStr);
                const normalizedRowMin = rowMin % 1440;

                let isCollapsed = false;
                for (const entry of rangeEntries) {
                    if (entry.hasNoRange) continue;
                    if (entry.startMin < entry.endMin) {
                        if (normalizedRowMin >= entry.startMin && normalizedRowMin < entry.endMin) {
                            isCollapsed = true;
                            break;
                        }
                    } else if (entry.startMin > entry.endMin) {
                        if (normalizedRowMin >= entry.startMin || normalizedRowMin < entry.endMin) {
                            isCollapsed = true;
                            break;
                        }
                    }
                }

                if (isCollapsed) {
                    labelCell.setAttribute('title', i18n('clickToCollapseThisPeriod') || '点击折叠该时段');
                    labelCell.classList.add('calendar-collapse-axis-grey');
                } else {
                    labelCell.removeAttribute('title');
                    labelCell.classList.remove('calendar-collapse-axis-grey');
                    labelCell.classList.remove('calendar-collapse-axis-hovered');
                }
            }
        }
    }

    /**
     * 更新或渲染拖拽调整折叠时段边界的手柄
     */
    private async updateDragHandle() {
        if (this.disposed) return;
        const settings = await this.plugin.loadSettings();
        if (this.disposed) return;
        const isTimeGrid = this.calendar && this.calendar.view && this.calendar.view.type.startsWith('timeGrid');
        const isCollapseEnabled = settings.calendarCollapseTimeRange === true;

        // 仅在展开状态、启用折叠配置、时间网格视图下才展示手柄
        if (!isTimeGrid || !isCollapseEnabled || this.isCollapseTimeRangeTemp) {
            if (this.dragHandleEl) {
                this.dragHandleEl.remove();
                this.dragHandleEl = null;
            }
            return;
        }

        const collapseEnd = settings.calendarCollapseEndTime || '08:00';
        const formattedTime = this.formatTimeForSelector(collapseEnd);

        const slotsTable = this.container.querySelector('.fc-timegrid-slots table');
        const labelTd = this.container.querySelector(`.fc-timegrid-slots td.fc-timegrid-slot-label[data-time="${formattedTime}"]`) as HTMLElement;
        const slotRow = labelTd ? labelTd.closest('tr') : null;

        if (!slotsTable || !slotRow) {
            if (this.dragHandleEl) {
                this.dragHandleEl.remove();
                this.dragHandleEl = null;
            }
            return;
        }

        const slotsParent = slotsTable.parentElement;
        if (!slotsParent) return;

        // 如果手柄 DOM 尚未创建，在此创建并初始化事件
        if (!this.dragHandleEl) {
            this.dragHandleEl = document.createElement('div');
            this.dragHandleEl.className = 'calendar-collapse-drag-handle';

            this.dragHandleEl.style.position = 'absolute';
            this.dragHandleEl.style.width = '24px';
            this.dragHandleEl.style.height = '14px';
            this.dragHandleEl.style.borderRadius = '7px';
            this.dragHandleEl.style.color = 'var(--b3-theme-on-primary)';
            this.dragHandleEl.style.cursor = 'ns-resize';
            this.dragHandleEl.style.display = 'flex';
            this.dragHandleEl.style.alignItems = 'center';
            this.dragHandleEl.style.justifyContent = 'center';
            this.dragHandleEl.style.boxShadow = '0 2px 4px rgba(0,0,0,0.15)';
            this.dragHandleEl.style.zIndex = '100';

            this.dragHandleEl.innerHTML = getDragHandleIcon(10);

            // 加入提示
            this.dragHandleEl.classList.add('ariaLabel');
            this.dragHandleEl.setAttribute('aria-label', i18n('dragToAdjustCollapseRange') || '拖拽调整隐藏时间段');

            // 鼠标按下，开始监听拖拽事件
            this.dragHandleEl.addEventListener('mousedown', (e: MouseEvent) => {
                e.stopPropagation();
                e.preventDefault();
                this.isDraggingCollapseEnd = true;

                // 获取当前网格所有带时间轴标签行的 top 与高度数据
                const rows = Array.from(this.container.querySelectorAll('.fc-timegrid-slots tbody tr:not(.fc-timegrid-slot-hidden)')) as HTMLElement[];
                const rowCoords = rows.map(r => {
                    const labelTd = r.querySelector('.fc-timegrid-slot-label') as HTMLElement;
                    const rect = r.getBoundingClientRect();
                    return {
                        element: r,
                        time: labelTd ? (labelTd.getAttribute('data-time') || '') : '',
                        top: rect.top,
                        height: rect.height
                    };
                }).filter(r => r.time !== '');

                const handleMove = (moveEvent: MouseEvent) => {
                    if (!this.isDraggingCollapseEnd) return;

                    const currentY = moveEvent.clientY;
                    // 找出距离当前鼠标 Y 轴最近的行
                    let closestRow = rowCoords[0];
                    let minDiff = Math.abs(rowCoords[0].top - currentY);

                    for (const r of rowCoords) {
                        const diff = Math.abs(r.top - currentY);
                        if (diff < minDiff) {
                            minDiff = diff;
                            closestRow = r;
                        }
                    }

                    if (closestRow) {
                        const newTime = closestRow.time.substring(0, 5); // 截取 HH:MM
                        // 动态更新手柄 DOM 的 top 位置
                        const parentRect = slotsParent.getBoundingClientRect();
                        const rowRect = closestRow.element.getBoundingClientRect();
                        const topPos = rowRect.top - parentRect.top;

                        if (this.dragHandleEl) {
                            this.dragHandleEl.style.top = `${topPos - 7}px`;
                        }

                        // 实时更新灰色区域轴的覆盖渲染
                        this.styleCollapseAxis(newTime);
                    }
                };

                const handleUp = async (upEvent: MouseEvent) => {
                    stopTracking();

                    // 拖拽释放时，决定最终的时间刻度
                    const currentY = upEvent.clientY;
                    let closestRow = rowCoords[0];
                    let minDiff = Math.abs(rowCoords[0].top - currentY);
                    for (const r of rowCoords) {
                        const diff = Math.abs(r.top - currentY);
                        if (diff < minDiff) {
                            minDiff = diff;
                            closestRow = r;
                        }
                    }

                    if (closestRow) {
                        const finalTime = closestRow.time.substring(0, 5); // HH:MM
                        // 保存配置
                        const settings = await this.plugin.loadSettings();
                        settings.calendarCollapseEndTime = finalTime;
                        await this.plugin.saveSettings(settings);

                        // 广播更新提醒
                        const event = new CustomEvent('reminderSettingsUpdated', { detail: settings });
                        window.dispatchEvent(event);

                        pushMsg(i18n('calendarCollapseRangeUpdated', { time: finalTime }) || `折叠时间范围已更新为 00:00 - ${finalTime}`);

                        // 仅更新视觉样式和手柄位置，不调用 applyCollapseState 以避免触发 FullCalendar 重绘和误折叠
                        await this.styleCollapseAxis(finalTime);

                        // 更新手柄到最终行位置
                        if (this.dragHandleEl) {
                            const parentRect = slotsParent.getBoundingClientRect();
                            const rowRect = closestRow.element.getBoundingClientRect();
                            const topPos = rowRect.top - parentRect.top;
                            this.dragHandleEl.style.top = `${topPos - 7}px`;
                        }
                    }
                };

                const removeMove = this.lifecycle.listen(document, 'mousemove', handleMove);
                const removeUp = this.lifecycle.listen(document, 'mouseup', handleUp);
                const stopTracking = this.lifecycle.addCleanup(() => {
                    removeMove(); removeUp();
                    this.isDraggingCollapseEnd = false;
                });
            });

            slotsParent.appendChild(this.dragHandleEl);
        }

        // 计算正确的定位并将拖拽手柄移到特定刻度线
        const parentRect = slotsParent.getBoundingClientRect();
        const rowRect = slotRow.getBoundingClientRect();
        const topPos = rowRect.top - parentRect.top;

        const labelCell = slotRow.querySelector('.fc-timegrid-slot-label') as HTMLElement;
        const labelWidth = labelCell ? labelCell.offsetWidth : 60;

        this.dragHandleEl.style.top = `${topPos - 7}px`;
        this.dragHandleEl.style.left = `${labelWidth - 12}px`;
    }

    private formatTimeForSelector(timeStr: string): string {
        const parts = timeStr.split(':');
        const h = parts[0].padStart(2, '0');
        const m = (parts[1] || '00').padStart(2, '0');
        return `${h}:${m}:00`;
    }

    /**
     * 应用当前的折叠状态并修改 FullCalendar 配置
     */
    private async applyCollapseState() {
        if (this.disposed) return;
        const todayStartTime = await this.getTodayStartTime();
        if (this.disposed) return;
        const settings = await this.plugin.loadSettings();
        if (this.disposed) return;
        const collapseStart = settings.calendarCollapseStartTime || '00:00';
        const collapseEnd = settings.calendarCollapseEndTime || '08:00';

        const hiddenTimeRanges = this.computeHiddenTimeRanges(
            todayStartTime,
            this.isCollapseTimeRangeTemp,
            this.isTopCollapseTemp,
            this.isBottomCollapseTemp,
            collapseStart,
            collapseEnd
        );

        // 保存当前滚动位置，以便在不需要主动跳转时恢复
        const scroller = this.container.querySelector('.fc-timegrid-slots')?.closest('.fc-scroller') as HTMLElement;
        const savedScrollTop = scroller ? scroller.scrollTop : null;

        if (this.calendar) {
            // slotMinTime/slotMaxTime 保持不变，仅切换原生 hiddenTimeRanges
            this.calendar.setOption('hiddenTimeRanges', hiddenTimeRanges);
        }

        await this.handleCollapseUI();
        if (this.disposed) return;

        // setOption 触发的是异步重绘，重绘后再做一次 UI 收尾（置灰轴/手柄/tooltip）
        this.lifecycle.frame(() => {
            this.lifecycle.timeout(() => {
                this.handleCollapseUI();
            }, 50);
        });

        // 仅在底部仍折叠时才主动滚动到可见区首行；
        // 展开底部段（00:00-03:00）时保持当前滚动位置，避免错误跳转。
        const shouldScrollToVisibleStart = this.isCollapseTimeRangeTemp && this.isBottomCollapseTemp;
        if (shouldScrollToVisibleStart) {
            // 可见区首行：顶部段折叠时为 collapseEnd，否则为逻辑天起始时间
            const visibleStartTime = this.isTopCollapseTemp ? collapseEnd : todayStartTime;
            if (this.calendar) {
                this.calendar.setOption('scrollTime', visibleStartTime);
            }
            this.lifecycle.frame(() => {
                this.lifecycle.timeout(() => {
                    try {
                        this.calendar.scrollToTime(visibleStartTime);
                    } catch (e) {
                        // ignore
                    }
                }, 50);
            });
        } else if (savedScrollTop !== null) {
            this.lifecycle.frame(() => {
                this.lifecycle.timeout(() => {
                    try {
                        if (scroller) {
                            scroller.scrollTop = savedScrollTop;
                        }
                    } catch (e) {
                        // ignore
                    }
                }, 50);
            });
        }
    }

    private async addItemByBlockId(blockId: string, startDate: Date, isAllDay: boolean) {
        try {
            const block = await getBlockByID(blockId);
            if (!block) return;

            const reminderData = await getAllReminders(this.plugin);
            const dateStr = getLocalDateString(startDate);
            const timeStr = isAllDay ? "" : startDate.toLocaleTimeString(getLocaleTag(), { hour: '2-digit', minute: '2-digit', hour12: false });

            // 获取块继承的项目、分组、分类（同块右键新建任务逻辑）
            let inheritedProjectId: string | undefined = undefined;
            let inheritedCategoryId: string | undefined = undefined;
            let inheritedGroupId: string | undefined = undefined;
            let inheritedMilestoneId: string | undefined = undefined;
            try {
                if (this.plugin && typeof (this.plugin as any).getInheritedProjectAndGroup === 'function') {
                    const inherited = await (this.plugin as any).getInheritedProjectAndGroup(blockId);
                    if (inherited) {
                        inheritedProjectId = inherited.projectId;
                        inheritedCategoryId = inherited.categoryId;
                        inheritedGroupId = inherited.groupId;
                        inheritedMilestoneId = inherited.milestoneId;
                    }
                }
            } catch (e) {
                // 忽略继承检测失败
            }

            const reminderId = window.Lute?.NewNodeID?.() || `reminder_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
            let title = block.content || i18n('unnamedNote') || '未命名任务';
            if (title.length > 100) title = title.substring(0, 100) + '...';

            const newReminder: any = {
                id: reminderId,
                title: title.trim(),
                blockId: blockId,
                docId: block.root_id || (block.type === 'd' ? block.id : null),
                date: dateStr,
                time: timeStr,
                kanbanStatus: 'doing', // 拖动块新建任务，默认添加进行中看板状态
                createdAt: new Date().toISOString(),
                createdTime: new Date().toISOString(),
                completed: false
            };
            if (inheritedProjectId) newReminder.projectId = inheritedProjectId;
            if (inheritedCategoryId) newReminder.categoryId = inheritedCategoryId;
            if (inheritedGroupId) newReminder.customGroupId = inheritedGroupId;
            if (inheritedMilestoneId) newReminder.milestoneId = inheritedMilestoneId;

            reminderData[reminderId] = newReminder;
            await saveReminders(this.plugin, reminderData);
            await updateBindBlockAtrrs(blockId, this.plugin);
        } catch (error) {
            console.error('addItemByBlockId failed:', error);
            showMessage(i18n('createFailed') || '创建失败');
        }
    }

    private async showCreateSubtaskDialog(calendarEvent: any) {
        // 获取父任务ID
        let parentId = calendarEvent.extendedProps?.originalId || calendarEvent.id;

        // 获取父任务数据
        const reminderData = await getAllReminders(this.plugin);
        const parentReminder = reminderData[parentId];

        if (!parentReminder) {
            showMessage(i18n("reminderNotExist") || "任务不存在");
            return;
        }

        // 计算默认日期
        const today = getLogicalDateString();
        const startDate = parentReminder.date;
        const endDate = parentReminder.endDate || parentReminder.date;

        let defaultDate: string;

        // 判断是否是跨日任务
        const isCrossDay = startDate !== endDate;

        if (isCrossDay) {
            // 跨日任务：检查今天是否在时间段内
            if (today >= startDate && today <= endDate) {
                // 今天日期在任务时间段内，自动填充今日日期
                defaultDate = today;
            } else if (startDate > today) {
                // 任务开始时间晚于今天（未来任务），填充起始日期
                defaultDate = startDate;
            } else {
                // 任务结束时间早于今天（过去任务），填充结束日期
                defaultDate = endDate;
            }
        } else {
            // 非跨日任务（单日任务）
            if (startDate >= today) {
                // 任务日期在今天或未来，使用任务日期
                defaultDate = startDate;
            } else {
                // 任务日期在过去，使用今天日期
                defaultDate = today;
            }
        }

        // 计算最大排序值，以便将新任务放在末尾
        const allReminders = Object.values<Pick<ReminderItem, 'sort'>>(reminderData);
        const maxSort = allReminders.reduce((max, r) => Math.max(max, r.sort || 0), 0);
        const defaultSort = maxSort + 10000;

        // 处理时间段继承
        let defaultTime: string | undefined = undefined;
        let timeRangeOptions: { isTimeRange: boolean; endDate?: string; endTime?: string } | undefined = undefined;

        // 如果父任务有时间设置
        if (parentReminder.time) {
            defaultTime = parentReminder.time;

            // 如果是单日任务且有结束时间，则继承时间段设置
            if (!isCrossDay && parentReminder.endTime) {
                timeRangeOptions = {
                    isTimeRange: true,
                    endDate: defaultDate,
                    endTime: parentReminder.endTime
                };
            }
        }

        const dialog = new QuickReminderDialog(
            defaultDate, // 计算后的默认日期
            defaultTime, // 继承父任务时间
            async () => { // onSaved - optimistic update
                this.refreshEvents();
                window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'calendar' } }));
            },
            timeRangeOptions, // 时间段选项（单日任务继承父任务时间段）
            { // options
                defaultParentId: parentReminder.id,
                defaultProjectId: parentReminder.projectId,
                defaultCategoryId: parentReminder.categoryId,
                defaultPriority: parentReminder.priority || 'none',
                // 自动填充父任务的自定义分组与状态
                defaultCustomGroupId: parentReminder.customGroupId || undefined,
                defaultStatus: parentReminder.kanbanStatus || undefined,
                defaultMilestoneId: parentReminder.milestoneId || undefined,
                plugin: this.plugin,
                defaultTitle: '', // 子任务标题默认为空
                defaultSort: defaultSort
            }
        );
        // 保留默认回调行为（QuickReminderDialog 内部仍会在后台保存并触发 reminderUpdated）
        dialog.show();
    }

    private async showParentTaskDialog(calendarEvent: any) {
        const parentId = calendarEvent.extendedProps?.parentId;
        if (!parentId) {
            showMessage(i18n("noParentTask") || "没有父任务");
            return;
        }

        // 获取父任务数据
        const reminderData = await getAllReminders(this.plugin);
        const parentTask = reminderData[parentId];

        if (!parentTask) {
            showMessage(i18n("parentTaskNotExist") || "父任务不存在");
            return;
        }

        // 判断是否是重复任务实例
        const isInstanceEdit = calendarEvent.extendedProps?.isRepeated || false;
        const instanceDate = calendarEvent.extendedProps?.date;

        const parentDialog = new QuickReminderDialog(
            isInstanceEdit ? instanceDate : parentTask.date,
            parentTask.time,
            undefined,
            parentTask.endDate ? {
                isTimeRange: true,
                endDate: parentTask.endDate,
                endTime: parentTask.endTime
            } : undefined,
            {
                reminder: parentTask,
                mode: 'edit',
                plugin: this.plugin,
                isInstanceEdit: isInstanceEdit,
                instanceDate: isInstanceEdit ? instanceDate : undefined,
                onSaved: async () => {
                    // 父任务保存后刷新日历
                    await this.refreshEvents();
                    // 触发全局刷新事件
                    window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'calendar' } }));
                }
            }
        );
        parentDialog.show();
    }
}
