import { setTaskMetadataText, renderTaskMetadataText } from "../render/taskMetadataIcons";
import { saveExcludedTaskInstance } from "../../utils/taskInstanceActions";
import { TaskActionUndo, getTaskStatusUndoMessage } from "../../utils/taskActionUndo";
import { duplicateTaskTree } from "../../utils/taskDuplication";
import {
    getTaskNotePreviewText,
    resolveExpandedInstanceNoteFields,
} from "../../utils/taskNoteStorage";
import { colorWithOpacity, generateRandomColor } from "../../utils/uiUtils";
import { applyProjectTagColor } from "../../utils/projectTagColor";
import { getLuteInstance } from "../../utils/luteSingleton";
import { TaskHierarchyIndex } from '../../utils/taskHierarchy';
import { CompletedSubtaskCollapseState } from '../../utils/completedSubtaskCollapse';
import { LongPressTaskDrag, type TaskDragPoint } from '../../utils/longPressTaskDrag';
import { createTaskCompletedTimeElement, updateTaskCompletedTimeElement } from '../render/taskCompletedTimeElement';
import { ViewLifecycle } from '../../utils/viewLifecycle';
import { showMessage, confirm, Menu, Dialog, Constants, openEmoji, platformUtils } from "siyuan";


import { refreshSql, getBlockByID, updateBindBlockAtrrs, openBlock, addBlockProjectId, pushMsg } from "../../api";
import { i18n } from "../../pluginInstance";
import { getLocalDateString, getLocalDateTimeString, compareDateStrings, getLogicalDateString, getRelativeDateString, getLocaleTag } from "../../utils/dateUtils";
import { CategoryManager } from "../dataManager/categoryManager";
import { ProjectManager, type GroupTabCountMode, type CustomGroupStatusDisplayMode, type KanbanMilestoneFilterState, type Milestone, type ProjectGroup } from "../dataManager/projectManager";
import { PomodoroTimer } from "./PomodoroTimer";
import { PomodoroManager } from "../dataManager/pomodoroManager";
import { PomodoroRecordManager, type PomodoroStats } from "../dataManager/pomodoroRecord";
import {
    generateRepeatInstances,
    generateRepeatInstancesWithFutureGuarantee,
    getRepeatDescription,
    getDaysDifference,
    addDaysToDate,
    generateSubtreeInstances,
    getRepeatInstanceOriginalKey,
    isRepeatInstanceCompleted,
    getRepeatInstanceCompletedTime,
    setRepeatInstanceCompletion,
    setRepeatInstanceOverride,
    patchRepeatInstanceState,
    parseReminderInstanceId,
    getRepeatInstanceState,
    getInstanceField
} from "../dataManager/repeatUtils";
import { createCompletedRemindersForDeletion, showDeleteRepeatTaskDialog } from "../../utils/repeatTaskDeletion";
import { getSolarDateLunarString } from "../../utils/lunarUtils";
import { QuickReminderDialog } from "../dialog/QuickReminderDialog";
import { SubtasksDialog } from "../dialog/SubtasksDialog";
import { buildQuickDateMenuItems, openQuickDateEditDialog } from "../menu/QuickDateMenu";
import { createStatusMenuIcon } from "../menu/StatusMenu";
import { BlockBindingDialog } from "../dialog/BlockBindingDialog";
import { DidaLocalMoveError, DidaTagSyncError, DidaTransferCancelled, canCreateDidaSubtasks, canSetDidaTaskParent, getAllReminders, getEditableSubscriptionProjectIds, isWritableSubscriptionType, saveReminders, loadSubscriptions, syncSubscription, deleteSubscriptionReminderTask, deleteDidaSubscriptionTasks, setDidaSubscriptionTaskParent } from '../../utils/icsSubscription';
import { collectTaskDeletionIds } from '../../utils/taskTreeDeletion';
import { VipManager } from "../vip/vip";

import { PasteTaskDialog } from "../dialog/PasteTaskDialog";
import { ProjectDialog } from "../dialog/ProjectDialog";
import { showProjectStatsDialog } from "../dialog/ProjectStatsDialog";
import { showManageGroupsDialog } from "../dialog/ManageGroupsDialog";
import { showManageKanbanStatusesDialog } from "../dialog/ManageStatusesDialog";
import { showAddTaskReminderTimeDialog } from "../dialog/AddTaskReminderTimeDialog";
import { showManageTagsDialog } from "../dialog/ManageTagsDialog";
import { showManageMilestonesDialog } from "../dialog/ManageMilestonesDialog";
import { getFrontend, getBackend } from "siyuan";
import { createPomodoroStartSubmenu } from "@/utils/pomodoroPresets";
import { SortMenuDialog } from "../dialog/SortMenuDialog";
import { SortCriterion, getSortCriterionName } from "../../utils/sortConfig";
import { shouldTreatStartDateOnlyAsOverdue } from "../../utils/startDateOverdue";
import { shouldSkipReminderOnDate, type HolidayData } from "../../utils/reminderSkipDate";
import { TaskRenderer } from "../render/TaskRenderer";
import { renderTaskTitleContent } from '../render/taskTitleContent';
import { ProjectFolderManager, FolderKanbanSettings } from "../dataManager/projectFolderManager";
interface KanbanSortConfigProjectData {
    sortRule?: string;
    sortOrder?: 'asc' | 'desc';
    sortCriteria?: SortCriterion[];
}

interface ProjectKanbanViewOptions {
    aggregateProjectIds?: string[];
    aggregateTitle?: string;
    folderId?: string;
    hideMoreButton?: boolean;
}

interface AggregateProjectContext {
    project: any;
    activeGroups: any[];
    activeGroupIds: Set<string>;
}

interface AggregateGroupTarget {
    projectId: string;
    customGroupId: string | null;
}

export class ProjectKanbanView {
    private readonly lifecycle = new ViewLifecycle();
    private disposed: boolean = false;
    public container: HTMLElement;
    public plugin: any;
    public projectId: string;
    public project: any;
    private viewOptions: ProjectKanbanViewOptions;
    public isAggregateView: boolean = false;
    public aggregateProjectIds: string[] = [];
    private aggregateProjectIdSet: Set<string> = new Set();
    private aggregateProjectContext: Map<string, AggregateProjectContext> = new Map();
    private aggregateGroupTargetMap: Map<string, AggregateGroupTarget> = new Map();
    public aggregateTitle: string = '';
    private hideTopMoreButton: boolean = false;
    public categoryManager: CategoryManager;
    public projectManager: ProjectManager;
    private currentSort: string = 'priority';
    private currentSortCriteria: SortCriterion[] = [{ method: 'priority', order: 'desc' }];
    private kanbanMode: 'status' | 'custom' | 'list' = 'status';
    private currentSortOrder: 'asc' | 'desc' = 'desc';
    private doneSort: string = 'completedTime';
    private doneSortOrder: 'asc' | 'desc' = 'desc';
    public tasks: any[] = [];
    private isDragging: boolean = false;
    private draggedTask: any = null;
    private draggedElement: HTMLElement | null = null;
    private mobileTaskDrag: LongPressTaskDrag<any> | null = null;
    private dragScrollIntervalId: number | null = null;
    private lastDragTime: number = 0;
    private lastDragClientX: number | null = null;
    private lastDragClientY: number | null = null;
    // 当前正在拖拽的分组ID（用于分组管理对话框的拖拽排序）
    public draggedGroupId: string | null = null;
    private draggedGroupTabId: string | null = null;
    // 当前显示的分组拖拽指示器（绝对定位在 container 内）
    public _groupDropIndicator: HTMLElement | null = null;
    // 拖拽时用于 setDragImage 的克隆元素（用于预览整个 group-item）
    public _groupDragImageEl: HTMLElement | null = null;
    // 自定义分组列拖拽时的指示器（列间插入指示）
    private _columnDropIndicator: HTMLElement | null = null;
    private sortButton: HTMLButtonElement;
    private doneSortButton: HTMLButtonElement;
    private isLoading: boolean = false;
    private searchKeyword: string = '';
    private searchInput: HTMLInputElement;
    private collapsedTasks: Set<string> = new Set();
    // 当前视图的手动选择优先于历史 fold；刷新或切换筛选时保留。
    private taskCollapseOverrides = new Map<string, boolean>();
    private completedSubtaskCollapse = new CompletedSubtaskCollapseState();
    // 临时保存要在下一次渲染后恢复的父任务折叠状态
    private _preserveCollapsedTasks: Set<string> | null = null;

    // 增量加载：每批渲染的顶层任务数量
    private pageSize: number = 30;
    // 存储各任务列表已加载的批次数，用于刷新后保持滚动深度
    private pageIndexMap: { [status: string]: number } = {};
    // 触底增量加载的 IntersectionObserver 清理函数
    private scrollLoadCleanups: Map<HTMLElement, () => void> = new Map();

    // 自定义分组子分组折叠状态跟踪，key 为 "groupId-status" 格式
    private collapsedStatusGroups: Set<string> = new Set();
    private expandedStatusGroups: Set<string> = new Set();

    // 指示器状态跟踪
    private currentIndicatorType: 'none' | 'sort' | 'parentChild' = 'none';
    private currentIndicatorTarget: HTMLElement | null = null;
    private currentIndicatorPosition: 'top' | 'bottom' | 'middle' | null = null;

    // 全局番茄钟管理器
    private pomodoroManager = PomodoroManager.getInstance();
    private pomodoroRecordManager: PomodoroRecordManager; // Add property

    // 上一次选择的任务状态（用于记住新建任务时的默认选择）
    private lastSelectedStatus: string | null = null;
    // 上一次选择的自定义分组（用于记住新建任务时的默认分组）
    private lastSelectedCustomGroupId: string | null = null;
    // 防抖加载与滚动状态保存
    private _debounceTimer: any = null;
    private _debounceDelay: number = 250; // ms
    private _pendingLoadPromise: Promise<void> | null = null;
    private _pendingLoadResolve: (() => void) | null = null;
    // 勾选完成后的延迟移列定时器（用于先展示完成态再移动到已完成列）
    private completionMoveTimers: Map<string, number> = new Map();
    private completionTabsRenderTimer?: number;

    // 用于临时保存滚动状态，避免界面刷新重置滚动条
    private _savedScrollState: {
        containerScrollLeft: number;
        columnScrollTopMap: { [key: string]: number };
    } | null = null;

    // 看板实例ID，用于区分事件来源
    private kanbanInstanceId: string = `kanban_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    private projectTabDropController?: AbortController;

    // 记录最后一次渲染的模式和项目ID，用于判断是否需要全量清空
    private _lastRenderMode: string | null = null;
    public _lastRenderedProjectId: string | null = null;

    // 缓存的任务数据
    private reminderData: any = null;

    // 标记是否已应用过默认的折叠策略（避免后续操作重复应用）
    private _defaultCollapseApplied: boolean = false;

    // 当前项目的看板状态配置
    public kanbanStatuses: import('../dataManager/projectManager').KanbanStatus[] = [];

    // 看板列宽度记忆（key 为列标识，value 为宽度 px）
    private columnWidths: Map<string, number> = new Map();

    // 多选模式状态
    private isMultiSelectMode: boolean = false;
    private isBatchDeletingTasks = false;
    // 选中的任务ID集合
    public selectedTaskIds: Set<string> = new Set();
    // 批量操作工具栏元素
    private batchToolbar: HTMLElement | null = null;
    // 筛选标签集合
    private selectedFilterTags: Set<string> = new Set();
    // 筛选里程碑集合 (groupId -> Set of milestoneIds)
    private selectedFilterMilestones: Map<string, Set<string>> = new Map();
    // 按状态列/分组记录多选模式，默认使用单选。
    private multiSelectMilestoneFilters: Set<string> = new Set();
    private milestoneFiltersLoaded = false;
    // 串行保存，避免快速切换后较早的写入覆盖最新选择；关闭视图也不取消保存。
    private milestoneFilterSaveQueue: Promise<void> = Promise.resolve();
    private isFilterActive: boolean = false;
    private selectedDateFilters: Set<string> = new Set();
    private filterButton: HTMLButtonElement;
    private filterDropdownMenu: HTMLElement | null = null;
    // 上一次点击的任务ID（用于Shift多选范围）
    private lastClickedTaskId: string | null = null;
    public milestoneMap: Map<string, any> = new Map();
    // 里里程碑分组折叠状态
    public collapsedMilestoneGroups: Set<string> = new Set();
    private readonly milestoneFilterGroups = new Map<string, Pick<ProjectGroup, 'id' | 'name' | 'milestones' | 'visibleStatusIds'>>();
    // 状态看板只显示当前状态中仍有匹配任务的已归档里程碑。
    private readonly archivedMilestonesByStatus = new Map<string, Set<string>>();

    public lute: any;
    private showCompletedSubtasks: boolean = true; // 是否显示已完成的子任务
    public showTaskCategories: boolean = true; // 是否显示任务分类
    public clipTitleToOneLine: boolean = false; // 是否将任务标题限制在一行显示
    private hideEmptyStatusBars: boolean = false; // 是否隐藏没有任务的状态栏/分组
    public hideNoDoingGroups: boolean = false; // 是否隐藏没有进行中任务的分组
    public hideNoTodayGroups: boolean = false; // 是否隐藏没有今日任务的分组
    private hasCustomGroups: boolean = false; // 当前项目是否存在未归档分组
    private displayShowCompletedSubtasksCheckbox: HTMLInputElement | null = null;
    private displayShowTaskCategoriesCheckbox: HTMLInputElement | null = null;
    private displayClipTitleToOneLineCheckbox: HTMLInputElement | null = null;
    private displayHideEmptyStatusBarsCheckbox: HTMLInputElement | null = null;
    private displayHideNoDoingGroupsCheckbox: HTMLInputElement | null = null;
    private displayHideNoTodayGroupsCheckbox: HTMLInputElement | null = null;
    public manageGroupsHideNoDoingCheckbox: HTMLInputElement | null = null;
    public manageGroupsHideNoTodayCheckbox: HTMLInputElement | null = null;
    private customGroupTabsMode: boolean = false; // 自定义分组看板是否使用页签显示
    private groupTabCountMode: GroupTabCountMode = 'unfinished';
    private displayGroupTabCountSelect: HTMLSelectElement | null = null;
    private displayCustomGroupStatusModeSelect: HTMLSelectElement | null = null;
    private activeCustomGroupTabId: string | null = null; // 当前选中的分组页签
    private statusTabsMode: boolean = false; // 状态看板是否使用页签显示
    private activeStatusTabId: string | null = null; // 当前选中的状态页签
    private activeGroupStatusTabIds = new Map<string, string>(); // 各分组在当前视图中选中的状态页签
    private activeStatusGroupTabIds = new Map<string, string>(); // 各状态在当前视图中选中的分组页签
    private reminderSkipSettings: any = {};
    private reminderSkipHolidayData: HolidayData = {};

    constructor(container: HTMLElement, plugin: any, projectId: string, options: ProjectKanbanViewOptions = {}) {
        this.container = container;
        this.plugin = plugin;
        this.pomodoroRecordManager = PomodoroRecordManager.getInstance(this.plugin); // Initialization
        this.projectId = projectId;
        this.viewOptions = options;
        this.aggregateProjectIds = Array.isArray(options.aggregateProjectIds)
            ? Array.from(new Set(options.aggregateProjectIds.filter(Boolean)))
            : [];
        this.isAggregateView = !!options.folderId || this.aggregateProjectIds.length > 0;
        this.aggregateProjectIdSet = new Set(this.aggregateProjectIds);
        this.aggregateTitle = options.aggregateTitle || '';
        this.hideTopMoreButton = options.hideMoreButton === true || this.isAggregateView;
        this.categoryManager = CategoryManager.getInstance(this.plugin);
        this.projectManager = ProjectManager.getInstance(this.plugin);

        // 使用插件全局共享的 Lute 实例
        this.lute = getLuteInstance();

        this.initializeAsync();
    }

    /**
     * 根据任务的日期和时间计算其“逻辑日期”（考虑一天起始时间设置）
     */
    private static getTaskLogicalDate(date?: string, time?: string): string {
        if (!date) return getLogicalDateString();
        if (time) {
            try {
                return getLogicalDateString(new Date(date + 'T' + time));
            } catch (e) {
                return date;
            }
        }
        return date;
    }

    // 实例包装，保持现有实例调用不变
    private getTaskLogicalDate(date?: string, time?: string): string {
        return (this.constructor as typeof ProjectKanbanView).getTaskLogicalDate(date, time);
    }

    private isProjectInCurrentView(projectId?: string | null): boolean {
        if (!projectId) return false;
        return this.isAggregateView ? this.aggregateProjectIdSet.has(projectId) : projectId === this.projectId;
    }

    private editableSubscriptionProjectIds: Set<string> = new Set();

    private isProjectWritableForCreate(project: any): boolean {
        return Boolean(project && (!project.isSubscription || this.editableSubscriptionProjectIds.has(project.id)));
    }

    private getDefaultProjectIdForCreate(): string {
        if (this.isAggregateView) {
            const firstNormalId = this.aggregateProjectIds.find(projectId => {
                const context = this.aggregateProjectContext.get(projectId);
                const proj = context?.project || this.projectManager.getProjectById(projectId);
                return this.isProjectWritableForCreate(proj);
            });
            return firstNormalId || this.aggregateProjectIds[0] || '';
        }
        return this.projectId;
    }

    private get canCreateTask(): boolean {
        if (!this.isAggregateView) {
            return this.isProjectWritableForCreate(this.project);
        }
        return this.aggregateProjectIds.some(projectId => {
            const context = this.aggregateProjectContext.get(projectId);
            const proj = context?.project || this.projectManager.getProjectById(projectId);
            return this.isProjectWritableForCreate(proj);
        });
    }

    private getAggregateProjectName(projectId: string): string {
        const project = this.aggregateProjectContext.get(projectId)?.project || this.projectManager.getProjectById(projectId);
        return project?.title || project?.name || projectId;
    }

    private getAggregateSafeId(value: string): string {
        return String(value || 'empty').replace(/[^a-zA-Z0-9_-]/g, '_');
    }

    public getAggregateGroupId(projectId: string, groupId?: string | null): string {
        const normalizedGroupId = groupId || 'ungrouped';
        return `agg_${this.getAggregateSafeId(projectId)}_${this.getAggregateSafeId(normalizedGroupId)}`;
    }

    public getTaskRealProjectId(task: any): string | undefined {
        return this.isAggregateView ? (task?.__realProjectId || task?.projectId) : task?.projectId;
    }

    public getTaskRealCustomGroupId(task: any): string | null {
        if (!task) return null;
        const raw = this.isAggregateView && Object.prototype.hasOwnProperty.call(task, '__realCustomGroupId')
            ? task.__realCustomGroupId
            : task.customGroupId;
        return raw === undefined || raw === '' || raw === 'ungrouped' ? null : raw;
    }

    public resolveAggregateGroupTarget(groupId?: string | null): AggregateGroupTarget | null {
        if (!this.isAggregateView || !groupId) return null;
        return this.aggregateGroupTargetMap.get(groupId) || null;
    }

    private refreshAggregateProjectContext(projectData: any): void {
        if (!this.isAggregateView) return;

        this.aggregateProjectContext.clear();
        this.aggregateGroupTargetMap.clear();
        this.aggregateProjectIds = this.aggregateProjectIds.filter(projectId => projectData?.[projectId]);
        this.aggregateProjectIdSet = new Set(this.aggregateProjectIds);

        this.aggregateProjectIds.forEach(projectId => {
            const project = projectData?.[projectId];
            if (!project) return;

            const activeGroups = Array.isArray(project.customGroups)
                ? project.customGroups.filter((group: any) => !group?.archived)
                : [];
            const activeGroupIds = new Set(activeGroups.map((group: any) => group.id).filter(Boolean));
            this.aggregateProjectContext.set(projectId, {
                project,
                activeGroups,
                activeGroupIds
            });
        });
    }

    private createAggregateGroup(projectId: string, sourceGroup?: any | null): any {
        const context = this.aggregateProjectContext.get(projectId);
        const project = context?.project;
        const projectName = this.getAggregateProjectName(projectId);
        const hasRealGroups = !!context && context.activeGroups.length > 0;
        const realGroupId = sourceGroup?.id || null;
        const id = this.getAggregateGroupId(projectId, realGroupId);
        const name = realGroupId
            ? `${projectName}/${sourceGroup.name || realGroupId}`
            : (hasRealGroups ? `${projectName}/${i18n('ungrouped') || '未分组'}` : projectName);

        this.aggregateGroupTargetMap.set(id, {
            projectId,
            customGroupId: realGroupId
        });

        return {
            ...(sourceGroup || {}),
            id,
            name,
            color: sourceGroup?.color || project?.color || this.projectManager.getProjectColor(projectId),
            icon: sourceGroup?.icon || project?.icon || '',
            sort: sourceGroup?.sort ?? (hasRealGroups ? Number.MAX_SAFE_INTEGER : 0),
            milestones: sourceGroup?.milestones || project?.milestones || [],
            __realProjectId: projectId,
            __realCustomGroupId: realGroupId
        };
    }

    private getAggregateTaskGroupId(task: any): string | undefined {
        if (!this.isAggregateView) return task?.customGroupId;
        const projectId = this.getTaskRealProjectId(task);
        if (!projectId || !this.aggregateProjectIdSet.has(projectId)) return undefined;

        const context = this.aggregateProjectContext.get(projectId);
        const realGroupId = this.getTaskRealCustomGroupId(task);
        if (context?.activeGroups.length && realGroupId && context.activeGroupIds.has(realGroupId)) {
            return this.getAggregateGroupId(projectId, realGroupId);
        }

        return this.getAggregateGroupId(projectId, null);
    }

    private toViewTask(task: any): any {
        if (!this.isAggregateView || !task) return task;

        const viewTask = {
            ...task,
            __realProjectId: task.projectId,
            __realCustomGroupId: task.customGroupId
        };
        const viewGroupId = this.getAggregateTaskGroupId(viewTask);
        if (viewGroupId) {
            viewTask.customGroupId = viewGroupId;
        } else {
            delete viewTask.customGroupId;
        }
        return viewTask;
    }

    public async getProjectCustomGroupsForView(): Promise<any[]> {
        if (!this.isAggregateView) {
            return this.projectManager.getProjectCustomGroups(this.projectId);
        }

        const groups: any[] = [];
        this.aggregateGroupTargetMap.clear();

        this.aggregateProjectIds.forEach(projectId => {
            const context = this.aggregateProjectContext.get(projectId);
            if (!context) return;

            if (context.activeGroups.length === 0) {
                groups.push(this.createAggregateGroup(projectId, null));
                return;
            }

            context.activeGroups
                .sort((a: any, b: any) => (a.sort || 0) - (b.sort || 0))
                .forEach((group: any) => groups.push(this.createAggregateGroup(projectId, group)));

            const hasUngroupedTasks = this.tasks.some(task => {
                if (this.getTaskRealProjectId(task) !== projectId) return false;
                const realGroupId = this.getTaskRealCustomGroupId(task);
                return !realGroupId || !context.activeGroupIds.has(realGroupId);
            });

            const ungroupedId = this.getAggregateGroupId(projectId, null);
            if (hasUngroupedTasks || (this.kanbanMode !== 'status' && this.hasUngroupedMilestoneFilter(ungroupedId))) {
                groups.push(this.createAggregateGroup(projectId, null));
            }
        });

        return groups;
    }

    public isTaskInCurrentView(task: any): boolean {
        return this.isProjectInCurrentView(this.getTaskRealProjectId(task));
    }

    private buildStatusDropUpdates(status: string, task?: any): { kanbanStatus: string, projectId?: string } {
        const updates: { kanbanStatus: string, projectId?: string } = { kanbanStatus: status };
        if (this.isAggregateView) {
            const projectId = this.getTaskRealProjectId(task) || this.getDefaultProjectIdForCreate();
            if (projectId) updates.projectId = projectId;
        } else {
            updates.projectId = this.projectId;
        }
        return updates;
    }

    private resolveCreateDefaults(defaultCustomGroupId?: string | null, parentTask?: any): { projectId: string; customGroupId?: string | null } {
        if (parentTask) {
            return {
                projectId: this.getTaskRealProjectId(parentTask) || this.getDefaultProjectIdForCreate(),
                customGroupId: this.getTaskRealCustomGroupId(parentTask)
            };
        }

        if (this.isAggregateView) {
            const groupTarget = this.resolveAggregateGroupTarget(defaultCustomGroupId);
            if (groupTarget) {
                return {
                    projectId: groupTarget.projectId,
                    customGroupId: groupTarget.customGroupId
                };
            }
        }

        return {
            projectId: this.getDefaultProjectIdForCreate(),
            customGroupId: defaultCustomGroupId
        };
    }

    private async refreshReminderSkipDateContext(): Promise<void> {
        try {
            this.reminderSkipSettings = typeof this.plugin?.loadSettings === 'function'
                ? await this.plugin.loadSettings()
                : this.plugin?.settings || {};
        } catch (error) {
            console.warn("[Kanban] Failed to load reminder skip settings:", error);
            this.reminderSkipSettings = this.plugin?.settings || {};
        }

        try {
            this.reminderSkipHolidayData = await this.plugin?.loadHolidayData?.() || {};
        } catch (error) {
            console.warn("[Kanban] Failed to load holiday data:", error);
            this.reminderSkipHolidayData = {};
        }
    }




    public normalizeGroupVisibleStatusIds(rawStatusIds: any): string[] {
        if (!Array.isArray(rawStatusIds)) return [];
        const validStatusIdSet = new Set(this.kanbanStatuses.map(status => status.id));
        const normalized: string[] = [];
        rawStatusIds.forEach((statusId: any) => {
            if (typeof statusId === 'string' && validStatusIdSet.has(statusId) && !normalized.includes(statusId)) {
                normalized.push(statusId);
            }
        });
        return normalized;
    }

    private getVisibleStatusesForGroup(group: any): import('../dataManager/projectManager').KanbanStatus[] {
        // 未分组始终显示所有状态
        if (!group || group.id === 'ungrouped') {
            return this.kanbanStatuses;
        }

        // 未配置或配置为空时，按兼容逻辑显示全部状态
        const visibleStatusIds = this.normalizeGroupVisibleStatusIds(group.visibleStatusIds);
        if (visibleStatusIds.length === 0) {
            return this.kanbanStatuses;
        }

        const visibleSet = new Set(visibleStatusIds);
        const visibleStatuses = this.kanbanStatuses.filter(status => visibleSet.has(status.id));
        return visibleStatuses.length > 0 ? visibleStatuses : this.kanbanStatuses;
    }

    private isStatusVisibleForGroup(group: any, statusId: string): boolean {
        return this.getVisibleStatusesForGroup(group).some(status => status.id === statusId);
    }

    private hasDoingTasks(tasks: any[]): boolean {
        return tasks.some(task => !task.completed && this.getTaskStatus(task) === 'doing');
    }

    private hasTodayTasks(tasks: any[], todayStr: string): boolean {
        return tasks.some(task =>
            task.date && compareDateStrings(this.getTaskLogicalDate(task.date, task.time), todayStr) === 0
        );
    }

    private shouldDisplayGroupBySettings(
        tasks: any[],
        todayStr: string,
        options: { skipDoingCheck?: boolean } = {}
    ): boolean {
        if (this.hideNoDoingGroups && !options.skipDoingCheck && !this.hasDoingTasks(tasks)) {
            return false;
        }

        if (this.hideNoTodayGroups && !this.hasTodayTasks(tasks, todayStr)) {
            return false;
        }

        return true;
    }

    public syncGroupVisibilityCheckboxes(): void {
        const checkboxRefs = [
            ['displayHideNoDoingGroupsCheckbox', this.hideNoDoingGroups],
            ['displayHideNoTodayGroupsCheckbox', this.hideNoTodayGroups],
            ['manageGroupsHideNoDoingCheckbox', this.hideNoDoingGroups],
            ['manageGroupsHideNoTodayCheckbox', this.hideNoTodayGroups]
        ] as const;

        checkboxRefs.forEach(([key, checked]) => {
            const checkbox = this[key];
            if (checkbox && checkbox.isConnected) {
                checkbox.checked = checked;
            } else {
                this[key] = null;
            }
        });
    }

    private syncDisplaySettingsCheckboxes(): void {
        const checkboxRefs = [
            ['displayShowCompletedSubtasksCheckbox', this.showCompletedSubtasks],
            ['displayShowTaskCategoriesCheckbox', this.showTaskCategories],
            ['displayClipTitleToOneLineCheckbox', this.clipTitleToOneLine],
            ['displayHideEmptyStatusBarsCheckbox', this.hideEmptyStatusBars],
        ] as const;

        checkboxRefs.forEach(([key, checked]) => {
            const checkbox = this[key];
            if (checkbox && checkbox.isConnected) {
                checkbox.checked = checked;
            } else {
                this[key] = null;
            }
        });

        this.syncGroupVisibilityCheckboxes();
        if (this.displayGroupTabCountSelect?.isConnected) {
            this.displayGroupTabCountSelect.value = this.groupTabCountMode;
        }
        if (this.displayCustomGroupStatusModeSelect?.isConnected) {
            this.syncCustomGroupStatusDisplaySelect();
        }
    }

    public async saveGroupVisibilitySettings(hideNoDoingGroups: boolean, hideNoTodayGroups: boolean): Promise<void> {
        this.hideNoDoingGroups = hideNoDoingGroups;
        this.hideNoTodayGroups = hideNoTodayGroups;

        if (this.isAggregateView) {
            if (this.project) {
                this.project.hideNoDoingGroups = hideNoDoingGroups;
                this.project.hideNoTodayGroups = hideNoTodayGroups;
            }
            await this.saveFolderKanbanSetting({ hideNoDoingGroups, hideNoTodayGroups });
            this.syncGroupVisibilityCheckboxes();
            return;
        }

        const projectData = await this.plugin.loadProjectData() || {};
        if (projectData[this.projectId]) {
            projectData[this.projectId].hideNoDoingGroups = hideNoDoingGroups;
            projectData[this.projectId].hideNoTodayGroups = hideNoTodayGroups;
            await this.plugin.saveProjectData(projectData);
        }

        if (this.project) {
            this.project.hideNoDoingGroups = hideNoDoingGroups;
            this.project.hideNoTodayGroups = hideNoTodayGroups;
        }

        this.syncGroupVisibilityCheckboxes();
    }

    private async getCustomGroupById(groupId: string | null): Promise<any | null> {
        if (!groupId) return null;
        try {
            const groups = await this.getProjectCustomGroupsForView();
            return groups.find((group: any) => group.id === groupId) || null;
        } catch (error) {
            console.warn("[Kanban] Failed to get groups:", error);
            return null;
        }
    }

    /**
     * 当任务拖入目标分组时，如果当前状态在目标分组被隐藏，则返回一个可见的回退状态
     */
    private async getFallbackStatusForGroupDrop(task: any, targetGroupId: string | null): Promise<string | null> {
        if (!task || !targetGroupId) return null;

        const targetGroup = await this.getCustomGroupById(targetGroupId);
        if (!targetGroup) return null;

        const currentStatus = this.getTaskStatus(task);
        if (this.isStatusVisibleForGroup(targetGroup, currentStatus)) {
            return null;
        }

        const visibleStatuses = this.getVisibleStatusesForGroup(targetGroup);
        if (!visibleStatuses.length) return null;

        const fallbackStatus = visibleStatuses.find(status => status.id !== 'completed') || visibleStatuses[0];
        if (!fallbackStatus || fallbackStatus.id === currentStatus) return null;

        return fallbackStatus.id;
    }

    private async buildCustomGroupDropUpdates(task: any, targetGroupId: string | null): Promise<{ customGroupId: string | null, projectId: string, kanbanStatus?: string }> {
        const groupTarget = this.resolveAggregateGroupTarget(targetGroupId);
        const updates: { customGroupId: string | null, projectId: string, kanbanStatus?: string } = {
            customGroupId: this.isAggregateView ? (groupTarget?.customGroupId ?? null) : targetGroupId,
            projectId: this.isAggregateView
                ? (groupTarget?.projectId || this.getTaskRealProjectId(task) || this.getDefaultProjectIdForCreate())
                : this.projectId
        };
        const fallbackStatus = await this.getFallbackStatusForGroupDrop(task, targetGroupId);
        if (fallbackStatus) {
            updates.kanbanStatus = fallbackStatus;
        }
        return updates;
    }

    private async initializeAsync() {
        if (this.disposed) return;
        await Promise.all([this.categoryManager.initialize(), this.loadProject()]);
        if (this.disposed) return;

        await Promise.all([this.loadKanbanMode(), this.loadKanbanSortConfig()]);
        if (this.disposed) return;

        this.initUI();
        await this.loadTasks();
        if (this.disposed) return;

        // 监听提醒更新事件（使用防抖加载以避免频繁重绘导致滚动重置）
        // 只有外部触发的事件才重新加载任务
        this.lifecycle.listen(window, 'reminderUpdated', (e: CustomEvent) => {
            const detail = e.detail || {};
            // 如果是自己触发的更新，忽略
            if (detail?.source === this.kanbanInstanceId) {
                return;
            }

            // 若事件携带项目信息，则只在“影响当前项目”时刷新
            const projectId = detail?.projectId;
            const oldProjectId = detail?.oldProjectId;
            const newProjectId = detail?.newProjectId;
            const hasProjectHints = projectId !== undefined || oldProjectId !== undefined || newProjectId !== undefined;
            if (hasProjectHints) {
                const affectsCurrentProject = [projectId, oldProjectId, newProjectId].some(pid => this.isProjectInCurrentView(pid));
                if (!affectsCurrentProject) {
                    return;
                }
            }

            // loadTasks 会在防抖后读取最新数据，通知阶段只失效快照，避免每条通知重复合并订阅任务。
            this.reminderData = null;
            void this.queueLoadTasks(detail.taskUndo ? 0 : undefined);
        });

        // 全局/项目级显示设置变更后刷新当前看板配置
        this.lifecycle.listen(window, 'projectUpdated', async (e: CustomEvent) => {
            const detail = e.detail || {};
            const affectsCurrentProject = this.isProjectInCurrentView(detail?.projectId);
            const affectsAllProjectDisplaySettings = detail?.projectKanbanDisplaySettingsUpdated === true;
            if (!affectsCurrentProject && !affectsAllProjectDisplaySettings) {
                return;
            }

            await this.loadProject();
            if (this.disposed) return;
            this.syncDisplaySettingsCheckboxes();
            await this.queueLoadTasks();
        });

        this.lifecycle.listen(window, 'reminderSettingsUpdated', async () => {
            await this.checkVip();
            await this.queueLoadTasks();
        });

        // 监听键盘事件，支持 Esc 退出多选模式
        this.lifecycle.listen(document, 'keydown', (e: KeyboardEvent) => {
            if (e.key === 'Escape' && this.isMultiSelectMode) {
                this.toggleMultiSelectMode();
            }
        });

        this.checkVip();
    }

    public async loadProject() {
        try {
            const folderId = this.viewOptions?.folderId;
            const folderManager = folderId ? ProjectFolderManager.getInstance(this.plugin) : undefined;
            const [settings, editableSubscriptionProjectIds, projectData] = await Promise.all([
                typeof this.plugin?.loadSettings === 'function' ? this.plugin.loadSettings() : this.plugin?.settings || {},
                getEditableSubscriptionProjectIds(this.plugin),
                this.plugin.loadProjectData(),
                folderManager?.initialize(),
            ]);
            this.reminderSkipSettings = settings || {};
            this.editableSubscriptionProjectIds = editableSubscriptionProjectIds;
            if (this.isAggregateView) {
                this.refreshAggregateProjectContext(projectData || {});
                const firstProject = this.aggregateProjectIds.length > 0
                    ? projectData?.[this.aggregateProjectIds[0]]
                    : null;
                // 从文件夹加载持久化的看板设置
                let folderKanbanSettings: FolderKanbanSettings | undefined;
                if (folderManager && folderId) {
                    const folder = folderManager.getFolderById(folderId);
                    folderKanbanSettings = folder?.kanbanSettings;
                }
                this.project = {
                    ...(firstProject || {}),
                    id: this.projectId,
                    name: this.aggregateTitle || this.viewOptions.folderId || i18n('projectKanban') || '项目看板',
                    title: this.aggregateTitle || this.viewOptions.folderId || i18n('projectKanban') || '项目看板',
                    categoryId: firstProject?.categoryId,
                    // 文件夹看板设置覆盖项目设置
                    ...(folderKanbanSettings || {}),
                    // 聚合看板的筛选独立保存，不继承首个项目的筛选。
                    milestoneFilterState: folderKanbanSettings?.milestoneFilterState
                };
            } else {
                this.project = projectData[this.projectId];
            }
            if (!this.milestoneFiltersLoaded) {
                this.restoreMilestoneFilters(this.project?.milestoneFilterState);
                this.milestoneFiltersLoaded = true;
            }
            // 加载显示已完成子任务设置，默认为true
            if (this.project && typeof this.project.showCompletedSubtasks === 'boolean') {
                this.showCompletedSubtasks = this.project.showCompletedSubtasks;
            } else {
                this.showCompletedSubtasks = settings.projectKanbanShowCompletedSubtasks !== false;
            }
            if (this.project && typeof this.project.showTaskCategories === 'boolean') {
                this.showTaskCategories = this.project.showTaskCategories;
            } else {
                this.showTaskCategories = settings.projectKanbanShowTaskCategories !== false;
            }
            if (this.project && typeof this.project.clipTitleToOneLine === 'boolean') {
                this.clipTitleToOneLine = this.project.clipTitleToOneLine;
            } else {
                this.clipTitleToOneLine = settings.projectKanbanClipTitleToOneLine === true;
            }
            if (this.project && typeof this.project.hideEmptyStatusBars === 'boolean') {
                this.hideEmptyStatusBars = this.project.hideEmptyStatusBars;
            } else {
                this.hideEmptyStatusBars = false;
            }
            if (this.project && typeof this.project.hideNoDoingGroups === 'boolean') {
                this.hideNoDoingGroups = this.project.hideNoDoingGroups;
            } else {
                this.hideNoDoingGroups = false;
            }
            if (this.project && typeof this.project.hideNoTodayGroups === 'boolean') {
                this.hideNoTodayGroups = this.project.hideNoTodayGroups;
            } else {
                this.hideNoTodayGroups = false;
            }
            const customGroups = await this.getProjectCustomGroupsForView();
            this.hasCustomGroups = customGroups.some((group: any) => !group.archived);
            this.customGroupTabsMode = !!this.project?.customGroupTabsMode;
            const groupTabCountMode = this.project?.groupTabCountMode;
            this.groupTabCountMode = groupTabCountMode === 'doing' || groupTabCountMode === 'all'
                ? groupTabCountMode
                : 'unfinished';
            this.activeCustomGroupTabId = typeof this.project?.activeCustomGroupTabId === 'string'
                ? this.project.activeCustomGroupTabId
                : null;
            this.statusTabsMode = !!this.project?.statusTabsMode;
            this.activeStatusTabId = typeof this.project?.activeStatusTabId === 'string'
                ? this.project.activeStatusTabId
                : null;
            if (!this.project) {
                throw new Error(i18n('projectNotExist'));
            }
        } catch (error) {
            console.error("Load project failed", error);
            showMessage(i18n('loadProjectFailed'));
        }
    }

    private async loadKanbanMode() {
        try {
            // 使用项目管理器的方法来获取看板模式
            const projectManager = this.projectManager;
            if (this.isAggregateView) {
                // 优先从文件夹设置加载看板模式
                let folderKanbanMode: 'status' | 'custom' | 'list' | undefined;
                if (this.viewOptions.folderId) {
                    const folderManager = ProjectFolderManager.getInstance(this.plugin);
                    const folder = folderManager.getFolderById(this.viewOptions.folderId);
                    folderKanbanMode = folder?.kanbanSettings?.kanbanMode;
                }
                const firstProjectId = this.getDefaultProjectIdForCreate();
                this.kanbanMode = folderKanbanMode
                    || (firstProjectId ? await projectManager.getProjectKanbanMode(firstProjectId) : 'status');

                const statusMap = new Map<string, import('../dataManager/projectManager').KanbanStatus>();
                const projectStatuses = await Promise.all(this.aggregateProjectIds.map(id => projectManager.getProjectKanbanStatuses(id)));
                for (const statuses of projectStatuses) {
                    statuses.forEach(status => {
                        if (!statusMap.has(status.id)) {
                            statusMap.set(status.id, { ...status });
                        }
                    });
                }
                this.kanbanStatuses = Array.from(statusMap.values()).sort((a, b) => (a.sort || 0) - (b.sort || 0));
                if (this.kanbanStatuses.length === 0) {
                    this.kanbanStatuses = this.projectManager.getDefaultKanbanStatuses();
                }
            } else {
                [this.kanbanMode, this.kanbanStatuses] = await Promise.all([
                    projectManager.getProjectKanbanMode(this.projectId),
                    projectManager.getProjectKanbanStatuses(this.projectId),
                ]);
            }
        } catch (error) {
            console.error("Failed to load kanban mode:", error);
            this.kanbanMode = 'status';
            // 使用默认状态配置
            this.kanbanStatuses = this.projectManager.getDefaultKanbanStatuses();
        }

        // 加载列宽度记忆
        await this.loadColumnWidths();
    }

    private async loadColumnWidths(): Promise<void> {
        try {
            if (this.viewOptions?.folderId) {
                const folderManager = ProjectFolderManager.getInstance(this.plugin);
                await folderManager.initialize();
                const folder = folderManager.getFolderById(this.viewOptions.folderId);
                const saved = folder?.kanbanSettings?.columnWidths;
                if (saved) {
                    this.columnWidths = new Map(Object.entries(saved));
                    return;
                }
            }
        } catch (error) {
            console.warn("Failed to load saved column widths:", error);
        }
        this.columnWidths = new Map();
    }

    private async saveColumnWidth(columnKey: string, width: number): Promise<void> {
        this.columnWidths.set(columnKey, width);
        if (!this.viewOptions?.folderId) return;
        try {
            const widthsObj = Object.fromEntries(this.columnWidths);
            await this.saveFolderKanbanSetting({ columnWidths: widthsObj });
        } catch (error) {
            console.warn("Failed to save column widths:", error);
        }
    }

    private async removeColumnWidth(columnKey: string): Promise<void> {
        this.columnWidths.delete(columnKey);
        if (!this.viewOptions?.folderId) return;
        try {
            const widthsObj = Object.fromEntries(this.columnWidths);
            await this.saveFolderKanbanSetting({ columnWidths: widthsObj });
        } catch (error) {
            console.warn("Failed to save column widths:", error);
        }
    }

    private async setKanbanMode(newMode: 'status' | 'custom' | 'list') {
        try {
            this.kanbanMode = newMode;

            // 使用项目管理器保存看板模式
            if (!this.isAggregateView) {
                await this.projectManager.setProjectKanbanMode(this.projectId, newMode);
            } else {
                await this.saveFolderKanbanSetting({ kanbanMode: newMode });
            }

            // 更新下拉选择框选中状态
            this.updateModeSelect();

            // 触发自定义事件来更新管理按钮显示状态
            this.container.dispatchEvent(new CustomEvent('kanbanModeChanged'));

            // 使用防抖加载并保存/恢复滚动位置
            this.captureScrollState();
            await this.queueLoadTasks();

            const modeMap: { [key: string]: string } = {
                'status': i18n('taskStatus'),
                'custom': i18n('customGroup'),
                'list': i18n('taskList')
            };
            const modeName = modeMap[newMode] || newMode;
            showMessage(i18n('switchedToModeKanbanTemplate').replace('${mode}', modeName));
        } catch (error) {
            console.error("Failed to switch Kanban mode", error);
            showMessage(i18n('switchKanbanModeFailed'));
        }
    }

    private interactionBlocker = (e: Event) => {
        if (this.plugin.vip.isVip) return;

        // 允许在升级提示框内的点击和交互
        const target = e.target as HTMLElement;
        if (target && typeof target.closest === 'function' && target.closest('.vip-upgrade-prompt')) {
            return;
        }

        e.stopPropagation();
        e.preventDefault();
    };

    private async checkVip() {
        if (this.disposed) return;
        const status = await VipManager.checkAndUpdateVipStatus(this.plugin);
        if (this.disposed) return;
        this.plugin.vip.isVip = status.isVip;
        this.plugin.vip.expireDate = status.expireDate;

        const isVip = this.plugin.vip.isVip;
        const overlay = this.container.querySelector('.vip-mask-overlay');
        const prompt = this.container.querySelector('.vip-upgrade-prompt');

        if (isVip) {
            if (overlay) overlay.remove();
            if (prompt) prompt.remove();

            // 移除事件拦截
            const eventsToBlock = ['click', 'mousedown', 'mouseup', 'mousemove', 'dblclick', 'contextmenu', 'wheel', 'touchstart', 'touchmove', 'touchend', 'keydown', 'keyup'];
            eventsToBlock.forEach(eventType => {
                this.container.removeEventListener(eventType, this.interactionBlocker, true);
            });
            return;
        }

        // 显示遮罩层和升级提示
        this.showVipUpgradePrompt();
    }

    private showVipUpgradePrompt() {
        this.container.style.position = 'relative';

        // 1. 透明遮罩层，阻断所有点击
        let overlay = this.container.querySelector('.vip-mask-overlay') as HTMLElement;
        if (!overlay) {
            overlay = document.createElement('div');
            overlay.className = 'vip-mask-overlay';
            overlay.style.cssText = `
                position: absolute;
                top: 0;
                left: 0;
                width: 100%;
                height: 100%;
                background: rgba(255, 255, 255, 0.01);
                z-index: 10;
                cursor: not-allowed;
            `;
            this.container.appendChild(overlay);
        }

        // 2. 居中的升级提示卡片
        let prompt = this.container.querySelector('.vip-upgrade-prompt') as HTMLElement;
        if (!prompt) {
            prompt = document.createElement('div');
            prompt.className = 'vip-upgrade-prompt';
            prompt.style.cssText = `
                position: absolute;
                top: 50%;
                left: 50%;
                transform: translate(-50%, -50%);
                background: var(--b3-theme-surface);
                color: var(--b3-theme-on-surface);
                padding: 24px 40px;
                border-radius: 12px;
                box-shadow: var(--b3-dialog-shadow);
                border: 1px solid var(--b3-theme-primary-light);
                z-index: 10;
                display: flex;
                flex-direction: column;
                align-items: center;
                gap: 16px;
                cursor: pointer;
                transition: transform 0.2s ease;
            `;
            prompt.innerHTML = `
                <div style="font-size: 40px;">👑</div>
                <div style="font-weight: bold; font-size: 18px; color: var(--b3-theme-primary);">
                    ${i18n('vipOnlyFeature')}
                </div>
                <div style="font-size: 14px; opacity: 0.8; text-align: center;">
                    ${i18n('upgradeToVipTip')}
                </div>
                <button class="b3-button b3-button--text" style="padding: 8px 24px; font-weight: bold;">
                    ${i18n('upgradeNow')}
                </button>
            `;

            prompt.addEventListener('mouseenter', () => {
                prompt.style.transform = 'translate(-50%, -52%)';
            });
            prompt.addEventListener('mouseleave', () => {
                prompt.style.transform = 'translate(-50%, -50%)';
            });
            prompt.addEventListener('click', () => {
                if (this.plugin && typeof this.plugin.openVipDialog === 'function') {
                    this.plugin.openVipDialog();
                }
            });
            this.container.appendChild(prompt);
        }

        // 添加事件拦截器，防止用户删除 DOM 后直接使用
        const eventsToBlock = ['click', 'mousedown', 'mouseup', 'mousemove', 'dblclick', 'contextmenu', 'wheel', 'touchstart', 'touchmove', 'touchend', 'keydown', 'keyup'];
        eventsToBlock.forEach(eventType => {
            this.container.addEventListener(eventType, this.interactionBlocker, true);
        });
    }

    private updateModeSelect() {
        const modeSelect = this.container.querySelector('.kanban-mode-select') as HTMLSelectElement;
        if (modeSelect) {
            modeSelect.value = this.kanbanMode;
        }
    }

    public async showManageGroupsDialog() {
        showManageGroupsDialog(this);
    }

    public async showManageKanbanStatusesDialog() {
        showManageKanbanStatusesDialog(this);
    }

    public async showManageTagsDialog(projectId: string = this.projectId) {
        await showManageTagsDialog(this, projectId);
    }

    public async showManageMilestonesDialog(groupId?: string) {
        showManageMilestonesDialog(this, groupId);
    }

    private async setTaskMilestone(task: any, milestoneId: string | null) {
        try {
            const reminderData = await this.getReminders();

            // 如果是重复实例，修改实例的里程碑
            if (task.isRepeatInstance && task.originalId) {
                const originalReminder = reminderData[task.originalId];
                if (originalReminder) {
                    setRepeatInstanceOverride(originalReminder, task.date, 'milestoneId', milestoneId || undefined);

                    await saveReminders(this.plugin, reminderData);

                    // 乐观更新
                    const localTask = this.tasks.find(t => t.id === task.id);
                    if (localTask) {
                        if (milestoneId) localTask.milestoneId = milestoneId;
                        else delete localTask.milestoneId;
                    }

                    this.queueLoadTasks();
                    window.dispatchEvent(new CustomEvent('reminderUpdated'));
                    showMessage(i18n('milestoneSaved'));
                }
            } else if (reminderData[task.id]) {
                // 普通任务或原始周期事件
                if (milestoneId) {
                    reminderData[task.id].milestoneId = milestoneId;
                } else {
                    delete reminderData[task.id].milestoneId;
                }

                await saveReminders(this.plugin, reminderData);

                // 乐观更新
                const localTask = this.tasks.find(t => t.id === task.id);
                if (localTask) {
                    if (milestoneId) localTask.milestoneId = milestoneId;
                    else delete localTask.milestoneId;
                }

                this.queueLoadTasks();
                window.dispatchEvent(new CustomEvent('reminderUpdated'));
                showMessage(i18n('milestoneSaved'));
            }
        } catch (error) {
            console.error("Set task milestone failed", error);
            showMessage(i18n('updateTaskFailed'));
        }
    }

    private async buildMilestoneMap() {
        this.milestoneMap.clear();
        this.milestoneFilterGroups.clear();
        try {
            const projectData = await this.plugin.loadProjectData() || {};
            const projectIds = this.isAggregateView ? this.aggregateProjectIds : [this.projectId];

            for (const projectId of projectIds) {
                const project = projectData[projectId];
                if (!project) continue;
                const projectGroups: ProjectGroup[] = project.customGroups || [];
                const projectName = project.title || project.name || projectId;
                const defaultGroup = {
                    id: 'ungrouped',
                    name: i18n('defaultMilestones') || '默认里程碑',
                    milestones: project.milestones as Milestone[] | undefined
                };
                for (const group of [defaultGroup, ...projectGroups]) {
                    for (const ms of group.milestones || []) {
                        this.milestoneMap.set(ms.id, { name: ms.name, icon: ms.icon, blockId: ms.blockId, startTime: ms.startTime, endTime: ms.endTime, archived: ms.archived });
                    }
                    if ('archived' in group && group.archived) continue;
                    const id = this.isAggregateView ? this.getAggregateGroupId(projectId, group.id) : group.id;
                    this.milestoneFilterGroups.set(id, {
                        ...group,
                        id,
                        name: this.isAggregateView ? `${projectName}/${group.name}` : group.name
                    });
                }
            }
        } catch (error) {
            console.error("Build milestone map failed", error);
        }
    }



    private initUI() {
        this.container.classList.add('TN-project-kanban-view');
        this.container.innerHTML = '';

        // 创建工具栏
        const toolbar = document.createElement('div');
        toolbar.className = 'project-kanban-toolbar';
        this.container.appendChild(toolbar);

        // 项目标题
        const titleContainer = document.createElement('div');
        titleContainer.className = 'project-kanban-title';

        const titleEl = document.createElement('h2');
        titleEl.textContent = this.project?.title || i18n('projectKanban');
        titleEl.style.cssText = `
            margin: 0;
            font-size: 18px;
            font-weight: 600;
            color: var(--b3-theme-on-background);
        `;

        // 如果项目有关联的笔记ID，添加点击跳转功能
        if (this.project?.blockId) {
            titleEl.style.color = 'var(--b3-protyle-inline-blockref-color)';
            titleEl.style.cursor = 'pointer';
            titleEl.style.textDecoration = 'underline dotted';
            titleEl.style.textDecorationStyle = 'dotted';
            titleEl.classList.add('ariaLabel'); titleEl.setAttribute('aria-label', i18n('clickToJumpToProjectNote'));
            titleEl.setAttribute('data-has-note', 'true');

            titleEl.addEventListener('click', () => {
                this.openProjectNote(this.project.blockId);
            });

        }

        titleContainer.appendChild(titleEl);

        // 项目描述
        if (this.project?.note) {
            const descEl = document.createElement('div');
            descEl.className = 'project-kanban-description';
            descEl.textContent = this.project.note;
            descEl.style.cssText = `
                margin-top: 4px;
                font-size: 14px;
                color: var(--b3-theme-on-surface);
                opacity: 0.8;
            `;
            titleContainer.appendChild(descEl);
        }

        toolbar.appendChild(titleContainer);

        // 控制按钮组
        const controlsGroup = document.createElement('div');
        controlsGroup.className = 'project-kanban-controls';

        // 新建任务按钮
        if (this.canCreateTask) {
            const addTaskBtn = document.createElement('button');
            addTaskBtn.className = 'b3-button b3-button--primary';
            addTaskBtn.innerHTML = `<svg class="b3-button__icon"><use xlink:href="#iconAdd"></use></svg> ${i18n('newTask')}`;
            addTaskBtn.addEventListener('click', () => this.showCreateTaskDialog());
            controlsGroup.appendChild(addTaskBtn);

            const pasteTaskBtn = document.createElement('button');
            pasteTaskBtn.className = 'b3-button';
            pasteTaskBtn.innerHTML = `<svg class="b3-button__icon"><use xlink:href="#iconTNPaste"></use></svg> ${i18n('pasteNew')}`;
            pasteTaskBtn.addEventListener('click', () => this.showPasteTaskDialog(undefined, undefined, undefined, true));
            controlsGroup.appendChild(pasteTaskBtn);
        }

        // 排序按钮
        this.sortButton = document.createElement('button');
        this.sortButton.className = 'b3-button b3-button--outline';
        this.sortButton.innerHTML = '<svg class="b3-button__icon"><use xlink:href="#iconSort"></use></svg>';
        this.sortButton.addEventListener('click', (e) => this.showSortMenu(e));
        controlsGroup.appendChild(this.sortButton);

        // 筛选按钮
        this.filterButton = document.createElement('button');
        this.filterButton.className = 'b3-button b3-button--outline';
        this.filterButton.innerHTML = '<svg class="b3-button__icon"><use xlink:href="#iconFilter"></use></svg>';
        this.filterButton.addEventListener('click', (e) => this.showFilterMenu(e));
        // 如果有激活的筛选，高亮按钮
        if (this.selectedFilterTags.size > 0) {
            this.filterButton.classList.add('b3-button--primary');
            this.filterButton.classList.remove('b3-button--outline');
        }
        controlsGroup.appendChild(this.filterButton);

        // 显示设置按钮
        const displaySettingsContainer = document.createElement('div');
        displaySettingsContainer.className = 'filter-dropdown-container';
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
        displaySettingsDropdown.style.position = 'absolute';
        displaySettingsDropdown.style.top = '100%';
        displaySettingsDropdown.style.right = '0';
        displaySettingsDropdown.style.zIndex = '1000';
        displaySettingsDropdown.style.backgroundColor = 'var(--b3-theme-background)';
        displaySettingsDropdown.style.border = '1px solid var(--b3-border-color)';
        displaySettingsDropdown.style.borderRadius = '4px';
        displaySettingsDropdown.style.boxShadow = '0 2px 8px rgba(0,0,0,0.15)';
        displaySettingsDropdown.style.minWidth = '220px';
        displaySettingsDropdown.style.padding = '8px';

        // 创建开关项的辅助函数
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
            checkbox.addEventListener('change', () => onChange(checkbox.checked));
            return item;
        };

        // 显示已完成子任务设置
        const showCompletedSubtasksItem = createSwitchItem(i18n("showCompletedSubtasks") || "显示已完成的子任务", this.showCompletedSubtasks, async (checked) => {
            this.showCompletedSubtasks = checked;
            // 保存到项目数据
            const projectData = await this.plugin.loadProjectData() || {};
            if (projectData[this.projectId]) {
                projectData[this.projectId].showCompletedSubtasks = checked;
                await this.plugin.saveProjectData(projectData);
                if (this.project) {
                    this.project.showCompletedSubtasks = checked;
                }
            } else if (this.isAggregateView) {
                await this.saveFolderKanbanSetting({ showCompletedSubtasks: checked });
            }
            await this.queueLoadTasks();
        });
        this.displayShowCompletedSubtasksCheckbox = showCompletedSubtasksItem.querySelector('input') as HTMLInputElement;
        displaySettingsDropdown.appendChild(showCompletedSubtasksItem);

        // 显示任务分类
        const showTaskCategoriesItem = createSwitchItem(i18n("showTaskCategories") || "显示任务分类", this.showTaskCategories, async (checked) => {
            this.showTaskCategories = checked;
            // 保存到项目数据
            const projectData = await this.plugin.loadProjectData() || {};
            if (projectData[this.projectId]) {
                projectData[this.projectId].showTaskCategories = checked;
                await this.plugin.saveProjectData(projectData);
                if (this.project) {
                    this.project.showTaskCategories = checked;
                }
            } else if (this.isAggregateView) {
                await this.saveFolderKanbanSetting({ showTaskCategories: checked });
            }
            await this.queueLoadTasks();
        });
        this.displayShowTaskCategoriesCheckbox = showTaskCategoriesItem.querySelector('input') as HTMLInputElement;
        displaySettingsDropdown.appendChild(showTaskCategoriesItem);

        // 标题限制一行显示
        const clipTitleToOneLineItem = createSwitchItem(i18n("clipTitleToOneLine") || "标题限制一行显示", this.clipTitleToOneLine, async (checked) => {
            this.clipTitleToOneLine = checked;
            // 保存到项目数据
            const projectData = await this.plugin.loadProjectData() || {};
            if (projectData[this.projectId]) {
                projectData[this.projectId].clipTitleToOneLine = checked;
                await this.plugin.saveProjectData(projectData);
                if (this.project) {
                    this.project.clipTitleToOneLine = checked;
                }
            } else if (this.isAggregateView) {
                await this.saveFolderKanbanSetting({ clipTitleToOneLine: checked });
            }
            await this.queueLoadTasks();
        });
        this.displayClipTitleToOneLineCheckbox = clipTitleToOneLineItem.querySelector('input') as HTMLInputElement;
        displaySettingsDropdown.appendChild(clipTitleToOneLineItem);

        // 隐藏没有任务的状态栏
        const hideEmptyStatusBarsItem = createSwitchItem(i18n("hideEmptyStatusBars") || "隐藏没有任务的状态", this.hideEmptyStatusBars, async (checked) => {
            this.hideEmptyStatusBars = checked;
            // 保存到项目数据
            const projectData = await this.plugin.loadProjectData() || {};
            if (projectData[this.projectId]) {
                projectData[this.projectId].hideEmptyStatusBars = checked;
                await this.plugin.saveProjectData(projectData);
                if (this.project) {
                    this.project.hideEmptyStatusBars = checked;
                }
            } else if (this.isAggregateView) {
                await this.saveFolderKanbanSetting({ hideEmptyStatusBars: checked });
            }
            await this.queueLoadTasks();
        });
        this.displayHideEmptyStatusBarsCheckbox = hideEmptyStatusBarsItem.querySelector('input') as HTMLInputElement;
        displaySettingsDropdown.appendChild(hideEmptyStatusBarsItem);

        const shouldShowGroupVisibilitySettings = this.hasCustomGroups || this.hideNoDoingGroups || this.hideNoTodayGroups;
        if (shouldShowGroupVisibilitySettings) {
            const hideNoDoingItem = createSwitchItem(i18n("hideNoDoingGroups") || "隐藏无进行中任务的分组", this.hideNoDoingGroups, async (checked) => {
                await this.saveGroupVisibilitySettings(checked, this.hideNoTodayGroups);
                await this.queueLoadTasks();
            });
            this.displayHideNoDoingGroupsCheckbox = hideNoDoingItem.querySelector('input') as HTMLInputElement;
            displaySettingsDropdown.appendChild(hideNoDoingItem);

            const hideNoTodayItem = createSwitchItem(i18n("hideNoTodayGroups") || "隐藏无今日任务的分组", this.hideNoTodayGroups, async (checked) => {
                await this.saveGroupVisibilitySettings(this.hideNoDoingGroups, checked);
                await this.queueLoadTasks();
            });
            this.displayHideNoTodayGroupsCheckbox = hideNoTodayItem.querySelector('input') as HTMLInputElement;
            displaySettingsDropdown.appendChild(hideNoTodayItem);
            this.syncGroupVisibilityCheckboxes();
        }

        // 自定义分组看板：页签显示模式
        displaySettingsDropdown.appendChild(createSwitchItem(i18n("customGroupTabsMode") || "分组使用页签显示", this.customGroupTabsMode, async (checked) => {
            this.customGroupTabsMode = checked;
            this.syncCustomGroupStatusDisplaySelect();
            if (!checked) {
                this.activeCustomGroupTabId = null;
                this.activeStatusGroupTabIds.clear();
            }
            // 保存到项目数据
            const projectData = await this.plugin.loadProjectData() || {};
            if (projectData[this.projectId]) {
                projectData[this.projectId].customGroupTabsMode = checked;
                if (!checked) {
                    delete projectData[this.projectId].activeCustomGroupTabId;
                }
                await this.plugin.saveProjectData(projectData);
                if (this.project) {
                    this.project.customGroupTabsMode = checked;
                    if (!checked) {
                        delete this.project.activeCustomGroupTabId;
                    }
                }
            } else if (this.isAggregateView) {
                await this.saveFolderKanbanSetting({ customGroupTabsMode: checked });
            }
            // 切换分组页签显示模式时强制重建看板，避免旧的页签 DOM 残留
            const kanbanContainer = this.container.querySelector('.project-kanban-container') as HTMLElement;
            if (kanbanContainer) {
                kanbanContainer.innerHTML = '';
            }
            this._lastRenderMode = null;
            this._lastRenderedProjectId = null;
            await this.queueLoadTasks();
        }));

        const groupTabCountSetting = document.createElement('label');
        groupTabCountSetting.style.cssText = 'display:flex; flex-direction:column; gap:6px; padding:6px 12px;';
        const groupTabCountLabel = document.createElement('span');
        groupTabCountLabel.textContent = i18n('groupTabCountMode');
        const groupTabCountSelect = document.createElement('select');
        groupTabCountSelect.className = 'b3-select';
        const groupTabCountOptions: Array<{ value: GroupTabCountMode; label: string }> = [
            { value: 'doing', label: i18n('groupTabCountDoing') },
            { value: 'unfinished', label: i18n('groupTabCountUnfinished') },
            { value: 'all', label: i18n('groupTabCountAll') }
        ];
        groupTabCountOptions.forEach(({ value, label }) => {
            const option = document.createElement('option');
            option.value = value;
            option.textContent = label;
            groupTabCountSelect.appendChild(option);
        });
        groupTabCountSelect.value = this.groupTabCountMode;
        groupTabCountSelect.addEventListener('change', async () => {
            await this.saveGroupTabCountMode(groupTabCountSelect.value as GroupTabCountMode);
            await this.renderKanban();
        });
        this.displayGroupTabCountSelect = groupTabCountSelect;
        groupTabCountSetting.appendChild(groupTabCountLabel);
        groupTabCountSetting.appendChild(groupTabCountSelect);
        displaySettingsDropdown.appendChild(groupTabCountSetting);

        const groupStatusDisplaySetting = document.createElement('label');
        groupStatusDisplaySetting.style.cssText = 'display:flex; flex-direction:column; gap:6px; padding:6px 12px;';
        const groupStatusDisplayLabel = document.createElement('span');
        groupStatusDisplayLabel.textContent = i18n('customGroupStatusDisplayMode');
        const groupStatusDisplaySelect = document.createElement('select');
        groupStatusDisplaySelect.className = 'b3-select';
        groupStatusDisplaySelect.addEventListener('change', async () => {
            await this.saveCustomGroupStatusDisplayMode(groupStatusDisplaySelect.value as CustomGroupStatusDisplayMode);
            await this.renderKanban();
        });
        this.displayCustomGroupStatusModeSelect = groupStatusDisplaySelect;
        this.syncCustomGroupStatusDisplaySelect();
        groupStatusDisplaySetting.append(groupStatusDisplayLabel, groupStatusDisplaySelect);
        displaySettingsDropdown.appendChild(groupStatusDisplaySetting);

        // 状态看板沿用页签开关；分组看板使用三种状态布局选择。
        const statusTabsSetting = createSwitchItem(i18n("statusTabsMode") || "状态使用页签显示", this.statusTabsMode, async (checked) => {
            this.statusTabsMode = checked;
            if (!checked) {
                this.activeStatusTabId = null;
                this.activeGroupStatusTabIds.clear();
            }
            const projectData = await this.plugin.loadProjectData() || {};
            if (projectData[this.projectId]) {
                projectData[this.projectId].statusTabsMode = checked;
                if (!checked) {
                    delete projectData[this.projectId].activeStatusTabId;
                }
                await this.plugin.saveProjectData(projectData);
                if (this.project) {
                    this.project.statusTabsMode = checked;
                    if (!checked) {
                        delete this.project.activeStatusTabId;
                    }
                }
            } else if (this.isAggregateView) {
                await this.saveFolderKanbanSetting({ statusTabsMode: checked });
            }
            const kanbanContainer = this.container.querySelector('.project-kanban-container') as HTMLElement;
            if (kanbanContainer) {
                kanbanContainer.innerHTML = '';
            }
            this._lastRenderMode = null;
            this._lastRenderedProjectId = null;
            await this.queueLoadTasks();
        });
        displaySettingsDropdown.appendChild(statusTabsSetting);
        const updateStatusDisplaySettings = () => {
            groupStatusDisplaySetting.style.display = this.kanbanMode === 'custom' ? 'flex' : 'none';
            statusTabsSetting.style.display = this.kanbanMode === 'custom' ? 'none' : 'flex';
            this.syncCustomGroupStatusDisplaySelect();
        };
        this.lifecycle.listen(this.container, 'kanbanModeChanged', updateStatusDisplaySettings);
        updateStatusDisplaySettings();

        displaySettingsContainer.appendChild(displaySettingsDropdown);
        controlsGroup.appendChild(displaySettingsContainer);

        // 点击按钮切换下拉菜单显示
        displaySettingsButton.addEventListener('click', (e) => {
            e.stopPropagation();
            const isVisible = displaySettingsDropdown.style.display === 'block';
            displaySettingsDropdown.style.display = isVisible ? 'none' : 'block';
        });

        // 点击外部关闭下拉菜单
        this.lifecycle.listen(document, 'click', () => {
            displaySettingsDropdown.style.display = 'none';
        });

        // 防止下拉菜单内部点击触发全局关闭
        displaySettingsDropdown.addEventListener('click', (e) => e.stopPropagation());

        // 搜索按钮和输入框
        const searchContainer = document.createElement('div');
        searchContainer.className = 'kanban-search-container';
        searchContainer.style.cssText = `
            display: flex;
            align-items: center;
            gap: 4px;
            position: relative;
        `;

        const searchInput = document.createElement('input');
        searchInput.type = 'text';
        searchInput.className = 'b3-text-field search-input';
        searchInput.placeholder = i18n('searchReminders');
        searchInput.style.cssText = `
            width: 0;
            padding: 4px 0;
            border: none;
            transition: all 0.2s ease-in-out;
            opacity: 0;
            visibility: hidden;
            font-size: 14px;
            background: var(--b3-theme-surface);
            color: var(--b3-theme-on-surface);
        `;
        this.searchInput = searchInput;

        const searchBtn = document.createElement('button');
        searchBtn.className = 'b3-button b3-button--outline search-btn';
        searchBtn.innerHTML = '<svg class="b3-button__icon"><use xlink:href="#iconSearch"></use></svg>';
        searchBtn.classList.add('ariaLabel'); searchBtn.setAttribute('aria-label', i18n('searchReminders'));

        searchBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const isHidden = searchInput.style.visibility === 'hidden';
            if (isHidden) {
                searchInput.style.width = '150px';
                searchInput.style.padding = '4px 8px';
                searchInput.style.opacity = '1';
                searchInput.style.visibility = 'visible';
                searchInput.focus();
            } else {
                searchInput.style.width = '0';
                searchInput.style.padding = '4px 0';
                searchInput.style.opacity = '0';
                this.lifecycle.timeout(() => { searchInput.style.visibility = 'hidden'; }, 200);
                if (this.searchKeyword) {
                    this.searchKeyword = '';
                    searchInput.value = '';
                    this.queueLoadTasks();
                }
            }
        });

        searchInput.addEventListener('input', () => {
            this.searchKeyword = searchInput.value.trim();
            this.queueLoadTasks();
        });

        // 点击外部关闭搜索框（如果为空）
        this.lifecycle.listen(document, 'click', (e) => {
            if (!searchContainer.contains(e.target as Node) && !this.searchKeyword && searchInput.style.visibility !== 'hidden') {
                searchInput.style.width = '0';
                searchInput.style.padding = '4px 0';
                searchInput.style.opacity = '0';
                this.lifecycle.timeout(() => { searchInput.style.visibility = 'hidden'; }, 200);
            }
        });

        searchContainer.appendChild(searchInput);
        searchContainer.appendChild(searchBtn);
        controlsGroup.appendChild(searchContainer);

        // 刷新按钮
        const refreshBtn = document.createElement('button');
        refreshBtn.className = 'b3-button b3-button--outline';
        refreshBtn.innerHTML = '<svg class="b3-button__icon"><use xlink:href="#iconRefresh"></use></svg>';
        refreshBtn.classList.add('ariaLabel'); refreshBtn.setAttribute('aria-label', i18n('refresh'));
        refreshBtn.addEventListener('click', async () => {
            // 添加旋转动画到 SVG 图标
            const svgIcon = refreshBtn.querySelector('svg');
            svgIcon?.classList.add('fn__rotate');
            try {
                if (this.project?.isSubscription) {
                    const subData = await loadSubscriptions(this.plugin);
                    const subscription = Object.values(subData.subscriptions || {}).find(
                        (sub: any) => sub.projectId === this.projectId || sub.id === this.project.subscriptionId
                    );
                    if (subscription) {
                        try {
                            const res = await syncSubscription(this.plugin, subscription);
                            if (res && !res.success) {
                                console.error('Auto sync subscription failed on refresh:', res.error);
                            }
                        } catch (err) {
                            console.error('Auto sync subscription threw error on refresh:', err);
                        }
                    }
                }
                // 重新加载项目信息（包括分组信息）
                await this.loadProject();
                // 重新加载任务数据
                await this.getReminders(true);
                // 强制触发看板重绘
                this._lastRenderedProjectId = null;
                this.queueLoadTasks();
                pushMsg(i18n("refreshSuccess"));
            } finally {
                // 移除旋转动画
                svgIcon?.classList.remove('fn__rotate');
            }
        });
        controlsGroup.appendChild(refreshBtn);

        const calendarBtn = document.createElement('button');
        calendarBtn.className = 'b3-button b3-button--outline';
        calendarBtn.innerHTML = '<svg class="b3-button__icon"><use xlink:href="#iconTNCalendar"></use></svg>';
        calendarBtn.classList.add('ariaLabel'); calendarBtn.setAttribute('aria-label', i18n('openCalendarView'));
        calendarBtn.addEventListener('click', () => this.openCalendarForProject());
        controlsGroup.appendChild(calendarBtn);

        // 看板模式选择下拉框
        const modeSelectContainer = document.createElement('div');
        modeSelectContainer.className = 'kanban-mode-select-container';
        modeSelectContainer.style.cssText = `
            position: relative;
            display: inline-block;
        `;

        const modeSelect = document.createElement('select');
        modeSelect.className = 'b3-select kanban-mode-select';
        modeSelect.style.cssText = `
            background: var(--b3-theme-surface);
            border: 1px solid var(--b3-theme-border);
            border-radius: 4px;
            padding: 4px 8px;
            font-size: 14px;
            color: var(--b3-theme-on-surface);
            cursor: pointer;
            min-width: 120px;
        `;

        // 添加选项
        // 添加选项
        const statusOption = document.createElement('option');
        statusOption.value = 'status';
        statusOption.textContent = i18n('statusKanban');
        if (this.kanbanMode === 'status') {
            statusOption.selected = true;
        }
        modeSelect.appendChild(statusOption);

        const customOption = document.createElement('option');
        customOption.value = 'custom';
        customOption.textContent = i18n('customGroupKanban');
        if (this.kanbanMode === 'custom') {
            customOption.selected = true;
        }
        modeSelect.appendChild(customOption);

        const listOption = document.createElement('option');
        listOption.value = 'list';
        listOption.textContent = i18n('taskList');
        if (this.kanbanMode === 'list') {
            listOption.selected = true;
        }
        modeSelect.appendChild(listOption);

        // 切换事件
        modeSelect.addEventListener('change', async () => {
            const newMode = modeSelect.value as 'status' | 'custom' | 'list';
            if (newMode !== this.kanbanMode) {
                await this.setKanbanMode(newMode);
            }
        });

        modeSelectContainer.appendChild(modeSelect);
        controlsGroup.appendChild(modeSelectContainer);

        // 更多设置按钮
        const moreBtn = document.createElement('button');
        moreBtn.className = 'b3-button b3-button--outline';
        moreBtn.classList.add('ariaLabel'); moreBtn.setAttribute('aria-label', i18n('more'));
        moreBtn.innerHTML = '<svg class="b3-button__icon"><use xlink:href="#iconMore"></use></svg>';
        moreBtn.addEventListener('click', async (e) => {
            e.stopPropagation();
            e.preventDefault();
            const menu = new Menu("project-kanban-more-menu");

            menu.addItem({
                icon: "iconTNStatistic",
                label: i18n('viewStatsMenuItem') || "查看统计",
                click: () => {
                    const project = this.project || this.projectManager.getProjectById(this.projectId) || { id: this.projectId, title: i18n("kanbanProjectTitle") };
                    showProjectStatsDialog(this.plugin, project);
                }
            });
            menu.addItem({
                icon: "iconSettings",
                label: i18n('editProject'),
                click: () => {
                    const dialog = new ProjectDialog(this.projectId, this.plugin);
                    dialog.show();
                }
            });

            menu.addItem({
                icon: "iconSettings",
                label: i18n('manageKanbanStatuses'),
                click: () => {
                    this.showManageKanbanStatusesDialog();
                }
            });

            menu.addItem({
                icon: "iconSettings",
                label: i18n('manageCustomGroups'),
                click: () => {
                    this.showManageGroupsDialog();
                }
            });

            menu.addItem({
                icon: "iconSettings",
                label: i18n('manageProjectTags'),
                click: () => {
                    this.showManageTagsDialog();
                }
            });


            menu.addItem({
                icon: "iconSettings",
                label: i18n('manageMilestones'),
                click: () => this.showManageMilestonesDialog()
            });

            // 插件设置
            menu.addItem({
                icon: 'iconSettings',
                label: i18n('pluginSettings'),
                click: () => {
                    try {
                        if (this.plugin && typeof this.plugin.openSetting === 'function') {
                            this.plugin.openSetting();
                        } else {
                            console.warn('plugin.openSetting is not available');
                        }
                    } catch (err) {
                        console.error("Failed to open plugin settings", err);
                    }
                }
            });

            // 显示菜单
            if (e.target instanceof HTMLElement) {
                const rect = e.target.getBoundingClientRect();
                menu.open({
                    x: rect.right,
                    y: rect.bottom + 4
                });
            } else {
                menu.open({
                    x: e.clientX,
                    y: e.clientY
                });
            }
        });
        if (!this.hideTopMoreButton) {
            controlsGroup.appendChild(moreBtn);
        }

        // 多选模式按钮
        const multiSelectBtn = document.createElement('button');
        multiSelectBtn.className = 'b3-button b3-button--outline';
        multiSelectBtn.id = 'multiSelectBtn';
        multiSelectBtn.innerHTML = `<svg class="b3-button__icon"><use xlink:href="#iconCheck"></use></svg> ${i18n('batchSelect')}`;
        multiSelectBtn.classList.add('ariaLabel'); multiSelectBtn.setAttribute('aria-label', i18n('batchSelectMode'));
        multiSelectBtn.addEventListener('click', () => this.toggleMultiSelectMode());
        controlsGroup.appendChild(multiSelectBtn);

        toolbar.appendChild(controlsGroup);

        // 创建看板容器
        const kanbanContainer = document.createElement('div');
        kanbanContainer.className = 'project-kanban-container';
        this.container.appendChild(kanbanContainer);

        // 绑定拖拽过程中的鼠标滚轮与边缘自动滚动
        kanbanContainer.addEventListener('wheel', (e: WheelEvent) => {
            if (this.isDragging || document.querySelector('.dragging')) {
                const targetColumnContent = (e.target as HTMLElement).closest('.kanban-column-content') as HTMLElement | null;
                if (targetColumnContent) {
                    targetColumnContent.scrollTop += e.deltaY;
                } else {
                    kanbanContainer.scrollLeft += e.deltaY;
                }
            }
        }, { passive: true });

        kanbanContainer.addEventListener('dragover', (e: DragEvent) => {
            if (this.isDragging || document.querySelector('.dragging') || e.dataTransfer?.types.includes('application/x-reminder')) {
                this.handleDragScroll(e.clientX, e.clientY, e.target as HTMLElement);
            }
        });

        kanbanContainer.addEventListener('dragleave', () => {
            this.stopDragScroll();
        });

        kanbanContainer.addEventListener('drop', () => {
            this.stopDragScroll();
        });

        // 创建四个列：进行中、短期、长期、已完成
        this.createKanbanColumn(kanbanContainer, 'doing', i18n('doing'), '#f39c12');
        this.createKanbanColumn(kanbanContainer, 'short_term', i18n('shortTerm'), '#3498db');
        this.createKanbanColumn(kanbanContainer, 'long_term', i18n('longTerm'), '#9b59b6');
        this.createKanbanColumn(kanbanContainer, 'completed', i18n('done'), '#27ae60');

        // 更新排序按钮标题
        this.updateSortButtonTitle();
        this.updateDoneSortButtonTitle();

        // 更新模式选择下拉框
        this.updateModeSelect();
    }

    private updateMilestoneFilterButton(rightContainer: HTMLElement, groupId: string) {
        if (!rightContainer) return;

        const hasActiveMilestoneFilter = this.selectedFilterMilestones.has(groupId);
        if (hasActiveMilestoneFilter || this.getMilestoneFilterSections(groupId).length > 0) {
            let milestoneFilterBtn = rightContainer.querySelector('.milestone-filter-btn') as HTMLButtonElement;
            if (!milestoneFilterBtn) {
                milestoneFilterBtn = document.createElement('button');
                milestoneFilterBtn.className = 'b3-button b3-button--outline milestone-filter-btn';
                milestoneFilterBtn.classList.add('ariaLabel'); milestoneFilterBtn.setAttribute('aria-label', i18n('filterMilestone'));
                milestoneFilterBtn.innerHTML = '<svg class="b3-button__icon"><use xlink:href="#iconTNMilestone"></use></svg>';
                milestoneFilterBtn.dataset.groupId = groupId;
                milestoneFilterBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    this.showMilestoneFilterMenu(e, groupId);
                });

                // 寻找插入位置：通常在 count 后面
                const count = rightContainer.querySelector('.kanban-column-count');
                if (count && count.nextSibling) {
                    rightContainer.insertBefore(milestoneFilterBtn, count.nextSibling);
                } else if (count) {
                    rightContainer.appendChild(milestoneFilterBtn);
                } else if (rightContainer.firstChild) {
                    rightContainer.insertBefore(milestoneFilterBtn, rightContainer.firstChild);
                } else {
                    rightContainer.appendChild(milestoneFilterBtn);
                }
            }

            if (hasActiveMilestoneFilter) {
                milestoneFilterBtn.classList.add('b3-button--primary');
                milestoneFilterBtn.classList.remove('b3-button--outline');
            } else {
                milestoneFilterBtn.classList.remove('b3-button--primary');
                milestoneFilterBtn.classList.add('b3-button--outline');
            }
        } else {
            const btn = rightContainer.querySelector('.milestone-filter-btn');
            if (btn) btn.remove();
        }
    }

    private getMilestoneFilterSections(targetGroupId: string): { name: string; milestones: Milestone[] }[] {
        if (this.kanbanMode !== 'status') {
            const group = this.milestoneFilterGroups.get(targetGroupId);
            const milestones = group?.milestones?.filter(milestone => !milestone.archived) || [];
            return group && milestones.length > 0 ? [{ name: group.name, milestones }] : [];
        }

        const archivedIds = this.archivedMilestonesByStatus.get(targetGroupId);
        const sections: { name: string; milestones: Milestone[] }[] = [];
        for (const group of this.milestoneFilterGroups.values()) {
            if (!this.isStatusVisibleForGroup(group, targetGroupId)) continue;
            const milestones = group.milestones?.filter(milestone => !milestone.archived || archivedIds?.has(milestone.id)) || [];
            if (milestones.length > 0) sections.push({ name: group.name, milestones });
        }
        return sections;
    }

    private hasUngroupedMilestoneFilter(groupId = 'ungrouped'): boolean {
        return this.selectedFilterMilestones.has(groupId)
            || !!this.milestoneFilterGroups.get(groupId)?.milestones?.some(milestone => !milestone.archived);
    }

    private shouldDisplayUngroupedColumn(tasks: any[], today: string): boolean {
        return this.selectedFilterMilestones.has('ungrouped')
            || ((tasks.length > 0 || this.hasUngroupedMilestoneFilter()) && this.shouldDisplayGroupBySettings(tasks, today));
    }

    private showMilestoneFilterMenu(event: MouseEvent, targetGroupId: string) {
        try {
            const sections = this.getMilestoneFilterSections(targetGroupId);
            const canManageTargetGroup = this.kanbanMode !== 'status' && targetGroupId !== 'ungrouped'
                && this.milestoneFilterGroups.has(targetGroupId);
            const noMilestoneId = '__no_milestone__';
            const allAvailableMilestoneIds = new Set([
                noMilestoneId,
                ...sections.flatMap(section => section.milestones.map(milestone => milestone.id))
            ]);

            // 创建弹窗容器
            const menu = document.createElement('div');
            menu.className = 'milestone-filter-dropdown-menu';
            menu.style.cssText = `
                display: block; 
                position: fixed; 
                z-index: 1000; 
                background-color: var(--b3-theme-background); 
                border: 1px solid var(--b3-border-color); 
                border-radius: 4px; 
                box-shadow: rgba(0, 0, 0, 0.15) 0px 2px 8px; 
                min-width: 220px; 
                max-height: 500px; 
                overflow-y: auto; 
                padding: 12px;
            `;

            const target = event.currentTarget as HTMLElement;
            const rect = target.getBoundingClientRect();

            // 操作按钮容器
            const btnsContainer = document.createElement('div');
            btnsContainer.style.cssText = 'display: flex; align-items: center; gap: 8px; margin-bottom: 12px;';

            const multiSelectLabel = document.createElement('label');
            multiSelectLabel.style.cssText = 'display: flex; align-items: center; gap: 6px; cursor: pointer; margin-right: auto;';
            const multiSelectCheckbox = document.createElement('input');
            multiSelectCheckbox.type = 'checkbox';
            multiSelectCheckbox.className = 'b3-checkbox';
            multiSelectCheckbox.checked = this.multiSelectMilestoneFilters.has(targetGroupId);
            const multiSelectText = document.createElement('span');
            multiSelectText.textContent = i18n('multiSelect');
            multiSelectLabel.append(multiSelectCheckbox, multiSelectText);
            btnsContainer.appendChild(multiSelectLabel);

            // 清除按钮
            const clearBtn = document.createElement('button');
            clearBtn.className = 'b3-button b3-button--text b3-button--small';
            clearBtn.textContent = i18n('clearSelection');
            clearBtn.addEventListener('click', () => {
                // 设置为空 Set，表示清除所有选择（不显示任何任务）
                this.selectedFilterMilestones.set(targetGroupId, new Set());
                renderOptions();
                this.applyMilestoneFilterChange();
            });
            btnsContainer.appendChild(clearBtn);

            // 管理按钮
            const manageBtn = document.createElement('button');
            manageBtn.className = 'b3-button b3-button--text b3-button--small';
            manageBtn.textContent = i18n('manage') || '管理';
            manageBtn.addEventListener('click', () => {
                // 关闭筛选菜单
                closePopup();
                this.showManageMilestonesDialog(canManageTargetGroup ? targetGroupId : undefined);
            });
            btnsContainer.appendChild(manageBtn);

            menu.appendChild(btnsContainer);

            const optionsContainer = document.createElement('div');
            menu.appendChild(optionsContainer);

            const appendOption = (name: string, emoji: string, milestoneId?: string, archived = false) => {
                const label = document.createElement('label');
                label.style.cssText = 'display: flex; align-items: center; padding: 6px 8px; cursor: pointer; border-radius: 4px; transition: background 0.2s;';
                label.onmouseenter = () => label.style.backgroundColor = 'var(--b3-theme-surface-lighter)';
                label.onmouseleave = () => label.style.backgroundColor = '';

                const input = document.createElement('input');
                input.type = multiSelectCheckbox.checked ? 'checkbox' : 'radio';
                input.name = `milestone-filter-${targetGroupId}`;
                if (multiSelectCheckbox.checked) input.className = 'b3-checkbox';
                input.style.marginRight = '8px';
                const selected = this.selectedFilterMilestones.get(targetGroupId);
                input.checked = milestoneId === undefined ? !selected : !!selected?.has(milestoneId);

                input.addEventListener('change', () => {
                    if (multiSelectCheckbox.checked && milestoneId !== undefined) {
                        const selection = new Set(this.selectedFilterMilestones.get(targetGroupId));
                        if (input.checked) selection.add(milestoneId);
                        else selection.delete(milestoneId);
                        this.selectedFilterMilestones.set(targetGroupId, selection);
                    } else if (milestoneId === undefined) {
                        this.selectedFilterMilestones.delete(targetGroupId);
                    } else {
                        this.selectedFilterMilestones.set(targetGroupId, new Set([milestoneId]));
                    }
                    this.applyMilestoneFilterChange();
                    if (!multiSelectCheckbox.checked) closePopup();
                });

                const icon = document.createElement('span');
                icon.style.cssText = 'width: 16px; height: 16px; flex-shrink: 0; margin-right: 6px;';
                icon.setAttribute('aria-hidden', 'true');
                icon.textContent = emoji;
                const nameEl = document.createElement('span');
                nameEl.textContent = name;
                nameEl.style.cssText = 'flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;';
                if (archived) {
                    nameEl.style.textDecoration = 'line-through';
                    nameEl.style.opacity = '0.6';
                    nameEl.style.color = 'var(--b3-theme-on-surface-light)';
                }
                label.append(input, icon, nameEl);
                optionsContainer.appendChild(label);
            };

            const renderOptions = () => {
                optionsContainer.replaceChildren();
                clearBtn.style.display = multiSelectCheckbox.checked ? '' : 'none';
                if (!multiSelectCheckbox.checked) appendOption(i18n('allTasks'), '📋');
                appendOption(i18n('noMilestone') || '无里程碑', '🚫', noMilestoneId);
                sections.forEach((section, index) => {
                    if (this.kanbanMode === 'status') {
                        const groupTitle = document.createElement('div');
                        groupTitle.style.cssText = `
                            padding: 8px 8px 4px 8px;
                            font-size: 11px;
                            font-weight: bold;
                            color: var(--b3-theme-on-surface);
                            opacity: 0.8;
                            text-transform: uppercase;
                            letter-spacing: 0.5px;
                            border-top: 1px solid var(--b3-theme-border);
                            margin-top: 4px;
                        `;

                        if (index === 0) {
                            groupTitle.style.borderTop = 'none';
                            groupTitle.style.marginTop = '0';
                        }

                        groupTitle.textContent = section.name;
                        optionsContainer.appendChild(groupTitle);
                    }

                    section.milestones.forEach(milestone => {
                        appendOption(milestone.name, milestone.icon || '🚩', milestone.id, milestone.archived);
                    });
                });
            };

            multiSelectCheckbox.addEventListener('change', () => {
                const selected = this.selectedFilterMilestones.get(targetGroupId);
                if (multiSelectCheckbox.checked) {
                    this.multiSelectMilestoneFilters.add(targetGroupId);
                    if (!selected) this.selectedFilterMilestones.set(targetGroupId, new Set(allAvailableMilestoneIds));
                } else {
                    this.multiSelectMilestoneFilters.delete(targetGroupId);
                    const firstSelected = selected?.values().next().value;
                    if (firstSelected !== undefined) {
                        this.selectedFilterMilestones.set(targetGroupId, new Set([firstSelected]));
                    } else {
                        this.selectedFilterMilestones.delete(targetGroupId);
                    }
                }
                renderOptions();
                this.applyMilestoneFilterChange();
            });
            renderOptions();

            // 添加到 body 并计算自适应位置
            document.body.appendChild(menu);

            // 计算自适应位置，防止超出屏幕
            const menuWidth = menu.offsetWidth;
            const menuHeight = menu.offsetHeight;
            const windowWidth = window.innerWidth;
            const windowHeight = window.innerHeight;

            // 检查右侧是否超出屏幕，如果是则向左偏移
            if (rect.left + menuWidth > windowWidth) {
                menu.style.left = `${Math.max(8, rect.right - menuWidth)}px`;
            } else {
                menu.style.left = `${rect.left}px`;
            }

            // 检查底部是否超出屏幕，如果是则向上显示
            if (rect.bottom + 4 + menuHeight > windowHeight) {
                menu.style.top = `${Math.max(8, rect.top - menuHeight - 4)}px`;
            } else {
                menu.style.top = `${rect.bottom + 4}px`;
            }

            // 点击外部关闭
            let removeClickListener = () => {};
            const closePopup = this.lifecycle.addCleanup(() => {
                menu.remove();
                removeClickListener();
            });
            const closeHandler = (e: MouseEvent) => {
                if (!menu.contains(e.target as Node) && !target.contains(e.target as Node)) {
                    closePopup();
                }
            };
            this.lifecycle.timeout(() => {
                if (menu.isConnected) removeClickListener = this.lifecycle.listen(document, 'click', closeHandler);
            }, 0);
        } catch (error) {
            console.error("Failed to load milestone filter menu:", error);
        }
    }

    private restoreMilestoneFilters(state?: KanbanMilestoneFilterState): void {
        this.selectedFilterMilestones.clear();
        this.multiSelectMilestoneFilters.clear();
        if (!state || typeof state !== 'object') return;
        if (state.selections && typeof state.selections === 'object' && !Array.isArray(state.selections)) {
            Object.entries(state.selections).forEach(([groupId, ids]) => {
                if (!Array.isArray(ids)) return;
                this.selectedFilterMilestones.set(groupId, new Set(ids.filter(id => typeof id === 'string' && id.length > 0)));
            });
        }
        if (Array.isArray(state.multiSelectGroups)) {
            state.multiSelectGroups.forEach(groupId => {
                if (typeof groupId === 'string' && this.selectedFilterMilestones.has(groupId)) {
                    this.multiSelectMilestoneFilters.add(groupId);
                }
            });
        }
    }

    private saveMilestoneFilters(): Promise<void> {
        const state: KanbanMilestoneFilterState = {
            selections: Object.fromEntries(Array.from(this.selectedFilterMilestones, ([groupId, ids]) => [groupId, Array.from(ids)])),
            multiSelectGroups: Array.from(this.multiSelectMilestoneFilters)
        };
        if (this.project) this.project.milestoneFilterState = state;
        this.milestoneFilterSaveQueue = this.milestoneFilterSaveQueue.then(async () => {
            if (this.isAggregateView) {
                await this.saveFolderKanbanSetting({ milestoneFilterState: state });
                return;
            }
            const projectData = await this.plugin.loadProjectData() || {};
            if (!projectData[this.projectId]) return;
            projectData[this.projectId].milestoneFilterState = state;
            await this.plugin.saveProjectData(projectData);
            // 项目管理器会从自身缓存整项保存，同步新字段以免后续编辑项目时丢失。
            const cachedProject = this.projectManager.getProjectById(this.projectId);
            if (cachedProject) cachedProject.milestoneFilterState = state;
        }).catch(error => {
            console.error('Failed to save milestone filters:', error);
        });
        return this.milestoneFilterSaveQueue;
    }

    private applyMilestoneFilterChange(): void {
        void this.saveMilestoneFilters();
        void this.queueLoadTasks();
        this.updateMilestoneFilterButtonsState();
    }

    private updateMilestoneFilterButtonsState() {
        const buttons = this.container.querySelectorAll('.milestone-filter-btn') as NodeListOf<HTMLButtonElement>;
        buttons.forEach(btn => {
            const groupId = btn.dataset.groupId;
            // 空集合也在筛选任务；只有“全部任务”不高亮。
            if (groupId && this.selectedFilterMilestones.has(groupId)) {
                btn.classList.add('b3-button--primary');
                btn.classList.remove('b3-button--outline');
            } else {
                btn.classList.remove('b3-button--primary');
                btn.classList.add('b3-button--outline');
            }
        });
    }

    private createKanbanColumn(container: HTMLElement, status: string, title: string, color: string) {
        const column = document.createElement('div');
        column.className = `kanban-column kanban-column-${status}`;
        column.dataset.status = status;

        // 列标题
        const header = document.createElement('div');
        header.className = 'kanban-column-header';
        header.style.cssText = `
            padding: 12px 16px;
            border-bottom: 1px solid var(--b3-theme-border);
            background: ${color}15;
            border-radius: 8px 8px 0 0;
            display: flex;
            align-items: center;
            justify-content: space-between;
        `;

        const titleContainer = document.createElement('div');
        titleContainer.style.cssText = `
            display: flex;
            align-items: center;
            gap: 4px;
            min-width: 0;
            flex: 1;
            overflow: hidden;
        `;

        const titleEl = document.createElement('h3');
        // 从 kanbanStatuses 获取状态图标
        const statusConfig = this.kanbanStatuses.find(s => s.id === status);
        const emoji = statusConfig?.icon || '';
        const titleText = emoji ? `${emoji}${title}` : title;
        titleEl.textContent = titleText;
        titleEl.title = title; // 悬浮显示完整标题
        titleEl.style.cssText = `
            margin: 0;
            font-size: 16px;
            font-weight: 600;
            color: ${color};
            white-space: nowrap;
            overflow: hidden;
            text-overflow: clip;
            min-width: 0;
        `;
        titleContainer.appendChild(titleEl);

        if (status === 'completed') {
            this.doneSortButton = document.createElement('button');
            this.doneSortButton.className = 'b3-button b3-button--text';
            this.doneSortButton.innerHTML = '<svg style="width: 14px; height: 14px;"><use xlink:href="#iconSort"></use></svg>';
            this.doneSortButton.classList.add('ariaLabel'); this.doneSortButton.setAttribute('aria-label', i18n("sort"));
            this.doneSortButton.addEventListener('click', (e) => {
                e.stopPropagation();
                this.showDoneSortMenu(e);
            });
            titleContainer.appendChild(this.doneSortButton);
        }

        const countEl = document.createElement('span');
        countEl.className = 'kanban-column-count';
        countEl.style.cssText = `
            background: ${color};
            color: white;
            border-radius: 12px;
            padding: 2px 8px;
            font-size: 12px;
            font-weight: 500;
            min-width: 20px;
            text-align: center;
        `;

        header.appendChild(titleContainer);

        // 新建任务按钮（针对该状态列），已完成列不显示新建按钮
        const rightContainer = document.createElement('div');
        rightContainer.className = 'custom-header-right';
        rightContainer.style.cssText = 'display:flex; align-items:center; gap:8px; flex-shrink: 0;';
        rightContainer.appendChild(countEl);
        this.updateMilestoneFilterButton(rightContainer, status);

        if (status !== 'completed' && this.canCreateTask) {
            const addTaskBtn = document.createElement('button');
            addTaskBtn.className = 'b3-button b3-button--outline';
            addTaskBtn.classList.add('ariaLabel'); addTaskBtn.setAttribute('aria-label', i18n('newTask'));
            addTaskBtn.innerHTML = `<svg class="b3-button__icon"><use xlink:href="#iconAdd"></use></svg>`;
            addTaskBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.showCreateTaskDialog(undefined, this.getActiveStatusGroupId(status), status, this.getSingleFilteredMilestoneId(status));
            });

            rightContainer.appendChild(addTaskBtn);

            // 粘贴新建任务按钮
            const pasteTaskBtn = document.createElement('button');
            pasteTaskBtn.className = 'b3-button b3-button--outline';
            pasteTaskBtn.classList.add('ariaLabel'); pasteTaskBtn.setAttribute('aria-label', i18n('pasteNew'));
            pasteTaskBtn.innerHTML = `<svg class="b3-button__icon"><use xlink:href="#iconTNPaste"></use></svg>`;
            pasteTaskBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.showPasteTaskDialog(undefined, this.getActiveStatusGroupId(status), status, true);
            });

            rightContainer.appendChild(pasteTaskBtn);
        }

        header.appendChild(rightContainer);

        // 支持拖拽列头以排序状态
        header.draggable = true;
        header.dataset.statusId = status;
        header.addEventListener('dragstart', (e: DragEvent) => {
            try { e.dataTransfer?.setData('text/status-id', status); } catch (err) { }
            e.dataTransfer!.effectAllowed = 'move';
            header.classList.add('dragging');
        });
        header.addEventListener('dragend', () => {
            header.classList.remove('dragging');
            // 隐藏任何占位符（由容器处理）
            const ph = container.querySelector('.kanban-column-insert-placeholder') as HTMLElement | null;
            if (ph) ph.style.display = 'none';
        });

        // 列头也支持作为任务状态调整的拖放区域
        this.addDropZoneEvents(header, status);

        // 列内容
        const content = document.createElement('div');
        content.className = 'kanban-column-content';
        content.style.cssText = `
            flex: 1;
            padding: 0px;
            overflow-y: auto;
            min-height: 200px;
            margin-top: 8px;
        `;

        // 添加拖拽事件
        this.addDropZoneEvents(content, status);

        column.appendChild(header);
        column.appendChild(content);

        // 列宽度调整手柄（右侧拖拽调整宽度）
        const resizeHandle = document.createElement('div');
        resizeHandle.className = 'kanban-column-resize-handle';
        this.attachResizeHandle(resizeHandle, column, `status-${status}`);
        column.appendChild(resizeHandle);

        // 应用已保存的列宽度
        const savedWidth = this.columnWidths.get(`status-${status}`);
        if (savedWidth) {
            column.style.minWidth = `${savedWidth}px`;
            column.style.maxWidth = `${savedWidth}px`;
            column.style.flex = `0 0 ${savedWidth}px`;
        }

        // 分页容器（插入在列内容之后）
        const pagination = document.createElement('div');
        pagination.className = 'kanban-column-pagination';
        pagination.style.cssText = `
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 8px;
            padding: 8px;
        `;

        column.appendChild(pagination);
        container.appendChild(column);

        // 仅在容器上初始化一次列拖拽处理
        if (!container.dataset.columnDragInit) {
            container.dataset.columnDragInit = '1';
            const columnPlaceholder = document.createElement('div');
            columnPlaceholder.className = 'kanban-column-insert-placeholder';
            columnPlaceholder.style.cssText = `
                width: 6px;
                background: var(--b3-theme-primary);
                border-radius: 3px;
                margin: 8px 4px;
                display: none;
                transition: opacity 120ms ease;
            `;
            container.appendChild(columnPlaceholder);

            let dragCounter = 0;

            container.addEventListener('dragenter', (ev: DragEvent) => {
                // 仅针对列头拖拽（设置了 text/status-id）处理进入计数，避免任务拖拽触发列插入占位
                const dt = ev.dataTransfer;
                const isColumnDrag = dt && ((dt.types && Array.from(dt.types).includes('text/status-id')) || !!dt.getData?.('text/status-id'));
                if (!isColumnDrag) return;
                ev.preventDefault();
                dragCounter++;
            });

            container.addEventListener('dragleave', (ev: DragEvent) => {
                const dt = ev.dataTransfer;
                const isColumnDrag = dt && ((dt.types && Array.from(dt.types).includes('text/status-id')) || !!dt.getData?.('text/status-id'));
                if (!isColumnDrag) return;
                const related = (ev as any).relatedTarget as HTMLElement | null;
                if (!related || !container.contains(related)) {
                    dragCounter = 0;
                    columnPlaceholder.style.display = 'none';
                } else {
                    dragCounter = Math.max(0, dragCounter - 1);
                }
            });

            container.addEventListener('dragover', (ev: DragEvent) => {
                // 仅在列头拖拽时显示列插入占位符；普通任务拖拽不应影响列顺序的可视提示
                const dt = ev.dataTransfer;
                const isColumnDrag = dt && ((dt.types && Array.from(dt.types).includes('text/status-id')) || !!dt.getData?.('text/status-id'));
                if (!isColumnDrag) return;
                ev.preventDefault();
                const columns = Array.from(container.querySelectorAll('.kanban-column')) as HTMLElement[];
                if (columns.length === 0) {
                    container.appendChild(columnPlaceholder);
                    columnPlaceholder.style.display = 'block';
                    return;
                }
                let inserted = false;
                for (const col of columns) {
                    const rect = col.getBoundingClientRect();
                    const midX = rect.left + rect.width / 2;
                    if (ev.clientX < midX) {
                        col.parentElement!.insertBefore(columnPlaceholder, col);
                        inserted = true;
                        break;
                    }
                }
                if (!inserted) container.appendChild(columnPlaceholder);
                columnPlaceholder.style.display = 'block';
            });

            container.addEventListener('drop', (ev: DragEvent) => {
                ev.preventDefault();
                columnPlaceholder.style.display = 'none';
                dragCounter = 0;
                const data = ev.dataTransfer?.getData('text/status-id') || ev.dataTransfer?.getData('text');
                if (!data) return;
                const draggedId = data as string;

                let beforeCount = 0;
                for (const child of Array.from(container.children)) {
                    if (child === columnPlaceholder) break;
                    const el = child as HTMLElement;
                    if (el.classList && el.classList.contains('kanban-column')) beforeCount++;
                }
                const insertIndex = beforeCount;

                const fromIndex = this.kanbanStatuses.findIndex(s => s.id === draggedId);
                if (fromIndex === -1) return;
                const [moved] = this.kanbanStatuses.splice(fromIndex, 1);
                this.kanbanStatuses.splice(insertIndex, 0, moved);
                this.kanbanStatuses.forEach((s, i) => s.sort = i * 10);

                (async () => {
                    try {
                        await this.projectManager.setProjectKanbanStatuses(this.projectId, this.kanbanStatuses);
                        this._lastRenderedProjectId = null;
                        this.queueLoadTasks();
                        showMessage(i18n('statusOrderSaved') || '状态顺序已保存');
                    } catch (err) {
                        console.error("Failed to save status order", err);
                    }
                })();
            });
        }

        return column;
    }

    /**
     * 为看板列附加右侧拖拽调整宽度手柄事件（支持持久化和双击恢复默认）
     */
    private attachResizeHandle(handle: HTMLElement, column: HTMLElement, columnKey: string): void {
        if (this.disposed) return;
        let startX = 0;
        let startWidth = 0;
        let isResizing = false;
        let stopResize: (() => void) | undefined;

        const onMouseMove = (e: MouseEvent) => {
            if (!isResizing) return;
            const dx = e.clientX - startX;
            const newWidth = Math.max(180, startWidth + dx);
            column.style.minWidth = `${newWidth}px`;
            column.style.maxWidth = `${newWidth}px`;
            column.style.flex = `0 0 ${newWidth}px`;
        };

        const onMouseUp = () => {
            if (!isResizing) return;
            stopResize?.();
            // 保存调整后的宽度
            const finalWidth = column.offsetWidth;
            this.saveColumnWidth(columnKey, finalWidth);
        };

        handle.addEventListener('mousedown', (e: MouseEvent) => {
            if (this.disposed) return;
            e.preventDefault();
            e.stopPropagation();
            stopResize?.();
            isResizing = true;
            startX = e.clientX;
            startWidth = column.offsetWidth;
            handle.classList.add('resizing');
            const removeMove = this.lifecycle.listen(document, 'mousemove', onMouseMove);
            const removeUp = this.lifecycle.listen(document, 'mouseup', onMouseUp);
            const previousCursor = document.body.style.cursor;
            const previousSelection = document.body.style.userSelect;
            stopResize = this.lifecycle.addCleanup(() => {
                removeMove(); removeUp();
                isResizing = false;
                handle.classList.remove('resizing');
                document.body.style.cursor = previousCursor;
                document.body.style.userSelect = previousSelection;
            });
            document.body.style.cursor = 'col-resize';
            document.body.style.userSelect = 'none';
        });

        // 双击恢复默认宽度
        handle.addEventListener('dblclick', (e: MouseEvent) => {
            e.preventDefault();
            e.stopPropagation();
            column.style.minWidth = '';
            column.style.maxWidth = '';
            column.style.flex = '';
            this.removeColumnWidth(columnKey);
        });
    }

    private addDropZoneEvents(element: HTMLElement, status: string) {
        element.addEventListener('dragover', (e) => {
            const types = e.dataTransfer?.types || [];
            const isSiYuanDrag = types.some(t => t.startsWith(Constants.SIYUAN_DROP_GUTTER)) ||
                types.includes(Constants.SIYUAN_DROP_FILE) ||
                types.includes(Constants.SIYUAN_DROP_TAB);
            const isExternalDrag = this.isTaskDrag(e.dataTransfer);

            if (this.isDragging && this.draggedTask) {
                // 检查是否可以改变状态或解除父子关系
                const currentStatus = this.getTaskStatus(this.draggedTask);
                const canChangeStatus = currentStatus !== status;
                const canUnsetParent = !!this.draggedTask.parentId;

                if (canChangeStatus || canUnsetParent) {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    element.classList.add('kanban-drop-zone-active');
                }
            } else if (isExternalDrag || isSiYuanDrag) {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                element.classList.add('kanban-drop-zone-active');
            }
        });

        element.addEventListener('dragleave', (_e) => {
            if (!element.contains((_e as any).relatedTarget as Node)) {
                element.classList.remove('kanban-drop-zone-active');
                this.updateIndicator('none', null, null);
            }
        });

        element.addEventListener('drop', async (e) => {
            this.clearDropZoneHighlights();

            // 检查思源拖拽
            const types = e.dataTransfer?.types || [];
            const isSiYuanDrag = types.some(t => t.startsWith(Constants.SIYUAN_DROP_GUTTER)) ||
                types.includes(Constants.SIYUAN_DROP_FILE) ||
                types.includes(Constants.SIYUAN_DROP_TAB);

            if (isSiYuanDrag) {
                e.preventDefault();
                e.stopPropagation();
                await this.handleDrop(e, status, null);
                return;
            }

            // 检查批量拖拽
            const multiData = e.dataTransfer?.getData('application/vnd.siyuan.kanban-tasks');
            if (multiData) {
                e.preventDefault();
                e.stopPropagation();
                try {
                    const taskIds = JSON.parse(multiData);
                    if (this.isAggregateView) {
                        for (const taskId of taskIds) {
                            const task = this.tasks.find(item => item.id === taskId);
                            await this.batchUpdateTasks([taskId], this.buildStatusDropUpdates(status, task));
                        }
                    } else {
                        await this.batchUpdateTasks(taskIds, this.buildStatusDropUpdates(status));
                    }
                } catch (err) { console.error(err); }
                return;
            }

            if (this.isDragging && this.draggedTask) {
                e.preventDefault();
                e.stopPropagation();
                // 使用 batchUpdateTasks 处理单个任务拖拽，确保可以自动解除父子关系并同步项目
                await this.batchUpdateTasks([this.draggedTask.id], this.buildStatusDropUpdates(status, this.draggedTask));
            } else {
                let externalTaskId = '';
                const reminderPayload = e.dataTransfer?.getData('application/x-reminder');
                if (reminderPayload) {
                    try {
                        const payload = JSON.parse(reminderPayload);
                        externalTaskId = payload.id;
                    } catch (e) { }
                }
                if (!externalTaskId) {
                    externalTaskId = e.dataTransfer?.getData('text/plain');
                }

                if (externalTaskId) {
                    console.log('[Kanban] External Drop on Status:', { externalTaskId, status, projectId: this.projectId });
                    e.preventDefault();
                    e.stopPropagation();
                    let externalTask = this.tasks.find(task => task.id === externalTaskId);
                    if (!externalTask) {
                        const reminderData = await this.getReminders();
                        externalTask = this.findOrCreateUiTask(externalTaskId, reminderData);
                    }
                    await this.batchUpdateTasks([externalTaskId], this.buildStatusDropUpdates(status, externalTask));
                }
            }
        });
    }

    /**
     * 为自定义分组列添加拖拽事件（设置分组）
     */
    private addCustomGroupDropZoneEvents(element: HTMLElement, groupId: string | null) {
        element.addEventListener('dragover', (e) => {
            const types = e.dataTransfer?.types || [];
            const isSiYuanDrag = types.some(t => t.startsWith(Constants.SIYUAN_DROP_GUTTER)) ||
                types.includes(Constants.SIYUAN_DROP_FILE) ||
                types.includes(Constants.SIYUAN_DROP_TAB);
            const isExternalDrag = this.isTaskDrag(e.dataTransfer);

            if (this.isDragging && this.draggedTask) {
                // 将 undefined 或字符串 'ungrouped' 视为 null，对比当前分组是否与目标一致
                const currentGroupRaw = (this.draggedTask.customGroupId as any);
                const currentGroup = (currentGroupRaw === undefined || currentGroupRaw === 'ungrouped') ? null : currentGroupRaw;
                const canSetGroup = currentGroup !== groupId;

                if (canSetGroup) {
                    e.preventDefault();
                    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
                    element.classList.add('kanban-drop-zone-active');
                }
            } else if (isExternalDrag || isSiYuanDrag) {
                e.preventDefault();
                if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
                element.classList.add('kanban-drop-zone-active');
            }
        });

        element.addEventListener('dragleave', (_e) => {
            // 使用 contains 检查离开目标区域时清除样式
            if (!element.contains((_e as any).relatedTarget as Node)) {
                element.classList.remove('kanban-drop-zone-active');
            }
        });

        element.addEventListener('drop', async (e) => {
            this.clearDropZoneHighlights();

            // 检查思源拖拽
            const types = e.dataTransfer?.types || [];
            const isSiYuanDrag = types.some(t => t.startsWith(Constants.SIYUAN_DROP_GUTTER)) ||
                types.includes(Constants.SIYUAN_DROP_FILE) ||
                types.includes(Constants.SIYUAN_DROP_TAB);

            if (isSiYuanDrag) {
                e.preventDefault();
                e.stopPropagation();
                // 在自定义分组列上放下，尝试使用之前的状态或默认状态
                await this.handleDrop(e, this.getDefaultActiveStatusForDrop(), groupId);
                return;
            }

            const multiData = e.dataTransfer?.getData('application/vnd.siyuan.kanban-tasks');
            if (multiData) {
                e.preventDefault();
                e.stopPropagation();
                try {
                    const taskIds = JSON.parse(multiData);
                    const task = taskIds.length > 0 ? this.tasks.find(item => item.id === taskIds[0]) : undefined;
                    const updates = await this.buildCustomGroupDropUpdates(task, groupId);
                    await this.batchUpdateTasks(taskIds, updates);
                } catch (err) { console.error(err); }
                return;
            }

            if (this.isDragging && this.draggedTask) {
                e.preventDefault();
                e.stopPropagation();
                const updates = await this.buildCustomGroupDropUpdates(this.draggedTask, groupId);
                await this.batchUpdateTasks([this.draggedTask.id], updates);
            } else {
                let externalTaskId = '';
                const reminderPayload = e.dataTransfer?.getData('application/x-reminder');
                if (reminderPayload) {
                    try {
                        const payload = JSON.parse(reminderPayload);
                        externalTaskId = payload.id;
                    } catch (e) { }
                }
                if (!externalTaskId) {
                    externalTaskId = e.dataTransfer?.getData('text/plain');
                }

                if (externalTaskId) {
                    console.log('[Kanban] External Drop on Group:', { externalTaskId, groupId, projectId: this.projectId });
                    e.preventDefault();
                    e.stopPropagation();
                    let externalTask = this.tasks.find(task => task.id === externalTaskId);
                    if (!externalTask) {
                        const reminderData = await this.getReminders();
                        externalTask = this.findOrCreateUiTask(externalTaskId, reminderData);
                    }
                    const updates = await this.buildCustomGroupDropUpdates(externalTask, groupId);
                    await this.batchUpdateTasks([externalTaskId], updates);
                }
            }
        });
    }

    /**
     * 获取拖拽落入分组时的默认目标状态
     */
    private getDefaultActiveStatusForDrop(): string {
        if (
            this.lastSelectedStatus &&
            this.kanbanStatuses.some(
                status => status.id === this.lastSelectedStatus && status.id !== 'completed'
            )
        ) {
            return this.lastSelectedStatus;
        }

        const doingStatus = this.kanbanStatuses.find(status => status.id === 'doing');
        if (doingStatus) return doingStatus.id;

        const firstNonCompleted = this.kanbanStatuses.find(status => status.id !== 'completed');
        return firstNonCompleted?.id || 'doing';
    }

    /**
     * **[新增]** 为自定义分组下的状态子分组添加拖拽事件（设置任务状态）
     * @param element 目标DOM元素
     * @param targetStatus 目标状态 ('doing', 'short_term', 'long_term')
     */
    private addStatusSubGroupDropEvents(element: HTMLElement, targetStatus: string) {
        element.addEventListener('dragover', (e) => {
            const types = e.dataTransfer?.types || [];
            const isSiYuanDrag = types.some(t => t.startsWith(Constants.SIYUAN_DROP_GUTTER)) ||
                types.includes(Constants.SIYUAN_DROP_FILE) ||
                types.includes(Constants.SIYUAN_DROP_TAB);
            const isExternalDrag = this.isTaskDrag(e.dataTransfer);

            if (this.isDragging && this.draggedTask) {
                const currentStatus = this.getTaskStatus(this.draggedTask);
                const statusGroup = element.closest('.custom-status-group, .custom-group-status-tab-btn, .custom-group-in-status, .status-group-tab-btn') as HTMLElement;
                let targetGroupId: string | null | undefined = undefined;
                if (statusGroup && statusGroup.dataset.groupId) {
                    const groupId = statusGroup.dataset.groupId;
                    targetGroupId = groupId === 'ungrouped' ? null : groupId;
                }
                const currentGroupRaw = (this.draggedTask as any).customGroupId;
                const currentGroupId = (currentGroupRaw === undefined || currentGroupRaw === 'ungrouped') ? null : currentGroupRaw;

                const statusChanged = currentStatus !== targetStatus;
                const groupChanged = targetGroupId !== undefined && currentGroupId !== targetGroupId;

                if (statusChanged || groupChanged) {
                    e.preventDefault();
                    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
                    element.classList.add('kanban-drop-zone-active');
                }
            } else if (isExternalDrag || isSiYuanDrag) {
                e.preventDefault();
                if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
                element.classList.add('kanban-drop-zone-active');
            }
        });

        element.addEventListener('dragleave', (e) => {
            if (!element.contains((e as any).relatedTarget as Node)) {
                element.classList.remove('kanban-drop-zone-active');
            }
        });

        element.addEventListener('drop', async (e) => {
            this.clearDropZoneHighlights();
            const statusGroup = element.closest('.custom-status-group, .custom-group-status-tab-btn, .custom-group-in-status, .status-group-tab-btn') as HTMLElement;
            let targetGroupId: string | null | undefined = undefined;
            if (statusGroup && statusGroup.dataset.groupId) {
                const groupId = statusGroup.dataset.groupId;
                targetGroupId = groupId === 'ungrouped' ? null : groupId;
            }

            // 检查思源拖拽
            const types = e.dataTransfer?.types || [];
            const isSiYuanDrag = types.some(t => t.startsWith(Constants.SIYUAN_DROP_GUTTER)) ||
                types.includes(Constants.SIYUAN_DROP_FILE) ||
                types.includes(Constants.SIYUAN_DROP_TAB);

            if (isSiYuanDrag) {
                e.preventDefault();
                e.stopPropagation();
                await this.handleDrop(e, targetStatus, targetGroupId || null);
                return;
            }

            const multiData = e.dataTransfer?.getData('application/vnd.siyuan.kanban-tasks');
            if (multiData) {
                e.preventDefault();
                e.stopPropagation();
                try {
                    const taskIds = JSON.parse(multiData);
                    const task = taskIds.length > 0 ? this.tasks.find(item => item.id === taskIds[0]) : undefined;
                    const updates = targetGroupId !== undefined
                        ? await this.buildCustomGroupDropUpdates(task, targetGroupId)
                        : this.buildStatusDropUpdates(targetStatus, task);
                    updates.kanbanStatus = targetStatus;
                    await this.batchUpdateTasks(taskIds, updates);
                } catch (err) { console.error(err); }
                return;
            }

            if (this.isDragging && this.draggedTask) {
                e.preventDefault();
                e.stopPropagation();
                const updates = targetGroupId !== undefined
                    ? await this.buildCustomGroupDropUpdates(this.draggedTask, targetGroupId)
                    : this.buildStatusDropUpdates(targetStatus, this.draggedTask);
                updates.kanbanStatus = targetStatus;
                await this.batchUpdateTasks([this.draggedTask.id], updates);
            } else {
                let externalTaskId = '';
                const reminderPayload = e.dataTransfer?.getData('application/x-reminder');
                if (reminderPayload) {
                    try {
                        const payload = JSON.parse(reminderPayload);
                        externalTaskId = payload.id;
                    } catch (e) { }
                }
                if (!externalTaskId) {
                    externalTaskId = e.dataTransfer?.getData('text/plain');
                }

                if (externalTaskId) {
                    console.log('[Kanban] External Drop on SubGroup:', { externalTaskId, targetStatus, targetGroupId, projectId: this.projectId });
                    e.preventDefault();
                    e.stopPropagation();
                    let externalTask = this.tasks.find(task => task.id === externalTaskId);
                    if (!externalTask) {
                        const reminderData = await this.getReminders();
                        externalTask = this.findOrCreateUiTask(externalTaskId, reminderData);
                    }
                    const updates = targetGroupId !== undefined
                        ? await this.buildCustomGroupDropUpdates(externalTask, targetGroupId)
                        : this.buildStatusDropUpdates(targetStatus, externalTask);
                    updates.kanbanStatus = targetStatus;
                    await this.batchUpdateTasks([externalTaskId], updates);
                }
            }
        });
    }


    /**
     * 设置任务的自定义分组
     */
    private async setTaskCustomGroup(task: any, groupId: string | null) {
        try {
            // 归一化：确保 'ungrouped' 字符串也会被当作 null 处理
            if (groupId === 'ungrouped') groupId = null;
            const reminderData = await this.getReminders();
            // 支持重复实例：如果是实例，写入原始提醒的 repeat.instanceModifications[date]
            if (task.isRepeatInstance && task.originalId) {
                const instanceDate = task.date;
                const originalId = task.originalId;
                // 获取原始及其后代原始ID
                const originalIds = [originalId, ...this.getAllDescendantIds(originalId, reminderData)];
                let updatedCount = 0;

                for (const oid of originalIds) {
                    const orig = reminderData[oid];
                    if (!orig) continue;
                    const currentGroupId = getInstanceField(getRepeatInstanceState(orig, instanceDate), 'customGroupId', undefined);
                    if (groupId === null) {
                        if (currentGroupId !== undefined) {
                            setRepeatInstanceOverride(orig, instanceDate, 'customGroupId', undefined);
                            updatedCount++;
                        }
                    } else {
                        if (currentGroupId !== groupId) {
                            setRepeatInstanceOverride(orig, instanceDate, 'customGroupId', groupId);
                            updatedCount++;
                        }
                    }
                }

                if (updatedCount === 0) {
                    showMessage(i18n("noTaskGroupsToUpdate"));
                    return;
                }

                await saveReminders(this.plugin, reminderData);

                this.dispatchReminderUpdate(true);

                if (groupId === null) {
                    showMessage(i18n("instancesRemovedFromGroup", { count: String(updatedCount) }));
                } else {
                    showMessage(i18n("instancesAddedToGroup", { count: String(updatedCount) }));
                }

                await this.queueLoadTasks();
                return;
            }

            // 非实例情况：按原逻辑更新实际任务及其后代
            if (!reminderData[task.id]) {
                showMessage(i18n("taskNotExist"));
                return;
            }

            // 计算要更新的任务列表：包含当前任务及其所有后代
            const toUpdateIds = [task.id, ...this.getAllDescendantIds(task.id, reminderData)];

            let updatedCount = 0;
            toUpdateIds.forEach(id => {
                const item = reminderData[id];
                if (!item) return;
                if (groupId === null) {
                    // 明确移除分组
                    if (item.customGroupId !== undefined) {
                        delete item.customGroupId;
                        updatedCount++;
                    }
                } else {
                    if (item.customGroupId !== groupId) {
                        item.customGroupId = groupId;
                        updatedCount++;
                    }
                }
            });

            if (updatedCount === 0) {
                showMessage(i18n("noTaskGroupsToUpdate"));
                return;
            }

            await saveReminders(this.plugin, reminderData);

            // 广播更新事件
            this.dispatchReminderUpdate(true);

            // 提示更新的任务数
            if (groupId === null) {
                showMessage(i18n("tasksRemovedFromGroup", { count: String(updatedCount) }));
            } else {
                showMessage(i18n("tasksAddedToGroup", { count: String(updatedCount) }));
            }

            // 重新加载任务以更新显示（使用防抖队列）
            await this.queueLoadTasks();
        } catch (error) {
            console.error("Failed to set task group:", error);
            showMessage(i18n("setTaskGroupFailed"));
        }
    }

    /**
     * 切换任务的标签（添加或移除）
     * @param task 任务对象
     * @param tagId 标签ID
     */
    private async toggleTaskTag(task: any, tagId: string) {
        try {
            const reminderData = await this.getReminders();
            const dbId = task.isRepeatInstance && task.originalId ? task.originalId : task.id;
            const baseTask = reminderData[dbId];
            if (!baseTask) {
                showMessage(i18n("taskNotExist"));
                return;
            }
            const isDida = baseTask.subscriptionType === 'dida';

            // 获取标签名称用于显示
            const projectManager = this.projectManager;
            const projectTags = await projectManager.getProjectTags(this.getTaskRealProjectId(task) || this.projectId);
            const tag = projectTags.find(t => t.id === tagId);
            const tagName = this.escapeTagMenuHTML(tag?.name || tagId);

            // 如果当前处于标签筛选状态，变更后需要重新过滤，因此仍走全量刷新
            const filterActive = this.isFilterActive && this.selectedFilterTags.size > 0;

            // 支持重复实例：如果是实例，写入原始提醒的 repeat.instanceModifications[date]
            if (task.isRepeatInstance && task.originalId && !isDida) {
                const instanceDate = task.date;
                const originalId = task.originalId;
                // 获取原始及其后代原始ID
                const originalIds = [originalId, ...this.getAllDescendantIds(originalId, reminderData)];
                let updatedCount = 0;

                // 判断原始任务当前实例是否包含该标签（用于判断是添加还是移除）
                const origFirst = reminderData[originalId];
                const origFirstState = getRepeatInstanceState(origFirst, instanceDate);
                const instanceTags = getInstanceField(origFirstState, 'tagIds', origFirst?.tagIds || []);
                const isAdding = instanceTags.indexOf(tagId) === -1;

                const newTagIdsByOriginal = new Map<string, string[]>();

                for (const oid of originalIds) {
                    const orig = reminderData[oid];
                    if (!orig) continue;
                    const currentTagIds = getInstanceField(getRepeatInstanceState(orig, instanceDate), 'tagIds', Array.isArray(orig.tagIds) ? [...orig.tagIds] : []);
                    const idx = currentTagIds.indexOf(tagId);
                    let newTagIds = currentTagIds;
                    if (isAdding) {
                        if (idx === -1) {
                            newTagIds = [...currentTagIds, tagId];
                            updatedCount++;
                        }
                    } else {
                        if (idx > -1) {
                            newTagIds = [...currentTagIds.slice(0, idx), ...currentTagIds.slice(idx + 1)];
                            updatedCount++;
                        }
                    }
                    if (newTagIds !== currentTagIds) {
                        setRepeatInstanceOverride(orig, instanceDate, 'tagIds', newTagIds);
                    }
                    newTagIdsByOriginal.set(oid, newTagIds);
                }

                if (updatedCount === 0) {
                    showMessage(i18n("noTaskTagsToUpdate"));
                    return;
                }

                await saveReminders(this.plugin, reminderData);
                this.dispatchReminderUpdate(true);

                // 直接更新本地视图任务及 DOM，避免整板重绘导致滚动丢失/卡顿
                for (const oid of originalIds) {
                    const viewId = oid === originalId ? task.id : `${oid}_${instanceDate}`;
                    const newTagIds = newTagIdsByOriginal.get(oid) || [];
                    const localViewTask = this.tasks.find(t => t.id === viewId);
                    if (localViewTask) {
                        localViewTask.tagIds = newTagIds;
                        this.updateTaskElementDOM(viewId, { tagIds: newTagIds });
                    } else if (oid === originalId) {
                        task.tagIds = newTagIds;
                        this.updateTaskElementDOM(task.id, { tagIds: newTagIds });
                    }
                }

                if (isAdding) {
                    showMessage(i18n("instancesTagAdded", { count: String(updatedCount), tag: String(tagName) }));
                } else {
                    showMessage(i18n("instancesTagRemoved", { count: String(updatedCount), tag: String(tagName) }));
                }

                if (filterActive) {
                    this.queueLoadTasks();
                }
                return;
            }

            // 计算要更新的任务列表：包含当前任务及其所有后代
            const toUpdateIds = [dbId, ...this.getAllDescendantIds(dbId, reminderData)];

            // 更新所有相关任务的标签
            let updatedCount = 0;
            const currentTags = baseTask.tagIds || [];
            const tagIndex = currentTags.indexOf(tagId);
            const isAdding = tagIndex === -1;

            for (const taskId of toUpdateIds) {
                if (!reminderData[taskId]) {
                    continue;
                }
                if (!reminderData[taskId].tagIds) {
                    reminderData[taskId].tagIds = [];
                }

                const tags = reminderData[taskId].tagIds;
                const idx = tags.indexOf(tagId);
                let changed = false;

                if (isAdding) {
                    // 添加标签
                    if (idx === -1) {
                        tags.push(tagId);
                        changed = true;
                    }
                } else {
                    // 移除标签
                    if (idx > -1) {
                        tags.splice(idx, 1);
                        changed = true;
                    }
                }

                if (changed) {
                    updatedCount++;
                    const localTask = this.tasks.find(t => t.id === taskId);
                    if (localTask && !isDida) {
                        localTask.tagIds = [...tags];
                        this.updateTaskElementDOM(taskId, { tagIds: localTask.tagIds });
                    }
                }
            }

            await saveReminders(this.plugin, reminderData);

            // 广播更新事件
            this.dispatchReminderUpdate(true);

            // 提示更新的任务数
            if (isAdding) {
                showMessage(i18n("tasksTagAdded", { count: String(updatedCount), tag: String(tagName) }));
            } else {
                showMessage(i18n("tasksTagRemoved", { count: String(updatedCount), tag: String(tagName) }));
            }

            // 标签筛选状态下重新应用过滤，否则直接更新 DOM 即可
            if (filterActive || isDida) {
                this.queueLoadTasks();
            }
        } catch (error) {
            console.error("Failed to toggle task tag:", error);
            showMessage(error instanceof DidaTagSyncError ? error.message : i18n('setTaskTagFailed'));
            this.queueLoadTasks();
        }
    }

    public async getReminders(forceRefresh: boolean = false): Promise<any> {
        // 后续操作会整份保存数据，必须基于插件的最新全量缓存。
        // 看板快照可能已落后于其他项目的移动、新建或删除，不能作为写入依据。
        // forceRefresh 仍控制是否从磁盘读取，普通操作继续使用插件缓存。
        const didaViewProjects = this.isAggregateView ? this.aggregateProjectIds : [this.projectId];
        this.reminderData = await getAllReminders(this.plugin, undefined, forceRefresh, undefined, { didaViewProjects });
        return this.reminderData;
    }

    /**
     * 过滤已归档分组的未完成任务
     */
    private async filterArchivedGroupTasks(tasks: any[]): Promise<any[]> {
        try {
            const archivedGroupIdsByProject = new Map<string, Set<string>>();
            const projectIds = this.isAggregateView ? this.aggregateProjectIds : [this.projectId];

            for (const projectId of projectIds) {
                const groups = await this.projectManager.getProjectCustomGroups(projectId);
                archivedGroupIdsByProject.set(
                    projectId,
                    new Set(groups.filter((g: any) => g.archived).map((g: any) => g.id))
                );
            }

            // 过滤：如果任务属于已归档分组且未完成，则过滤掉
            return tasks.filter(t => {
                const projectId = t?.projectId;
                const archivedGroupIds = projectId ? archivedGroupIdsByProject.get(projectId) : undefined;
                if (t.customGroupId && archivedGroupIds?.has(t.customGroupId) && !t.completed) {
                    return false;
                }
                return true;
            });
        } catch (error) {
            console.error("Failed to filter tasks in archived groups", error);
            return tasks;
        }
    }

    /**
     * 让出主线程，使浏览器有机会处理用户输入、绘制等事件，
     * 从而避免长时间同步任务阻塞界面。
     */
    private yieldToMainThread(): Promise<void> {
        return new Promise(resolve => {
            if (typeof requestIdleCallback === 'function') {
                requestIdleCallback(() => resolve(), { timeout: 16 });
            } else if (typeof requestAnimationFrame === 'function') {
                requestAnimationFrame(() => resolve());
            } else {
                setTimeout(resolve, 0);
            }
        });
    }

    private async loadTaskPomodoroStats(tasks: any[], reminderData: any): Promise<Map<string, PomodoroStats>> {
        try {
            return await this.pomodoroRecordManager.resolveReminderPomodoroStatsBatch(tasks, reminderData);
        } catch (error) {
            console.warn('Failed to load kanban pomodoro statistics:', error);
            return new Map();
        }
    }

    private async refreshInitialPomodoroStats(tasks: any[], reminderData: any, firstRender: Promise<void>): Promise<void> {
        try {
            await Promise.all([firstRender, this.pomodoroRecordManager.initialize()]);
            if (this.disposed || this.isLoading || this.tasks !== tasks) return;
            const stats = await this.loadTaskPomodoroStats(tasks, reminderData);
            if (this.disposed || this.isLoading || this.tasks !== tasks) return;

            let hasVisibleStats = false;
            for (const task of tasks) {
                const entry = stats.get(task.id);
                if (!entry || !(entry.pomodoroCount || entry.focusTime || entry.totalRepeatingPomodoroCount || entry.totalRepeatingFocusTime)) continue;
                task.pomodoroCount = entry.pomodoroCount;
                task.focusTime = entry.focusTime;
                task.totalRepeatingPomodoroCount = entry.totalRepeatingPomodoroCount;
                task.totalRepeatingFocusTime = entry.totalRepeatingFocusTime;
                hasVisibleStats = true;
            }
            if (hasVisibleStats && !this.isDragging && !this.draggedGroupId && !this.draggedGroupTabId) {
                await this.renderKanban();
            }
        } catch (error) {
            console.warn('Failed to refresh initial kanban pomodoro statistics:', error);
        }
    }

    private async loadTasks() {
        if (this.disposed || this.isLoading) return;

        this.mobileTaskDrag?.cancel();
        this.isLoading = true;
        try {
            // 保存当前滚动状态，避免界面刷新时丢失滚动位置
            this.captureScrollState();
            const [reminderData] = await Promise.all([
                this.getReminders(),
                this.refreshReminderSkipDateContext(),
                this.buildMilestoneMap(),
            ]);
            if (this.disposed) return;
            // 判断当前看板项目是否为「无项目任务归属项目」
            // 如果是，则额外纳入 projectId 为空的任务（即尚未归属任何项目的任务）
            const unassignedProjectId = this.reminderSkipSettings?.unassignedTasksProjectId || '';
            const isUnassignedTargetProject = !this.isAggregateView
                && !!unassignedProjectId
                && this.projectId === unassignedProjectId;

            let projectTasks = Object.values(reminderData).filter((reminder: any) => {
                if (!reminder) return false;
                if (this.isProjectInCurrentView(reminder.projectId)) return true;
                // 无项目归属看板：显示没有指定项目的任务
                if (isUnassignedTargetProject && !reminder.projectId) return true;
                return false;
            });


            // 过滤已归档分组的未完成任务
            projectTasks = await this.filterArchivedGroupTasks(projectTasks);

            // 修复遗留：如果任务中存在 customGroupId === 'ungrouped'，视为未分组（删除该字段）
            projectTasks.forEach((t: any) => {
                if (t && t.customGroupId === 'ungrouped') {
                    delete t.customGroupId;
                }
            });
            // 为没有设置状态或状态无效的任务默认设置为 doing（进行中）
            const validStatusIds = new Set(this.kanbanStatuses.map(s => s.id));
            let hasInvalidStatus = false;
            projectTasks.forEach((t: any) => {
                if (t && !t.completed) {
                    // 检查状态是否存在且有效（属于当前项目的状态）
                    if (!t.kanbanStatus || !validStatusIds.has(t.kanbanStatus)) {
                        t.kanbanStatus = 'doing';
                        // 同步更新 reminderData 以便保存
                        if (reminderData[t.id]) {
                            reminderData[t.id].kanbanStatus = 'doing';
                        }
                        hasInvalidStatus = true;
                    }
                }
            });
            // 如果有任务状态被修正，保存到存储
            if (hasInvalidStatus) {
                saveReminders(this.plugin, reminderData).catch(err => {
                    console.error("Failed to save task status corrections:", err);
                });
            }
            const taskMap = new Map(projectTasks.map((t: any) => [t.id, { ...t }]));
            let hierarchy: TaskHierarchyIndex | undefined;
            const getHierarchy = () => hierarchy ??= new TaskHierarchyIndex(Object.values(reminderData));
            // 根据日期自动将到期（今天或过去）且未完成的父任务设置为 doing，并级联到所有后代
            try {
                const todayForDateCheck = getLogicalDateString();
                const hasDoingStatus = this.kanbanStatuses.some(s => s.id === 'doing');
                let dateCascadeChanged = false;

                if (hasDoingStatus) {
                    for (const t of projectTasks) {
                        if (!t) continue;
                        // 重复任务系列由实例日期决定显示列，不应按原始任务日期强制回退到 doing
                        if (t.repeat?.enabled) continue;
                        let hasRepeatingAncestor = false;
                        let current = t;
                        while (current?.parentId && taskMap.has(current.parentId)) {
                            const parent = taskMap.get(current.parentId);
                            if (parent?.repeat?.enabled) {
                                hasRepeatingAncestor = true;
                                break;
                            }
                            current = parent;
                        }
                        if (hasRepeatingAncestor) continue;
                        // 仅对未完成且有明确 date 的任务处理（不处理实例层的逻辑，这里作用于原始提醒与普通任务）
                        if (!t.completed && t.date && compareDateStrings(t.date, todayForDateCheck) <= 0) {
                            // 放弃状态不参与自动回退到进行中
                            if (this.isAbandonedStatus(t.kanbanStatus)) {
                                continue;
                            }
                            // 如果父任务已经是进行中，则跳过，避免重复设置及不必要的级联
                            if (t.kanbanStatus === 'doing') {
                                continue;
                            }

                            // 仅当父任务不是 doing 时，设置为 doing 并级联到后代
                            t.kanbanStatus = 'doing';
                            if (reminderData[t.id]) {
                                reminderData[t.id].kanbanStatus = 'doing';
                            }
                            dateCascadeChanged = true;

                            // 级联到后代
                            try {
                                const descendantIds = getHierarchy().descendantIds(t.id);
                                for (const did of descendantIds) {
                                    const desc = reminderData[did];
                                    if (!desc) continue;
                                    if (this.isAbandonedStatus(desc.kanbanStatus)) continue;
                                    if (!desc.completed && desc.kanbanStatus !== 'doing') {
                                        desc.kanbanStatus = 'doing';
                                        dateCascadeChanged = true;
                                    }
                                }
                            } catch (err) {
                                console.warn('date cascade descendants failed', err);
                            }
                        }
                    }
                }

                if (dateCascadeChanged) {
                    await saveReminders(this.plugin, reminderData);
                    if (this.disposed) return;
                }
            } catch (err) {
                console.warn("Failed to automatically cascade statuses based on dates:", err);
            }

            const getRootStatus = (task: any): string => {
                let current = task;
                while (current.parentId && taskMap.has(current.parentId)) {
                    current = taskMap.get(current.parentId);
                }
                return this.getTaskStatus(current);
            };

            // 处理周期事件：生成实例并筛选
            const today = getLogicalDateString();
            const allTasksWithInstances: any[] = [];

            projectTasks.forEach((reminder: any) => {
                // 对于农历重复任务，只添加符合农历日期的实例，不添加原始日期
                const isLunarRepeat = reminder.repeat?.enabled &&
                    (reminder.repeat.type === 'lunar-monthly' || reminder.repeat.type === 'lunar-yearly');

                // 修改后的逻辑：对于所有重复事件，只显示实例，不显示原始任务
                // 同时，如果任务有任何祖先是重复任务，也不显示原始任务（因为它会作为 ghost 实例显示）
                if (!reminder.repeat?.enabled) {
                    let hasRepeatingAncestor = false;
                    let current = reminder;
                    while (current.parentId && taskMap.has(current.parentId)) {
                        const parent = taskMap.get(current.parentId);
                        if (parent && parent.repeat?.enabled) {
                            hasRepeatingAncestor = true;
                            break;
                        }
                        current = parent;
                    }

                    if (!hasRepeatingAncestor) {
                        // 既不是周期任务，也没有周期祖先，正常添加
                        allTasksWithInstances.push(reminder);
                    }
                }
                // 对于所有重复事件（农历和非农历），都不添加原始任务，只添加实例

                // 如果是周期事件，生成实例
                if (reminder.repeat?.enabled) {
                    // 智能确定时间范围，确保至少能找到下一个未来实例
                    const repeatInstances = generateRepeatInstancesWithFutureGuarantee(reminder, today, {
                        isLunarRepeat,
                        settings: this.reminderSkipSettings || this.plugin?.settings,
                        holidayData: this.reminderSkipHolidayData
                    });

                    // 过滤实例：保留过去未完成、今天的、未来第一个未完成，以及所有已完成的实例
                    const isSeriesAbandoned = this.isAbandonedStatus(reminder.kanbanStatus);

                    // 原始重复任务为放弃时：只展示“放弃前快照实例”
                    if (isSeriesAbandoned) {
                        const abandonedAt = reminder.repeat?.abandonedAt || today;
                        const abandonedInstanceDate = reminder.repeat?.abandonedInstanceDate;
                        let pickedInstance: any | null = null;

                        if (abandonedInstanceDate) {
                            pickedInstance = repeatInstances.find(inst => getRepeatInstanceOriginalKey(inst) === abandonedInstanceDate) || null;
                        }
                        if (!pickedInstance) {
                            pickedInstance = this.pickSingleDisplayInstance(repeatInstances, abandonedAt);
                        }

                        if (pickedInstance) {
                            const isInstanceCompleted = !!pickedInstance.completed;
                            const isInstanceResolved = isInstanceCompleted || this.isAbandonedStatus((pickedInstance as any)?.kanbanStatus);

                            const instanceTask = {
                                ...reminder,
                                ...pickedInstance,
                                id: (pickedInstance as any).instanceId || `${reminder.id}_${pickedInstance.date}`,
                                isRepeatInstance: true,
                                completed: isInstanceCompleted,
                                completedTime: isInstanceCompleted
                                    ? (pickedInstance.completedTime || getLocalDateTimeString(new Date(pickedInstance.date)))
                                    : undefined
                            };
                            allTasksWithInstances.push(instanceTask);

                            let cutoffTime: number | undefined;
                            const realCompletedTimeStr = pickedInstance.completedTime;
                            if (realCompletedTimeStr) {
                                cutoffTime = new Date(realCompletedTimeStr).getTime();
                            } else if (isInstanceResolved) {
                                cutoffTime = new Date(`${pickedInstance.date}T23:59:59`).getTime();
                            }
                            generateSubtreeInstances(reminder.id, instanceTask.id, pickedInstance.date, allTasksWithInstances, reminderData, cutoffTime, getHierarchy());
                        }
                        return;
                    }

                    // 将实例分类为：过去未完成、今天未完成、未来未完成、未来已完成、过去已完成
                    let pastIncompleteList: any[] = [];
                    let todayIncompleteList: any[] = [];
                    let futureIncompleteList: any[] = [];
                    let futureCompletedList: any[] = [];
                    let pastCompletedList: any[] = [];

                    repeatInstances.forEach(instance => {
                        // 对于所有重复事件，只添加实例，不添加原始任务
                        const isInstanceCompleted = !!instance.completed;
                        const isInstanceAbandoned = this.isAbandonedStatus((instance as any)?.kanbanStatus);
                        // 对“是否需要补下一个实例”的判断来说，放弃实例与完成实例都视为已处理
                        const isInstanceResolved = isInstanceCompleted || isInstanceAbandoned;

                        const instanceTask = {
                            ...reminder,
                            ...instance,
                            id: instance.instanceId,
                            isRepeatInstance: true,
                            completed: isInstanceCompleted,
                            // 为已完成的实例添加完成时间（用于排序）
                            completedTime: isInstanceCompleted ? (instance.completedTime || getLocalDateTimeString(new Date(instance.date))) : undefined
                        };

                        // 按日期和完成状态分类（使用逻辑日期）
                        const instanceLogical = this.getTaskLogicalDate(instance.date, instance.time);
                        const dateComparison = compareDateStrings(instanceLogical, today);

                        let targetSubList;
                        if (dateComparison < 0) {
                            // 过去的日期
                            if (isInstanceResolved) {
                                targetSubList = pastCompletedList;
                            } else {
                                targetSubList = pastIncompleteList;
                            }
                        } else if (dateComparison === 0) {
                            // 今天的日期（只收集未完成的）
                            if (!isInstanceResolved) {
                                targetSubList = todayIncompleteList;
                            } else {
                                targetSubList = pastCompletedList; // 今天已完成算作过去
                            }
                        } else {
                            // 未来的日期
                            if (isInstanceResolved) {
                                targetSubList = futureCompletedList;
                            } else {
                                targetSubList = futureIncompleteList;
                            }
                        }

                        targetSubList.push(instanceTask);
                        // Calculate cutoff time for subtask generation (prevent new subtasks in completed instances)
                        let cutoffTime: number | undefined;
                        // Use the exact completion time if available
                        const realCompletedTimeStr = instance.completedTime;

                        // If explicit time exists, use it
                        if (realCompletedTimeStr) {
                            cutoffTime = new Date(realCompletedTimeStr).getTime();
                        } else if (isInstanceResolved) {
                            // If implicitly completed (e.g. past) or no time recorded, default to end of the instance date
                            // ensuring tasks created ON that day are included, but future tasks are excluded.
                            cutoffTime = new Date(`${instance.date}T23:59:59`).getTime();
                        }

                        // [NEW] 递归处理子任务的 ghost 实例
                        generateSubtreeInstances(reminder.id, instanceTask.id, instance.date, targetSubList, reminderData, cutoffTime, getHierarchy());
                    });

                    // 在合并前按 sort 排序，确保实例层的 sort 被应用
                    const sortBySort = (a: any, b: any) => (a.sort || 0) - (b.sort || 0);
                    pastIncompleteList.sort(sortBySort);
                    todayIncompleteList.sort(sortBySort);
                    futureIncompleteList.sort(sortBySort);
                    pastCompletedList.sort(sortBySort);
                    futureCompletedList.sort(sortBySort);

                    // 添加过去的未完成实例
                    allTasksWithInstances.push(...pastIncompleteList);

                    // 添加今天的未完成实例
                    allTasksWithInstances.push(...todayIncompleteList);

                    // 添加未来的第一个未完成实例（如果存在）
                    // 这样即使有多个已完成的未来实例，也能显示下一个未完成的实例
                    if (futureIncompleteList.length > 0) {
                        // 对于所有重复事件，如果今天没有未完成实例，就添加未来第一个未完成的
                        const hasTodayIncomplete = todayIncompleteList.length > 0;
                        if (!hasTodayIncomplete) {
                            // [Ghost logic] 确保同时添加该实例的所有 ghost 子任务
                            const firstInstanceDate = futureIncompleteList[0].date;
                            const firstInstanceGroup = futureIncompleteList.filter(inst => inst.date === firstInstanceDate);
                            allTasksWithInstances.push(...firstInstanceGroup);
                        }
                    }

                    // 添加所有已完成的实例（包括过去和未来的）- ProjectKanbanView需要显示已完成的实例
                    allTasksWithInstances.push(...pastCompletedList);
                    allTasksWithInstances.push(...futureCompletedList);
                }
            });

            // 番茄钟历史统计冷启动时先画任务，就绪后使用已经加载的任务补画统计。
            const deferPomodoroStats = allTasksWithInstances.length > 0 && !this.pomodoroRecordManager.isReady();
            const [habitData, pomodoroStats] = await Promise.all([
                allTasksWithInstances.some(task => task.linkedHabitId)
                    ? this.plugin.loadHabitData().catch((error: unknown) => {
                        console.warn('Failed to load habit data:', error);
                        return {};
                    })
                    : {},
                deferPomodoroStats ? undefined : this.loadTaskPomodoroStats(allTasksWithInstances, reminderData),
            ]);
            if (this.disposed) return;
            this.tasks = allTasksWithInstances.map((reminder: any) => {
                let status;
                if (reminder.parentId && taskMap.has(reminder.parentId)) {
                    // For ALL subtasks, their column is determined by their root parent's status
                    status = getRootStatus(reminder);
                } else {
                    // For top-level tasks, use their own status
                    status = this.getTaskStatus(reminder);
                }
                // 获取番茄钟计数（支持重复实例的单独计数）
                const stats = pomodoroStats?.get(reminder.id);

                return this.toViewTask({
                    ...reminder,
                    status: status,
                    pomodoroCount: stats?.pomodoroCount ?? 0,
                    focusTime: stats?.focusTime ?? 0,
                    linkedHabit: reminder.linkedHabitId ? (habitData?.[reminder.linkedHabitId] || null) : null,
                    totalRepeatingPomodoroCount: stats?.totalRepeatingPomodoroCount ?? 0,
                    totalRepeatingFocusTime: stats?.totalRepeatingFocusTime ?? 0
                });
            });

            this.completedSubtaskCollapse.sync(this.tasks);
            // 此处尚未应用搜索和分组筛选，只清理确实已不存在的任务。
            const loadedTaskIds = new Set(this.tasks.map(task => task.id));
            for (const id of this.taskCollapseOverrides.keys()) {
                if (!loadedTaskIds.has(id)) this.taskCollapseOverrides.delete(id);
            }

            // 任务数量大时，让出主线程以避免阻塞用户输入和绘制
            if (this.tasks.length > 100) {
                await this.yieldToMainThread();
                if (this.disposed) return;
            }

            // [NEW] 搜索过滤逻辑
            if (this.searchKeyword) {
                const keywords = this.searchKeyword.toLowerCase().split(/\s+/).filter(k => !!k);
                const matches = (t: any) => {
                    const title = (t.title || '').toLowerCase();
                    const note = getTaskNotePreviewText(t).toLowerCase();
                    const combined = `${title} ${note}`;
                    return keywords.every(k => combined.includes(k));
                };

                const matchingIds = new Set<string>();
                const taskMap = new Map(this.tasks.map(t => [t.id, t]));

                this.tasks.forEach(t => {
                    if (matches(t)) {
                        // 匹配的任务及其所有祖先都需要保留，以维持层级显示
                        let current = t;
                        while (current) {
                            matchingIds.add(current.id);
                            current = current.parentId ? taskMap.get(current.parentId) : null;
                        }
                    }
                });

                this.tasks = this.tasks.filter(t => matchingIds.has(t.id));
            }


            // [NEW] 标签(Tag)过滤逻辑
            if (this.isFilterActive) {
                if (this.selectedFilterTags.size === 0) {
                    this.tasks = [];
                } else {
                    const matchesTag = (t: any) => {
                        const tagIds = t.tagIds || [];
                        const hasNoTags = tagIds.length === 0;

                        if (this.selectedFilterTags.has('__no_tag__') && hasNoTags) return true;

                        // 如果任务有标签，检查是否有交集
                        if (tagIds.length > 0) {
                            return tagIds.some((id: string) => this.selectedFilterTags.has(id));
                        }

                        return false;
                    };

                    const matchingIds = new Set<string>();
                    const taskMap = new Map(this.tasks.map(t => [t.id, t]));

                    this.tasks.forEach(t => {
                        if (matchesTag(t)) {
                            // 匹配的任务及其所有祖先都需要保留
                            let current = t;
                            while (current) {
                                matchingIds.add(current.id);
                                current = current.parentId ? taskMap.get(current.parentId) : null;
                            }
                        }
                    });

                    this.tasks = this.tasks.filter(t => matchingIds.has(t.id));
                }
            }

            // [NEW] 日期过滤逻辑
            if (this.selectedDateFilters.size > 0 && !this.selectedDateFilters.has('all')) {
                const today = getLocalDateTimeString(new Date()).split(' ')[0];
                const startOfToday = new Date(today).getTime();
                // Get tomorrow date string
                const tomorrowDate = new Date();
                tomorrowDate.setDate(tomorrowDate.getDate() + 1);
                const tomorrow = getLocalDateTimeString(tomorrowDate).split(' ')[0];

                const matchesDate = (t: any) => {
                    // Check Completed Today
                    if (this.selectedDateFilters.has('completed_today')) {
                        if (t.completed && t.completedTime) {
                            if (t.completedTime.startsWith(today)) return true;
                        }
                    }

                    // For date-based filters, we look at active tasks or tasks with due dates
                    // (Unless user wants 'Today' to also include completed today? Usually 'Today' filter in Kanban implies Due Today)

                    // If task is completed, it usually doesn't show in "Today" unless it's "Completed Today" special filter.
                    // But if I have "Today" selected, and a task was done today, should it show?
                    // "Today" usually means "Due Today".
                    // "Today Completed" means "Done Today".

                    // Let's implement strict logic:
                    // 'today': logical date is today.
                    // 'tomorrow': logical date is tomorrow.

                    const logicalDate = this.getTaskLogicalDate(t.date, t.time);
                    // 获取任务的结束日期（逻辑日期，考虑时间因素）
                    const logicalEndDate = t.endDate ? this.getTaskLogicalDate(t.endDate, t.endTime) : null;

                    if (this.selectedDateFilters.has('today')) {
                        // 检查今天是否在任务的日期范围内
                        if (t.date) {
                            // 有结束日期：检查今天是否在 [开始日期, 结束日期] 范围内
                            if (logicalEndDate) {
                                if (compareDateStrings(today, logicalDate) >= 0 && compareDateStrings(today, logicalEndDate) <= 0) {
                                    return true;
                                }
                            } else {
                                // 无结束日期：只匹配开始日期为今天的任务
                                if (compareDateStrings(logicalDate, today) === 0) return true;
                            }
                        }
                    }

                    if (this.selectedDateFilters.has('tomorrow')) {
                        // 检查明天是否在任务的日期范围内
                        if (t.date) {
                            // 有结束日期：检查明天是否在 [开始日期, 结束日期] 范围内
                            if (logicalEndDate) {
                                if (compareDateStrings(tomorrow, logicalDate) >= 0 && compareDateStrings(tomorrow, logicalEndDate) <= 0) {
                                    return true;
                                }
                            } else {
                                // 无结束日期：只匹配开始日期为明天的任务
                                if (compareDateStrings(logicalDate, tomorrow) === 0) return true;
                            }
                        }
                    }




                    if (this.selectedDateFilters.has('other_date')) {
                        // Check if task has date, and it is NOT today and NOT tomorrow
                        if (t.date && compareDateStrings(logicalDate, today) !== 0 && compareDateStrings(logicalDate, tomorrow) !== 0) return true;
                    }

                    if (this.selectedDateFilters.has('no_date')) {
                        // Check if task has NO date property set
                        if (!t.date && !t.startDate && !t.createdTime) { // createdTime almost always exists, maybe too strict?
                            // Usually "No Date" means no 'date' or 'startDate' field.
                            return !t.date;
                        }
                        if (!t.date) return true;
                    }

                    return false;
                };

                const matchingIds = new Set<string>();
                const taskMap = new Map(this.tasks.map(t => [t.id, t]));

                this.tasks.forEach(t => {
                    if (matchesDate(t)) {
                        let current = t;
                        while (current) {
                            matchingIds.add(current.id);
                            current = current.parentId ? taskMap.get(current.parentId) : null;
                        }
                    }
                });

                this.tasks = this.tasks.filter(t => matchingIds.has(t.id));
            }

            // 归档里程碑仍可用于筛选历史任务，按应用里程碑筛选前的任务统计。
            this.archivedMilestonesByStatus.clear();
            if (this.kanbanMode === 'status') {
                const taskMap = new Map(this.tasks.map(task => [task.id, task]));
                for (const task of this.tasks) {
                    const milestoneId = task.milestoneId || taskMap.get(task.parentId)?.milestoneId;
                    if (!milestoneId || !this.milestoneMap.get(milestoneId)?.archived) continue;

                    const status = task.status || this.getTaskStatus(task);
                    let milestoneIds = this.archivedMilestonesByStatus.get(status);
                    if (!milestoneIds) {
                        milestoneIds = new Set();
                        this.archivedMilestonesByStatus.set(status, milestoneIds);
                    }
                    milestoneIds.add(milestoneId);
                }
            }

            // 里程碑筛选
            if (this.selectedFilterMilestones.size > 0) {
                const matchesMilestone = (t: any) => {
                    let filterKey: string | null = null;
                    if (this.kanbanMode === 'custom') {
                        filterKey = t.customGroupId || 'ungrouped';
                    } else if (this.kanbanMode === 'status') {
                        // 使用已计算好的 status 字段
                        filterKey = t.status;
                    } else if (this.kanbanMode === 'list') {
                        filterKey = t.customGroupId || 'ungrouped';
                    }

                    if (!filterKey || !this.selectedFilterMilestones.has(filterKey)) {
                        return true;
                    }

                    const set = this.selectedFilterMilestones.get(filterKey);
                    if (!set) return true;

                    // 如果 Set 为空，不显示任何任务
                    if (set.size === 0) {
                        return false;
                    }

                    // 获取任务的有效里程碑（考虑继承父任务的情况）
                    let effectiveMilestoneId = t.milestoneId;
                    if (!effectiveMilestoneId && t.parentId) {
                        const parentTask = taskMap.get(t.parentId);
                        if (parentTask) {
                            effectiveMilestoneId = parentTask.milestoneId;
                        }
                    }

                    if (!effectiveMilestoneId) {
                        return set.has('__no_milestone__');
                    }
                    return set.has(effectiveMilestoneId);
                };

                const taskMap = new Map(this.tasks.map(t => [t.id, t]));
                const childrenMap = new Map<string, any[]>();
                this.tasks.forEach(t => {
                    if (t.parentId && taskMap.has(t.parentId)) {
                        if (!childrenMap.has(t.parentId)) childrenMap.set(t.parentId, []);
                        childrenMap.get(t.parentId)!.push(t);
                    }
                });

                // 1. 识别直接匹配里程碑过滤器的任务
                const directMatches = new Set<string>();
                this.tasks.forEach(t => {
                    if (matchesMilestone(t)) {
                        directMatches.add(t.id);
                    }
                });

                // 2. 收集包含子任务的集合
                const includedIds = new Set<string>();
                const addWithDescendants = (taskId: string) => {
                    if (includedIds.has(taskId)) return;
                    includedIds.add(taskId);

                    const children = childrenMap.get(taskId) || [];
                    for (const child of children) {
                        // [关键改动] 如果子任务没有设置里程碑，则跟随父任务显示
                        if (!child.milestoneId) {
                            addWithDescendants(child.id);
                        }
                    }
                };

                directMatches.forEach(id => addWithDescendants(id));

                // 3. 向上追溯祖先，确保路径完整
                const finalIds = new Set<string>();
                includedIds.forEach(id => {
                    let current = taskMap.get(id);
                    while (current) {
                        finalIds.add(current.id);
                        current = current.parentId ? taskMap.get(current.parentId) : null;
                    }
                });

                this.tasks = this.tasks.filter(t => finalIds.has(t.id));
            }

            // 过滤逻辑较重时让出主线程，提升交互响应
            if (this.tasks.length > 100) {
                await this.yieldToMainThread();
                if (this.disposed) return;
            }

            this.sortTasks();

            // 默认折叠逻辑：
            // - 首次加载（或用户无任何折叠偏好）时，按照旧逻辑为非 doing 的父任务设置为折叠状态；
            // - 之后的加载尽量保留用户通过界面展开/折叠的偏好（即不再盲目 clear 并重新折叠已展开的父任务）；
            // - 同时移除那些已经不存在的任务 id，防止内存泄漏或过期状态。
            try {
                // 如果外部（例如 queueLoadTasks）请求在本次加载后恢复某些父任务折叠状态，优先恢复
                if (this._preserveCollapsedTasks && this._preserveCollapsedTasks.size > 0) {
                    this.collapsedTasks = new Set(this._preserveCollapsedTasks);
                    this._preserveCollapsedTasks = null;
                }
                const taskIds = new Set(this.tasks.map(t => t.id));

                // 清理 collapsedTasks 中已不存在的任务 id
                for (const id of Array.from(this.collapsedTasks)) {
                    if (!taskIds.has(id)) {
                        this.collapsedTasks.delete(id);
                    }
                }

                // 收集父任务及其子任务
                const parentIds = new Set<string>();
                this.tasks.forEach(t => {
                    if (t.parentId && taskIds.has(t.parentId)) {
                        parentIds.add(t.parentId);
                    }
                    // 初始化折叠状态：如果任务有明确的 fold 属性，则根据该属性设置
                    if (t.fold === true) {
                        this.collapsedTasks.add(t.id);
                    } else if (t.fold === false) {
                        this.collapsedTasks.delete(t.id);
                    }
                });

                // 仅在首次加载且用户既没有明确的折叠/展开偏号（tasks 中都没有 fold 属性）
                // 且当前 collapsedTasks 为空时，才应用默认折叠策略
                const hasExplicitFold = this.tasks.some(t => t.fold !== undefined);
                if (!this._defaultCollapseApplied && !hasExplicitFold && this.collapsedTasks.size === 0) {
                    parentIds.forEach(parentId => {
                        // 默认折叠所有父任务
                        this.collapsedTasks.add(parentId);
                    });
                    this._defaultCollapseApplied = true;
                }
            } catch (err) {
                console.warn("Failed to set tasks collapsed by default:", err);
            }


            // 校验状态列已加载批次数，不误删分组/列表模式的加载深度缓存
            try {
                if (Object.keys(this.pageIndexMap).length > 0) {
                    const taskIds = new Set(this.tasks.map(t => t.id));
                    const topLevelTasks = this.tasks.filter(t => !t.parentId || !taskIds.has(t.parentId));

                    this.kanbanStatuses.forEach(statusConfig => {
                        const statusId = statusConfig.id;
                        if (this.pageIndexMap[statusId] === undefined) return;
                        const totalTop =
                            statusId === 'completed'
                                ? topLevelTasks.filter(t => t.completed).length
                                : topLevelTasks.filter(
                                    t => !t.completed && this.getTaskStatus(t) === statusId
                                ).length;
                        const totalPages = Math.max(1, Math.ceil(totalTop / this.pageSize));
                        this.pageIndexMap[statusId] = Math.min(Math.max(1, this.pageIndexMap[statusId]), totalPages);
                    });
                }
            } catch (err) {
                // ignore
            }

            // 在重新渲染看板前让出主线程，避免长时间同步 DOM 操作阻塞交互
            await this.yieldToMainThread();

            if (this.disposed) return;
            const rendering = this.renderKanban();
            if (deferPomodoroStats) {
                void this.refreshInitialPomodoroStats(this.tasks, reminderData, rendering);
            } else {
                void rendering.catch(error => console.error('Failed to render kanban:', error));
            }
        } catch (error) {
            console.error("Failed to load tasks:", error);
            showMessage(i18n("loadTasksFailed"));
        } finally {
            this.isLoading = false;
        }
    }

    /**
     * 防抖加载任务队列：避免短时间多次触发导致界面频繁重绘和滚动位置丢失
     */
    public queueLoadTasks(delayMs: number = this._debounceDelay): Promise<void> {
        if (this.disposed) return Promise.resolve();
        // 如果已有挂起的 promise，则复用
        if (!this._pendingLoadPromise) {
            this._pendingLoadPromise = new Promise<void>((resolve) => { this._pendingLoadResolve = resolve; });
        }

        // 在防抖定时执行前，缓存当前父任务折叠状态，避免在短时间内新建子任务等操作导致折叠状态丢失或被重置
        try {
            this._preserveCollapsedTasks = new Set(this.collapsedTasks);
        } catch (e) {
            this._preserveCollapsedTasks = null;
        }

        if (this._debounceTimer) {
            this.lifecycle.clearTimeout(this._debounceTimer);
        }

        this._debounceTimer = this.lifecycle.timeout(async () => {
            try {
                await this.loadTasks();
            } catch (e) {
                console.error("queueLoadTasks: error executing loadTasks", e);
            } finally {
                if (this._pendingLoadResolve) {
                    this._pendingLoadResolve();
                }
                this._pendingLoadPromise = null;
                this._pendingLoadResolve = null;
                this._debounceTimer = null;
            }
        }, delayMs);

        return this._pendingLoadPromise as Promise<void>;
    }

    /**
     * 保存当前水平滚动（看板容器）和每列纵向滚动位置
     */
    private captureScrollState() {
        try {
            const kanbanContainer = this.container.querySelector('.project-kanban-container') as HTMLElement | null;
            const containerScrollLeft = kanbanContainer ? kanbanContainer.scrollLeft : this.container.scrollLeft;
            const columnScrollTopMap: { [key: string]: number } = {};

            const columns = this.container.querySelectorAll('.kanban-column');
            columns.forEach((col) => {
                const content = col.querySelector('.kanban-column-content') as HTMLElement | null;
                if (content) {
                    const htmlCol = col as HTMLElement;
                    const status = (htmlCol.getAttribute('data-status') || htmlCol.dataset.status) || (htmlCol.getAttribute('data-group-id') || htmlCol.dataset.groupId) || '';
                    const key = status ? status : `col-${Array.prototype.indexOf.call(columns, col)}`;
                    columnScrollTopMap[key] = content.scrollTop || 0;
                }
            });

            this._savedScrollState = {
                containerScrollLeft: containerScrollLeft || 0,
                columnScrollTopMap
            };
        } catch (err) {
            console.warn("Failed to save scroll state", err);
            this._savedScrollState = null;
        }
    }

    /**
     * 恢复之前保存的滚动位置
     */
    private restoreScrollState() {
        if (!this._savedScrollState) return;
        try {
            const { containerScrollLeft, columnScrollTopMap } = this._savedScrollState;
            const kanbanContainer = this.container.querySelector('.project-kanban-container') as HTMLElement | null;
            if (kanbanContainer) {
                // 立即恢复，如果失败再使用 setTimeout
                try {
                    kanbanContainer.scrollLeft = containerScrollLeft;
                } catch (e) { /* ignore */ }

                // setTimeout to ensure layout updated (as a safety fallback)
                this.lifecycle.timeout(() => {
                    try {
                        kanbanContainer.scrollLeft = Math.max(0, Math.min(kanbanContainer.scrollWidth - kanbanContainer.clientWidth, containerScrollLeft));
                    } catch (e) { /* ignore */ }
                }, 0);
            } else {
                // fallback
                try { this.container.scrollLeft = containerScrollLeft; } catch (e) { /* ignore */ }
            }

            // Restore columns' vertical scroll
            Object.keys(columnScrollTopMap).forEach(key => {
                // try find by status first
                let content: HTMLElement | null = null;
                if (key.startsWith('col-')) {
                    // index-based key
                    const idx = parseInt(key.replace('col-', ''), 10);
                    const columns = this.container.querySelectorAll('.kanban-column');
                    const col = columns && columns[idx] as HTMLElement | undefined;
                    content = col ? col.querySelector('.kanban-column-content') as HTMLElement : null;
                } else {
                    // try match by data-status or data-group-id
                    content = this.container.querySelector(`.kanban-column[data-status="${key}"] .kanban-column-content`) as HTMLElement;
                    if (!content) {
                        content = this.container.querySelector(`.kanban-column[data-group-id="${key}"] .kanban-column-content`) as HTMLElement;
                    }
                }
                if (content) {
                    const top = columnScrollTopMap[key] || 0;
                    // 立即恢复垂直滚动
                    try {
                        content.scrollTop = top;
                    } catch (e) { /* ignore */ }

                    // setTimeout as fallback
                    this.lifecycle.timeout(() => {
                        try {
                            content.scrollTop = Math.max(0, Math.min(content.scrollHeight - content.clientHeight, top));
                        } catch (e) { /* ignore */ }
                    }, 0);
                }
            });
        } catch (err) {
            console.warn("Failed to restore scroll state", err);
        } finally {
            this._savedScrollState = null;
        }
    }



    /**
     * 静态方法：计算给定项目的顶级任务在 kanbanStatus 上的数量（只计顶级，即没有 parentId）
     * 使用与 getTaskStatus 相同的逻辑，包括日期自动归档到进行中的逻辑
     */
    public static countTopLevelTasksByStatus(
        projectId: string,
        reminderData: any,
        kanbanStatuses?: Array<{ id: string; name?: string }>,
        settings?: any,
        holidayData: HolidayData = {}
    ): { counts: Record<string, number>; completed: number } {
        const allReminders = reminderData && typeof reminderData === 'object' ? Object.values(reminderData) : [];
        const today = getLogicalDateString();

        // Build initial counts map based on provided kanbanStatuses or fallback to legacy keys
        const counts: Record<string, number> = {};
        if (kanbanStatuses && Array.isArray(kanbanStatuses) && kanbanStatuses.length > 0) {
            kanbanStatuses.forEach(s => counts[s.id] = 0);
            if (!counts['completed']) counts['completed'] = 0;
        } else {
            counts['doing'] = 0;
            counts['short_term'] = 0;
            counts['long_term'] = 0;
            counts['completed'] = 0;
        }

        const firstNonCompletedStatus = Object.keys(counts).find(k => k !== 'completed') || null;

        const safeInc = (statusId: string | null) => {
            if (!statusId) {
                if (firstNonCompletedStatus) counts[firstNonCompletedStatus] = (counts[firstNonCompletedStatus] || 0) + 1;
                return;
            }
            if (counts.hasOwnProperty(statusId)) counts[statusId] = (counts[statusId] || 0) + 1;
            else if (firstNonCompletedStatus) counts[firstNonCompletedStatus] = (counts[firstNonCompletedStatus] || 0) + 1;
        };

        allReminders.forEach((r: any) => {
            if (!r || typeof r !== 'object') return;
            const hasParent = r.hasOwnProperty('parentId') && r.parentId !== undefined && r.parentId !== null && String(r.parentId).trim() !== '';
            if (r.projectId !== projectId || hasParent) return;

            const isCompletedFlag = !!r.completed || (r.completedTime !== undefined && r.completedTime !== null && String(r.completedTime).trim() !== '');

            if (r.repeat && r.repeat.enabled) {
                // 原始重复任务已放弃：不再按未来实例展开，仅按放弃状态计一次
                if (r.kanbanStatus === 'abandoned') {
                    safeInc('abandoned');
                    return;
                }

                const rangeStart = r.startDate || r.date || r.createdTime?.split('T')[0] || '2020-01-01';
                const futureDate = new Date();
                futureDate.setDate(futureDate.getDate() + 365);
                const rangeEnd = getLocalDateString(futureDate);

                let repeatInstances: any[] = [];
                try {
                    repeatInstances = generateRepeatInstances(r, rangeStart, rangeEnd, 100, {
                        settings,
                        holidayData
                    })
                        .filter((instance: any) => !shouldSkipReminderOnDate(
                            { ...r, ...instance, repeat: r.repeat },
                            this.getTaskLogicalDate(instance.date, instance.time) || instance.date,
                            settings,
                            holidayData
                        ));
                } catch (e) {
                    console.error("Failed to generate repeat instances", e);
                    repeatInstances = [];
                }

                let hasTodayIncomplete = false;
                const futureIncompleteList: any[] = [];

                repeatInstances.forEach((instance: any) => {
                    const isInstanceCompleted = !!instance.completed;
                    // 静态方法内避免调用实例方法
                    const isInstanceAbandoned = instance?.kanbanStatus === 'abandoned';
                    const isInstanceResolved = isInstanceCompleted || isInstanceAbandoned;
                    const instanceLogical = this.getTaskLogicalDate(instance.date, instance.time);
                    const dateComparison = compareDateStrings(instanceLogical, today);

                    if (isInstanceCompleted) {
                        counts['completed'] = (counts['completed'] || 0) + 1;
                    } else if (isInstanceAbandoned) {
                        safeInc('abandoned');
                    } else {
                        const effectiveStatus = instance.kanbanStatus || null;
                        if (dateComparison <= 0) {
                            // past or today -> prefer a 'doing' status if present
                            if (counts.hasOwnProperty('doing')) safeInc('doing');
                            else safeInc(effectiveStatus);
                            if (dateComparison === 0 && !isInstanceResolved) hasTodayIncomplete = true;
                        } else {
                            futureIncompleteList.push({ ...instance });
                        }
                    }
                });

                if (!hasTodayIncomplete && futureIncompleteList.length > 0) {
                    const firstFuture = futureIncompleteList[0];
                    const eff = firstFuture.kanbanStatus || null;
                    if (eff) safeInc(eff);
                    else if (firstFuture.termType === 'long_term' && counts.hasOwnProperty('long_term')) safeInc('long_term');
                    else if (counts.hasOwnProperty('short_term')) safeInc('short_term');
                    else safeInc(null);
                }

            } else {
                if (isCompletedFlag) {
                    counts['completed'] = (counts['completed'] || 0) + 1;
                    return;
                }

                const eff = r.kanbanStatus || null;
                if (eff && eff !== 'completed') {
                    safeInc(eff);
                    return;
                }

                if (r.date) {
                    const logicalR = this.getTaskLogicalDate(r.date, r.time);
                    const dateComparison = compareDateStrings(logicalR, today);
                    if (dateComparison <= 0) {
                        if (counts.hasOwnProperty('doing')) safeInc('doing');
                        else safeInc(null);
                        return;
                    }
                }

                if (r.termType === 'long_term' && counts.hasOwnProperty('long_term')) {
                    safeInc('long_term');
                } else if (r.termType === 'doing' && counts.hasOwnProperty('doing')) {
                    safeInc('doing');
                } else if (counts.hasOwnProperty('short_term')) {
                    safeInc('short_term');
                } else {
                    safeInc(null);
                }
            }
        });

        return { counts, completed: counts['completed'] || 0 };
    }

    /**
     * 计算任务的看板状态
     * 优先使用kanbanStatus
     */
    public getTaskStatus(task: any): string {
        // 如果任务已完成，直接返回
        if (task.completed) return 'completed';

        // 重复实例：今天或已过且未完成时，展示在 doing（仅展示层，不回写原始任务状态）
        if (task.isRepeatInstance && task.date) {
            if (this.isAbandonedStatus(task.kanbanStatus)) {
                return task.kanbanStatus;
            }
            const today = getLogicalDateString();
            const logicalDate = this.getTaskLogicalDate(task.date, task.time);
            if (compareDateStrings(logicalDate, today) <= 0) {
                const hasDoingStatus = this.kanbanStatuses.some(s => s.id === 'doing');
                if (hasDoingStatus) return 'doing';
            }
        }

        // 如果有 kanbanStatus 且是有效的状态ID，使用之
        if (task.kanbanStatus) {
            const validStatus = this.kanbanStatuses.find(s => s.id === task.kanbanStatus);
            if (validStatus) return task.kanbanStatus;
        }

        // 默认返回进行中
        return 'doing';
    }

    // 为“放弃的重复系列”挑选快照实例：截止放弃日期前最新一个；若此前没有则取第一个未来实例
    private pickSingleDisplayInstance(instances: any[], cutoffDate: string): any | null {
        if (!Array.isArray(instances) || instances.length === 0) return null;

        const sorted = [...instances].sort((a, b) => {
            const aDate = this.getTaskLogicalDate(a?.date, a?.time);
            const bDate = this.getTaskLogicalDate(b?.date, b?.time);
            return compareDateStrings(aDate, bDate);
        });

        let latestBeforeOrAt: any | null = null;
        for (const inst of sorted) {
            const logicalDate = this.getTaskLogicalDate(inst?.date, inst?.time);
            if (compareDateStrings(logicalDate, cutoffDate) <= 0) {
                latestBeforeOrAt = inst;
            } else {
                break;
            }
        }

        if (latestBeforeOrAt) return latestBeforeOrAt;
        return sorted[0] || null;
    }

    // 对重复实例优先使用 instanceId 中携带的原始生成日期作为实例键
    public getRepeatInstanceOriginalDate(task: any): string {
        if (!task) return '';
        const instanceId = typeof task.id === 'string' ? task.id : '';
        const fallbackDate = task.date || '';

        if (!instanceId) return fallbackDate;
        const lastUnderscoreIndex = instanceId.lastIndexOf('_');
        if (lastUnderscoreIndex < 0 || lastUnderscoreIndex === instanceId.length - 1) {
            return fallbackDate;
        }

        const originalDate = instanceId.substring(lastUnderscoreIndex + 1);
        if (/^\d{4}-\d{2}-\d{2}$/.test(originalDate) || /^\d{8}$/.test(originalDate)) {
            return originalDate;
        }
        return fallbackDate;
    }

    private isAbandonedStatus(statusId: string | null | undefined): boolean {
        return statusId === 'abandoned';
    }

    private isAbandonedTask(task: any): boolean {
        return this.isAbandonedStatus(this.getTaskStatus(task));
    }

    private getListModeVisibleTasks(tasks: any[]): any[] {
        // 列表视图需要显示全部状态（未完成/已完成/已放弃）
        return tasks;
    }

    /**
     * 计算任务的嵌套层级
     * @param taskId 任务ID
     * @returns 层级（0为顶层）
     */
    private calculateTaskLevel(taskId: string): number {
        let level = 0;
        let currentId = taskId;
        const taskMap = new Map();
        this.tasks.forEach(t => taskMap.set(t.id, t));

        const visited = new Set();
        while (currentId && !visited.has(currentId)) {
            visited.add(currentId);
            const task = taskMap.get(currentId);
            if (!task || !task.parentId) break;

            // 检查父任务是否存在于当前任务列表中
            const parentTask = taskMap.get(task.parentId);
            if (!parentTask) break;

            level++;
            currentId = task.parentId;
            if (level > 10) break; // 限制最大深度
        }
        return level;
    }

    private getKanbanSortAvailableMethods() {
        return [
            { key: 'priority', label: () => i18n('sortByPriority') || i18n('sortingPriority'), icon: '🎯' },
            { key: 'category', label: () => i18n('sortByCategory') || '分类', icon: '🏷️' },
            { key: 'time', label: () => i18n('sortByTime') || i18n('sortByStartDate') || '按开始日期排序', icon: '🕐' },
            { key: 'endDate', label: () => i18n('sortByEndDate') || '按结束日期排序', icon: '🗓️' },
            { key: 'created', label: () => i18n('sortByCreated'), icon: '📅' },
            { key: 'title', label: () => i18n('sortByTitle') || i18n('sortingTitle'), icon: '📝' },
            { key: 'manual', label: () => i18n('sortByManual'), icon: '↕️' },
        ];
    }

    private normalizeKanbanSortCriteria(criteria: any): SortCriterion[] {
        const availableMethods = new Set(this.getKanbanSortAvailableMethods().map(method => method.key));
        const normalized = Array.isArray(criteria)
            ? criteria
                .map((criterion: any) => {
                    const rawMethod = String(criterion?.method || '');
                    const method = rawMethod === 'createdAt' ? 'created' : rawMethod;
                    return {
                        method,
                        order: criterion?.order === 'desc' ? 'desc' : 'asc'
                    };
                })
                .filter((criterion: SortCriterion) => availableMethods.has(criterion.method))
            : [];

        if (normalized.length > 0) {
            return normalized;
        }
        return [{ method: 'priority', order: 'desc' }];
    }

    private getActiveSortCriteria(): SortCriterion[] {
        return this.normalizeKanbanSortCriteria(this.currentSortCriteria);
    }

    /**
     * 当里程碑筛选器只选中了一个里程碑时，返回该里程碑 ID，用于新建任务时自动填充。
     */
    private getSingleFilteredMilestoneId(filterKey: string): string | undefined {
        const set = this.selectedFilterMilestones.get(filterKey);
        if (!set || set.size !== 1) return undefined;
        const milestoneId = set.values().next().value;
        if (milestoneId === '__no_milestone__') return undefined;
        return milestoneId;
    }

    private syncLegacySortStateFromCriteria() {
        const primary = this.getActiveSortCriteria()[0] || { method: 'priority', order: 'desc' as const };
        this.currentSort = primary.method;
        this.currentSortOrder = primary.order;
    }



    private async saveFolderKanbanSetting(partial: Partial<FolderKanbanSettings>): Promise<void> {
        const folderId = this.viewOptions?.folderId;
        if (!folderId) return;
        try {
            const folderManager = ProjectFolderManager.getInstance(this.plugin);
            const folder = folderManager.getFolderById(folderId);
            if (!folder) return;
            const merged: FolderKanbanSettings = { ...(folder.kanbanSettings || {}), ...partial };
            await folderManager.updateFolder(folderId, { kanbanSettings: merged });
        } catch (error) {
            console.warn("Failed to save folder kanban settings:", error);
        }
    }

    private async loadKanbanSortConfig() {
        try {
            // 优先从文件夹设置加载排序配置
            if (this.isAggregateView && this.viewOptions.folderId) {
                const folderManager = ProjectFolderManager.getInstance(this.plugin);
                const folder = folderManager.getFolderById(this.viewOptions.folderId);
                const folderSortCriteria = folder?.kanbanSettings?.sortCriteria;
                if (folderSortCriteria && Array.isArray(folderSortCriteria) && folderSortCriteria.length > 0) {
                    const criteria = this.normalizeKanbanSortCriteria(folderSortCriteria);
                    this.currentSortCriteria = criteria;
                    this.syncLegacySortStateFromCriteria();
                    // 同步加载 doneSort 设置
                    if (folder?.kanbanSettings?.doneSort) {
                        this.doneSort = folder.kanbanSettings.doneSort;
                    }
                    if (folder?.kanbanSettings?.doneSortOrder) {
                        this.doneSortOrder = folder.kanbanSettings.doneSortOrder;
                    }
                    return;
                }
            }
            const projectData = await this.plugin.loadProjectData() || {};
            const sortProjectId = this.isAggregateView ? this.getDefaultProjectIdForCreate() : this.projectId;
            const project = (projectData[sortProjectId] || {}) as KanbanSortConfigProjectData;
            const legacySortRule = project.sortRule || await this.projectManager.getProjectSortRule(sortProjectId) || 'priority';
            const legacySortOrder = project.sortOrder || await this.projectManager.getProjectSortOrder(sortProjectId) || 'desc';
            const criteria = this.normalizeKanbanSortCriteria(
                project.sortCriteria && Array.isArray(project.sortCriteria) && project.sortCriteria.length > 0
                    ? project.sortCriteria
                    : [{ method: legacySortRule, order: legacySortOrder }]
            );

            this.currentSortCriteria = criteria;
            this.syncLegacySortStateFromCriteria();
        } catch (error) {
            console.warn("Failed to load kanban sort configuration; using default order", error);
            this.currentSortCriteria = [{ method: 'priority', order: 'desc' }];
            this.syncLegacySortStateFromCriteria();
        }
    }

    private async saveKanbanSortConfig(criteria: SortCriterion[]) {
        const normalized = this.normalizeKanbanSortCriteria(criteria);
        this.currentSortCriteria = normalized;
        this.syncLegacySortStateFromCriteria();

        try {
            if (this.isAggregateView) {
                await this.saveFolderKanbanSetting({ sortCriteria: normalized });
                return;
            }
            const projectData = await this.plugin.loadProjectData() || {};
            const project = (projectData[this.projectId] || {}) as KanbanSortConfigProjectData;
            const primary = normalized[0] || { method: 'priority', order: 'desc' as const };

            project.sortCriteria = normalized;
            project.sortRule = primary.method;
            project.sortOrder = primary.order;
            projectData[this.projectId] = project;
            await this.plugin.saveProjectData(projectData);
        } catch (error) {
            console.warn("Failed to save kanban sort configuration", error);
        }
    }

    private updateSortButtonTitle() {
        if (this.sortButton) {
            const activeCriteria = this.getActiveSortCriteria();
            let fullSortDescription: string;

            if (!activeCriteria || activeCriteria.length === 0) {
                fullSortDescription = i18n('sortBy');
            } else if (activeCriteria.length === 1) {
                fullSortDescription = getSortCriterionName(activeCriteria[0]);
            } else {
                fullSortDescription = activeCriteria.map((criterion, index) => `${index + 1}. ${getSortCriterionName(criterion)}`).join('<br>');
            }

            this.sortButton.classList.add('ariaLabel');
            this.sortButton.setAttribute('aria-label', `${i18n('sortBy')}:<br>${fullSortDescription}`);
        }
    }

    private updateDoneSortButtonTitle() {
        if (this.doneSortButton) {
            const sortNames = {
                'completedTime': i18n('sortByCompletedTime'),
                'title': i18n('sortingTitle'),
                'priority': i18n('sortingPriority'),
                'time': i18n('sortBySetTime')
            };
            const orderNames = {
                'asc': i18n('ascendingOrder'),
                'desc': i18n('descendingOrder')
            };
            this.doneSortButton.classList.add('ariaLabel'); this.doneSortButton.setAttribute('aria-label', `${i18n('sortBy')}: ${sortNames[this.doneSort] || i18n('sortByCompletedTime')} (${orderNames[this.doneSortOrder] || i18n('descendingOrder')})`);
        }
    }

    private sortTasks() {
        const criteria = this.getActiveSortCriteria();
        this.tasks.sort((a, b) => this.sortByCriteria(a, b, criteria));
    }

    private compareByCriterion(a: any, b: any, criterion: SortCriterion): number {
        let result = 0;

        switch (criterion.method) {
            case 'priority':
                // 多选排序中，priority 只比较优先级本身，让后续条件（如分类）可以生效
                result = this.compareByPriorityValue(a, b); // 默认高优先级在前
                return criterion.order === 'desc' ? result : -result;
            case 'category':
                result = this.compareByCategory(a, b);
                break;
            case 'time':
            case 'startDate':
                // 多选排序中，time/startDate 只比较时间本身，不在这里追加优先级兜底
                result = this.compareByTimeForCriteria(a, b);
                break;
            case 'endDate':
                // 多选排序中，endDate 只比较结束时间本身
                result = this.compareByEndDateForCriteria(a, b);
                break;
            case 'created':
                result = this.compareByCreatedAt(a, b);
                break;
            case 'title':
                // 多选排序中，title 只比较标题本身
                result = this.compareByTitleForCriteria(a, b);
                break;
            case 'manual':
                result = this.getTaskSortValue(a) - this.getTaskSortValue(b);
                break;
            default:
                result = 0;
        }

        return criterion.order === 'desc' ? -result : result;
    }

    private sortByCriteria(a: any, b: any, criteria: SortCriterion[]): number {
        // 置顶任务优先显示（相同完成状态下）
        const pinA = a.pinned ? 0 : 1;
        const pinB = b.pinned ? 0 : 1;
        if (pinA !== pinB) {
            return pinA - pinB;
        }

        for (const criterion of criteria) {
            const result = this.compareByCriterion(a, b, criterion);
            if (result !== 0) {
                return result;
            }
        }

        // 所有排序条件都相同时，按手动 sort 保持稳定顺序（无论是否包含 priority）
        const sortDiff = this.getTaskSortValue(a) - this.getTaskSortValue(b);
        if (sortDiff !== 0) {
            return sortDiff;
        }

        return this.compareByCreatedAt(a, b);
    }

    public compareByPriority(a: any, b: any): number {
        const priorityOrder = { 'high': 3, 'medium': 2, 'low': 1, 'none': 0 };
        const priorityA = priorityOrder[a.priority || 'none'] || 0;
        const priorityB = priorityOrder[b.priority || 'none'] || 0;

        // 1. 按优先级排序
        const priorityDiff = priorityB - priorityA; // 高优先级在前
        if (priorityDiff !== 0) {
            return priorityDiff;
        }

        // 2. 同优先级内按手动排序（支持重复实例）
        const sortA = this.getTaskSortValue(a);
        const sortB = this.getTaskSortValue(b);

        if (sortA !== sortB) {
            return sortA - sortB; // 手动排序值小的在前
        }

        // 3. 如果手动排序值也相同，按时间排序（考虑跨天事件和全天事件）
        const timeResult = this.compareByTime(a, b);
        if (timeResult !== 0) {
            return timeResult;
        }

        // 4. 最后兜底：按创建时间排序
        const timeA = a.createdTime ? new Date(a.createdTime).getTime() : (a.createdAt ? new Date(a.createdAt).getTime() : 0);
        const timeB = b.createdTime ? new Date(b.createdTime).getTime() : (b.createdAt ? new Date(b.createdAt).getTime() : 0);
        return timeB - timeA; // 最新创建的在前
    }

    private compareByCategory(a: any, b: any): number {
        const categories = this.categoryManager.getCategories();
        const categoryOrder = new Map<string, number>();
        categories.forEach((cat, index) => {
            categoryOrder.set(cat.id, index);
        });

        const getPrimaryCategoryId = (task: any): string => {
            let categoryId = task?.categoryId;

            // 重复实例没有 categoryId 时，回退原始任务分类
            if (!categoryId && task?.isRepeatInstance && task?.originalId && this.reminderData) {
                const originalTask = this.reminderData[task.originalId];
                if (originalTask) {
                    categoryId = originalTask.categoryId;
                }
            }

            if (!categoryId) return 'none';
            const ids = String(categoryId).split(',').map((id: string) => id.trim()).filter((id: string) => id);
            if (ids.length === 0) return 'none';
            if (ids.length === 1) return ids[0];

            let bestId = ids[0];
            let bestOrder = categoryOrder.get(bestId) ?? Number.MAX_SAFE_INTEGER;
            for (let i = 1; i < ids.length; i++) {
                const id = ids[i];
                const order = categoryOrder.get(id) ?? Number.MAX_SAFE_INTEGER;
                if (order < bestOrder) {
                    bestOrder = order;
                    bestId = id;
                }
            }
            return bestId;
        };

        const catA = getPrimaryCategoryId(a);
        const catB = getPrimaryCategoryId(b);

        if (catA === 'none' && catB === 'none') return 0;
        if (catA === 'none') return 1;
        if (catB === 'none') return -1;

        const orderA = categoryOrder.get(catA) ?? Number.MAX_SAFE_INTEGER;
        const orderB = categoryOrder.get(catB) ?? Number.MAX_SAFE_INTEGER;
        return orderA - orderB;
    }

    /**
     * 获取任务的排序值（支持重复实例）
     */
    private getTaskSortValue(task: any): number {
        if (!task) return 0;

        // 重复实例的手动排序统一读取原始任务 sort
        if (task.isRepeatInstance && task.originalId) {
            const originalTask = this.reminderData?.[task.originalId];
            if (originalTask) {
                return originalTask.sort ?? task.sort ?? 0;
            }
        }

        // 普通任务或没有 instanceModifications 的实例
        return task.sort || 0;
    }

    private compareByTime(a: any, b: any): number {
        const hasDateA = !!a.date;
        const hasDateB = !!b.date;

        if (!hasDateA && !hasDateB) {
            return 0;
        }
        if (!hasDateA) return 1;  // a 无日期，排在后面
        if (!hasDateB) return -1; // b 无日期，排在后面

        // 都有日期时，按日期时间排序
        // 对于重复任务实例，a.date 已经是实例的日期，而不是原始任务的日期
        const dateA = new Date(a.date + (a.time ? `T${a.time}` : 'T00:00'));
        const dateB = new Date(b.date + (b.time ? `T${b.time}` : 'T00:00'));

        // 如果解析失败，返回0
        if (isNaN(dateA.getTime()) || isNaN(dateB.getTime())) {
            if (isNaN(dateA.getTime()) && isNaN(dateB.getTime())) return 0;
            return isNaN(dateA.getTime()) ? 1 : -1;
        }

        // 首先按日期时间排序
        const timeDiff = dateA.getTime() - dateB.getTime();
        if (timeDiff !== 0) {
            return timeDiff;
        }

        // 时间相同时，考虑跨天事件和全天事件的优先级
        const isSpanningA = a.endDate && a.endDate !== a.date;
        const isSpanningB = b.endDate && b.endDate !== b.date;
        const isAllDayA = !a.time;
        const isAllDayB = !b.time;

        // 跨天事件 > 有时间的单日事件 > 全天事件
        if (isSpanningA && !isSpanningB) return -1;
        if (!isSpanningA && isSpanningB) return 1;

        if (!isSpanningA && !isSpanningB) {
            // 都不是跨天事件，有时间的优先于全天事件
            if (!isAllDayA && isAllDayB) return -1;
            if (isAllDayA && !isAllDayB) return 1;
        }

        // 时间相同且类型相同时，按优先级排序
        return this.compareByPriorityValue(a, b);
    }

    private compareByTimeForCriteria(a: any, b: any): number {
        const hasDateA = !!a.date;
        const hasDateB = !!b.date;

        if (!hasDateA && !hasDateB) return 0;
        if (!hasDateA) return 1;
        if (!hasDateB) return -1;

        const dateA = new Date(a.date + (a.time ? `T${a.time}` : 'T00:00'));
        const dateB = new Date(b.date + (b.time ? `T${b.time}` : 'T00:00'));

        if (isNaN(dateA.getTime()) || isNaN(dateB.getTime())) {
            if (isNaN(dateA.getTime()) && isNaN(dateB.getTime())) return 0;
            return isNaN(dateA.getTime()) ? 1 : -1;
        }

        const timeDiff = dateA.getTime() - dateB.getTime();
        if (timeDiff !== 0) return timeDiff;

        const isSpanningA = a.endDate && a.endDate !== a.date;
        const isSpanningB = b.endDate && b.endDate !== b.date;
        const isAllDayA = !a.time;
        const isAllDayB = !b.time;

        if (isSpanningA && !isSpanningB) return -1;
        if (!isSpanningA && isSpanningB) return 1;

        if (!isSpanningA && !isSpanningB) {
            if (!isAllDayA && isAllDayB) return -1;
            if (isAllDayA && !isAllDayB) return 1;
        }

        return 0;
    }

    private compareByEndDateForCriteria(a: any, b: any): number {
        const endDateStrA = a.endDate || a.date;
        const endDateStrB = b.endDate || b.date;
        const hasDateA = !!endDateStrA;
        const hasDateB = !!endDateStrB;

        if (!hasDateA && !hasDateB) return 0;
        if (!hasDateA) return 1;
        if (!hasDateB) return -1;

        const timeStrA = a.endDate ? (a.endTime || a.time) : a.time;
        const timeStrB = b.endDate ? (b.endTime || b.time) : b.time;

        const dateA = new Date(endDateStrA + (timeStrA ? `T${timeStrA}` : 'T00:00'));
        const dateB = new Date(endDateStrB + (timeStrB ? `T${timeStrB}` : 'T00:00'));

        if (isNaN(dateA.getTime()) || isNaN(dateB.getTime())) {
            if (isNaN(dateA.getTime()) && isNaN(dateB.getTime())) return 0;
            return isNaN(dateA.getTime()) ? 1 : -1;
        }

        const timeDiff = dateA.getTime() - dateB.getTime();
        if (timeDiff !== 0) return timeDiff;

        const isSpanningA = a.endDate && a.date && a.endDate !== a.date;
        const isSpanningB = b.endDate && b.date && b.endDate !== b.date;
        const isAllDayA = !timeStrA;
        const isAllDayB = !timeStrB;

        if (isSpanningA && !isSpanningB) return -1;
        if (!isSpanningA && isSpanningB) return 1;

        if (!isSpanningA && !isSpanningB) {
            if (!isAllDayA && isAllDayB) return -1;
            if (isAllDayA && !isAllDayB) return 1;
        }

        return 0;
    }

    // 优先级数值比较（用于时间相同时的排序）
    private compareByPriorityValue(a: any, b: any): number {
        const priorityOrder = { 'high': 3, 'medium': 2, 'low': 1, 'none': 0 };
        const priorityA = priorityOrder[a.priority || 'none'] || 0;
        const priorityB = priorityOrder[b.priority || 'none'] || 0;
        return priorityB - priorityA; // 高优先级在前
    }

    private compareByTitle(a: any, b: any): number {
        const titleA = (a.title || '').toLowerCase();
        const titleB = (b.title || '').toLowerCase();
        const titleCompare = titleA.localeCompare(titleB, 'zh-CN');
        if (titleCompare !== 0) {
            return titleCompare;
        }
        // 标题相同时，按手动排序值排序（支持重复实例）
        const sortA = this.getTaskSortValue(a);
        const sortB = this.getTaskSortValue(b);
        if (sortA !== sortB) {
            return sortA - sortB; // 手动排序值小的在前
        }
        // 手动排序值也相同时，按时间排序（考虑跨天事件和全天事件）
        const timeResult = this.compareByTime(a, b);
        if (timeResult !== 0) {
            return timeResult;
        }
        // 最后兜底：按创建时间排序
        const timeA = a.createdTime ? new Date(a.createdTime).getTime() : (a.createdAt ? new Date(a.createdAt).getTime() : 0);
        const timeB = b.createdTime ? new Date(b.createdTime).getTime() : (b.createdAt ? new Date(b.createdAt).getTime() : 0);
        return timeB - timeA; // 最新创建的在前
    }

    private compareByTitleForCriteria(a: any, b: any): number {
        const titleA = (a.title || '').toLowerCase();
        const titleB = (b.title || '').toLowerCase();
        return titleA.localeCompare(titleB, getLocaleTag());
    }

    private compareByCreatedAt(a: any, b: any): number {
        const timeA = a.createdTime ? new Date(a.createdTime).getTime() : (a.createdAt ? new Date(a.createdAt).getTime() : 0);
        const timeB = b.createdTime ? new Date(b.createdTime).getTime() : (b.createdAt ? new Date(b.createdAt).getTime() : 0);
        return timeA - timeB;
    }

    private compareByCompletedTime(a: any, b: any): number {
        const timeA = a.completedTime ? new Date(a.completedTime).getTime() : 0;
        const timeB = b.completedTime ? new Date(b.completedTime).getTime() : 0;
        if (timeA === timeB) {
            return new Date(b.createdTime).getTime() - new Date(a.createdTime).getTime();
        }
        return timeA - timeB;
    }

    private openCalendarForProject() {
        this.plugin.openCalendarTab({ projectFilter: this.projectId });
    }

    private sortDoneTasks(tasks: any[]): any[] {
        const sortedTasks = [...tasks];
        sortedTasks.sort((a, b) => {
            // 特殊处理时间排序
            if (this.doneSort === 'time') {
                const hasDateA = !!a.date;
                const hasDateB = !!b.date;

                if (hasDateA && !hasDateB) return -1;
                if (!hasDateA && hasDateB) return 1;
                if (!hasDateA && !hasDateB) {
                    return this.compareByCreatedAt(b, a);
                }

                const result = this.compareByTime(a, b);
                return this.doneSortOrder === 'desc' ? -result : result;
            }

            let result = 0;
            switch (this.doneSort) {
                case 'completedTime':
                    result = this.compareByCompletedTime(a, b);
                    break;
                case 'title':
                    result = this.compareByTitle(a, b);
                    break;
                case 'priority':
                    result = this.compareByPriority(a, b);
                    break;
                case 'time':
                    result = this.compareByTime(a, b);
                    break;
                case 'createdAt':
                    result = this.compareByCreatedAt(a, b);
                    break;
                default:
                    result = this.compareByCompletedTime(a, b);
            }

            if (this.doneSort === 'priority') {
                result = -result;
            }

            return this.doneSortOrder === 'desc' ? -result : result;
        });
        return sortedTasks;
    }

    private async renderKanban() {
        if (this.disposed) return;
        this.mobileTaskDrag?.cancel();
        // 保存滚动位置（如果还没有被上层保存）
        if (!this._savedScrollState) this.captureScrollState();
        this.clearScrollLoadObservers();

        const kanbanContainer = this.container.querySelector('.project-kanban-container') as HTMLElement;
        if (kanbanContainer) {
            // 只有在项目变了或者模式变了的时候才全量清空，避免水平滚动条跳动
            if (this._lastRenderedProjectId !== this.projectId || this._lastRenderMode !== this.kanbanMode) {
                kanbanContainer.innerHTML = '';
                this.pageIndexMap = {};
                this._lastRenderedProjectId = this.projectId;
                this._lastRenderMode = this.kanbanMode;
            }
        }

        if (this.kanbanMode === 'status') {
            await this.renderStatusKanban();
            if (this.disposed) return;
        } else if (this.kanbanMode === 'list') {
            await this.renderListKanban();
            if (this.disposed) return;
        } else {
            await this.renderCustomGroupKanban();
            if (this.disposed) return;
        }

        // 恢复滚动位置（如果有的话）
        if (this.disposed) return;
        this.restoreScrollState();
        this.checkVip();
    }

    private async renderCustomGroupKanban() {
        if (this.disposed) return;
        // 使用项目管理器获取自定义分组
        const projectGroups = await this.getProjectCustomGroupsForView();
        if (this.disposed) return;

        // 过滤掉已归档的分组，并排序
        // 聚合看板：先按项目在 aggregateProjectIds 中的顺序排（确保同一项目的分组聚在一起），再按分组自身 sort 排
        // 普通看板：直接按 sort 排
        const activeGroups = projectGroups
            .filter((g: any) => !g.archived)
            .sort((a: any, b: any) => {
                if (this.isAggregateView) {
                    const aProjectIdx = this.aggregateProjectIds.indexOf(a.__realProjectId);
                    const bProjectIdx = this.aggregateProjectIds.indexOf(b.__realProjectId);
                    if (aProjectIdx !== bProjectIdx) return aProjectIdx - bProjectIdx;
                }
                return (a.sort || 0) - (b.sort || 0);
            });


        if (activeGroups.length === 0 && !this.hasUngroupedMilestoneFilter()) {
            // 如果没有自定义分组，显示提示
            this.renderEmptyCustomGroupKanban();
            return;
        }

        const kanbanContainer = this.container.querySelector('.project-kanban-container') as HTMLElement;
        if (!kanbanContainer) return;

        // [修改/完善] 移除不再存在的分组列（例如已归档或已删除的分组）
        const activeGroupIds = new Set(activeGroups.map((g: any) => g.id));
        activeGroupIds.add('ungrouped'); // 虽然未分组在后面单独处理，但这里先排除它防止被提前移除

        const allColumns = Array.from(kanbanContainer.querySelectorAll('.kanban-column')) as HTMLElement[];
        allColumns.forEach(col => {
            const gid = (col as HTMLElement).dataset.groupId;
            // 只有属于自定义分组的列才在这里处理
            if (gid && (col.classList.contains(`kanban-column-custom-group-${gid}`) || gid === 'ungrouped')) {
                if (!activeGroupIds.has(gid)) {
                    col.remove();
                }
            }
        });

        // 移除可能存在的空状态提示
        const emptyState = kanbanContainer.querySelector('.empty-custom-group-state');
        if (emptyState) {
            emptyState.remove();
        }

        // 按 kanbanStatuses 中定义的所有状态分组任务
        const statusTasks: { [status: string]: any[] } = {};
        this.kanbanStatuses.forEach(status => {
            if (status.id === 'completed') {
                // 已完成任务单独处理（按完成时间排序）
                const completed = this.tasks.filter(task => task.completed);
                completed.sort((a, b) => {
                    const timeA = a.completedTime ? new Date(a.completedTime).getTime() : 0;
                    const timeB = b.completedTime ? new Date(b.completedTime).getTime() : 0;
                    return timeB - timeA;
                });
                statusTasks[status.id] = completed;
            } else {
                // 未完成任务按状态分组
                statusTasks[status.id] = this.tasks.filter(task => !task.completed && this.getTaskStatus(task) === status.id);
            }
        });

        const todayStr = getLogicalDateString();

        // 页签模式：每次只展示一个分组，分组内容占满容器
        if (this.customGroupTabsMode) {
            await this.renderCustomGroupKanbanTabs(kanbanContainer, activeGroups, statusTasks, todayStr);
            if (this.disposed) return;
            return;
        }

        // 关闭页签模式后，清理旧的页签容器
        const tabsWrapper = kanbanContainer.querySelector('.custom-group-tabs-wrapper');
        if (tabsWrapper) {
            kanbanContainer.innerHTML = '';
        }

        // 为每个自定义分组创建状态子列（使用 kanbanStatuses 中定义的所有状态）
        activeGroups.forEach((group: any) => {
            const groupStatusTasks: { [status: string]: any[] } = {};
            const visibleStatuses = this.getVisibleStatusesForGroup(group);
            visibleStatuses.forEach(status => {
                groupStatusTasks[status.id] = statusTasks[status.id].filter(task => task.customGroupId === group.id);
            });

            const groupTasks = Object.values(groupStatusTasks).flat();
            const shouldDisplayGroup = this.shouldDisplayGroupBySettings(groupTasks, todayStr, {
                // 分组隐藏了 doing 状态时，不参与“隐藏无进行中分组”判断
                skipDoingCheck: !this.isStatusVisibleForGroup(group, 'doing')
            });
            if (!shouldDisplayGroup && !this.selectedFilterMilestones.has(group.id)) {
                const columnId = `custom-group-${group.id}`;
                const column = kanbanContainer.querySelector(`.kanban-column-${columnId}`);
                if (column) column.remove();
                return;
            }

            // 即使没有任务也要显示分组列
            this.renderCustomGroupColumnWithStatuses(group, groupStatusTasks);

            // 确保 DOM 顺序正确：通过重新 append 将列移动到正确的位置
            const columnId = `custom-group-${group.id}`;
            const column = kanbanContainer.querySelector(`.kanban-column-${columnId}`);
            if (column) {
                kanbanContainer.appendChild(column);
            }
        });

        // 处理未分组任务：仅在存在未分组任务时显示未分组列
        const validGroupIds = new Set(activeGroups.map((g: any) => g.id));
        const ungroupedStatusTasks: { [status: string]: any[] } = {};
        this.kanbanStatuses.forEach(status => {
            ungroupedStatusTasks[status.id] = statusTasks[status.id].filter(task => !task.customGroupId || !validGroupIds.has(task.customGroupId));
        });

        const ungroupedTasks = Object.values(ungroupedStatusTasks).flat();
        if (this.shouldDisplayUngroupedColumn(ungroupedTasks, todayStr)) {
            const ungroupedGroup = {
                id: 'ungrouped',
                name: i18n("ungrouped"),
                color: '#95a5a6',
                icon: '📋'
            };
            this.renderCustomGroupColumnWithStatuses(ungroupedGroup, ungroupedStatusTasks);

            // 确保未分组列在最后
            const ungroupedColumn = kanbanContainer.querySelector(`.kanban-column-custom-group-ungrouped`);
            if (ungroupedColumn) {
                kanbanContainer.appendChild(ungroupedColumn);
            }
        } else {
            // 如果没有未分组任务，移除可能存在的未分组列 DOM
            const existing = kanbanContainer.querySelector(`.kanban-column-custom-group-ungrouped`);
            if (existing && existing.parentNode) {
                existing.parentNode.removeChild(existing);
            }
        }

        // 为自定义分组列添加列级拖拽支持（可以直接拖动列头调整分组顺序）
        try {
            const kanbanContainer = this.container.querySelector('.project-kanban-container') as HTMLElement;
            if (kanbanContainer && !kanbanContainer.dataset.hasColumnDropHandlers) {
                kanbanContainer.dataset.hasColumnDropHandlers = '1';

                kanbanContainer.addEventListener('dragover', (e) => {
                    try {
                        const dt = (e as DragEvent).dataTransfer;
                        if (!dt && !this.draggedGroupId) return;

                        let draggedId = '';
                        try { if (dt) draggedId = dt.getData('text/plain') || ''; } catch (err) { draggedId = ''; }
                        if (!draggedId) draggedId = this.draggedGroupId || '';
                        if (!draggedId) return;

                        e.preventDefault();
                        if (dt) dt.dropEffect = 'move';

                        // 清除已有指示器（DOM 中的）
                        if (this._columnDropIndicator && this._columnDropIndicator.parentNode) {
                            this._columnDropIndicator.parentNode.removeChild(this._columnDropIndicator);
                            this._columnDropIndicator = null;
                        }

                        // 获取所有自定义分组列（含未分组），并过滤掉被拖拽的列
                        let columns = Array.from(kanbanContainer.querySelectorAll('.kanban-column')) as HTMLElement[];
                        columns = columns.filter(c => !!c.dataset.groupId);
                        columns = columns.filter(c => (c.dataset.groupId || '') !== draggedId);

                        const createIndicator = (beforeEl: HTMLElement | null) => {
                            const indicator = document.createElement('div');
                            indicator.className = 'column-drop-indicator';
                            indicator.style.cssText = `
                                width: 6px;
                                background-color: var(--b3-theme-primary);
                                border-radius: 3px;
                                margin: 0 6px;
                                align-self: stretch;
                            `;
                            if (beforeEl) kanbanContainer.insertBefore(indicator, beforeEl);
                            else kanbanContainer.appendChild(indicator);
                            this._columnDropIndicator = indicator;
                        };

                        if (columns.length === 0) {
                            createIndicator(null);
                            return;
                        }

                        const clientX = (e as DragEvent).clientX;
                        let inserted = false;
                        for (const col of columns) {
                            const rect = col.getBoundingClientRect();
                            const midpoint = rect.left + rect.width / 2;
                            if (clientX < midpoint) {
                                createIndicator(col);
                                inserted = true;
                                break;
                            }
                        }

                        if (!inserted) createIndicator(null);
                    } catch (err) {
                        // ignore
                    }
                });

                kanbanContainer.addEventListener('dragleave', (e) => {
                    const related = (e as any).relatedTarget as Node;
                    if (!related || !kanbanContainer.contains(related)) {
                        if (this._columnDropIndicator && this._columnDropIndicator.parentNode) {
                            this._columnDropIndicator.parentNode.removeChild(this._columnDropIndicator);
                        }
                        this._columnDropIndicator = null;
                    }
                });

                kanbanContainer.addEventListener('drop', async (e) => {
                    e.preventDefault();
                    if (this._columnDropIndicator && this._columnDropIndicator.parentNode) {
                        this._columnDropIndicator.parentNode.removeChild(this._columnDropIndicator);
                    }
                    this._columnDropIndicator = null;

                    let draggedId = (e as DragEvent).dataTransfer?.getData('text/plain') || '';
                    if (!draggedId) draggedId = this.draggedGroupId || '';
                    if (!draggedId) return;

                    try {
                        const projectManager = this.projectManager;
                        const currentGroups = await projectManager.getProjectCustomGroups(this.projectId);

                        const draggedIndex = currentGroups.findIndex((g: any) => g.id === draggedId);
                        if (draggedIndex === -1) return;

                        // 基于鼠标位置计算插入索引（忽略被拖拽列）
                        let columns = Array.from(kanbanContainer.querySelectorAll('.kanban-column')) as HTMLElement[];
                        columns = columns.filter(c => !!c.dataset.groupId);
                        // 排除被拖拽的列 DOM
                        const columnsFiltered = columns.filter(c => (c.dataset.groupId || '') !== draggedId);

                        const clientX = (e as DragEvent).clientX;
                        let insertIndex = columnsFiltered.length; // 默认末尾
                        for (let i = 0; i < columnsFiltered.length; i++) {
                            const rect = columnsFiltered[i].getBoundingClientRect();
                            const midpoint = rect.left + rect.width / 2;
                            if (clientX < midpoint) { insertIndex = i; break; }
                        }

                        // 从原数组移除并插入到目标位置
                        const draggedGroup = currentGroups.splice(draggedIndex, 1)[0];
                        currentGroups.splice(insertIndex, 0, draggedGroup);

                        // 重新分配排序值并保存
                        currentGroups.forEach((g: any, index: number) => { g.sort = index * 10; });
                        await projectManager.setProjectCustomGroups(this.projectId, currentGroups);

                        // 刷新看板（使用防抖队列以避免滚动位置被重置）
                        this.queueLoadTasks();
                        showMessage(i18n("groupOrderUpdated"));
                    } catch (error) {
                        console.error("Failed to update custom group order:", error);
                        showMessage(i18n("groupOrderUpdateFailed"));
                    }
                });
            }
        } catch (err) {
            // ignore
        }
    }

    private getProjectTagDescription(tag: any): string {
        const description = tag?.description ?? tag?.desc ?? tag?.note ?? tag?.memo;
        return typeof description === 'string' ? description.trim() : '';
    }

    private styleTagPickerContainer(container: HTMLElement, maxHeight: number = 360): void {
        container.style.cssText = `
            max-height: ${maxHeight}px;
            overflow-y: auto;
            display: flex;
            flex-direction: column;
            gap: 0;
            border: 1px solid var(--b3-border-color);
            border-radius: 6px;
            background: var(--b3-theme-background);
        `;
    }

    private syncTagPickerItemState(label: HTMLElement, checked: boolean): void {
        label.style.backgroundColor = checked ? 'var(--b3-theme-surface-lighter)' : '';
    }

    private createTagPickerItem(options: {
        id: string;
        name: string;
        color?: string;
        description?: string;
        icon?: string;
        checked?: boolean;
        datasetType?: string;
        onChange: (checked: boolean, checkbox: HTMLInputElement) => void;
    }): HTMLLabelElement {
        const label = document.createElement('label');
        label.className = 'kanban-tag-picker-item';
        label.style.cssText = `
            display: grid;
            grid-template-columns: 18px 16px minmax(0, 1fr);
            gap: 8px;
            align-items: start;
            padding: 8px 10px;
            cursor: pointer;
            user-select: none;
            border-bottom: 1px solid var(--b3-border-color);
            transition: background-color 0.12s ease;
        `;

        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.checked = Boolean(options.checked);
        checkbox.value = options.id;
        checkbox.dataset.type = options.datasetType || 'tag';
        checkbox.dataset.val = options.id;
        checkbox.style.cssText = `
            width: 16px;
            height: 16px;
            margin: 1px 0 0 0;
            accent-color: var(--b3-theme-primary);
        `;

        const marker = document.createElement('span');
        marker.style.cssText = `
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 14px;
            height: 14px;
            margin-top: 2px;
            flex-shrink: 0;
        `;

        if (options.icon) {
            marker.textContent = options.icon;
            marker.style.fontSize = '13px';
            marker.style.lineHeight = '14px';
        } else {
            marker.style.borderRadius = '50%';
            marker.style.backgroundColor = options.color || 'var(--b3-theme-on-surface-light)';
            marker.style.boxShadow = 'inset 0 0 0 1px rgba(0, 0, 0, 0.08)';
        }

        const content = document.createElement('span');
        content.style.cssText = `
            display: flex;
            flex-direction: column;
            min-width: 0;
            line-height: 1.35;
        `;

        const name = document.createElement('span');
        name.textContent = options.name;
        name.style.cssText = `
            min-width: 0;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            color: var(--b3-theme-on-background);
            font-size: 13px;
            font-weight: 600;
        `;
        content.appendChild(name);

        const description = options.description?.trim();
        if (description) {
            const desc = document.createElement('span');
            desc.textContent = description;
            desc.style.cssText = `
                margin-top: 2px;
                color: var(--b3-theme-on-surface-light);
                font-size: 12px;
                line-height: 1.35;
                overflow-wrap: anywhere;
            `;
            content.appendChild(desc);
        }

        const syncState = () => this.syncTagPickerItemState(label, checkbox.checked);
        label.addEventListener('mouseenter', () => {
            label.style.backgroundColor = 'var(--b3-theme-surface-light)';
        });
        label.addEventListener('mouseleave', syncState);
        checkbox.addEventListener('change', () => {
            syncState();
            options.onChange(checkbox.checked, checkbox);
        });

        label.appendChild(checkbox);
        label.appendChild(marker);
        label.appendChild(content);
        syncState();

        return label;
    }

    private escapeTagMenuHTML(value: unknown): string {
        const div = document.createElement('div');
        div.textContent = typeof value === 'string' ? value : '';
        return div.innerHTML;
    }

    private buildTaskTagMenuItems(task: any, projectTags: any[]): import('siyuan').IMenu[] {
        const editItem: import('siyuan').IMenu = {
            icon: 'iconEdit',
            label: i18n('editTag'),
            click: () => this.showManageTagsDialog(this.getTaskRealProjectId(task) || this.projectId)
        };
        if (projectTags.length === 0) return [editItem];

        const rowIdPrefix = 'kanban-tag-menu-option-';
        const normalize = (name: string) => name.normalize('NFKC').toLowerCase();
        const searchNames = new Map(projectTags.map((tag, index) => [`${rowIdPrefix}${index}`, normalize(tag.name || '')]));
        let emptyState: HTMLElement;
        return [{
            type: 'empty',
            label: '<svg class="b3-menu__icon" aria-hidden="true"><use href="#iconSearch"></use></svg><input type="search" class="b3-text-field" data-menu-keymap="true" autocomplete="off" spellcheck="false">',
            bind: row => {
                row.classList.add('kanban-tag-menu-search');
                const input = row.querySelector('input')!;
                const label = i18n('searchProjectTags');
                input.placeholder = label;
                input.setAttribute('aria-label', label);
                const getRows = () => Array.from(row.parentElement?.querySelectorAll<HTMLElement>(`:scope > [data-id^="${rowIdPrefix}"]`) || []);
                const getQuery = () => normalize(input.value).trim().replace(/^#+\s*/, '');
                const filter = () => {
                    const query = getQuery();
                    let hasMatch = false;
                    getRows().forEach(option => {
                        const matches = searchNames.get(option.dataset.id || '')?.includes(query) ?? false;
                        option.classList.toggle('fn__none', !matches);
                        if (!matches) option.classList.remove('b3-menu__item--current');
                        hasMatch ||= matches;
                    });
                    emptyState.classList.toggle('fn__none', hasMatch);
                    if (row.parentElement) row.parentElement.scrollTop = 0;
                };
                input.addEventListener('input', event => {
                    if (!(event as InputEvent).isComposing) filter();
                });
                input.addEventListener('compositionend', filter);
                input.addEventListener('keydown', event => {
                    if (event.key !== 'Enter' || event.isComposing) return;
                    const visible = getRows().filter(option => !option.classList.contains('fn__none'));
                    const current = row.parentElement?.querySelector<HTMLElement>(':scope > .b3-menu__item--current');
                    if (current && current !== row && !visible.includes(current)) return;
                    const selected = current && visible.includes(current) ? current : getQuery() ? visible[0] : undefined;
                    event.preventDefault();
                    event.stopPropagation();
                    selected?.click();
                });
            },
        }, ...projectTags.map((tag, index): import('siyuan').IMenu => ({
            id: `${rowIdPrefix}${index}`,
            iconHTML: '',
            label: this.buildTagMenuItemHTML(tag, (task.tagIds || []).includes(tag.id)),
            click: () => this.toggleTaskTag(task, tag.id),
        })), {
            type: 'empty',
            label: '',
            bind: row => {
                emptyState = row;
                row.classList.add('kanban-tag-menu-empty', 'fn__none');
                row.setAttribute('role', 'status');
                row.textContent = i18n('noMatchingProjectTags');
            },
        }, { type: 'separator' }, editItem];
    }

    private buildTagMenuItemHTML(tag: any, isSelected: boolean): string {
        const color = tag?.color || 'var(--b3-theme-on-surface-light)';
        const name = this.escapeTagMenuHTML(tag?.name || '');
        const description = this.escapeTagMenuHTML(this.getProjectTagDescription(tag));
        const descriptionHTML = description ? `
            <span style="
                color: var(--b3-theme-on-surface-light);
                font-size: 12px;
                line-height: 1.35;
                overflow-wrap: anywhere;
            ">${description}</span>
        ` : '';

        return `
            <div style="
                display: grid;
                grid-template-columns: 16px 14px minmax(0, 1fr);
                gap: 8px;
                align-items: start;
                min-width: 220px;
                max-width: 320px;
                padding: 2px 0;
            ">
                <span style="
                    box-sizing: border-box;
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    width: 16px;
                    height: 16px;
                    margin-top: 1px;
                    border: 1px solid var(--b3-border-color);
                    border-radius: 3px;
                    color: var(--b3-theme-primary);
                    font-size: 12px;
                    font-weight: 700;
                    line-height: 16px;
                ">${isSelected ? '✓' : ''}</span>
                <span style="
                    display: inline-block;
                    width: 12px;
                    height: 12px;
                    margin-top: 3px;
                    border-radius: 50%;
                    background: ${color};
                    box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.08);
                "></span>
                <span style="
                    display: flex;
                    flex-direction: column;
                    min-width: 0;
                    line-height: 1.35;
                ">
                    <span style="
                        overflow: hidden;
                        text-overflow: ellipsis;
                        white-space: nowrap;
                        color: var(--b3-theme-on-background);
                        font-size: 13px;
                        font-weight: 600;
                    ">${name}</span>
                    ${descriptionHTML}
                </span>
            </div>
        `;
    }

    /**
     * 批量设置标签
     */
    private async batchSetTags(): Promise<void> {
        const selectedIds = Array.from(this.selectedTaskIds);
        if (selectedIds.length === 0) return;

        try {
            const tags = await this.projectManager.getProjectTags(this.projectId);

            const dialog = new Dialog({
                title: i18n('batchSetTags') || '批量设置标签',
                content: `
                    <div class="b3-dialog__content">
                        <div class="b3-form__group">
                            <label class="b3-form__label">${i18n('selectTags') || '选择标签'}</label>
                            <div class="tags-container">
                                <!-- Tags will be rendered here -->
                            </div>
                        </div>
                    </div>
                    <div class="b3-dialog__action">
                        <button class="b3-button b3-button--cancel" id="batchTagsCancel">${i18n('cancel')}</button>
                        <button class="b3-button b3-button--primary" id="batchTagsSave">${i18n('save')}</button>
                    </div>
                `,
                width: '400px'
            });

            const tagsContainer = dialog.element.querySelector('.tags-container') as HTMLElement;
            const cancelBtn = dialog.element.querySelector('#batchTagsCancel') as HTMLButtonElement;
            const saveBtn = dialog.element.querySelector('#batchTagsSave') as HTMLButtonElement;

            const selectedTags = new Set<string>();
            this.styleTagPickerContainer(tagsContainer, 320);

            // 渲染标签列表
            if (tags.length === 0) {
                tagsContainer.innerHTML = `<div style="color: var(--b3-theme-on-surface-light); text-align: center; padding: 16px 10px;">${i18n('noTags') || '暂无标签'}</div>`;
            } else {
                tags.forEach(tag => {
                    const label = this.createTagPickerItem({
                        id: tag.id,
                        name: tag.name,
                        color: tag.color,
                        description: this.getProjectTagDescription(tag),
                        onChange: (checked) => {
                            if (checked) {
                                selectedTags.add(tag.id);
                            } else {
                                selectedTags.delete(tag.id);
                            }
                        }
                    });
                    tagsContainer.appendChild(label);
                });
            }

            cancelBtn.addEventListener('click', () => dialog.destroy());

            saveBtn.addEventListener('click', async () => {
                const newTagIds = Array.from(selectedTags);
                dialog.destroy();
                await this.batchUpdateTasks(selectedIds, { tagIds: newTagIds });
            });

        } catch (err) {
            console.error("Failed to set tags in batch:", err);
            showMessage(i18n('batchSetTagsFailed') || '批量设置标签失败');
        }
    }

    private async renderStatusKanban() {
        if (this.disposed) return;
        const kanbanContainer = this.container.querySelector('.project-kanban-container') as HTMLElement;
        if (!kanbanContainer) return;

        // 页签模式
        if (this.statusTabsMode) {
            await this.renderStatusKanbanTabs(kanbanContainer);
            if (this.disposed) return;
            return;
        }

        // [新增] 移除不再存在的状态列
        const validStatusIds = new Set(this.kanbanStatuses.map(s => s.id));
        const allColumns = Array.from(kanbanContainer.querySelectorAll('.kanban-column')) as HTMLElement[];
        allColumns.forEach(col => {
            const classList = Array.from(col.classList);
            const statusClass = classList.find(c => c.startsWith('kanban-column-') && !c.includes('-custom-group-'));
            if (statusClass) {
                const statusId = statusClass.replace('kanban-column-', '');
                if (!validStatusIds.has(statusId)) {
                    col.remove();
                }
            }
        });

        // 确保状态列存在，如果不存在才创建
        await this.ensureStatusColumnsExist(kanbanContainer);
        if (this.disposed) return;

        // 按任务状态分组 - 使用kanbanStatuses中定义的所有状态
        const statusTasks: { [status: string]: any[] } = {};
        const nonCompletedIncludedIds = new Set<string>();
        const expandedTasksMap: { [status: string]: any[] } = {};

        this.kanbanStatuses.forEach(status => {
            if (status.id !== 'completed') {
                const tasks = this.tasks.filter(task => !task.completed && this.getTaskStatus(task) === status.id);
                expandedTasksMap[status.id] = this.augmentTasksWithDescendants(tasks);
                expandedTasksMap[status.id].forEach(t => nonCompletedIncludedIds.add(t.id));
            }
        });

        this.kanbanStatuses.forEach(status => {
            if (status.id === 'completed') {
                // 已完成任务单独处理并过滤掉已经在其他状态列（作为子任务）中显示的任务
                const completed = this.tasks.filter(task => task.completed);
                statusTasks[status.id] = completed;
            } else {
                statusTasks[status.id] = expandedTasksMap[status.id] || [];
            }
        });

        // 渲染带分组的任务（在稳定的子分组容器内）
        for (const status of this.kanbanStatuses) {
            let tasksForRender = statusTasks[status.id] || [];
            if (status.id === 'completed') {
                tasksForRender = this.sortDoneTasks(tasksForRender);
            }
            const visibleTasksForColumn = await this.renderStatusColumnWithStableGroups(status.id, tasksForRender);
            if (this.disposed) return;

            const column = this.container.querySelector(`.kanban-column-${status.id}`) as HTMLElement;
            if (column) {
                const shouldHide = this.hideEmptyStatusBars && visibleTasksForColumn.length === 0
                    && !this.selectedFilterMilestones.has(status.id);
                column.style.display = shouldHide ? 'none' : 'flex';
            }
        }
    }

    private async saveGroupTabCountMode(mode: GroupTabCountMode): Promise<void> {
        this.groupTabCountMode = mode;
        if (this.isAggregateView) {
            await this.saveFolderKanbanSetting({ groupTabCountMode: mode });
        } else {
            const projectData = await this.plugin.loadProjectData() || {};
            if (projectData[this.projectId]) {
                projectData[this.projectId].groupTabCountMode = mode;
                await this.plugin.saveProjectData(projectData);
            }
        }
        if (this.project) this.project.groupTabCountMode = mode;
    }

    private getCustomGroupStatusDisplayMode(): CustomGroupStatusDisplayMode {
        const mode = this.project?.customGroupStatusDisplayMode;
        // 外层分组并排显示时，内层不再嵌套横向看板；保留原配置以便恢复分组页签后复用。
        if (mode === 'kanban') return this.customGroupTabsMode ? 'kanban' : 'list';
        if (mode === 'tabs' || mode === 'list') return mode;
        // 旧项目未设置独立布局时，保留原先状态页签开关的显示效果。
        return this.statusTabsMode ? 'tabs' : 'list';
    }

    private syncCustomGroupStatusDisplaySelect(): void {
        const select = this.displayCustomGroupStatusModeSelect;
        if (!select) return;
        const options: Array<{ value: CustomGroupStatusDisplayMode; label: string }> = [
            { value: 'kanban', label: i18n('customGroupStatusDisplayKanban') },
            { value: 'tabs', label: i18n('customGroupStatusDisplayTabs') },
            { value: 'list', label: i18n('customGroupStatusDisplayList') }
        ];
        select.replaceChildren();
        options.filter(option => option.value !== 'kanban' || this.customGroupTabsMode).forEach(({ value, label }) => {
            const option = document.createElement('option');
            option.value = value;
            option.textContent = label;
            select.appendChild(option);
        });
        select.value = this.getCustomGroupStatusDisplayMode();
    }

    private async saveCustomGroupStatusDisplayMode(mode: CustomGroupStatusDisplayMode): Promise<void> {
        if (this.isAggregateView) {
            await this.saveFolderKanbanSetting({ customGroupStatusDisplayMode: mode });
        } else {
            const projectData = await this.plugin.loadProjectData() || {};
            if (projectData[this.projectId]) {
                projectData[this.projectId].customGroupStatusDisplayMode = mode;
                await this.plugin.saveProjectData(projectData);
            }
        }
        if (this.project) this.project.customGroupStatusDisplayMode = mode;
        this.syncDisplaySettingsCheckboxes();
    }

    private appendCustomGroupTabCount(button: HTMLButtonElement, tasks: any[]): void {
        // 各统计口径共用顶层任务范围，避免子任务跨状态或重复出现时被重复计数。
        const uniqueTasks = new Map(tasks.map(task => [task.id, task]));
        const count = Array.from(uniqueTasks.values()).filter(task => {
            if (task.parentId && uniqueTasks.has(task.parentId)) return false;
            if (this.groupTabCountMode === 'doing') {
                return !task.completed && this.getTaskStatus(task) === 'doing';
            }
            if (this.groupTabCountMode === 'unfinished') {
                return !task.completed && !this.isAbandonedTask(task);
            }
            return true;
        }).length;
        const badge = document.createElement('span');
        badge.className = 'custom-group-tab-count';
        badge.textContent = String(count);
        button.appendChild(badge);
    }

    private getCustomGroupTabSortTarget(groupId: string): AggregateGroupTarget | null {
        if (this.isAggregateView) {
            const target = this.resolveAggregateGroupTarget(groupId);
            return target?.customGroupId ? target : null;
        }
        return groupId && groupId !== 'ungrouped' ? { projectId: this.projectId, customGroupId: groupId } : null;
    }

    private clearCustomGroupTabDropIndicators(): void {
        this.container.querySelectorAll('.custom-group-tab-drop-before, .custom-group-tab-drop-after').forEach(tab => {
            tab.classList.remove('custom-group-tab-drop-before', 'custom-group-tab-drop-after');
        });
    }

    private addCustomGroupTabDragEvents(button: HTMLButtonElement, groupId: string): void {
        if (!this.getCustomGroupTabSortTarget(groupId)) return;
        const dragType = 'application/vnd.siyuan.kanban-group-tab';
        button.draggable = true;
        button.dataset.groupId = groupId;
        const canDrop = (event: DragEvent) => {
            if (!this.draggedGroupTabId || this.draggedGroupTabId === groupId || !event.dataTransfer?.types.includes(dragType)) return false;
            const source = this.getCustomGroupTabSortTarget(this.draggedGroupTabId);
            const target = this.getCustomGroupTabSortTarget(groupId);
            return !!source && !!target && source.projectId === target.projectId;
        };
        const isBefore = (event: DragEvent) => {
            const rect = button.getBoundingClientRect();
            return event.clientX < rect.left + rect.width / 2;
        };
        button.addEventListener('dragstart', event => {
            if (!event.dataTransfer) return;
            event.stopPropagation();
            this.draggedGroupTabId = groupId;
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData(dragType, groupId);
            button.classList.add('custom-group-tab-dragging');
        });
        button.addEventListener('dragover', event => {
            if (!canDrop(event)) return;
            event.preventDefault();
            event.stopImmediatePropagation();
            if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
            this.clearCustomGroupTabDropIndicators();
            button.classList.add(isBefore(event) ? 'custom-group-tab-drop-before' : 'custom-group-tab-drop-after');
            const bar = button.parentElement;
            if (bar) {
                const rect = bar.getBoundingClientRect();
                if (event.clientX < rect.left + 32) bar.scrollLeft -= 16;
                else if (event.clientX > rect.right - 32) bar.scrollLeft += 16;
            }
        });
        button.addEventListener('dragleave', event => {
            if (!button.contains(event.relatedTarget as Node)) {
                button.classList.remove('custom-group-tab-drop-before', 'custom-group-tab-drop-after');
            }
        });
        button.addEventListener('dragend', () => {
            this.draggedGroupTabId = null;
            button.classList.remove('custom-group-tab-dragging');
            this.clearCustomGroupTabDropIndicators();
        });
        button.addEventListener('drop', async event => {
            const sourceId = this.draggedGroupTabId;
            if (!sourceId || !canDrop(event)) return;
            event.preventDefault();
            event.stopImmediatePropagation();
            this.draggedGroupTabId = null;
            this.clearCustomGroupTabDropIndicators();
            try {
                if (await this.reorderCustomGroupTabs(sourceId, groupId, isBefore(event))) {
                    this.captureScrollState();
                    await this.queueLoadTasks();
                    showMessage(i18n('groupOrderUpdated'));
                }
            } catch (error) {
                console.error('Failed to reorder group tabs:', error);
                showMessage(i18n('groupOrderUpdateFailed'));
            }
        });
    }

    private async reorderCustomGroupTabs(sourceId: string, targetId: string, before: boolean): Promise<boolean> {
        const source = this.getCustomGroupTabSortTarget(sourceId);
        const target = this.getCustomGroupTabSortTarget(targetId);
        if (!source || !target || source.projectId !== target.projectId || source.customGroupId === target.customGroupId) return false;
        // 从最新完整分组列表重排，保留当前被过滤和已归档的分组。
        const groups = [...await this.projectManager.getProjectCustomGroups(source.projectId)]
            .sort((a, b) => (a.sort || 0) - (b.sort || 0));
        const sourceIndex = groups.findIndex(group => group.id === source.customGroupId && !group.archived);
        if (sourceIndex < 0 || !groups.some(group => group.id === target.customGroupId && !group.archived)) return false;
        const previousOrder = groups.map(group => group.id);
        const [draggedGroup] = groups.splice(sourceIndex, 1);
        const targetIndex = groups.findIndex(group => group.id === target.customGroupId);
        groups.splice(targetIndex + (before ? 0 : 1), 0, draggedGroup);
        if (groups.every((group, index) => group.id === previousOrder[index])) return false;
        const sortedGroups = groups.map((group, index) => ({ ...group, sort: index * 10 }));
        await this.projectManager.setProjectCustomGroups(source.projectId, sortedGroups);
        const context = this.isAggregateView ? this.aggregateProjectContext.get(source.projectId) : null;
        if (context) {
            context.project.customGroups = sortedGroups;
            context.activeGroups = sortedGroups.filter(group => !group.archived);
        }
        return true;
    }

    private async renderCustomGroupKanbanTabs(
        kanbanContainer: HTMLElement,
        activeGroups: any[],
        statusTasks: { [status: string]: any[] },
        todayStr: string
    ) {
        if (this.disposed) return;
        const tabEntries: Array<{ group: any; statusTasks: { [status: string]: any[] }; tasks: any[] }> = [];
        const allTasks = Object.values(statusTasks).flat();

        // 普通分组
        activeGroups.forEach((group: any) => {
            const groupStatusTasks: { [status: string]: any[] } = {};
            const visibleStatuses = this.getVisibleStatusesForGroup(group);
            visibleStatuses.forEach(status => {
                groupStatusTasks[status.id] = (statusTasks[status.id] || []).filter(task => task.customGroupId === group.id);
            });

            const groupTasks = Object.values(groupStatusTasks).flat();
            if (!this.selectedFilterMilestones.has(group.id) && !this.shouldDisplayGroupBySettings(groupTasks, todayStr, {
                skipDoingCheck: !this.isStatusVisibleForGroup(group, 'doing')
            })) {
                return;
            }

            tabEntries.push({
                group,
                statusTasks: groupStatusTasks,
                tasks: allTasks.filter(task => task.customGroupId === group.id)
            });
        });

        // 未分组
        const validGroupIds = new Set(activeGroups.map((g: any) => g.id));
        const ungroupedStatusTasks: { [status: string]: any[] } = {};
        this.kanbanStatuses.forEach(status => {
            ungroupedStatusTasks[status.id] = (statusTasks[status.id] || []).filter(task => !task.customGroupId || !validGroupIds.has(task.customGroupId));
        });

        const ungroupedTasks = Object.values(ungroupedStatusTasks).flat();
        if (this.shouldDisplayUngroupedColumn(ungroupedTasks, todayStr)) {
            tabEntries.push({
                group: {
                    id: 'ungrouped',
                    name: i18n("ungrouped"),
                    color: '#95a5a6',
                    icon: '📋'
                },
                statusTasks: ungroupedStatusTasks,
                tasks: ungroupedTasks
            });
        }

        if (tabEntries.length === 0) {
            this.renderEmptyCustomGroupKanban();
            return;
        }

        let tabsWrapper = kanbanContainer.querySelector('.custom-group-tabs-wrapper') as HTMLElement;
        if (!tabsWrapper) {
            kanbanContainer.innerHTML = '';
            tabsWrapper = document.createElement('div');
            tabsWrapper.className = 'custom-group-tabs-wrapper';
            tabsWrapper.innerHTML = `
                <div class="custom-group-tabs-bar"></div>
                <div class="custom-group-tab-content"></div>
            `;
            kanbanContainer.appendChild(tabsWrapper);
        }

        const tabsBar = tabsWrapper.querySelector('.custom-group-tabs-bar') as HTMLElement;
        const tabContent = tabsWrapper.querySelector('.custom-group-tab-content') as HTMLElement;
        if (!tabsBar || !tabContent) return;

        const validTabIdSet = new Set(tabEntries.map(entry => entry.group.id));
        if (!this.activeCustomGroupTabId || !validTabIdSet.has(this.activeCustomGroupTabId)) {
            this.activeCustomGroupTabId = tabEntries[0].group.id;
        }

        const persistActiveTab = async (tabId: string) => {
            try {
                const projectData = await this.plugin.loadProjectData() || {};
                if (!projectData[this.projectId]) return;
                projectData[this.projectId].activeCustomGroupTabId = tabId;
                await this.plugin.saveProjectData(projectData);
                if (this.project) {
                    this.project.activeCustomGroupTabId = tabId;
                }
            } catch (error) {
                console.warn("Failed to save group tab state:", error);
            }
        };

        const renderActiveTab = () => {
            const activeEntry = tabEntries.find(entry => entry.group.id === this.activeCustomGroupTabId) || tabEntries[0];
            if (!activeEntry) return;

            tabContent.innerHTML = '';
            this.renderCustomGroupColumnWithStatuses(activeEntry.group, activeEntry.statusTasks, tabContent);

            const activeColumn = tabContent.querySelector(`.kanban-column-custom-group-${activeEntry.group.id}`) as HTMLElement;
            if (activeColumn) {
                activeColumn.classList.add('kanban-column-tabbed');
                activeColumn.style.width = '100%';
                activeColumn.style.maxWidth = 'none';
                activeColumn.style.minWidth = '100%';
                activeColumn.style.height = '100%';
            }
        };

        tabsBar.innerHTML = '';
        tabEntries.forEach(entry => {
            const tabButton = document.createElement('button');
            const isActive = entry.group.id === this.activeCustomGroupTabId;
            tabButton.className = `b3-button ${isActive ? 'b3-button--primary' : 'b3-button--outline'} custom-group-tab-btn`;
            tabButton.textContent = `${entry.group.icon || ''} ${entry.group.name}`;
            this.appendCustomGroupTabCount(tabButton, entry.tasks);
            this.addCustomGroupTabDragEvents(tabButton, entry.group.id);
            tabButton.addEventListener('click', async () => {
                if (this.activeCustomGroupTabId === entry.group.id) return;
                this.activeCustomGroupTabId = entry.group.id;
                await persistActiveTab(entry.group.id);
                tabsBar.querySelectorAll('.custom-group-tab-btn').forEach(btn => {
                    btn.classList.remove('b3-button--primary');
                    btn.classList.add('b3-button--outline');
                });
                tabButton.classList.remove('b3-button--outline');
                tabButton.classList.add('b3-button--primary');
                renderActiveTab();
            });
            tabsBar.appendChild(tabButton);
        });

        renderActiveTab();
    }

    /**
     * 状态看板页签模式：每个状态作为 tab 按钮，点击切换显示对应状态列
     */
    private async renderStatusKanbanTabs(kanbanContainer: HTMLElement) {
        if (this.disposed) return;
        // 按任务状态分组
        const statusTasks: { [status: string]: any[] } = {};
        const nonCompletedIncludedIds = new Set<string>();
        const expandedTasksMap: { [status: string]: any[] } = {};

        this.kanbanStatuses.forEach(status => {
            if (status.id !== 'completed') {
                const tasks = this.tasks.filter(task => !task.completed && this.getTaskStatus(task) === status.id);
                expandedTasksMap[status.id] = this.augmentTasksWithDescendants(tasks);
                expandedTasksMap[status.id].forEach(t => nonCompletedIncludedIds.add(t.id));
            }
        });

        this.kanbanStatuses.forEach(status => {
            if (status.id === 'completed') {
                const completed = this.tasks.filter(task => task.completed);
                statusTasks[status.id] = completed;
            } else {
                statusTasks[status.id] = expandedTasksMap[status.id] || [];
            }
        });

        // 构建 tab 条目
        const tabEntries: Array<{ status: any; tasks: any[] }> = [];
        for (const status of this.kanbanStatuses) {
            let tasksForTab = statusTasks[status.id] || [];
            if (status.id === 'completed') {
                tasksForTab = this.sortDoneTasks(tasksForTab);
            }
            if (this.hideEmptyStatusBars && tasksForTab.length === 0 && !this.selectedFilterMilestones.has(status.id)) continue;
            tabEntries.push({ status, tasks: tasksForTab });
        }

        if (tabEntries.length === 0) {
            kanbanContainer.innerHTML = `<div style="color: var(--b3-theme-on-surface-light); text-align: center; padding: 40px;">${i18n('noTasks') || '暂无任务'}</div>`;
            return;
        }

        // 创建或复用 tabs DOM
        let tabsWrapper = kanbanContainer.querySelector('.custom-group-tabs-wrapper') as HTMLElement;
        if (!tabsWrapper) {
            kanbanContainer.innerHTML = '';
            tabsWrapper = document.createElement('div');
            tabsWrapper.className = 'custom-group-tabs-wrapper';
            tabsWrapper.innerHTML = `
                <div class="custom-group-tabs-bar"></div>
                <div class="custom-group-tab-content"></div>
            `;
            kanbanContainer.appendChild(tabsWrapper);
        }

        const tabsBar = tabsWrapper.querySelector('.custom-group-tabs-bar') as HTMLElement;
        const tabContent = tabsWrapper.querySelector('.custom-group-tab-content') as HTMLElement;
        if (!tabsBar || !tabContent) return;

        // 验证 activeStatusTabId
        const validTabIdSet = new Set(tabEntries.map(entry => entry.status.id));
        if (!this.activeStatusTabId || !validTabIdSet.has(this.activeStatusTabId)) {
            this.activeStatusTabId = tabEntries[0].status.id;
        }

        // 持久化当前选中的 tab
        const persistActiveTab = async (tabId: string) => {
            try {
                const projectData = await this.plugin.loadProjectData() || {};
                if (!projectData[this.projectId]) return;
                projectData[this.projectId].activeStatusTabId = tabId;
                await this.plugin.saveProjectData(projectData);
                if (this.project) {
                    this.project.activeStatusTabId = tabId;
                }
            } catch (error) {
                console.warn("Failed to save status tab:", error);
            }
        };

        // 渲染当前激活 tab 的内容
        const renderActiveTab = async () => {
            const activeEntry = tabEntries.find(entry => entry.status.id === this.activeStatusTabId) || tabEntries[0];
            if (!activeEntry) return;

            tabContent.innerHTML = '';

            // 在 tabContent 中创建列
            const column = this.createKanbanColumn(tabContent, activeEntry.status.id, activeEntry.status.name, activeEntry.status.color);

            // 设置分组容器结构并渲染带分组的任务
            this.ensureColumnHasStableGroups(column, activeEntry.status.id);
            await this.renderStatusColumnWithStableGroups(activeEntry.status.id, activeEntry.tasks, column);

            // 使列占满容器
            column.classList.add('kanban-column-tabbed');
            column.style.width = '100%';
            column.style.maxWidth = 'none';
            column.style.minWidth = '100%';
            column.style.height = '100%';
        };

        // 渲染 tab 按钮
        tabsBar.innerHTML = '';
        tabEntries.forEach(entry => {
            const tabButton = document.createElement('button');
            const isActive = entry.status.id === this.activeStatusTabId;
            const emoji = entry.status.icon || '';
            tabButton.className = `b3-button ${isActive ? 'b3-button--primary' : 'b3-button--outline'} custom-group-tab-btn`;
            tabButton.textContent = emoji ? `${emoji} ${entry.status.name}` : entry.status.name;
            tabButton.addEventListener('click', async () => {
                if (this.activeStatusTabId === entry.status.id) return;
                this.activeStatusTabId = entry.status.id;
                await persistActiveTab(entry.status.id);
                tabsBar.querySelectorAll('.custom-group-tab-btn').forEach(btn => {
                    btn.classList.remove('b3-button--primary');
                    btn.classList.add('b3-button--outline');
                });
                tabButton.classList.remove('b3-button--outline');
                tabButton.classList.add('b3-button--primary');
                await renderActiveTab();
            });
            tabsBar.appendChild(tabButton);
        });

        await renderActiveTab();
        if (this.disposed) return;
    }

    private async ensureStatusColumnsExist(kanbanContainer: HTMLElement) {
        // 检查并创建必要的状态列 - 使用kanbanStatuses中定义的状态
        this.kanbanStatuses.forEach(status => {
            let column = kanbanContainer.querySelector(`.kanban-column-${status.id}`) as HTMLElement;
            if (!column) {
                column = this.createKanbanColumn(kanbanContainer, status.id, status.name, status.color);
            }

            // [统一处理] 更新标题、图标、计数背景以及里程碑筛选按钮
            const header = column.querySelector('.kanban-column-header') as HTMLElement;
            if (header) {
                // 更新标题和图标
                const titleEl = header.querySelector('h3') as HTMLElement;
                if (titleEl) {
                    const emoji = status.icon || '';
                    titleEl.textContent = emoji ? `${emoji}${status.name}` : status.name;
                }

                header.style.background = `${status.color}15`;

                let rightContainer = header.querySelector('.custom-header-right') as HTMLElement;
                if (!rightContainer) {
                    rightContainer = document.createElement('div');
                    rightContainer.className = 'custom-header-right';
                    rightContainer.style.cssText = 'display:flex; align-items:center; gap:8px;';
                    header.appendChild(rightContainer);
                }

                // 确保 count 存在
                let count = rightContainer.querySelector('.kanban-column-count') as HTMLElement;
                if (!count) {
                    count = document.createElement('span');
                    count.className = 'kanban-column-count';

                    const titleH3 = header.querySelector('h3');
                    const titleColor = titleH3?.style?.color || status.color || 'var(--b3-theme-primary)';

                    count.style.cssText = `
                        background: ${titleColor};
                        color: white;
                        border-radius: 12px;
                        padding: 2px 8px;
                        font-size: 12px;
                        font-weight: 500;
                        min-width: 20px;
                        text-align: center;
                    `;
                    rightContainer.insertBefore(count, rightContainer.firstChild);
                }

                // [修改部分] 使用统一的 helper 方法更新里程碑筛选按钮
                this.updateMilestoneFilterButton(rightContainer, status.id);
            }

            // 确保列内有稳定的子分组容器结构
            this.ensureColumnHasStableGroups(column, status.id);
        });
    }

    private ensureColumnHasStableGroups(column: HTMLElement, status: string) {
        const content = column.querySelector('.kanban-column-content') as HTMLElement;
        if (!content) return;

        // 检查是否已有稳定的分组容器
        let groupsContainer = content.querySelector('.status-column-stable-groups') as HTMLElement;
        if (!groupsContainer) {
            // 创建稳定的分组容器
            groupsContainer = document.createElement('div');
            groupsContainer.className = 'status-column-stable-groups';
            groupsContainer.style.cssText = `
                display: flex;
                flex-direction: column;
                gap: 16px;
            `;

            // 根据状态列类型创建相应的子分组
            const groupConfigs = this.getGroupConfigsForStatus(status);

            groupConfigs.forEach(config => {
                const groupContainer = this.createStableStatusGroup(config);
                groupsContainer.appendChild(groupContainer);
            });

            // 清空内容并添加分组容器
            content.innerHTML = '';
            content.appendChild(groupsContainer);
        }
    }

    private getGroupConfigsForStatus(statusId: string): Array<{ status: string, label: string, icon: string }> {
        // 从kanbanStatuses中查找对应的状态配置
        const status = this.kanbanStatuses.find(s => s.id === statusId);
        if (!status) return [];

        // 默认图标映射（当 kanbanStatuses 中没有设置图标时使用）
        const defaultIcons: { [key: string]: string } = {
            'doing': '⏳',
            'short_term': '📋',
            'long_term': '🤔',
            'completed': '✅',
            'abandoned': '🚫'
        };

        return [{
            status: statusId,
            label: status.name,
            icon: status.icon || defaultIcons[statusId] || ''
        }];
    }

    private createStableStatusGroup(config: { status: string, label: string, icon: string }): HTMLElement {
        const groupContainer = document.createElement('div');
        groupContainer.className = `status-stable-group status-stable-${config.status}`;
        groupContainer.dataset.status = config.status;

        // 分组任务容器
        const groupTasksContainer = document.createElement('div');
        groupTasksContainer.className = 'status-stable-group-tasks';
        groupTasksContainer.style.cssText = `
            padding-left: 8px;
            padding-right: 12px;
            padding-top: 8px;
            min-height: 20px;
            box-sizing: border-box;
        `;

        // 为非已完成分组添加拖放事件
        if (config.status !== 'completed') {
            this.addStatusSubGroupDropEvents(groupTasksContainer, config.status);
        }

        groupContainer.appendChild(groupTasksContainer);

        return groupContainer;
    }

    private async renderStatusColumnWithStableGroups(status: string, tasks: any[], columnOverride?: HTMLElement): Promise<any[]> {
        if (this.disposed) return [];
        const column = columnOverride || this.container.querySelector(`.kanban-column-${status}`) as HTMLElement;
        if (!column) return [];

        const content = column.querySelector('.kanban-column-content') as HTMLElement;
        const count = column.querySelector('.kanban-column-count') as HTMLElement;

        // 获取稳定的分组容器
        const groupsContainer = content.querySelector('.status-column-stable-groups') as HTMLElement;
        if (!groupsContainer) return [];

        // 获取项目自定义分组
        // 注意：这里我们简化处理，如果有自定义分组，则按分组渲染；否则直接在状态子分组中渲染任务
        // 为了保持向后兼容，我们仍然支持自定义分组的显示逻辑

        // 检查是否有自定义分组
        const hasCustomGroups = await this.hasProjectCustomGroups();
        if (this.disposed) return [];
        let visibleTasksForCount = tasks;

        if (hasCustomGroups) {
            // 如果有自定义分组，使用原有的分组渲染逻辑
            visibleTasksForCount = await this.renderTasksGroupedByCustomGroupInStableContainer(groupsContainer, tasks, status);
        } else {
            // 如果没有自定义分组，直接在状态子分组中渲染任务
            this.activeStatusGroupTabIds.delete(`${this.projectId}:${status}`);
            this.renderTasksInStableStatusGroups(groupsContainer, tasks, status);
        }

        // 更新列顶部计数
        if (count) {
            const taskMap = new Map(visibleTasksForCount.map(t => [t.id, t]));
            const topLevelTasks = visibleTasksForCount.filter(t => !t.parentId || !taskMap.has(t.parentId));
            count.textContent = topLevelTasks.length.toString();
        }

        return visibleTasksForCount;
    }

    private async hasProjectCustomGroups(): Promise<boolean> {
        try {
            const projectGroups = await this.getProjectCustomGroupsForView();
            // 只计算未归档的分组
            return projectGroups.some((g: any) => !g.archived);
        } catch (error) {
            console.error("Failed to check project groups:", error);
            return false;
        }
    }

    private renderTasksInStableStatusGroups(groupsContainer: HTMLElement, tasks: any[], status: string) {
        // 获取对应的状态分组容器
        const groupContainer = groupsContainer.querySelector(`.status-stable-group[data-status="${status}"]`) as HTMLElement;
        if (!groupContainer) return;

        const groupTasksContainer = groupContainer.querySelector('.status-stable-group-tasks') as HTMLElement;
        const taskCount = groupContainer.querySelector('.status-stable-group-count') as HTMLElement;

        // 清空任务容器并重新渲染任务
        // 锁定高度防止抖动
        const oldHeight = groupTasksContainer.offsetHeight;
        if (oldHeight > 0) groupTasksContainer.style.minHeight = `${oldHeight}px`;

        groupTasksContainer.innerHTML = '';

        const pageKey = `status-stable-${status}`;
        this.renderPaginatedTaskList(groupTasksContainer, tasks, pageKey, status);

        // 恢复高度
        if (oldHeight > 0) {
            this.lifecycle.frame(() => {
                groupTasksContainer.style.minHeight = '';
            });
        }

        // 更新分组任务计数
        if (taskCount) {
            const taskMap = new Map(tasks.map(t => [t.id, t]));
            const topLevelTasks = tasks.filter(t => !t.parentId || !taskMap.has(t.parentId));
            taskCount.textContent = topLevelTasks.length.toString();
        }
    }

    private async renderTasksGroupedByCustomGroupInStableContainer(groupsContainer: HTMLElement, tasks: any[], status: string): Promise<any[]> {
        if (this.disposed) return [];
        // 获取项目自定义分组
        const projectGroups = await this.getProjectCustomGroupsForView();
        if (this.disposed) return [];
        // 过滤掉已归档的分组，并按 sort 字段排序
        const allActiveGroups = projectGroups
            .filter((g: any) => !g.archived)
            .sort((a: any, b: any) => (a.sort || 0) - (b.sort || 0));

        let displayGroups = allActiveGroups;
        const todayStr = getLogicalDateString();

        displayGroups = displayGroups.filter((g: any) => {
            const groupTasks = this.tasks.filter(task => task.customGroupId === g.id);
            return this.shouldDisplayGroupBySettings(groupTasks, todayStr, {
                skipDoingCheck: !this.isStatusVisibleForGroup(g, 'doing')
            });
        });

        // 获取对应的状态分组容器
        const groupContainer = groupsContainer.querySelector(`.status-stable-group[data-status="${status}"]`) as HTMLElement;
        if (!groupContainer) return tasks;

        const groupTasksContainer = groupContainer.querySelector('.status-stable-group-tasks') as HTMLElement;
        const taskCount = groupContainer.querySelector('.status-stable-group-count') as HTMLElement;

        // 在状态分组容器内渲染自定义分组
        // 锁定高度防止抖动
        const oldHeight = groupTasksContainer.offsetHeight;
        if (oldHeight > 0) groupTasksContainer.style.minHeight = `${oldHeight}px`;

        groupTasksContainer.innerHTML = '';

        let visibleTasksForCount: any[] = [];
        if (allActiveGroups.length === 0) {
            // 如果没有自定义分组，直接按触底增量加载渲染任务
            this.renderPaginatedTaskList(groupTasksContainer, tasks, `status-stable-${status}`, status);
            visibleTasksForCount = tasks;
        } else {
            // 按自定义分组渲染任务组
            const groupsSubContainer = document.createElement('div');
            groupsSubContainer.className = 'status-column-groups-in-stable';
            groupsSubContainer.style.cssText = `
                display: flex;
                flex-direction: column;
                gap: 12px;
            `;

            // 两种布局共用分组可见性与任务范围，列顶部始终统计所有可见分组。
            const isCollapsedDefault = status === 'completed';
            const validGroupIds = new Set(allActiveGroups.map((g: any) => g.id));
            const entries: Array<{ group: any; tasks: any[]; countTasks: any[] }> = [];

            displayGroups.forEach((group: any) => {
                if (!this.isStatusVisibleForGroup(group, status)) return;
                const groupTasks = tasks.filter(task => task.customGroupId === group.id);
                if (groupTasks.length > 0) {
                    entries.push({ group, tasks: groupTasks, countTasks: this.tasks.filter(task => task.customGroupId === group.id) });
                    visibleTasksForCount.push(...groupTasks);
                }
            });

            // 添加未分组任务（包括指向不存在分组的任务）
            const ungroupedTasks = tasks.filter(task => !task.customGroupId || !validGroupIds.has(task.customGroupId));
            let showUngrouped = ungroupedTasks.length > 0;

            if (showUngrouped) {
                showUngrouped = this.shouldDisplayGroupBySettings(ungroupedTasks, todayStr);
            }

            if (showUngrouped) {
                const ungroupedGroup = {
                    id: 'ungrouped',
                    name: i18n("ungrouped"),
                    color: '#95a5a6',
                    icon: '📋'
                };
                entries.push({
                    group: ungroupedGroup,
                    tasks: ungroupedTasks,
                    countTasks: this.tasks.filter(task => !task.customGroupId || !validGroupIds.has(task.customGroupId))
                });
                visibleTasksForCount.push(...ungroupedTasks);
            }

            if (this.customGroupTabsMode) {
                this.renderCustomGroupsInStatusTabs(groupsSubContainer, entries, status);
            } else {
                entries.forEach(({ group, tasks: groupTasks }) => {
                    groupsSubContainer.appendChild(this.createCustomGroupInStatusColumn(group, groupTasks, isCollapsedDefault, status));
                });
            }

            groupTasksContainer.appendChild(groupsSubContainer);
        }

        // 更新分组任务计数
        if (taskCount) {
            taskCount.textContent = visibleTasksForCount.length.toString();
        }

        // 恢复高度
        if (oldHeight > 0) {
            this.lifecycle.frame(() => {
                groupTasksContainer.style.minHeight = '';
            });
        }

        return visibleTasksForCount;
    }

    private getActiveStatusGroupId(status: string): string | null | undefined {
        if (this.kanbanMode !== 'status' || !this.customGroupTabsMode) return this.lastSelectedCustomGroupId;
        const groupId = this.activeStatusGroupTabIds.get(`${this.projectId}:${status}`);
        return groupId === 'ungrouped' ? null : (groupId || this.lastSelectedCustomGroupId);
    }

    private renderCustomGroupsInStatusTabs(
        container: HTMLElement,
        entries: Array<{ group: any; tasks: any[]; countTasks: any[] }>,
        status: string
    ): void {
        const selectionKey = `${this.projectId}:${status}`;
        if (entries.length === 0) {
            this.activeStatusGroupTabIds.delete(selectionKey);
            return;
        }
        const previousGroupId = this.activeStatusGroupTabIds.get(selectionKey);
        if (!entries.some(entry => entry.group.id === previousGroupId)) {
            this.activeStatusGroupTabIds.set(selectionKey, entries[0].group.id);
        }

        const tabsBar = document.createElement('div');
        tabsBar.className = 'custom-group-tabs-bar status-group-tabs-bar';
        const tabContent = document.createElement('div');
        tabContent.className = 'status-group-tab-content';
        const buttons = new Map<string, HTMLButtonElement>();
        const updateButtons = () => {
            buttons.forEach((button, groupId) => {
                const isActive = this.activeStatusGroupTabIds.get(selectionKey) === groupId;
                button.classList.toggle('b3-button--primary', isActive);
                button.classList.toggle('b3-button--outline', !isActive);
                button.setAttribute('aria-pressed', String(isActive));
            });
        };
        const renderActiveGroup = () => {
            const entry = entries.find(item => item.group.id === this.activeStatusGroupTabIds.get(selectionKey));
            if (!entry) return;
            tabContent.innerHTML = '';
            tabContent.appendChild(this.createCustomGroupInStatusColumn(entry.group, entry.tasks, false, status, true));
        };
        entries.forEach(({ group, countTasks }) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'b3-button status-group-tab-btn';
            button.textContent = group.icon ? `${group.icon} ${group.name}` : group.name;
            button.dataset.groupId = group.id;
            button.dataset.status = status;
            this.appendCustomGroupTabCount(button, countTasks);
            this.addCustomGroupTabDragEvents(button, group.id);
            this.addStatusSubGroupDropEvents(button, status);
            buttons.set(group.id, button);
            button.addEventListener('click', () => {
                if (this.activeStatusGroupTabIds.get(selectionKey) === group.id) return;
                this.activeStatusGroupTabIds.set(selectionKey, group.id);
                updateButtons();
                renderActiveGroup();
            });
            tabsBar.appendChild(button);
        });
        container.appendChild(tabsBar);
        container.appendChild(tabContent);
        updateButtons();
        renderActiveGroup();
    }


    private renderEmptyCustomGroupKanban() {
        const kanbanContainer = this.container.querySelector('.project-kanban-container') as HTMLElement;
        if (!kanbanContainer) return;

        kanbanContainer.innerHTML = `
            <div class="empty-custom-group-state" style="
                display: flex;
                flex-direction: column;
                align-items: center;
                justify-content: center;
                height: 300px;
                color: var(--b3-theme-on-surface);
                opacity: 0.6;
                width: 100%;
            ">
                <div style="font-size: 48px; margin-bottom: 16px;">📋</div>
                <div style="font-size: 16px; margin-bottom: 8px;">${i18n("noCustomGroups")}</div>
                <div style="font-size: 14px;">${i18n("addCustomGroupsHint")}</div>
            </div>
        `;
    }

    private async renderListKanban() {
        if (this.disposed) return;
        const kanbanContainer = this.container.querySelector('.project-kanban-container') as HTMLElement;
        if (!kanbanContainer) return;

        // Ensure container is clean if switching modes
        if (this._lastRenderMode !== 'list') {
            kanbanContainer.innerHTML = '';
            this._lastRenderMode = 'list';
        }

        // 关闭页签模式后，清理旧的页签容器
        if (!this.customGroupTabsMode) {
            const tabsWrapper = kanbanContainer.querySelector('.custom-group-tabs-wrapper');
            if (tabsWrapper) {
                kanbanContainer.innerHTML = '';
            }
        }

        const projectGroups = await this.getProjectCustomGroupsForView();
        if (this.disposed) return;
        // 过滤掉已归档的分组
        const activeGroups = projectGroups.filter((g: any) => !g.archived);

        if (activeGroups.length === 0) {
            // No custom grouping -> Single column
            await this.renderSingleListColumn(kanbanContainer);
            if (this.disposed) return;
        } else if (this.customGroupTabsMode) {
            // With custom grouping in tab mode -> one group per tab
            await this.renderGroupedListTabs(kanbanContainer, activeGroups);
            if (this.disposed) return;
        } else {
            // With custom grouping -> Columns per group
            await this.renderGroupedListColumns(kanbanContainer, activeGroups);
            if (this.disposed) return;
        }
    }

    private async renderSingleListColumn(container: HTMLElement) {
        if (this.disposed) return;
        // Create or get the single column
        let column = container.querySelector('.kanban-column-list-single') as HTMLElement;
        if (!column) {
            column = document.createElement('div');
            column.className = 'kanban-column kanban-column-list-single';
            column.style.cssText = 'min-width: 400px; flex: 1; display: flex; flex-direction: column; height: 100%; margin: 0 auto; max-width: 800px;';
            column.dataset.status = 'doing'; // Virtual status for drop handling

            // Header
            const header = document.createElement('div');
            header.className = 'kanban-column-header';
            header.style.cssText = `
                padding: 12px 16px;
                border-bottom: 1px solid var(--b3-theme-border);
                background: var(--b3-theme-surface-lighter);
                border-radius: 8px 8px 0 0;
                display: flex;
                align-items: center;
                justify-content: space-between;
            `;

            const titleContainer = document.createElement('div');
            titleContainer.style.display = 'flex';
            titleContainer.style.alignItems = 'center';
            titleContainer.style.gap = '8px';
            titleContainer.innerHTML = `<span style="font-size: 16px;">📝</span><span style="font-size: 16px; font-weight: 600;">${i18n('taskList') || '任务列表'}</span>`;
            header.appendChild(titleContainer);

            const headerRight = document.createElement('div');
            headerRight.className = 'custom-header-right';
            headerRight.style.cssText = 'display:flex; align-items:center; gap:8px;';

            // Count badge
            const countBadge = document.createElement('span');
            countBadge.className = 'kanban-column-count';
            countBadge.style.cssText = 'background: var(--b3-theme-primary); color: white; border-radius: 12px; padding: 2px 8px; font-size: 12px; min-width: 20px; text-align: center;';
            headerRight.appendChild(countBadge);

            if (this.canCreateTask) {
                // Add Task Button
                const addBtn = document.createElement('button');
                addBtn.className = 'b3-button b3-button--outline';
                addBtn.innerHTML = `<svg class="b3-button__icon"><use xlink:href="#iconAdd"></use></svg>`;
                addBtn.classList.add('ariaLabel'); addBtn.setAttribute('aria-label', i18n('newTask'));
                addBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    this.showCreateTaskDialog(undefined, undefined, 'doing', this.getSingleFilteredMilestoneId('ungrouped'));
                });
                headerRight.appendChild(addBtn);

                // Paste Task Button
                const pasteBtn = document.createElement('button');
                pasteBtn.className = 'b3-button b3-button--outline';
                pasteBtn.innerHTML = `<svg class="b3-button__icon"><use xlink:href="#iconTNPaste"></use></svg>`;
                pasteBtn.classList.add('ariaLabel'); pasteBtn.setAttribute('aria-label', i18n('pasteNew'));
                pasteBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    this.showPasteTaskDialog(undefined, undefined, 'doing', true);
                });
                headerRight.appendChild(pasteBtn);
            }

            header.appendChild(headerRight);
            column.appendChild(header);

            const content = document.createElement('div');
            content.className = 'kanban-column-content';
            content.style.cssText = 'flex: 1; overflow-y: auto; padding: 0;';
            column.appendChild(content);

            // Just in case
            if (container.innerHTML !== '') container.innerHTML = '';
            container.appendChild(column);
        }

        const content = column.querySelector('.kanban-column-content') as HTMLElement;
        const countBadge = column.querySelector('.kanban-column-count') as HTMLElement;

        // Filter tasks
        const listVisibleTasks = this.getListModeVisibleTasks(this.tasks);
        const rawUnfinished = listVisibleTasks.filter(t => !t.completed && !this.isAbandonedTask(t));
        const rawAbandoned = listVisibleTasks.filter(t => !t.completed && this.isAbandonedTask(t));
        const rawFinished = listVisibleTasks.filter(t => t.completed);

        const nonCompletedIncludedIds = new Set<string>();
        const unfinishedTasks = this.augmentTasksWithDescendants(rawUnfinished, null);
        unfinishedTasks.forEach(t => nonCompletedIncludedIds.add(t.id));

        const abandonedTasks = this.augmentTasksWithDescendants(rawAbandoned, null);
        abandonedTasks.forEach(t => nonCompletedIncludedIds.add(t.id));

        const finishedTasks = this.sortDoneTasks(rawFinished);

        if (countBadge) {
            // Count total top-level unfinished tasks
            const taskMap = new Map(unfinishedTasks.map(t => [t.id, t]));
            const topLevel = unfinishedTasks.filter(t => !t.parentId || !taskMap.has(t.parentId));
            countBadge.textContent = topLevel.length.toString();
        }

        this.renderListSections(content, unfinishedTasks, finishedTasks, abandonedTasks, null);

        // [新增] 更新列顶部的里程碑筛选按钮
        const headerRight = column.querySelector('.custom-header-right') as HTMLElement;
        if (headerRight) {
            this.updateMilestoneFilterButton(headerRight, 'ungrouped');
        }
    }

    private async renderGroupedListTabs(container: HTMLElement, groups: any[]) {
        if (this.disposed) return;
        const listVisibleTasks = this.getListModeVisibleTasks(this.tasks);

        const validGroupIds = new Set(groups.map(g => g.id));
        const ungroupedTasks = listVisibleTasks.filter(t => !t.customGroupId || !validGroupIds.has(t.customGroupId));

        let displayGroups = [...groups].sort((a, b) => (a.sort || 0) - (b.sort || 0));
        const todayStr = getLogicalDateString();

        displayGroups = displayGroups.filter((g: any) => {
            const groupTasks = listVisibleTasks.filter(task => task.customGroupId === g.id);
            return this.selectedFilterMilestones.has(g.id) || this.shouldDisplayGroupBySettings(groupTasks, todayStr);
        });

        const tabEntries: Array<{ group: any; tasks: any[] }> = [];
        displayGroups.forEach(group => {
            tabEntries.push({
                group,
                tasks: listVisibleTasks.filter(t => t.customGroupId === group.id)
            });
        });

        if (this.shouldDisplayUngroupedColumn(ungroupedTasks, todayStr)) {
            tabEntries.push({
                group: { id: 'ungrouped', name: i18n('ungrouped') || '未分组', color: '#95a5a6', icon: '📋' },
                tasks: ungroupedTasks
            });
        }

        if (tabEntries.length === 0) {
            container.innerHTML = '';
            return;
        }

        let tabsWrapper = container.querySelector('.custom-group-tabs-wrapper') as HTMLElement;
        if (!tabsWrapper) {
            container.innerHTML = '';
            tabsWrapper = document.createElement('div');
            tabsWrapper.className = 'custom-group-tabs-wrapper';
            tabsWrapper.innerHTML = `
                <div class="custom-group-tabs-bar"></div>
                <div class="custom-group-tab-content"></div>
            `;
            container.appendChild(tabsWrapper);
        }

        const tabsBar = tabsWrapper.querySelector('.custom-group-tabs-bar') as HTMLElement;
        const tabContent = tabsWrapper.querySelector('.custom-group-tab-content') as HTMLElement;
        if (!tabsBar || !tabContent) return;

        const validTabIdSet = new Set(tabEntries.map(entry => entry.group.id));
        if (!this.activeCustomGroupTabId || !validTabIdSet.has(this.activeCustomGroupTabId)) {
            this.activeCustomGroupTabId = tabEntries[0].group.id;
        }

        const persistActiveTab = async (tabId: string) => {
            try {
                const projectData = await this.plugin.loadProjectData() || {};
                if (!projectData[this.projectId]) return;
                projectData[this.projectId].activeCustomGroupTabId = tabId;
                await this.plugin.saveProjectData(projectData);
                if (this.project) {
                    this.project.activeCustomGroupTabId = tabId;
                }
            } catch (error) {
                console.warn("Failed to save group tab state:", error);
            }
        };

        const renderActiveTab = async () => {
            const activeEntry = tabEntries.find(entry => entry.group.id === this.activeCustomGroupTabId) || tabEntries[0];
            if (!activeEntry) return;

            tabContent.innerHTML = '';
            await this.renderListModeGroupColumn(tabContent, activeEntry.group, activeEntry.tasks, true);

            const activeColumn = tabContent.querySelector(`.kanban-column-custom-group-${activeEntry.group.id}`) as HTMLElement;
            if (activeColumn) {
                activeColumn.classList.add('kanban-column-tabbed');
                activeColumn.style.width = '100%';
                activeColumn.style.maxWidth = 'none';
                activeColumn.style.minWidth = '100%';
                activeColumn.style.height = '100%';
            }
        };

        tabsBar.innerHTML = '';
        tabEntries.forEach(entry => {
            const tabButton = document.createElement('button');
            const isActive = entry.group.id === this.activeCustomGroupTabId;
            tabButton.className = `b3-button ${isActive ? 'b3-button--primary' : 'b3-button--outline'} custom-group-tab-btn`;
            tabButton.textContent = `${entry.group.icon || ''} ${entry.group.name}`;
            this.appendCustomGroupTabCount(tabButton, entry.tasks);
            this.addCustomGroupTabDragEvents(tabButton, entry.group.id);
            tabButton.addEventListener('click', async () => {
                if (this.activeCustomGroupTabId === entry.group.id) return;
                this.activeCustomGroupTabId = entry.group.id;
                await persistActiveTab(entry.group.id);
                tabsBar.querySelectorAll('.custom-group-tab-btn').forEach(btn => {
                    btn.classList.remove('b3-button--primary');
                    btn.classList.add('b3-button--outline');
                });
                tabButton.classList.remove('b3-button--outline');
                tabButton.classList.add('b3-button--primary');
                await renderActiveTab();
            });
            tabsBar.appendChild(tabButton);
        });

        await renderActiveTab();
        if (this.disposed) return;
    }

    private async renderGroupedListColumns(container: HTMLElement, groups: any[]) {
        if (this.disposed) return;
        const listVisibleTasks = this.getListModeVisibleTasks(this.tasks);

        // Handle ungrouped tasks (orphaned tasks should be considered ungrouped)
        const validGroupIds = new Set(groups.map(g => g.id));
        const ungroupedTasks = listVisibleTasks.filter(t => !t.customGroupId || !validGroupIds.has(t.customGroupId));

        let displayGroups = [...groups].sort((a, b) => (a.sort || 0) - (b.sort || 0));
        const todayStr = getLogicalDateString();

        displayGroups = displayGroups.filter((g: any) => {
            const groupTasks = listVisibleTasks.filter(task => task.customGroupId === g.id);
            return this.selectedFilterMilestones.has(g.id) || this.shouldDisplayGroupBySettings(groupTasks, todayStr);
        });

        // Use a set to track rendered group IDs to remove obsolete columns
        const renderedGroupIds = new Set<string>();

        // Render groups
        for (const group of displayGroups) {
            const groupTasks = listVisibleTasks.filter(t => t.customGroupId === group.id);
            await this.renderListModeGroupColumn(container, group, groupTasks);
            if (this.disposed) return;
            renderedGroupIds.add(`custom-group-${group.id}`);
        }

        if (this.shouldDisplayUngroupedColumn(ungroupedTasks, todayStr)) {
            const ungroupedGroup = { id: 'ungrouped', name: i18n('ungrouped') || '未分组', color: '#95a5a6', icon: '📋' };
            await this.renderListModeGroupColumn(container, ungroupedGroup, ungroupedTasks);
            if (this.disposed) return;
            renderedGroupIds.add('custom-group-ungrouped');
        }

        // Cleanup obsolete columns
        const existingColumns = Array.from(container.querySelectorAll('.kanban-column'));
        existingColumns.forEach(col => {
            const colId = Array.from(col.classList).find(c => c.startsWith('kanban-column-custom-group-'));
            if (colId && !renderedGroupIds.has(colId.replace('kanban-column-', ''))) {
                col.remove();
            }
        });
    }

    private async renderListModeGroupColumn(container: HTMLElement, group: any, tasks: any[], useContainerAsCreateParent: boolean = false) {
        if (this.disposed) return;
        const columnId = `custom-group-${group.id}`;
        let column = container.querySelector(`.kanban-column-${columnId}`) as HTMLElement;

        if (!column) {
            // Reusing the createCustomGroupColumn method for consistent styling
            column = this.createCustomGroupColumn(columnId, group, useContainerAsCreateParent ? container : undefined);
        }

        // Ensure column is in the container (in case createCustomGroupColumn didn't append it or order changed)
        if (!column.parentElement) {
            container.appendChild(column);
        } else {
            // Ensure order (simple append moves it to end)
            container.appendChild(column);
        }

        const content = column.querySelector('.kanban-column-content') as HTMLElement;
        const rawUnfinished = tasks.filter(t => !t.completed && !this.isAbandonedTask(t));
        const rawAbandoned = tasks.filter(t => !t.completed && this.isAbandonedTask(t));
        const rawFinished = tasks.filter(t => t.completed);

        const nonCompletedIncludedIds = new Set<string>();
        const unfinishedTasks = this.augmentTasksWithDescendants(rawUnfinished, group.id);
        unfinishedTasks.forEach(t => nonCompletedIncludedIds.add(t.id));

        const abandonedTasks = this.augmentTasksWithDescendants(rawAbandoned, group.id);
        abandonedTasks.forEach(t => nonCompletedIncludedIds.add(t.id));

        const finishedTasks = this.sortDoneTasks(rawFinished);

        // Update total count in header
        const count = column.querySelector('.kanban-column-count');
        if (count) {
            // Count unfinished top level tasks
            const taskMap = new Map(unfinishedTasks.map(t => [t.id, t]));
            const topLevel = unfinishedTasks.filter(t => !t.parentId || !taskMap.has(t.parentId));
            count.textContent = topLevel.length.toString();
        }

        this.renderListSections(content, unfinishedTasks, finishedTasks, abandonedTasks, group.id);

        // [新增] 更新列顶部的里程碑筛选按钮
        const rightContainer = column.querySelector('.custom-header-right') as HTMLElement;
        if (rightContainer) {
            this.updateMilestoneFilterButton(rightContainer, group.id);
        }
    }

    private clearScrollLoadObservers(container?: HTMLElement): void {
        if (container) {
            const cleanup = this.scrollLoadCleanups.get(container);
            if (cleanup) {
                this.scrollLoadCleanups.delete(container);
                cleanup();
            }
            return;
        }
        const cleanups = Array.from(this.scrollLoadCleanups.values());
        this.scrollLoadCleanups.clear();
        cleanups.forEach(cleanup => cleanup());
    }

    private pruneDisconnectedScrollLoadObservers(): void {
        for (const [el, cleanup] of Array.from(this.scrollLoadCleanups.entries())) {
            if (!el.isConnected) {
                this.scrollLoadCleanups.delete(el);
                cleanup();
            }
        }
    }

    private findVerticalScrollContainer(element: HTMLElement): HTMLElement | null {
        let current: HTMLElement | null = element;
        while (current) {
            if (typeof getComputedStyle === 'function') {
                const overflowY = getComputedStyle(current).overflowY;
                if (overflowY === 'auto' || overflowY === 'scroll') {
                    return current;
                }
            }
            if (current.classList?.contains('kanban-column-content')
                && !current.classList.contains('custom-group-column-content--status-board')) {
                return current;
            }
            if (current.classList?.contains('project-kanban-container') || current === this.container) {
                break;
            }
            current = current.parentElement;
        }
        return null;
    }

    /**
     * 按批次渲染任务列表，并在滚动接近底部时通过 IntersectionObserver 自动增量追加下一批，
     * 避免“加载更多”按钮与整板重绘。
     */
    private renderPaginatedTaskList(
        container: HTMLElement,
        tasks: any[],
        pageKey: string,
        columnStatus?: string
    ): { totalTop: number } {
        if (this.disposed) return { totalTop: 0 };
        this.clearScrollLoadObservers(container);
        this.pruneDisconnectedScrollLoadObservers();

        if (tasks.length === 0) {
            this.pageIndexMap[pageKey] = 1;
            return { totalTop: 0 };
        }

        const hierarchy = new TaskHierarchyIndex(tasks);
        const roots = tasks.filter(task => !task.parentId || !hierarchy.byId.has(task.parentId));
        const totalTop = roots.length;
        const totalPages = Math.max(1, Math.ceil(totalTop / this.pageSize));
        const loadedPages = Math.min(Math.max(1, this.pageIndexMap[pageKey] || 1), totalPages);
        this.pageIndexMap[pageKey] = loadedPages;

        let renderedCount = Math.min(totalTop, loadedPages * this.pageSize);
        const initialFragment = document.createDocumentFragment();
        this.renderTaskTree(initialFragment, roots.slice(0, renderedCount), hierarchy, columnStatus);
        container.appendChild(initialFragment);

        if (renderedCount >= totalTop) {
            return { totalTop };
        }

        const sentinel = document.createElement('div');
        sentinel.className = 'kanban-scroll-sentinel';
        sentinel.setAttribute('aria-hidden', 'true');
        container.appendChild(sentinel);

        let observer: IntersectionObserver | null = null;
        let cancelled = false;

        const cleanup = () => {
            if (cancelled) return;
            cancelled = true;
            if (observer) {
                observer.disconnect();
                observer = null;
            }
            if (sentinel.parentElement) {
                sentinel.remove();
            }
            if (this.scrollLoadCleanups.get(container) === cleanup) {
                this.scrollLoadCleanups.delete(container);
            }
        };

        const appendNextBatch = (): boolean => {
            if (cancelled || this.disposed || !sentinel.isConnected || renderedCount >= totalTop) {
                cleanup();
                return false;
            }
            const nextEnd = Math.min(totalTop, renderedCount + this.pageSize);
            const fragment = document.createDocumentFragment();
            this.renderTaskTree(fragment, roots.slice(renderedCount, nextEnd), hierarchy, columnStatus);
            container.insertBefore(fragment, sentinel);
            renderedCount = nextEnd;
            this.pageIndexMap[pageKey] = Math.ceil(renderedCount / this.pageSize);
            if (renderedCount >= totalTop) {
                cleanup();
                return false;
            }
            return true;
        };

        this.scrollLoadCleanups.set(container, cleanup);

        this.lifecycle.frame(() => {
            if (cancelled || this.disposed || !sentinel.isConnected) return;
            if (typeof IntersectionObserver !== 'function') {
                while (appendNextBatch()) {
                    // 无 IntersectionObserver 环境回退为直接补齐
                }
                return;
            }
            const scrollRoot = this.findVerticalScrollContainer(container);
            observer = new IntersectionObserver((entries) => {
                if (cancelled || this.disposed || !entries.some(entry => entry.isIntersecting)) return;
                const hasMore = appendNextBatch();
                if (hasMore && !cancelled && observer && sentinel.isConnected) {
                    // 一次追加后若哨兵仍在视口/预加载区内，下一帧重新观察以继续无缝补齐
                    observer.unobserve(sentinel);
                    this.lifecycle.frame(() => {
                        if (!cancelled && !this.disposed && observer && sentinel.isConnected) {
                            observer.observe(sentinel);
                        }
                    });
                }
            }, {
                root: scrollRoot,
                rootMargin: '300px 0px',
            });
            observer.observe(sentinel);
        });

        return { totalTop };
    }

    private renderListSections(content: HTMLElement, unfinished: any[], finished: any[], abandoned: any[], groupId: string | null) {
        // Unfinished Section
        let unfinishedSection = content.querySelector('.list-section-unfinished') as HTMLElement;
        if (!unfinishedSection) {
            unfinishedSection = document.createElement('div');
            unfinishedSection.className = 'list-section list-section-unfinished';
            // unfinishedSection.style.padding = '8px 12px'; // Moved padding to children
            unfinishedSection.style.display = 'flex';
            unfinishedSection.style.flexDirection = 'column';

            const header = document.createElement('div');
            header.className = 'list-section-header';
            header.style.cssText = `
                font-size: 13px; 
                font-weight: 600; 
                color: var(--b3-theme-on-surface); 
                padding: 10px 12px;
                background: var(--b3-theme-background);
                position: sticky;
                top: 0;
                z-index: 2;
                opacity: 0.95; 
                display: flex; 
                align-items: center; 
                justify-content: space-between; 
                cursor: pointer;
                border-bottom: 1px solid var(--b3-theme-surface-lighter);
            `;

            const titleWrap = document.createElement('div');
            titleWrap.style.display = 'flex';
            titleWrap.style.alignItems = 'center';
            titleWrap.style.gap = '4px';

            const toggleIcon = document.createElement('span');
            toggleIcon.innerHTML = '<svg class="b3-button__icon" style="width: 12px; height: 12px;"><use xlink:href="#iconDown"></use></svg>';
            titleWrap.appendChild(toggleIcon);

            const titleLabel = document.createElement('span');
            titleLabel.textContent = i18n('unfinished') || '进行中';
            titleWrap.appendChild(titleLabel);

            header.appendChild(titleWrap);

            const countLabel = document.createElement('span');
            countLabel.className = 'list-section-count';
            countLabel.style.fontSize = '12px';
            countLabel.style.opacity = '0.7';
            header.appendChild(countLabel);

            unfinishedSection.appendChild(header);

            const taskContainer = document.createElement('div');
            taskContainer.className = 'list-section-tasks';
            taskContainer.style.minHeight = '50px';
            taskContainer.style.padding = '0 12px 8px 12px';
            unfinishedSection.appendChild(taskContainer);

            content.appendChild(unfinishedSection);

            this.addListSectionDropEvents(taskContainer, 'unfinished', groupId);

            // Toggle Collapse
            let isCollapsed = false;
            const toggleKey = `list-unfinished-${groupId || 'single'}`;
            if (this.collapsedStatusGroups.has(toggleKey)) {
                isCollapsed = true;
            }

            const updateState = () => {
                taskContainer.style.display = isCollapsed ? 'none' : 'block';
                toggleIcon.innerHTML = `<svg class="b3-button__icon" style="width: 12px; height: 12px;"><use xlink:href="#icon${isCollapsed ? 'Right' : 'Down'}"></use></svg>`;
            };
            updateState();

            header.addEventListener('click', () => {
                isCollapsed = !isCollapsed;
                if (isCollapsed) this.collapsedStatusGroups.add(toggleKey);
                else this.collapsedStatusGroups.delete(toggleKey);
                updateState();
            });
        }

        const unfinishedContainer = unfinishedSection.querySelector('.list-section-tasks') as HTMLElement;
        unfinishedContainer.innerHTML = '';

        const unfinishedKey = `list-unfinished-${groupId || 'single'}`;
        this.renderPaginatedTaskList(unfinishedContainer, unfinished, unfinishedKey, 'unfinished');

        const unfinishedCountLabel = unfinishedSection.querySelector('.list-section-count');
        if (unfinishedCountLabel) unfinishedCountLabel.textContent = unfinished.length.toString();
        unfinishedSection.style.display = this.hideEmptyStatusBars && unfinished.length === 0 ? 'none' : 'flex';

        // Finished Section
        let finishedSection = content.querySelector('.list-section-finished') as HTMLElement;
        if (!finishedSection) {
            finishedSection = document.createElement('div');
            finishedSection.className = 'list-section list-section-finished';
            // finishedSection.style.padding = '8px 12px'; // Moved padding to children
            finishedSection.style.display = 'flex';
            finishedSection.style.flexDirection = 'column';
            // finishedSection.style.marginTop = '8px'; // Moved to margin-top of header potentially or keep here

            const header = document.createElement('div');
            header.className = 'list-section-header';
            header.style.cssText = `
                font-size: 13px; 
                font-weight: 600; 
                color: var(--b3-theme-on-surface); 
                padding: 10px 12px;
                background: var(--b3-theme-background);
                position: sticky;
                top: 0;
                z-index: 2;
                opacity: 0.95;
                display: flex; 
                align-items: center; 
                justify-content: space-between; 
                cursor: pointer;
                border-bottom: 1px solid var(--b3-theme-surface-lighter);
                border-top: 4px solid var(--b3-theme-background); /* Visual separation */
            `;

            const titleWrap = document.createElement('div');
            titleWrap.style.display = 'flex';
            titleWrap.style.alignItems = 'center';
            titleWrap.style.gap = '4px';

            const toggleIcon = document.createElement('span');
            toggleIcon.innerHTML = '<svg class="b3-button__icon" style="width: 12px; height: 12px;"><use xlink:href="#iconDown"></use></svg>';
            titleWrap.appendChild(toggleIcon);

            const titleLabel = document.createElement('span');
            titleLabel.textContent = i18n('finished');
            titleWrap.appendChild(titleLabel);

            header.appendChild(titleWrap);

            const countLabel = document.createElement('span');
            countLabel.className = 'list-section-count';
            countLabel.style.fontSize = '12px';
            countLabel.style.opacity = '0.7';
            header.appendChild(countLabel);

            finishedSection.appendChild(header);

            const taskContainer = document.createElement('div');
            taskContainer.className = 'list-section-tasks';
            taskContainer.style.minHeight = '30px';
            taskContainer.style.padding = '0 12px 8px 12px';
            finishedSection.appendChild(taskContainer);

            content.appendChild(finishedSection);

            this.addListSectionDropEvents(taskContainer, 'finished', groupId);

            // Toggle Collapse
            let isCollapsed = true; // Default to collapsed
            // Try to restore state
            const toggleKey = `list-finished-${groupId || 'single'}`;
            if (this.expandedStatusGroups.has(toggleKey)) {
                isCollapsed = false;
            }

            const updateState = () => {
                taskContainer.style.display = isCollapsed ? 'none' : 'block';
                toggleIcon.innerHTML = `<svg class="b3-button__icon" style="width: 12px; height: 12px;"><use xlink:href="#icon${isCollapsed ? 'Right' : 'Down'}"></use></svg>`;
            };
            updateState();

            header.addEventListener('click', () => {
                isCollapsed = !isCollapsed;
                // Save state
                if (!isCollapsed) {
                    this.expandedStatusGroups.add(toggleKey);
                } else {
                    this.expandedStatusGroups.delete(toggleKey);
                }
                updateState();
            });
        }

        const finishedContainer = finishedSection.querySelector('.list-section-tasks') as HTMLElement;
        finishedContainer.innerHTML = '';

        const finishedKey = `list-finished-${groupId || 'single'}`;
        this.renderPaginatedTaskList(finishedContainer, finished, finishedKey, 'completed');

        const finishedCountLabel = finishedSection.querySelector('.list-section-count');
        if (finishedCountLabel) finishedCountLabel.textContent = finished.length.toString();
        finishedSection.style.display = this.hideEmptyStatusBars && finished.length === 0 ? 'none' : 'flex';

        // Abandoned Section
        let abandonedSection = content.querySelector('.list-section-abandoned') as HTMLElement;
        if (!abandonedSection) {
            abandonedSection = document.createElement('div');
            abandonedSection.className = 'list-section list-section-abandoned';
            abandonedSection.style.display = 'flex';
            abandonedSection.style.flexDirection = 'column';

            const header = document.createElement('div');
            header.className = 'list-section-header';
            header.style.cssText = `
                font-size: 13px; 
                font-weight: 600; 
                color: var(--b3-theme-on-surface); 
                padding: 10px 12px;
                background: var(--b3-theme-background);
                position: sticky;
                top: 0;
                z-index: 2;
                opacity: 0.95;
                display: flex; 
                align-items: center; 
                justify-content: space-between; 
                cursor: pointer;
                border-bottom: 1px solid var(--b3-theme-surface-lighter);
                border-top: 4px solid var(--b3-theme-background);
            `;

            const titleWrap = document.createElement('div');
            titleWrap.style.display = 'flex';
            titleWrap.style.alignItems = 'center';
            titleWrap.style.gap = '4px';

            const toggleIcon = document.createElement('span');
            toggleIcon.innerHTML = '<svg class="b3-button__icon" style="width: 12px; height: 12px;"><use xlink:href="#iconDown"></use></svg>';
            titleWrap.appendChild(toggleIcon);

            const titleLabel = document.createElement('span');
            titleLabel.textContent = i18n('abandoned') || '已放弃';
            titleWrap.appendChild(titleLabel);

            header.appendChild(titleWrap);

            const countLabel = document.createElement('span');
            countLabel.className = 'list-section-count';
            countLabel.style.fontSize = '12px';
            countLabel.style.opacity = '0.7';
            header.appendChild(countLabel);

            abandonedSection.appendChild(header);

            const taskContainer = document.createElement('div');
            taskContainer.className = 'list-section-tasks';
            taskContainer.style.minHeight = '30px';
            taskContainer.style.padding = '0 12px 8px 12px';
            abandonedSection.appendChild(taskContainer);

            content.appendChild(abandonedSection);

            this.addListSectionDropEvents(taskContainer, 'abandoned', groupId);

            // Toggle Collapse
            let isCollapsed = true; // Default to collapsed
            const toggleKey = `list-abandoned-${groupId || 'single'}`;
            if (this.expandedStatusGroups.has(toggleKey)) {
                isCollapsed = false;
            }

            const updateState = () => {
                taskContainer.style.display = isCollapsed ? 'none' : 'block';
                toggleIcon.innerHTML = `<svg class="b3-button__icon" style="width: 12px; height: 12px;"><use xlink:href="#icon${isCollapsed ? 'Right' : 'Down'}"></use></svg>`;
            };
            updateState();

            header.addEventListener('click', () => {
                isCollapsed = !isCollapsed;
                if (!isCollapsed) {
                    this.expandedStatusGroups.add(toggleKey);
                } else {
                    this.expandedStatusGroups.delete(toggleKey);
                }
                updateState();
            });
        }

        const abandonedContainer = abandonedSection.querySelector('.list-section-tasks') as HTMLElement;
        abandonedContainer.innerHTML = '';

        const abandonedKey = `list-abandoned-${groupId || 'single'}`;
        this.renderPaginatedTaskList(abandonedContainer, abandoned, abandonedKey, 'abandoned');

        const abandonedCountLabel = abandonedSection.querySelector('.list-section-count');
        if (abandonedCountLabel) abandonedCountLabel.textContent = abandoned.length.toString();
        abandonedSection.style.display = this.hideEmptyStatusBars && abandoned.length === 0 ? 'none' : 'flex';
    }

    private addListSectionDropEvents(element: HTMLElement, type: 'unfinished' | 'finished' | 'abandoned', groupId: string | null) {
        element.addEventListener('dragover', (e) => {
            const types = e.dataTransfer?.types || [];
            const isSiYuanDrag = types.some(t => t.startsWith(Constants.SIYUAN_DROP_GUTTER)) ||
                types.includes(Constants.SIYUAN_DROP_FILE) ||
                types.includes(Constants.SIYUAN_DROP_TAB);

            e.preventDefault();
            e.dataTransfer!.dropEffect = 'move';
            if (this._columnDropIndicator && this._columnDropIndicator.parentNode) {
                this._columnDropIndicator.parentNode.removeChild(this._columnDropIndicator);
                this._columnDropIndicator = null;
            }
            element.classList.add('kanban-drop-hover');
        });

        element.addEventListener('dragleave', (e) => {
            element.classList.remove('kanban-drop-hover');
        });

        element.addEventListener('drop', async (e) => {
            this.clearDropZoneHighlights();
            e.preventDefault();
            e.stopPropagation();

            // 检查思源拖拽
            const types = e.dataTransfer?.types || [];
            const isSiYuanDrag = types.some(t => t.startsWith(Constants.SIYUAN_DROP_GUTTER)) ||
                types.includes(Constants.SIYUAN_DROP_FILE) ||
                types.includes(Constants.SIYUAN_DROP_TAB);

            if (isSiYuanDrag) {
                const status = type === 'finished'
                    ? 'completed'
                    : type === 'abandoned'
                        ? 'abandoned'
                        : 'doing';
                await this.handleDrop(e, status, groupId);
                return;
            }

            let taskId = '';
            const reminderPayload = e.dataTransfer?.getData('application/x-reminder');
            if (reminderPayload) {
                try {
                    const payload = JSON.parse(reminderPayload);
                    taskId = payload.id;
                } catch (e) { }
            }
            if (!taskId) {
                taskId = e.dataTransfer?.getData('text/plain');
            }

            if (!taskId) return;

            const updates: any = {};
            const task = this.tasks.find(item => item.id === taskId);
            if (this.isAggregateView) {
                const groupTarget = this.resolveAggregateGroupTarget(groupId);
                updates.projectId = groupTarget?.projectId || this.getTaskRealProjectId(task) || this.getDefaultProjectIdForCreate();
            } else {
                updates.projectId = this.projectId; // Ensure project is updated when dragging from sidebar
            }

            if (type === 'finished') {
                updates.completed = true;
                updates.kanbanStatus = 'completed';
                updates.completedTime = getLocalDateTimeString(new Date());
            } else if (type === 'abandoned') {
                updates.completed = false;
                updates.kanbanStatus = 'abandoned';
            } else {
                updates.completed = false;
                updates.kanbanStatus = 'doing'; // Default to doing when moving to unfinished
                // We don't clear completedTime usually, or we should?
            }

            if (groupId !== null) {
                const groupTarget = this.resolveAggregateGroupTarget(groupId);
                updates.customGroupId = this.isAggregateView
                    ? (groupTarget?.customGroupId ?? null)
                    : (groupId === 'ungrouped' ? null : groupId);
            }

            // Handle multi-select
            if (this.selectedTaskIds.has(taskId)) {
                await this.batchUpdateTasks(Array.from(this.selectedTaskIds), updates);
            } else {
                await this.batchUpdateTasks([taskId], updates);
            }
        });
    }

    private renderColumn(status: string, tasks: any[]) {
        if (this.disposed) return;
        const column = this.container.querySelector(`.kanban-column-${status}`) as HTMLElement;
        if (!column) return;

        // If this is a configured kanban status (including custom ones), use the stable groups renderer
        // This prevents destroying the grouping structure and avoids duplicating header buttons
        if (this.kanbanStatuses && this.kanbanStatuses.find(s => s.id === status)) {
            this.ensureColumnHasStableGroups(column, status);
            this.renderStatusColumnWithStableGroups(status, tasks).catch(err => console.error('Render stable group failed:', err));
            return;
        }

        const content = column.querySelector('.kanban-column-content') as HTMLElement;
        let count = column.querySelector('.kanban-column-count') as HTMLElement;

        // 确保 header 上存在右侧容器（计数 + 新建按钮），如果列是旧的没有该按钮，则创建它
        const header = column.querySelector('.kanban-column-header') as HTMLElement;
        if (header) {
            let headerRight = header.querySelector('.custom-header-right') as HTMLElement | null;
            if (!headerRight) {
                // 如果 count 元素不存在（可能是旧列），尝试创建新的 count
                if (!count) {
                    count = document.createElement('span');
                    count.className = 'kanban-column-count';

                    // 尝试从标题获取颜色作为计数背景色
                    const titleEl = header.querySelector('h3') as HTMLElement | null;
                    const titleColor = titleEl?.style?.color || 'var(--b3-theme-primary)';

                    count.style.cssText = `
                        background: ${titleColor};
                        color: white;
                        border-radius: 12px;
                        padding: 2px 8px;
                        font-size: 12px;
                        font-weight: 500;
                        min-width: 20px;
                        text-align: center;
                    `;
                }

                headerRight = document.createElement('div');
                headerRight.className = 'custom-header-right';
                headerRight.style.cssText = 'display:flex; align-items:center; gap:8px;';
                headerRight.appendChild(count);

                // 不在已完成列显示新建按钮
                if (status !== 'completed' && this.canCreateTask) {
                    const addGroupTaskBtn = document.createElement('button');
                    addGroupTaskBtn.className = 'b3-button b3-button--small b3-button--primary';
                    addGroupTaskBtn.classList.add('ariaLabel'); addGroupTaskBtn.setAttribute('aria-label', i18n('newTask'));
                    addGroupTaskBtn.innerHTML = `<svg class="b3-button__icon"><use xlink:href="#iconAdd"></use></svg>`;
                    addGroupTaskBtn.addEventListener('click', (e) => {
                        e.stopPropagation();
                        // 直接把列的 status 作为默认状态传入（支持自定义状态 id）
                        this.showCreateTaskDialog(undefined, this.lastSelectedCustomGroupId, status, this.getSingleFilteredMilestoneId(status));
                    });

                    headerRight.appendChild(addGroupTaskBtn);
                }
                header.appendChild(headerRight);
            }
            this.updateMilestoneFilterButton(headerRight, status);
        }

        content.innerHTML = '';

        // 为了确保父任务下显示所有后代（包括已完成的子任务），扩展传入的任务列表
        const expandedTasks = this.augmentTasksWithDescendants(tasks);
        const { totalTop } = this.renderPaginatedTaskList(content, expandedTasks, status, status);

        // 更新列顶部计数为仅统计顶层任务数量
        if (count) {
            count.textContent = totalTop.toString();
        }

        // 改为触底自动增量加载，隐藏旧的分页栏
        const pagination = column.querySelector('.kanban-column-pagination') as HTMLElement;
        if (pagination) {
            pagination.innerHTML = '';
            pagination.style.display = 'none';
        }
    }

    private renderCustomGroupColumn(group: any, tasks: any[]) {
        // 按 kanbanStatuses 中定义的所有状态分组任务
        const statusTasks: { [status: string]: any[] } = {};
        this.kanbanStatuses.forEach(status => {
            if (status.id === 'completed') {
                // 已完成任务单独处理（按完成时间排序）
                const completed = tasks.filter(task => task.completed);
                completed.sort((a, b) => {
                    const timeA = a.completedTime ? new Date(a.completedTime).getTime() : 0;
                    const timeB = b.completedTime ? new Date(b.completedTime).getTime() : 0;
                    return timeB - timeA;
                });
                statusTasks[status.id] = completed;
            } else {
                // 未完成任务按状态分组
                statusTasks[status.id] = tasks.filter(task => !task.completed && this.getTaskStatus(task) === status.id);
            }
        });

        this.renderCustomGroupColumnWithStatuses(group, statusTasks);
    }

    private createCustomGroupColumn(columnId: string, group: any, parentContainer?: HTMLElement): HTMLElement {
        const defaultContainer = this.container.querySelector('.project-kanban-container') as HTMLElement;
        const kanbanContainer = parentContainer || defaultContainer;
        if (!kanbanContainer) return document.createElement('div');

        const column = document.createElement('div');
        column.className = `kanban-column kanban-column-${columnId}`;
        column.dataset.groupId = group.id;

        // 列标题
        const header = document.createElement('div');
        header.className = 'kanban-column-header';
        header.style.cssText = `
            padding: 12px 16px;
            border-bottom: 1px solid var(--b3-theme-border);
            background: ${group.color}15;
            border-radius: 8px 8px 0 0;
            display: flex;
            align-items: center;
            justify-content: space-between;
        `;

        const titleContainer = document.createElement('div');
        titleContainer.style.cssText = `
            display: flex;
            align-items: center;
            gap: 4px;
            min-width: 0;
            flex: 1;
            overflow: hidden;
        `;

        const titleEl = document.createElement('h3');
        // 显示分组的 emoji（如果有），然后显示名称
        const groupIconEl = document.createElement('span');
        groupIconEl.className = 'custom-group-header-icon';
        groupIconEl.style.cssText = `margin-right:6px; flex-shrink: 0;`;
        groupIconEl.textContent = group.icon || '';
        titleContainer.appendChild(groupIconEl);

        titleEl.textContent = group.name;
        titleEl.title = group.name; // 悬浮显示完整分组名
        titleEl.style.cssText = `
            margin: 0;
            font-size: 16px;
            font-weight: 600;
            color: ${group.color};
            white-space: nowrap;
            overflow: hidden;
            text-overflow: clip;
            min-width: 0;
        `;

        // 如果分组绑定了块ID，添加预览和跳转功能
        if (group.blockId) {
            titleEl.dataset.type = 'a';
            titleEl.dataset.href = `siyuan://blocks/${group.blockId}`;
            titleEl.style.color = group.color;
            titleEl.style.cursor = 'pointer';
            titleEl.style.textDecoration = 'underline dotted';
            titleEl.style.paddingBottom = '2px';
            titleEl.classList.add('ariaLabel'); titleEl.setAttribute('aria-label', i18n('clickToJumpToBlock'));
            titleEl.addEventListener('click', (e) => {
                e.stopPropagation();
                openBlock(group.blockId);
            });
        }

        titleContainer.appendChild(titleEl);

        const countEl = document.createElement('span');
        countEl.className = 'kanban-column-count';
        countEl.style.cssText = `
            background: ${group.color};
            color: white;
            border-radius: 12px;
            padding: 2px 8px;
            font-size: 12px;
            font-weight: 500;
            min-width: 20px;
            text-align: center;
        `;

        header.appendChild(titleContainer);

        // 新建任务按钮（对应该自定义分组）
        const addGroupTaskBtn = document.createElement('button');
        addGroupTaskBtn.className = 'b3-button b3-button--outline';
        addGroupTaskBtn.classList.add('ariaLabel'); addGroupTaskBtn.setAttribute('aria-label', i18n('newTask'));
        addGroupTaskBtn.innerHTML = `<svg class="b3-button__icon"><use xlink:href="#iconAdd"></use></svg>`;
        addGroupTaskBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const gid = group.id === 'ungrouped' ? null : group.id;
            const filterKey = group.id === 'ungrouped' ? 'ungrouped' : group.id;
            const status = this.getActiveCustomGroupStatus(group.id);
            this.showCreateTaskDialog(undefined, gid, status, this.getSingleFilteredMilestoneId(filterKey));
        });

        // 粘贴新建任务按钮（对应该自定义分组）
        const pasteGroupTaskBtn = document.createElement('button');
        pasteGroupTaskBtn.className = 'b3-button b3-button--outline';
        pasteGroupTaskBtn.classList.add('ariaLabel'); pasteGroupTaskBtn.setAttribute('aria-label', i18n('pasteNew'));
        pasteGroupTaskBtn.innerHTML = `<svg class="b3-button__icon"><use xlink:href="#iconTNPaste"></use></svg>`;
        pasteGroupTaskBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const gid = group.id === 'ungrouped' ? null : group.id;
            // 显示选择器
            this.showPasteTaskDialog(undefined, gid, this.getActiveCustomGroupStatus(group.id), true);
        });

        const headerRight = document.createElement('div');
        headerRight.className = 'custom-header-right';
        headerRight.style.cssText = 'display:flex; align-items:center; gap:8px; flex-shrink: 0;';
        headerRight.appendChild(countEl);

        if (this.canCreateTask) {
            headerRight.appendChild(addGroupTaskBtn);
            headerRight.appendChild(pasteGroupTaskBtn);
        }

        header.appendChild(headerRight);

        // 使列头可以拖拽以调整分组顺序（仅普通分组看板列启用，页签内容禁用）
        const isTabbedContent = !!parentContainer;
        header.draggable = !isTabbedContent;
        header.dataset.groupId = group.id;

        if (!isTabbedContent) {
            header.addEventListener('dragstart', (e) => {
                this.draggedGroupId = group.id;
                column.style.opacity = '0.5';
                try {
                    if (e.dataTransfer) {
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', group.id);
                    }
                } catch (err) {
                    // ignore
                }
            });

            header.addEventListener('dragend', () => {
                this.draggedGroupId = null;
                column.style.opacity = '';
                // 清除列插入指示器
                if (this._columnDropIndicator && this._columnDropIndicator.parentNode) {
                    this._columnDropIndicator.parentNode.removeChild(this._columnDropIndicator);
                }
                this._columnDropIndicator = null;
            });
        }

        // 列内容
        const content = document.createElement('div');
        content.className = 'kanban-column-content';
        content.style.cssText = `
            flex: 1;
            padding: 0px;
            overflow-y: auto;
            min-height: 200px;
            margin-top: 8px;
        `;

        column.appendChild(header);
        column.appendChild(content);

        // 列宽度调整手柄（右侧拖拽调整宽度）
        const resizeHandle = document.createElement('div');
        resizeHandle.className = 'kanban-column-resize-handle';
        this.attachResizeHandle(resizeHandle, column, `group-${group.id}`);
        column.appendChild(resizeHandle);

        // 应用已保存的列宽度
        const savedWidth = this.columnWidths.get(`group-${group.id}`);
        if (savedWidth) {
            column.style.minWidth = `${savedWidth}px`;
            column.style.maxWidth = `${savedWidth}px`;
            column.style.flex = `0 0 ${savedWidth}px`;
        }

        // 为自定义分组列添加拖拽事件（设置分组）
        // 如果是未分组列，传入 null 以表示移除分组目标
        const targetGroupId = group.id === 'ungrouped' ? null : group.id;
        this.addCustomGroupDropZoneEvents(content, targetGroupId);

        kanbanContainer.appendChild(column);
        return column;
    }

    private renderUngroupedColumn(tasks: any[]) {
        const ungroupedGroup = {
            id: 'ungrouped',
            name: i18n("ungrouped"),
            color: '#95a5a6',
            icon: '📋'
        };
        this.renderCustomGroupColumn(ungroupedGroup, tasks);
    }

    private renderCustomGroupColumnWithStatuses(group: any, statusTasks: { [status: string]: any[] }, parentContainer?: HTMLElement) {
        const columnId = `custom-group-${group.id}`;
        const searchRoot = parentContainer || this.container;
        let column = searchRoot.querySelector(`.kanban-column-${columnId}`) as HTMLElement;

        if (!column) {
            // 如果列不存在，创建新列
            column = this.createCustomGroupColumn(columnId, group, parentContainer);
        }

        const content = column.querySelector('.kanban-column-content') as HTMLElement;
        const count = column.querySelector('.kanban-column-count') as HTMLElement;

        // 锁定高度防止抖动
        const oldHeight = content.offsetHeight;
        if (oldHeight > 0) content.style.minHeight = `${oldHeight}px`;

        content.innerHTML = '';

        // 创建分组容器（参考状态分组样式）
        const groupsContainer = document.createElement('div');
        groupsContainer.className = 'custom-group-status-container';
        const statusDisplayMode = this.getCustomGroupStatusDisplayMode();
        const isStatusBoard = statusDisplayMode === 'kanban';
        groupsContainer.classList.toggle('custom-group-status-container--kanban', isStatusBoard);
        content.classList.toggle('custom-group-column-content--status-board', isStatusBoard);

        // 按分组可见状态顺序创建状态分组
        const visibleStatuses = this.getVisibleStatusesForGroup(group);
        const expandedTasksMap: { [status: string]: any[] } = {};
        const nonCompletedIncludedIds = new Set<string>();
        const statusEntries: Array<{ status: any; tasks: any[] }> = [];

        // 第一遍：收集所有非已完成状态的扩展任务，用于过滤已完成的重复任务
        visibleStatuses.forEach(status => {
            if (status.id !== 'completed') {
                const tasks = statusTasks[status.id] || [];
                expandedTasksMap[status.id] = this.augmentTasksWithDescendants(tasks, group.id);
                expandedTasksMap[status.id].forEach(t => nonCompletedIncludedIds.add(t.id));
            }
        });

        // 三种布局共用可见状态、任务层级及空状态过滤。
        visibleStatuses.forEach(status => {
            let tasks: any[];
            if (status.id === 'completed') {
                // 已完成任务需要过滤掉已经在其他分组中显示的任务
                const completedTasks = statusTasks[status.id] || [];
                tasks = completedTasks;
            } else {
                tasks = expandedTasksMap[status.id] || [];
            }

            if (this.hideEmptyStatusBars && tasks.length === 0) {
                return;
            }

            statusEntries.push({ status, tasks });
        });

        if (statusDisplayMode === 'tabs') {
            this.renderCustomGroupStatusTabs(groupsContainer, group, statusEntries);
        } else {
            statusEntries.forEach(({ status, tasks }) => {
                groupsContainer.appendChild(this.createStatusGroupInCustomColumn(group, tasks, status.id, status.name));
            });
        }

        content.appendChild(groupsContainer);

        // 恢复高度
        if (oldHeight > 0) {
            this.lifecycle.frame(() => {
                content.style.minHeight = '';
            });
        }

        // 更新列顶部计数 — 只统计顶层（父）任务，不包括子任务
        if (count) {
            let allTasks: any[] = [];
            statusEntries.forEach(({ tasks }) => {
                allTasks.push(...tasks);
            });
            const mapCombined = new Map(allTasks.map((t: any) => [t.id, t]));
            const topLevelCombined = allTasks.filter((t: any) => !t.parentId || !mapCombined.has(t.parentId));
            count.textContent = topLevelCombined.length.toString();
        }

        // [新增] 更新列顶部的里程碑筛选按钮
        const rightContainer = column.querySelector('.custom-header-right') as HTMLElement;
        if (rightContainer) {
            this.updateMilestoneFilterButton(rightContainer, group.id);
        }
    }

    private getActiveCustomGroupStatus(groupId: string): string | undefined {
        if (this.kanbanMode !== 'custom' || this.getCustomGroupStatusDisplayMode() !== 'tabs') return undefined;
        return this.activeGroupStatusTabIds.get(`${this.projectId}:${groupId}`);
    }

    private renderCustomGroupStatusTabs(
        container: HTMLElement,
        group: any,
        entries: Array<{ status: any; tasks: any[] }>
    ) {
        // 项目和分组共同标识选中状态，避免切换项目后串用同名分组的状态。
        const selectionKey = `${this.projectId}:${group.id}`;
        if (entries.length === 0) {
            this.activeGroupStatusTabIds.delete(selectionKey);
            return;
        }

        const previousStatusId = this.activeGroupStatusTabIds.get(selectionKey);
        const activeStatusId = entries.some(entry => entry.status.id === previousStatusId)
            ? previousStatusId
            : entries[0].status.id;
        this.activeGroupStatusTabIds.set(selectionKey, activeStatusId);

        const tabsBar = document.createElement('div');
        tabsBar.className = 'custom-group-tabs-bar custom-group-status-tabs-bar';
        const tabContent = document.createElement('div');
        tabContent.className = 'custom-group-status-tab-content';

        const renderActiveStatus = () => {
            const activeEntry = entries.find(entry => entry.status.id === this.activeGroupStatusTabIds.get(selectionKey));
            if (!activeEntry) return;
            tabContent.innerHTML = '';
            tabContent.appendChild(this.createStatusGroupInCustomColumn(
                group, activeEntry.tasks, activeEntry.status.id, activeEntry.status.name, true
            ));
        };

        const buttons = new Map<string, HTMLButtonElement>();
        entries.forEach(({ status, tasks }) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'b3-button custom-group-status-tab-btn';
            button.textContent = status.icon ? `${status.icon} ${status.name}` : status.name;

            // 与原状态 header 一致，只统计当前状态中的顶层任务，不计入其子任务。
            const taskIds = new Set(tasks.map(task => task.id));
            const count = document.createElement('span');
            count.className = 'custom-group-status-tab-count';
            count.textContent = String(tasks.filter(task => !task.parentId || !taskIds.has(task.parentId)).length);
            button.appendChild(count);

            button.dataset.groupId = group.id;
            button.dataset.status = status.id;
            this.addStatusSubGroupDropEvents(button, status.id);
            buttons.set(status.id, button);
            button.addEventListener('click', () => {
                if (this.activeGroupStatusTabIds.get(selectionKey) === status.id) return;
                this.activeGroupStatusTabIds.set(selectionKey, status.id);
                updateButtons();
                renderActiveStatus();
            });
            tabsBar.appendChild(button);
        });

        const updateButtons = () => {
            buttons.forEach((button, statusId) => {
                const isActive = this.activeGroupStatusTabIds.get(selectionKey) === statusId;
                button.classList.toggle('b3-button--primary', isActive);
                button.classList.toggle('b3-button--outline', !isActive);
                button.setAttribute('aria-pressed', String(isActive));
            });
        };

        container.appendChild(tabsBar);
        container.appendChild(tabContent);
        updateButtons();
        renderActiveStatus();
    }

    private createStatusGroupInCustomColumn(group: any, tasks: any[], status: string, statusLabel: string, tabbed: boolean = false): HTMLElement {
        const groupContainer = document.createElement('div');
        groupContainer.className = `custom-status-group custom-status-${status}`;
        groupContainer.dataset.groupId = group.id;
        groupContainer.dataset.status = status;

        // 从 kanbanStatuses 获取状态配置（颜色、图标）
        const statusConfig = this.kanbanStatuses.find(s => s.id === status);
        const statusColor = statusConfig?.color || group.color;

        // 分组标题 wrapper（吸顶+背景色，避免滚动时文字看不清）
        const groupHeaderWrapper = document.createElement('div');
        groupHeaderWrapper.className = 'custom-status-group-header-wrapper';
        groupHeaderWrapper.style.cssText = `
            position: sticky;
            top: 0;
            z-index: 10;
            background: var(--b3-theme-background);
        `;

        // 分组标题（参考状态分组下的自定义分组样式）
        const groupHeader = document.createElement('div');
        groupHeader.className = 'custom-status-group-header';
        groupHeader.style.cssText = `
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 8px 12px;
            background: ${statusColor}15;
            border: 1px solid ${statusColor}30;
            border-radius: 6px;
            cursor: pointer;
        `;

        const groupTitle = document.createElement('div');
        groupTitle.className = 'custom-status-group-title';
        groupTitle.style.cssText = `
            display: flex;
            align-items: center;
            gap: 6px;
            font-weight: 600;
            color: ${statusColor};
            font-size: 13px;
            min-width: 0;
            flex: 1;
            overflow: hidden;
        `;

        const groupIcon = document.createElement('span');
        // 对于自定义分组下的状态子分组，使用不同的固定图标
        const defaultIcons: { [key: string]: string } = {
            'doing': '⏳',
            'short_term': '📋',
            'long_term': '🤔',
            'completed': '✅',
            'abandoned': '🚫',
            'incomplete': '🗓️'
        };
        // 优先使用 kanbanStatuses 中设置的图标，其次使用默认图标
        if (statusConfig?.icon) groupIcon.textContent = statusConfig.icon;
        else setTaskMetadataText(groupIcon, defaultIcons[status] || '');
        groupTitle.appendChild(groupIcon);

        const groupName = document.createElement('span');
        groupName.textContent = statusLabel;
        groupName.title = statusLabel; // 悬浮显示完整状态名
        groupName.style.cssText = `
            white-space: nowrap;
            overflow: hidden;
            text-overflow: clip;
            min-width: 0;
            flex: 1;
        `;
        groupTitle.appendChild(groupName);

        const taskCount = document.createElement('span');
        taskCount.className = 'custom-status-group-count';
        // 所有状态分组都只显示顶层任务数量
        const taskMapLocal = new Map(tasks.map((t: any) => [t.id, t]));
        const topLevel = tasks.filter((t: any) => !t.parentId || !taskMapLocal.has(t.parentId));
        taskCount.textContent = topLevel.length.toString();
        taskCount.style.cssText = `
            background: ${statusColor};
            color: white;
            border-radius: 10px;
            padding: 2px 6px;
            font-size: 11px;
            font-weight: 500;
            min-width: 18px;
            text-align: center;
        `;

        groupHeader.appendChild(groupTitle);

        const headerRight = document.createElement('div');
        headerRight.style.cssText = 'display:flex; align-items:center; gap:8px;';
        headerRight.appendChild(taskCount);

        // 为所有非"已完成"状态添加新建按钮和粘贴新建按钮
        if (status !== 'completed') {
            const addTaskBtn = document.createElement('button');
            addTaskBtn.className = 'b3-button b3-button--text';
            addTaskBtn.style.cssText = 'padding: 2px; margin-left: 4px;';
            addTaskBtn.classList.add('ariaLabel'); addTaskBtn.setAttribute('aria-label', i18n('newTask'));
            addTaskBtn.innerHTML = `<svg style="width: 14px; height: 14px;"><use xlink:href="#iconAdd"></use></svg>`;
            addTaskBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.showCreateTaskDialog(undefined, group.id, status as any, this.getSingleFilteredMilestoneId(group.id));
            });
            headerRight.appendChild(addTaskBtn);

            const pasteTaskBtn = document.createElement('button');
            pasteTaskBtn.className = 'b3-button b3-button--text';
            pasteTaskBtn.style.cssText = 'padding: 2px; margin-left: 2px;';
            pasteTaskBtn.classList.add('ariaLabel'); pasteTaskBtn.setAttribute('aria-label', i18n('pasteNew'));
            pasteTaskBtn.innerHTML = `<svg style="width: 14px; height: 14px;"><use xlink:href="#iconTNPaste"></use></svg>`;
            pasteTaskBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                // 显示选择器
                this.showPasteTaskDialog(undefined, group.id, status as any, true);
            });
            headerRight.appendChild(pasteTaskBtn);
        }

        groupHeader.appendChild(headerRight);
        groupHeaderWrapper.appendChild(groupHeader);

        // 头部也作为有效拖放区域，允许直接拖到状态标题上修改状态
        this.addStatusSubGroupDropEvents(groupHeader, status);

        // 分组任务容器
        const groupTasksContainer = document.createElement('div');
        groupTasksContainer.className = 'custom-status-group-tasks';
        groupTasksContainer.style.cssText = `
            padding-left: 8px; padding-right: 8px;
            padding-top: 8px; /* 添加一点顶部间距 */
            min-height: 20px; /* 确保即使没有任务也有拖放区域 */
        `;
        if (tabbed) {
            groupContainer.classList.add('custom-status-group--tabbed');
            groupTasksContainer.style.paddingTop = '0';
        }

        // 为子分组添加拖放事件处理器
        this.addStatusSubGroupDropEvents(groupTasksContainer, status);


        // 折叠按钮
        const collapseBtn = document.createElement('button');
        collapseBtn.className = 'b3-button b3-button--text custom-status-group-collapse-btn';
        collapseBtn.innerHTML = '<svg class="b3-button__icon"><use xlink:href="#iconDown"></use></svg>';
        collapseBtn.classList.add('ariaLabel'); collapseBtn.setAttribute('aria-label', i18n("collapseGroup"));
        collapseBtn.style.cssText = `
            padding: 2px;
            min-width: auto;
            margin-right: 4px;
        `;

        const groupKey = `${group.id}-${status}`;
        // 检查是否已有明确的折叠/展开记录
        let isCollapsed = false;
        if (this.collapsedStatusGroups.has(groupKey)) {
            isCollapsed = true;
        } else if (this.expandedStatusGroups.has(groupKey)) {
            isCollapsed = false;
        } else {
            // 没有任何记录，则使用默认值
            isCollapsed = status === 'completed' || this.isAbandonedStatus(status);
        }

        // 设置初始显示状态
        groupTasksContainer.style.display = !tabbed && isCollapsed ? 'none' : 'block';
        collapseBtn.innerHTML = `<svg class="b3-button__icon"><use xlink:href="#icon${isCollapsed ? 'Right' : 'Down'}"></use></svg>`;
        collapseBtn.classList.add('ariaLabel'); collapseBtn.setAttribute('aria-label', isCollapsed ? i18n("expandGroup") : i18n("collapseGroup"));

        collapseBtn.addEventListener('click', () => {
            isCollapsed = !isCollapsed;
            groupTasksContainer.style.display = isCollapsed ? 'none' : 'block';
            collapseBtn.innerHTML = `<svg class="b3-button__icon"><use xlink:href="#icon${isCollapsed ? 'Right' : 'Down'}"></use></svg>`;
            collapseBtn.classList.add('ariaLabel'); collapseBtn.setAttribute('aria-label', isCollapsed ? i18n("expandGroup") : i18n("collapseGroup"));

            // 更新持久化状态
            if (isCollapsed) {
                this.collapsedStatusGroups.add(groupKey);
                this.expandedStatusGroups.delete(groupKey);
            } else {
                this.collapsedStatusGroups.delete(groupKey);
                this.expandedStatusGroups.add(groupKey);
            }
        });

        if (!tabbed) {
            groupTitle.insertBefore(collapseBtn, groupIcon);
        }

        if (!tabbed) {
            groupContainer.appendChild(groupHeaderWrapper);
        }

        // 渲染任务
        const pageKey = `custom-mode-${groupKey}`;
        this.renderPaginatedTaskList(groupTasksContainer, tasks, pageKey, status);

        groupContainer.appendChild(groupTasksContainer);

        return groupContainer;
    }


    private isTaskCollapsed(task: any, hasChildren: boolean): boolean {
        return this.completedSubtaskCollapse.getCollapsed(task, hasChildren)
            ?? this.taskCollapseOverrides.get(task.id)
            ?? this.collapsedTasks.has(task.id);
    }

    private renderTasksInColumn(content: HTMLElement, tasks: any[], columnStatus?: string) {
        if (this.disposed) return;
        const hierarchy = new TaskHierarchyIndex(tasks);
        const roots = tasks.filter(task => !task.parentId || !hierarchy.byId.has(task.parentId));
        this.renderTaskTree(content, roots, hierarchy, columnStatus);
    }

    /** 普通列、分组和增量列表共用同一遍历，卡片共用本批任务索引。 */
    private renderTaskTree(content: HTMLElement | DocumentFragment, roots: any[], hierarchy: TaskHierarchyIndex, columnStatus?: string): void {
        if (this.disposed) return;
        // 共享渲染器原来以 this.tasks 为可见集合，保留该范围及其父子进度语义。
        const cardHierarchy = new TaskHierarchyIndex(this.tasks);
        const stack = roots.map(task => ({ task, level: 0 })).reverse();
        const visited = new Set<string>();
        while (stack.length > 0) {
            const { task, level } = stack.pop()!;
            if (visited.has(task.id)) continue;
            visited.add(task.id);
            const taskEl = this.createTaskElement(task, level, cardHierarchy);
            content.appendChild(taskEl);

            if (this.isTaskCollapsed(task, cardHierarchy.children(task.id).length > 0)) continue;
            let children = hierarchy.children(task.id);
            // 过滤掉放弃状态的子任务（如果当前不是放弃列）
            if (columnStatus !== 'abandoned') {
                children = children.filter(t => !this.isAbandonedStatus(t.kanbanStatus));
            }
            // 如果不显示已完成的子任务，则过滤掉已完成的子任务
            if (!this.showCompletedSubtasks) {
                children = children.filter(t => !t.completed);
            }
            if (children.length > 0) {
                const criteria = this.getActiveSortCriteria();
                children = [...children].sort((a, b) => this.sortByCriteria(a, b, criteria));
                for (let i = children.length - 1; i >= 0; i--) {
                    stack.push({ task: children[i], level: level + 1 });
                }
            }
        }
    }



    private createCustomGroupInStatusColumn(group: any, tasks: any[], isCollapsedDefault: boolean = false, status: string = '', tabbed: boolean = false): HTMLElement {
        const groupContainer = document.createElement('div');
        groupContainer.className = 'custom-group-in-status';
        groupContainer.dataset.groupId = group.id;
        groupContainer.dataset.status = status;
        if (tabbed) groupContainer.classList.add('custom-group-in-status--tabbed');

        // 分组标题 wrapper（吸顶+背景色，避免滚动时文字看不清）
        const groupHeaderWrapper = document.createElement('div');
        groupHeaderWrapper.className = 'custom-group-header-wrapper';
        groupHeaderWrapper.style.cssText = `
            position: sticky;
            top: 0;
            z-index: 10;
            background: var(--b3-theme-background);
        `;

        // 分组标题
        const groupHeader = document.createElement('div');
        groupHeader.className = 'custom-group-header';
        groupHeader.style.cssText = `
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 8px 12px;
            background: ${group.color}15;
            border: 1px solid ${group.color}30;
            border-radius: 6px;
            cursor: pointer;
        `;

        const groupTitle = document.createElement('div');
        groupTitle.className = 'custom-group-title';
        groupTitle.style.cssText = `
            display: flex;
            align-items: center;
            font-weight: 600;
            color: ${group.color};
            font-size: 13px;
        `;

        const groupIcon = document.createElement('span');
        groupIcon.textContent = group.icon || '';
        groupTitle.appendChild(groupIcon);

        const groupName = document.createElement('span');
        groupName.textContent = group.name;
        groupName.title = group.name;
        groupName.style.cssText = `
            display: -webkit-box;
            -webkit-line-clamp: 2;
            -webkit-box-orient: vertical;
            overflow: hidden;
            min-width: 0;
            flex: 1;
        `;
        groupTitle.appendChild(groupName);

        const taskCount = document.createElement('span');
        taskCount.className = 'custom-group-count';
        // 在状态列中，分组徽章：只统计顶层任务数量（子任务不计入）
        // 扩展 tasks 以包含后代任务，确保已完成子任务也能显示
        const expandedTasks = this.augmentTasksWithDescendants(tasks, group.id);
        const taskMapLocal = new Map(expandedTasks.map((t: any) => [t.id, t]));
        const topLevel = expandedTasks.filter((t: any) => !t.parentId || !taskMapLocal.has(t.parentId));
        taskCount.textContent = topLevel.length.toString();
        taskCount.style.cssText = `
            background: ${group.color};
            color: white;
            border-radius: 10px;
            padding: 2px 6px;
            font-size: 11px;
            font-weight: 500;
            min-width: 18px;
            text-align: center;
        `;

        groupHeader.appendChild(groupTitle);

        // 右侧容器：任务计数 + 新建按钮 + 粘贴按钮
        const headerRight = document.createElement('div');
        headerRight.style.cssText = 'display:flex; align-items:center;';
        headerRight.appendChild(taskCount);

        // 非已完成状态显示新建按钮和粘贴按钮
        if (status !== 'completed' && this.canCreateTask) {
            const addTaskBtn = document.createElement('button');
            addTaskBtn.className = 'b3-button b3-button--text';
            addTaskBtn.style.cssText = 'padding: 2px; margin-left: 2px;';
            addTaskBtn.classList.add('ariaLabel'); addTaskBtn.setAttribute('aria-label', i18n('newTask'));
            addTaskBtn.innerHTML = `<svg style="width: 14px; height: 14px;"><use xlink:href="#iconAdd"></use></svg>`;
            addTaskBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                const gid = group.id === 'ungrouped' ? null : group.id;
                const filterKey = group.id === 'ungrouped' ? 'ungrouped' : group.id;
                this.showCreateTaskDialog(undefined, gid, status as any, this.getSingleFilteredMilestoneId(filterKey));
            });
            headerRight.appendChild(addTaskBtn);

            const pasteTaskBtn = document.createElement('button');
            pasteTaskBtn.className = 'b3-button b3-button--text';
            pasteTaskBtn.style.cssText = 'padding: 2px; margin-left: 2px;';
            pasteTaskBtn.classList.add('ariaLabel'); pasteTaskBtn.setAttribute('aria-label', i18n('pasteNew'));
            pasteTaskBtn.innerHTML = `<svg style="width: 14px; height: 14px;"><use xlink:href="#iconTNPaste"></use></svg>`;
            pasteTaskBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                const gid = group.id === 'ungrouped' ? null : group.id;
                // 显示选择器
                this.showPasteTaskDialog(undefined, gid, status as any, true);
            });
            headerRight.appendChild(pasteTaskBtn);
        }

        groupHeader.appendChild(headerRight);
        groupHeaderWrapper.appendChild(groupHeader);

        // 分组任务容器
        const groupTasksContainer = document.createElement('div');
        groupTasksContainer.className = 'custom-group-tasks';
        groupTasksContainer.style.cssText = `
            padding-left: 8px; padding-right: 8px;
            display: ${isCollapsedDefault ? 'none' : 'block'};
        `;

        // 折叠按钮
        const collapseBtn = document.createElement('button');
        collapseBtn.className = 'b3-button b3-button--text custom-group-collapse-btn';
        collapseBtn.innerHTML = `<svg class="b3-button__icon"><use xlink:href="#icon${isCollapsedDefault ? 'Right' : 'Down'}"></use></svg>`;
        collapseBtn.classList.add('ariaLabel'); collapseBtn.setAttribute('aria-label', isCollapsedDefault ? i18n("expandGroup") : i18n("collapseGroup"));
        collapseBtn.style.cssText = `
            padding: 2px;
            min-width: auto;
            margin-right: 4px;
        `;

        const groupKey = `${group.id}-status-mode-${status}`; // 状态模式下的唯一Key

        // 检查是否已有明确的折叠/展开记录
        let isCollapsed = false;
        if (this.collapsedStatusGroups.has(groupKey)) {
            isCollapsed = true;
        } else if (this.expandedStatusGroups.has(groupKey)) {
            isCollapsed = false;
        } else {
            // 没有记录，使用配置的默认值
            isCollapsed = isCollapsedDefault;
        }

        // 设置初始效果
        groupTasksContainer.style.display = !tabbed && isCollapsed ? 'none' : 'block';
        if (tabbed) this.addStatusSubGroupDropEvents(groupTasksContainer, status);
        collapseBtn.innerHTML = `<svg class="b3-button__icon"><use xlink:href="#icon${isCollapsed ? 'Right' : 'Down'}"></use></svg>`;
        collapseBtn.classList.add('ariaLabel'); collapseBtn.setAttribute('aria-label', isCollapsed ? i18n("expandGroup") : i18n("collapseGroup"));

        collapseBtn.addEventListener('click', () => {
            isCollapsed = !isCollapsed;
            groupTasksContainer.style.display = isCollapsed ? 'none' : 'block';
            collapseBtn.innerHTML = `<svg class="b3-button__icon"><use xlink:href="#icon${isCollapsed ? 'Right' : 'Down'}"></use></svg>`;
            collapseBtn.classList.add('ariaLabel'); collapseBtn.setAttribute('aria-label', isCollapsed ? i18n("expandGroup") : i18n("collapseGroup"));

            // 更新持久化状态
            if (isCollapsed) {
                this.collapsedStatusGroups.add(groupKey);
                this.expandedStatusGroups.delete(groupKey);
            } else {
                this.collapsedStatusGroups.delete(groupKey);
                this.expandedStatusGroups.add(groupKey);
            }
        });

        if (!tabbed) {
            groupTitle.insertBefore(collapseBtn, groupIcon);
            groupContainer.appendChild(groupHeaderWrapper);
        }

        // 渲染任务（使用扩展后的任务列表）
        const pageKey = `status-mode-${groupKey}`;
        this.renderPaginatedTaskList(groupTasksContainer, expandedTasks, pageKey, status);

        groupContainer.appendChild(groupTasksContainer);

        return groupContainer;
    }

    private showColumn(status: string) {
        const column = this.container.querySelector(`.kanban-column-${status}`) as HTMLElement;
        if (column) {
            column.style.display = 'flex';
        }
    }

    private normalizeCustomProgress(value: any): number | undefined {
        if (value === undefined || value === null || value === '') return undefined;
        const num = typeof value === 'string' ? Number(value.trim()) : Number(value);
        if (!Number.isFinite(num)) return undefined;
        return Math.max(0, Math.min(100, Math.round(num)));
    }

    public syncCustomProgressOnCompletion(task: any, completed: boolean): void {
        if (!completed || !task) return;
        const customPercent = this.normalizeCustomProgress(task.customProgress);
        if (customPercent !== undefined && customPercent !== 100) {
            task.customProgress = 100;
        }
    }



    private getTaskListContainerForTaskElement(taskEl: HTMLElement): HTMLElement | null {
        const nestedTaskList = taskEl.closest(
            '.custom-status-group-tasks, .custom-group-tasks, .status-stable-group-tasks, .list-section-tasks'
        ) as HTMLElement | null;
        if (nestedTaskList) {
            return nestedTaskList;
        }

        const columnContent = taskEl.closest('.kanban-column-content') as HTMLElement | null;
        if (!columnContent) {
            return null;
        }

        const hasNestedStructure = !!columnContent.querySelector(
            '.status-column-stable-groups, .custom-group-status-container, .status-column-groups, .custom-status-group-tasks, .custom-group-tasks, .status-stable-group-tasks, .list-section-tasks'
        );
        return hasNestedStructure ? null : columnContent;
    }

    private getTaskListGroupId(container: HTMLElement): string | null {
        const customStatusGroup = container.closest('.custom-status-group') as HTMLElement | null;
        if (customStatusGroup?.dataset.groupId) {
            return customStatusGroup.dataset.groupId;
        }

        const customGroupInStatus = container.closest('.custom-group-in-status') as HTMLElement | null;
        if (customGroupInStatus?.dataset.groupId) {
            return customGroupInStatus.dataset.groupId;
        }

        const customGroupColumn = container.closest('.kanban-column[data-group-id]') as HTMLElement | null;
        return customGroupColumn?.dataset.groupId || null;
    }

    private getTaskElement(taskId: string): HTMLElement | null {
        if (!taskId) return null;
        return this.container.querySelector(`[data-task-id="${taskId}"]`) as HTMLElement | null;
    }

    private isTaskRenderedInParentTree(taskId: string): boolean {
        const task = this.tasks.find(t => t.id === taskId);
        if (!task?.parentId) return false;

        const taskEl = this.getTaskElement(taskId);
        const parentEl = this.getTaskElement(task.parentId);
        if (!taskEl || !parentEl) return false;

        const taskContainer = this.getTaskListContainerForTaskElement(taskEl);
        const parentContainer = this.getTaskListContainerForTaskElement(parentEl);
        if (taskContainer && parentContainer && taskContainer === parentContainer) {
            return true;
        }

        const renderedLevel = Number(taskEl.dataset.level || '0');
        return Number.isFinite(renderedLevel) && renderedLevel > 0;
    }

    private refreshTaskTreeAround(taskId: string): boolean {
        const task = this.tasks.find(t => t.id === taskId);
        const candidateIds = [taskId];
        if (task?.parentId) {
            candidateIds.push(task.parentId);
        }

        for (const candidateId of candidateIds) {
            const el = this.getTaskElement(candidateId);
            if (!el) continue;

            const taskListContainer = this.getTaskListContainerForTaskElement(el);
            const anchorTask = this.tasks.find(t => t.id === candidateId) || task;
            if (taskListContainer && anchorTask) {
                this.rerenderTaskListContainer(taskListContainer, anchorTask);
                return true;
            }
        }

        return false;
    }

    private getTaskListStatus(container: HTMLElement): string | undefined {
        const customStatusGroup = container.closest('.custom-status-group') as HTMLElement | null;
        if (customStatusGroup?.dataset.status) {
            return customStatusGroup.dataset.status;
        }

        const stableGroup = container.closest('.status-stable-group') as HTMLElement | null;
        if (stableGroup?.dataset.status) {
            return stableGroup.dataset.status;
        }

        const customGroupInStatus = container.closest('.custom-group-in-status') as HTMLElement | null;
        if (customGroupInStatus?.dataset.status) {
            return customGroupInStatus.dataset.status;
        }

        const column = container.closest('.kanban-column') as HTMLElement | null;
        if (column) {
            const classList = Array.from(column.classList);
            const statusClass = classList.find(c => c.startsWith('kanban-column-') && !c.includes('-custom-group-'));
            if (statusClass) {
                return statusClass.replace('kanban-column-', '');
            }
        }

        const listSection = container.closest('.list-section') as HTMLElement | null;
        if (listSection) {
            if (listSection.classList.contains('list-section-unfinished')) return 'unfinished';
            if (listSection.classList.contains('list-section-finished')) return 'completed';
            if (listSection.classList.contains('list-section-abandoned')) return 'abandoned';
        }

        return undefined;
    }

    private rerenderTaskListContainer(container: HTMLElement, toggledTask: any): void {
        const taskIds = new Set<string>();
        Array.from(container.querySelectorAll('[data-task-id]')).forEach((el) => {
            const taskId = (el as HTMLElement).dataset.taskId;
            if (taskId) taskIds.add(taskId);
        });
        if (toggledTask?.id) {
            taskIds.add(toggledTask.id);
        }

        const currentTasks = this.tasks.filter(t => taskIds.has(t.id));
        const groupId = this.getTaskListGroupId(container);
        const expandedTasks = this.augmentTasksWithDescendants(currentTasks, groupId);

        // 先在脱离文档的容器中生成卡片，避免创建卡片时读取布局导致空列表提前生效。
        const fragmentHost = document.createElement('div');
        const columnStatus = this.getTaskListStatus(container);
        this.renderTasksInColumn(fragmentHost, expandedTasks, columnStatus);

        // 局部刷新不经过 renderKanban；独立保存各级滚动容器，避免覆盖整页刷新中的快照。
        // 分组内状态看板的任务列表本身也可滚动，不能只保存最外层的列。
        const scrollPositions: Array<{ element: HTMLElement; top: number; left: number }> = [];
        for (let element: HTMLElement | null = container; element; element = element.parentElement) {
            scrollPositions.push({ element, top: element.scrollTop, left: element.scrollLeft });
            if (element === this.container) break;
        }

        const oldHeight = container.offsetHeight;
        const oldMinHeight = container.style.minHeight;
        if (oldHeight > 0) {
            container.style.minHeight = `${oldHeight}px`;
        }

        const anchor = Array.from(container.children).find(child => {
            const el = child as HTMLElement;
            return !el.dataset.taskId;
        }) || null;

        try {
            Array.from(container.children).forEach(child => {
                const el = child as HTMLElement;
                if (el.dataset.taskId) {
                    el.remove();
                }
            });

            Array.from(fragmentHost.childNodes).forEach(node => {
                container.insertBefore(node, anchor);
            });
        } finally {
            // 在同一帧内解除占位再恢复位置，避免下一帧收缩高度后再次触发滚动调整。
            container.style.minHeight = oldMinHeight;
            for (const { element, top, left } of scrollPositions) {
                element.scrollTop = top;
                element.scrollLeft = left;
            }
        }
    }



    private createTaskElement(task: any, level: number = 0, hierarchy?: TaskHierarchyIndex): HTMLElement {
        // 仅嵌套展示时与直接父任务比较，独立展示的子任务仍保留分类和里程碑。
        const parentTask = level > 0 && task.parentId
            ? (hierarchy ? hierarchy.byId.get(task.parentId) : this.tasks.find(parent => parent.id === task.parentId))
            : null;
        const normalizeCategories = (categoryId: unknown): string => Array.from(new Set(
            String(categoryId || '').split(',').map(id => id.trim()).filter(Boolean)
        )).sort().join(',');
        const hasSameParentCategories = !!parentTask
            && normalizeCategories(task.categoryId) === normalizeCategories(parentTask.categoryId);
        const normalizeMilestoneId = (milestoneId: unknown): string => String(milestoneId || '').trim();
        const taskMilestoneId = normalizeMilestoneId(task.milestoneId);
        const hasSameParentMilestone = !!parentTask
            && !!taskMilestoneId
            && taskMilestoneId === normalizeMilestoneId(parentTask.milestoneId);

        const context = {
            plugin: this.plugin,
            today: getLogicalDateString(),
            collapsedTasks: this.collapsedTasks,
            isTaskCollapsed: (t: any, hasChildren: boolean) => this.isTaskCollapsed(t, hasChildren),
            selectedTaskIds: this.selectedTaskIds,
            isMultiSelectMode: this.isMultiSelectMode,
            showCompletedSubtasks: true,
            clipTitleToOneLine: this.clipTitleToOneLine,
            showProjectKanbanStatus: false,
            showProjectBadge: false,
            showProjectTagIcon: false,
            showCategoryBadge: this.showTaskCategories && !hasSameParentCategories,
            showMilestoneBadge: !hasSameParentMilestone,
            customContainerClass: 'kanban-task',
            allTasks: this.tasks,
            taskHierarchy: hierarchy,
            visibleTaskHierarchy: hierarchy,
            categoryManager: this.categoryManager,
            milestoneMap: this.milestoneMap,
            lute: this.lute,
            projectCache: undefined,
            habitCache: undefined,
            isMobileClient: getFrontend().endsWith('mobile') || this.plugin.isInMobileApp,
            isReminderPinned: (t: any) => !!t.pinned,
            getTaskStatus: (t: any) => this.getTaskStatus(t),
            formatReminderTime: (dateStr: string, timeStr: string, today: string, endDateStr?: string, endTimeStr?: string, taskParam?: any) => {
                return this.formatTaskDate(taskParam || task);
            },
        };

        const callbacks = {
            onCheckboxClick: (task: any, checked: boolean, e: Event) => {
                this.toggleTaskCompletion(task, checked);
            },
            onCollapseClick: (task: any, collapsed: boolean, e: MouseEvent) => {
                this.completedSubtaskCollapse.setExpanded(task, !collapsed);
                this.taskCollapseOverrides.set(task.id, collapsed);
                // collapsed=true 表示要折叠，collapsed=false 表示要展开
                if (collapsed) {
                    this.collapsedTasks.add(task.id);
                } else {
                    this.collapsedTasks.delete(task.id);
                }

                // 只重绘当前任务列表容器，避免清空 kanban-column-content 时破坏状态/分组结构。
                const taskEl = (e.target as HTMLElement).closest('[data-task-id]') as HTMLElement;
                const taskListContainer = taskEl ? this.getTaskListContainerForTaskElement(taskEl) : null;
                if (taskListContainer) {
                    this.rerenderTaskListContainer(taskListContainer, task);
                } else {
                    // fallback: 刷新整个看板
                    this._preserveCollapsedTasks = new Set(this.collapsedTasks);
                    this.renderKanban();
                }
            },
            onMoreClick: async (task: any, element: HTMLElement, e: MouseEvent) => {
                e.preventDefault();
                e.stopPropagation();
                if (this.isMultiSelectMode) {
                    if (!this.selectedTaskIds.has(task.id)) {
                        this.toggleTaskSelection(task.id, true);
                    }
                    this.lastClickedTaskId = task.id;
                    await this.showBatchContextMenu(e);
                    return;
                }
                if (task.isSubscribed && !isWritableSubscriptionType(task.subscriptionType)) {
                    this.showSubscribedTaskContextMenu(e, task);
                    return;
                }
                await this.showTaskContextMenu(e, task);
            },
            onCardDoubleClick: async (task: any, e: MouseEvent) => {
                e.preventDefault();
                e.stopPropagation();
                await this.editTask(task);
            },
            onNoteClick: (task: any, e: MouseEvent) => {
                this.handleTaskNoteClick(task, e);
            },
            onCardClick: (task: any, e: MouseEvent) => {
                if (this.handleMultiSelectTaskClick(task, e)) {
                    return;
                }

                if (this.handleQuickMultiSelectClick(task, e)) {
                    return;
                }
            },
            onTitleClick: (task: any, e: MouseEvent) => {
                if (this.handleMultiSelectTaskClick(task, e)) {
                    return;
                }

                if (this.handleQuickMultiSelectClick(task, e)) {
                    return;
                }

                // 点击有绑定块的任务标题时打开对应块
                const blockId = task.blockId || task.docId;
                if (blockId) {
                    e.preventDefault();
                    e.stopPropagation();
                    this.openBlockTab(blockId);
                }
            },
            onMilestoneClick: (task: any) => {
                const milestoneInfo = task.milestoneId ? this.milestoneMap.get(task.milestoneId) : null;
                if (milestoneInfo?.blockId) {
                    openBlock(milestoneInfo.blockId);
                }
            },
            onTimeClick: (task: any, e: MouseEvent) => {
                const isEditable = !task.isSubscribed || (isWritableSubscriptionType(task.subscriptionType) && task.caldavEditable);
                if (isEditable) {
                    const getOriginalInstanceDate = () =>
                        (task.id && task.id.includes('_')) ? task.id.split('_').pop()! : task.date;
                    const originalInstanceDate = getOriginalInstanceDate();
                    openQuickDateEditDialog({
                        plugin: this.plugin,
                        targetTask: task,
                        onlyThisInstance: !!task.isRepeatInstance,
                        eventSource: this.kanbanInstanceId,
                        onSaved: async (savedTask?: any) => {
                            if (savedTask) {
                                if (task.isRepeatInstance && task.originalId) {
                                    if (this.reminderData && this.reminderData[task.originalId]) {
                                        const originalReminder = this.reminderData[task.originalId];
                                        patchRepeatInstanceState(originalReminder, originalInstanceDate, {
                                            date: savedTask.date,
                                            time: savedTask.time,
                                            endDate: savedTask.endDate,
                                            endTime: savedTask.endTime
                                        });
                                    }
                                } else if (this.reminderData) {
                                    const targetId = task.isRepeatInstance ? task.originalId : task.id;
                                    if (this.reminderData[targetId]) {
                                        this.reminderData[targetId] = {
                                            ...this.reminderData[targetId],
                                            date: savedTask.date,
                                            time: savedTask.time,
                                            endDate: savedTask.endDate,
                                            endTime: savedTask.endTime
                                        };
                                    }
                                }
                            }
                            this.dispatchReminderUpdate(true);
                            await this.loadTasks();
                        }
                    });
                }
            },
            setupDragAndDrop: (taskEl: HTMLElement, task: any) => {
                if (getFrontend().endsWith('mobile') || this.plugin.isInMobileApp) {
                    taskEl.draggable = false;
                    this.ensureMobileTaskDrag();
                } else {
                    taskEl.draggable = true;
                    this.addTaskDragEvents(taskEl, task);

                    taskEl.addEventListener('dragover', (e) => {
                        const isExternalDrag = this.isTaskDrag(e.dataTransfer);
                        if (this.isDragging && this.draggedElement && this.draggedElement !== taskEl) {
                            const targetTask = this.getTaskFromElement(taskEl);
                            if (!targetTask) return;

                            const rect = taskEl.getBoundingClientRect();
                            const mouseY = e.clientY;
                            const taskTop = rect.top;
                            const taskBottom = rect.bottom;
                            const taskHeight = rect.height;

                            const sortZoneHeight = taskHeight * 0.2;
                            const isInTopSortZone = mouseY <= taskTop + sortZoneHeight;
                            const isInBottomSortZone = mouseY >= taskBottom - sortZoneHeight;
                            const isInParentChildZone = !isInTopSortZone && !isInBottomSortZone;

                            const canSort = this.canDropForSort(this.draggedTask, targetTask);
                            const canBecomeSibling = this.canBecomeSiblingOf(this.draggedTask, targetTask);
                            const canSetParentChild = this.canSetAsParentChild(this.draggedTask, targetTask);

                            let isStructuralChange = false;
                            const draggedStatus = this.getTaskStatus(this.draggedTask);
                            const draggedGroup = this.draggedTask.customGroupId;
                            const draggedPriority = this.draggedTask.priority || 'none';
                            const draggedParentId = this.draggedTask.parentId;

                            let targetStatus: string | undefined;
                            if (this.kanbanMode === 'custom') {
                                const targetSubGroup = taskEl.closest('.custom-status-group') as HTMLElement;
                                targetStatus = targetSubGroup?.dataset.status;
                            } else {
                                targetStatus = this.getTaskStatus(targetTask);
                            }
                            const targetGroup = targetTask.customGroupId;
                            const targetPriority = targetTask.priority || 'none';
                            const targetParentId = targetTask.parentId;

                            if ((targetStatus && targetStatus !== draggedStatus) ||
                                (targetGroup !== draggedGroup) ||
                                (targetPriority !== draggedPriority) ||
                                (targetParentId !== draggedParentId)) {
                                if (!this.draggedTask.isSubscribed || isWritableSubscriptionType(this.draggedTask.subscriptionType)) {
                                    isStructuralChange = true;
                                }
                            }

                            if ((isInTopSortZone || isInBottomSortZone)) {
                                if (canSort || canBecomeSibling || isStructuralChange) {
                                    e.preventDefault();
                                    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
                                    const position = isInTopSortZone ? 'top' : 'bottom';
                                    this.updateIndicator('sort', taskEl, position, e);
                                } else {
                                    this.updateIndicator('none', null, null);
                                }
                            } else if (isInParentChildZone) {
                                if (canSetParentChild || (isStructuralChange && !this.involvesDidaTask(this.draggedTask, targetTask))) {
                                    e.preventDefault();
                                    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
                                    this.updateIndicator('parentChild', taskEl, 'middle');
                                } else {
                                    this.updateIndicator('none', null, null);
                                }
                            } else {
                                this.updateIndicator('none', null, null);
                            }
                        } else if (isExternalDrag) {
                            e.preventDefault();
                            if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
                            this.updateIndicator('none', null, null);
                        }
                    });

                    taskEl.addEventListener('dragleave', (_e) => {
                        if (!taskEl.contains((_e as any).relatedTarget as Node)) {
                            this.updateIndicator('none', null, null);
                        }
                    });

                    taskEl.addEventListener('drop', (e) => {
                        const multiData = e.dataTransfer?.getData('application/vnd.siyuan.kanban-tasks');
                        if (this.isDragging || multiData || e.dataTransfer?.types.includes('application/x-reminder')) {
                            this.clearDropZoneHighlights();
                        }
                        if (multiData) {
                            e.preventDefault();
                            e.stopPropagation();

                            try {
                                const taskIds = JSON.parse(multiData);
                                if (Array.isArray(taskIds) && taskIds.length > 0) {
                                    const targetTask = this.getTaskFromElement(taskEl);
                                    if (!targetTask || taskIds.includes(targetTask.id)) {
                                        this.updateIndicator('none', null, null);
                                        return;
                                    }

                                    const rect = taskEl.getBoundingClientRect();
                                    const mouseY = e.clientY;
                                    const taskTop = rect.top;
                                    const taskBottom = rect.bottom;
                                    const taskHeight = rect.height;
                                    const sortZoneHeight = taskHeight * 0.2;

                                    const isInTopSortZone = mouseY <= taskTop + sortZoneHeight;
                                    const isInBottomSortZone = mouseY >= taskBottom - sortZoneHeight;

                                    if (isInTopSortZone || isInBottomSortZone) {
                                        const insertBefore = isInTopSortZone;
                                        this.handleBatchSortDrop(taskIds, targetTask, insertBefore, e);
                                    }
                                }
                            } catch (err) { console.error(err); }

                            this.updateIndicator('none', null, null);
                            return;
                        }

                        if (this.isDragging && this.draggedElement && this.draggedElement !== taskEl) {
                            e.preventDefault();
                            e.stopPropagation();

                            const targetTask = this.getTaskFromElement(taskEl);
                            if (!targetTask) {
                                this.updateIndicator('none', null, null);
                                return;
                            }

                            const rect = taskEl.getBoundingClientRect();
                            const mouseY = e.clientY;
                            const taskTop = rect.top;
                            const taskBottom = rect.bottom;
                            const taskHeight = rect.height;

                            const sortZoneHeight = taskHeight * 0.2;
                            const isInTopSortZone = mouseY <= taskTop + sortZoneHeight;
                            const isInBottomSortZone = mouseY >= taskBottom - sortZoneHeight;
                            const isInParentChildZone = !isInTopSortZone && !isInBottomSortZone;

                            const canSort = this.canDropForSort(this.draggedTask, targetTask);
                            const canBecomeSibling = this.canBecomeSiblingOf(this.draggedTask, targetTask);
                            const canSetParentChild = this.canSetAsParentChild(this.draggedTask, targetTask);

                            let isStructuralChange = false;
                            const draggedStatus = this.getTaskStatus(this.draggedTask);
                            const draggedGroup = this.draggedTask.customGroupId;
                            const draggedPriority = this.draggedTask.priority || 'none';
                            const draggedParentId = this.draggedTask.parentId;

                            let targetStatus: string | undefined;
                            if (this.kanbanMode === 'custom') {
                                const targetSubGroup = taskEl.closest('.custom-status-group') as HTMLElement;
                                targetStatus = targetSubGroup?.dataset.status;
                            } else {
                                targetStatus = this.getTaskStatus(targetTask);
                            }
                            const targetGroup = targetTask.customGroupId;
                            const targetPriority = targetTask.priority || 'none';
                            const targetParentId = targetTask.parentId;

                            if ((targetStatus && targetStatus !== draggedStatus) ||
                                (targetGroup !== draggedGroup) ||
                                (targetPriority !== draggedPriority) ||
                                (targetParentId !== draggedParentId)) {
                                if (!this.draggedTask.isSubscribed || isWritableSubscriptionType(this.draggedTask.subscriptionType)) {
                                    isStructuralChange = true;
                                }
                            }

                            if ((isInTopSortZone || isInBottomSortZone)) {
                                if (canBecomeSibling) {
                                    this.handleBecomeSiblingDrop(this.draggedTask, targetTask, e);
                                } else if (canSort || isStructuralChange) {
                                    this.handleSortDrop(targetTask, e);
                                }
                            } else if (isInParentChildZone) {
                                if (canSetParentChild) {
                                    this.handleParentChildDrop(targetTask);
                                } else if (!this.involvesDidaTask(this.draggedTask, targetTask) && (canSort || isStructuralChange)) {
                                    this.handleSortDrop(targetTask, e);
                                }
                            }
                        }
                        this.updateIndicator('none', null, null);
                    });
                }
            }
        };

        const taskEl = TaskRenderer.render(task, context, callbacks, level, this.tasks);

        taskEl.dataset.taskId = task.id;
        taskEl.dataset.level = level.toString();
        taskEl.dataset.priority = task.priority || 'none';

        return taskEl;
    }

    public formatTaskDate(task: any): string {
        const today = getLogicalDateString();
        const tomorrowStr = getRelativeDateString(1);

        // 获取当前年份
        const currentYear = new Date().getFullYear();

        // 辅助函数：格式化日期显示
        const formatDateWithYear = (date: Date): string => {
            const year = date.getFullYear();
            return year !== currentYear
                ? date.toLocaleDateString(getLocaleTag(), { year: 'numeric', month: 'short', day: 'numeric' })
                : date.toLocaleDateString(getLocaleTag(), { month: 'short', day: 'numeric' });
        };

        const formatDateLabel = (dateStr: string, logicalDate: string): string => {
            if (logicalDate === today) return i18n('today');
            if (logicalDate === tomorrowStr) return i18n('tomorrow');
            return formatDateWithYear(new Date(dateStr + 'T00:00:00'));
        };

        const getUnexpiredReminderTimesStr = (): string => {
            const entries: Array<{ time: string; note?: string; everyDay?: boolean; overrides?: any }> = [];
            if (Array.isArray(task.reminderTimes)) {
                task.reminderTimes.forEach((rtItem: any) => {
                    if (!rtItem) return;
                    const rt = typeof rtItem === 'string' ? rtItem : rtItem.time;
                    const note = typeof rtItem === 'string' ? '' : String(rtItem.note || '').trim();
                    if (rt) {
                        entries.push({
                            time: rt,
                            note,
                            everyDay: !!rtItem.everyDay,
                            overrides: typeof rtItem === 'string' ? undefined : rtItem.overrides
                        });
                    }
                });
            }
            if (entries.length === 0 && typeof task.customReminderTime === 'string' && task.customReminderTime.trim()) {
                entries.push({ time: task.customReminderTime.trim() });
            }

            if (entries.length > 0) {
                try {
                    const times = entries.map(item => {
                        let s = String(item.time).trim();
                        let datePart: string | null = null;
                        let timePart: string | null = null;

                        if (s.includes('T')) {
                            const parts = s.split('T');
                            datePart = parts[0];
                            timePart = parts[1] || null;
                        } else {
                            timePart = s;
                        }

                        let targetDate = datePart || task.date || today;
                        if (item.everyDay) {
                            const logicalStart = this.getTaskLogicalDate(task.date, task.time);
                            const logicalEnd = this.getTaskLogicalDate(task.endDate || task.date, task.endTime || task.time);
                            if (logicalStart && logicalEnd) {
                                if (compareDateStrings(today, logicalStart) < 0) {
                                    if (task.isAvailableToday) {
                                        targetDate = today;
                                    } else {
                                        targetDate = task.date;
                                    }
                                } else if (compareDateStrings(today, logicalEnd) > 0) {
                                    targetDate = task.endDate || task.date;
                                } else {
                                    targetDate = today;
                                }
                            }

                            // Apply everyday override if it exists for this targetDate
                            const override = item.overrides?.[targetDate];
                            if (override) {
                                if (override.deleted) {
                                    return '';
                                }
                                if (override.time) {
                                    const overrideTime = override.time.includes('T') ? override.time.split('T')[1] : override.time;
                                    timePart = overrideTime || timePart;
                                }
                            }
                        }

                        const logicalTarget = this.getTaskLogicalDate(targetDate, timePart || undefined);
                        if (compareDateStrings(logicalTarget, today) < 0) return ''; // 过去的不显示

                        if (compareDateStrings(logicalTarget, today) === 0) {
                            const displayTime = timePart ? timePart.substring(0, 5) : '';
                            return item.note && displayTime ? `${displayTime}（${item.note}）` : displayTime;
                        } else {
                            const d = new Date(targetDate + 'T00:00:00');
                            const ds = d.toLocaleDateString(getLocaleTag(), { month: 'short', day: 'numeric' });
                            const displayTime = `${ds}${timePart ? ' ' + timePart.substring(0, 5) : ''}`;
                            return item.note ? `${displayTime}（${item.note}）` : displayTime;
                        }
                    }).filter(Boolean).join(', ');
                    if (times) {
                        return `⏰${times}`;
                    }
                } catch (e) {
                    console.warn('Kanban format custom times failed', e);
                }
            }
            return '';
        };

        // 使用逻辑日期判断（考虑一天起始时间）
        const displayDate = task.date || task.endDate;
        if (!displayDate) {
            const timesStr = getUnexpiredReminderTimesStr();
            return timesStr ? timesStr : i18n("notSetDate");
        }

        let baseResult = '';
        const logicalStart = this.getTaskLogicalDate(task.date || task.endDate, task.date ? task.time : (task.endTime || task.time));
        const logicalEnd = this.getTaskLogicalDate(task.endDate || task.date, task.endTime || task.time);

        // 如果只有截止日期，按截止日期显示，不额外拼“截止”文案，徽章由 getTaskCountdownInfo 负责。
        if (!task.date && task.endDate) {
            let endDateStr = formatDateLabel(task.endDate, logicalEnd);
            const endTime = task.endTime || task.time;
            if (endTime) endDateStr += ` ${endTime}`;
            baseResult = endDateStr;
        } else {
            // 如果有开始时间，按逻辑日期显示
            let dateStr = formatDateLabel(task.date, logicalStart);

            // 如果是农历循环事件的实例，添加该实例对应的农历日期显示
            if (task.isRepeatInstance && task.repeat?.enabled && (task.repeat.type === 'lunar-monthly' || task.repeat.type === 'lunar-yearly')) {
                try {
                    const lunarStr = getSolarDateLunarString(task.date);
                    if (lunarStr) {
                        dateStr = `${dateStr} (${lunarStr})`;
                    }
                } catch (error) {
                    console.error('Failed to format lunar date:', error);
                }
            }

            let endDateStr = '';
            if (task.endDate && task.endDate !== task.date) {
                endDateStr = formatDateLabel(task.endDate, logicalEnd);
            }

            if (task.time) {
                dateStr += ` ${task.time}`;
            }

            if (endDateStr) {
                // 如果有截止时间，加到截止日期后面
                if (task.endTime) {
                    endDateStr += ` ${task.endTime}`;
                }
                baseResult = `${dateStr} → ${endDateStr}`;
            } else if (task.endTime && task.endTime !== task.time) {
                // 如果是同一天，但是有结束时间（比如 14:00 - 16:00）
                baseResult = `${dateStr} - ${task.endTime}`;
            } else {
                baseResult = dateStr || i18n("notSetDate");
            }
        }

        const timesStr = getUnexpiredReminderTimesStr();
        if (timesStr) {
            baseResult += ` ${timesStr}`;
        }
        return baseResult;
    }




    private addTaskDragEvents(element: HTMLElement, task: any) {
        element.addEventListener('dragover', (e) => {
            const types = e.dataTransfer?.types || [];
            const isExternalDrag = this.isTaskDrag(e.dataTransfer) ||
                types.some(t => t.startsWith(Constants.SIYUAN_DROP_GUTTER)) || types.includes('application/vnd.siyuan-gutter') ||
                types.includes(Constants.SIYUAN_DROP_FILE) || types.includes('application/vnd.siyuan-file') ||
                types.includes(Constants.SIYUAN_DROP_TAB) || types.includes('application/vnd.siyuan-tab');

            if (isExternalDrag && !this.isDragging) {
                e.preventDefault();
                e.dataTransfer!.dropEffect = 'move'; // Explicitly set dropEffect

                // Draw external drop sort indicator
                const rect = element.getBoundingClientRect();
                const midPoint = rect.top + rect.height / 2;
                if (e.clientY < midPoint) {
                    this.updateIndicator('sort', element, 'top', e);
                } else {
                    this.updateIndicator('sort', element, 'bottom', e);
                }
                return;
            }
            if (!this.isDragging || !this.draggedTask || this.draggedTask.id === task.id) return;
            // ... internal task drag logic ...
            // 仅允许子任务拖拽到父任务上边缘
            if (task.id === this.draggedTask.parentId && !this.involvesDidaTask(this.draggedTask, task)) {
                const rect = element.getBoundingClientRect();
                const offsetY = e.clientY - rect.top;
                if (offsetY < 16) { // 上边缘区域
                    e.preventDefault();
                    this.updateIndicator('parentChild', element, 'top', e);
                } else {
                    this.updateIndicator('none', null, null);
                }
            }
        });

        element.addEventListener('dragleave', () => {
            this.updateIndicator('none', null, null);
        });

        element.addEventListener('drop', async (e) => {
            // Handle external drop on task (for sorting)
            const types = e.dataTransfer?.types || [];
            const isExternalDrag = this.isTaskDrag(e.dataTransfer) ||
                types.some(t => t.startsWith(Constants.SIYUAN_DROP_GUTTER)) || types.includes('application/vnd.siyuan-gutter') ||
                types.includes(Constants.SIYUAN_DROP_FILE) || types.includes('application/vnd.siyuan-file') ||
                types.includes(Constants.SIYUAN_DROP_TAB) || types.includes('application/vnd.siyuan-tab');

            if (isExternalDrag && !this.isDragging) {
                this.clearAllIndicators();
                e.preventDefault();
                e.stopPropagation();
                if (e.dataTransfer && this.getDroppedTaskIds(e.dataTransfer).length) {
                    // 同一卡片还绑定了内部批量排序监听器，外部任务在这里统一接收。
                    e.stopImmediatePropagation();
                }
                // Determine sort position based on drop
                // Logic delegates to handleDrop on the column/group/status which called this creation, or we handle it here if possible.
                // However, external drop handling is currently in the container/column 'drop' event.
                // But the 'drop' event bubbles. The column handler will catch it.
                // To support sorting, we need to pass the target task info to handleDrop.
                // We can attach the target info to the event object or use a shared state, 
                // but since handleDrop is called by the container 'drop' listener, we can modify handleDrop to check for the drop target.

                // Let's manually trigger handleDrop with target context
                const rect = element.getBoundingClientRect();
                const midPoint = rect.top + rect.height / 2;
                const insertBefore = e.clientY < midPoint;

                // Find parameters for handleDrop
                const status = this.getTaskStatus(task);
                const customGroupId = task.customGroupId;

                await this.handleDrop(e, status, customGroupId, { targetTask: task, insertBefore });
                return;
            }

            if (!this.isDragging || !this.draggedTask || this.draggedTask.id === task.id) return;
            if (task.id === this.draggedTask.parentId && !this.involvesDidaTask(this.draggedTask, task)) {
                const rect = element.getBoundingClientRect();
                const offsetY = e.clientY - rect.top;
                if (offsetY < 16) {
                    // 解除父子关系
                    await this.unsetParentChildRelation(this.draggedTask);
                    this.clearAllIndicators();
                }
            }
        });
        element.addEventListener('dragstart', (e) => {
            e.stopPropagation(); // 嵌套子任务的拖拽不能被父卡片覆盖。
            this.isDragging = true;
            this.draggedTask = task;
            this.draggedElement = element;
            element.style.opacity = '0.5';
            element.style.cursor = 'grabbing';

            if (e.dataTransfer) {
                e.dataTransfer.effectAllowed = 'move';

                // 支持批量拖拽
                if (this.isMultiSelectMode && this.selectedTaskIds.has(task.id)) {
                    const selectedIds = Array.from(this.selectedTaskIds);
                    e.dataTransfer.setData('application/vnd.siyuan.kanban-tasks', JSON.stringify(selectedIds));

                    // 设置拖拽样式
                    const dragIcon = document.createElement('div');
                    dragIcon.style.cssText = `
                        background: var(--b3-theme-primary);
                        color: white;
                        padding: 6px 10px;
                        border-radius: 4px;
                        font-size: 12px;
                        position: absolute;
                        top: -1000px;
                        font-weight: bold;
                        z-index: 10000;
                    `;
                    const count = selectedIds.length;
                    dragIcon.textContent = `${count} ${i18n('tasks') || '个任务'}`;
                    document.body.appendChild(dragIcon);
                    try {
                        e.dataTransfer.setDragImage(dragIcon, 0, 0);
                    } catch (err) {
                        // ignore setDragImage errors
                    }
                    setTimeout(() => dragIcon.remove(), 0);
                }

                e.dataTransfer.setData('text/html', element.outerHTML);
                // 支持拖动到日历：携带任务的最小必要信息，格式与 ReminderPanel 保持一致
                try {
                    const payload = {
                        id: task.id,
                        title: task.title || '',
                        date: task.date || null,
                        time: task.time || null,
                        endDate: task.endDate || null,
                        endTime: task.endTime || null,
                        durationMinutes: (() => {
                            try {
                                if (task.time && task.endTime) {
                                    const [sh, sm] = (task.time || '00:00').split(':').map(Number);
                                    const [eh, em] = (task.endTime || task.time || '00:00').split(':').map(Number);
                                    const s = sh * 60 + (sm || 0);
                                    const e = eh * 60 + (em || 0);
                                    return Math.max(1, e - s);
                                }
                            } catch (e) { }
                            return 60;
                        })()
                    };

                    e.dataTransfer.setData('application/x-reminder', JSON.stringify(payload));
                    // 兼容性：也设置纯文本为 id
                    e.dataTransfer.setData('text/plain', task.id);
                } catch (err) {
                    // ignore
                }

                // 标识「任务拖拽改项目」操作，供项目侧栏（ProjectPanel）接收
                try {
                    const moveIds = (this.isMultiSelectMode && this.selectedTaskIds.has(task.id))
                        ? Array.from(this.selectedTaskIds)
                        : [task.id];
                    e.dataTransfer.setData('application/vnd.siyuan.kanban-task-move', JSON.stringify(moveIds));
                } catch (err) {
                    // ignore
                }
            }
        });

        element.addEventListener('dragend', () => {
            this.isDragging = false;
            this.draggedTask = null;
            this.draggedElement = null;
            this.stopDragScroll();
            element.style.opacity = '';
            element.style.cursor = 'grab';
            element.style.transform = 'translateY(0)';
            element.style.boxShadow = 'none';

            // 清理所有拖拽状态
            this.container.querySelectorAll('.kanban-drop-zone-active').forEach(el => {
                el.classList.remove('kanban-drop-zone-active');
            });
            // 清除所有指示器和状态
            this.updateIndicator('none', null, null);
        });
    }

    private showSubscribedTaskContextMenu(event: { clientX: number; clientY: number }, task: any) {
        const menu = new Menu("subscribedTaskContextMenu");

        menu.addItem({
            icon: "iconInfo",
            label: i18n("subscribedTaskReadOnly") || "订阅任务（只读）",
            disabled: true
        });
        menu.addItem({
            icon: "iconEye",
            label: i18n("viewTasks") || "查看任务",
            click: () => this.editTask(task)
        });
        menu.addSeparator();

        // 导航选项
        const targetId = task.blockId || task.docId;
        if (targetId) {
            menu.addItem({
                icon: "iconNotebook",
                label: i18n("openNote") || "打开笔记",
                click: () => this.openBlockTab(targetId)
            });
            menu.addItem({
                icon: "iconCopy",
                label: i18n("copyBlockRef") || "复制块引用",
                click: () => this.copyBlockRef(task)
            });
        }

        menu.addSeparator();

        // 生产力工具
        const pomodoroDirectStart = this.plugin?.settings?.pomodoroDirectStart;
        menu.addItem({
            icon: "iconTNPomodoro",
            label: i18n("startPomodoro") || "开始番茄钟",
            ...(pomodoroDirectStart
                ? { click: () => this.startPomodoro(task) }
                : { submenu: this.createPomodoroStartSubmenu(task) })
        });
        menu.addItem({
            icon: "iconTNStopwatch",
            label: i18n("startCountUp") || "开始正向计时",
            click: () => this.startPomodoroCountUp(task)
        });
        menu.addItem({
            icon: "iconTNStatistic",
            label: i18n("viewPomodoros") || "查看番茄钟",
            click: () => this.showPomodoroSessions(task)
        });

        menu.open({
            x: event.clientX,
            y: event.clientY,
        });
    }

    /**
     * 多选模式下的右键菜单：显示批量操作
     */
    private async showBatchContextMenu(event: { clientX: number; clientY: number }): Promise<void> {
        const menu = new Menu("kanbanBatchContextMenu");
        // 设置已完成
        menu.addItem({
            icon: "iconCheck",
            label: i18n('setCompleted') || '设置已完成',
            click: () => this.batchSetCompleted()
        });

        // 设置日期
        menu.addItem({
            icon: "iconCalendar",
            label: i18n('setDate') || '设置日期',
            click: () => this.batchSetDate()
        });

        // 设置状态
        menu.addItem({
            icon: "iconTNStatus",
            label: i18n('setStatus') || '设置状态',
            click: () => this.batchSetStatus()
        });

        // 设置分组（仅在项目有自定义分组时显示）
        try {
            const hasActiveGroups = this.project?.customGroups?.some((g: any) => !g.archived);
            if (hasActiveGroups) {
                menu.addItem({
                    icon: "iconTNProject",
                    label: i18n('setGroup'),
                    click: () => this.batchSetGroup()
                });
            }
        } catch (e) { /* ignore */ }

        // 设置里程碑（工具栏中按钮由 updateBatchToolbar 控制，此处始终尝试展示）
        try {
            const projectData = await this.plugin.loadProjectData() || {};
            const project = projectData[this.projectId];
            const projectGroups = await this.projectManager.getProjectCustomGroups(this.projectId);
            // 判断是否存在可用里程碑
            const hasMilestones = (project?.milestones || []).some((m: any) => !m.archived)
                || projectGroups.some((g: any) => (g.milestones || []).some((m: any) => !m.archived));
            if (hasMilestones) {
                menu.addItem({
                    icon: "iconTNMilestoneOutline",
                    label: i18n('setMilestone') || '设置里程碑',
                    click: () => this.batchSetMilestone()
                });
            }
        } catch (e) { /* ignore */ }

        // 设置标签（仅在项目有标签时显示）
        try {
            if (this.project?.tags && this.project.tags.length > 0) {
                menu.addItem({
                    icon: "iconTags",
                    label: i18n('setTags') || '设置标签',
                    click: () => this.batchSetTags()
                });
            }
        } catch (e) { /* ignore */ }

        // 设置优先级
        menu.addItem({
            icon: "iconTNPriority",
            label: i18n('setPriority') || '设置优先级',
            click: () => this.batchSetPriority()
        });

        menu.addSeparator();

        // 删除
        menu.addItem({
            icon: "iconTrashcan",
            label: i18n('delete') || '删除',
            click: () => this.batchDelete()
        });

        menu.open({
            x: event.clientX,
            y: event.clientY
        });
    }

    private async createTaskCopy(task: any) {
        try {
            const undo = await duplicateTaskTree(this.plugin, task);
            undo.show(i18n('copyCreated'));
        } catch (error) {
            console.error('Failed to copy task:', error);
            showMessage(i18n('operationFailed'));
        }
    }

    public async showTaskContextMenu(event: { clientX: number; clientY: number }, task: any) {
        const menu = new Menu("kanbanTaskContextMenu");

        const childTasks = this.tasks.filter(t => t.parentId === task.id);

        const isEditable = !task.isSubscribed || (isWritableSubscriptionType(task.subscriptionType) && task.caldavEditable);
        const isDeletable = !task.isSubscribed || (isWritableSubscriptionType(task.subscriptionType) && task.caldavDeletable);

        // 编辑任务 - 针对周期任务显示不同选项
        if (isEditable) {
            if (task.isRepeatInstance) {
                // 周期事件实例 - 显示修改此实例和修改所有实例
                menu.addItem({
                    icon: "iconEdit",
                    label: i18n('modifyThisInstance'),
                    click: () => this.editInstanceReminder(task)
                });
                menu.addItem({
                    icon: "iconRefresh",
                    label: i18n('modifyAllInstances'),
                    click: () => this.editTask(task)
                });
            } else if (task.repeat?.enabled) {
                // 原始周期事件 - 只显示编辑选项
                menu.addItem({
                    icon: "iconEdit",
                    label: i18n('editTask'),
                    click: () => this.editTask(task)
                });
            } else {
                // 普通任务
                menu.addItem({
                    icon: "iconEdit",
                    label: i18n('editTask'),
                    click: () => this.editTask(task)
                });
                // 绑定块功能
                if (task.blockId || task.docId) {
                    menu.addItem({
                        icon: "iconCopy",
                        label: i18n('copyBlockRef'),
                        click: () => this.copyBlockRef(task)
                    });
                } else {
                    menu.addItem({
                        icon: "iconLink",
                        label: i18n('bindToBlock'),
                        submenu: [
                            {
                                icon: "iconLink",
                                label: i18n('bindToBlock'),
                                click: () => this.showBindToBlockDialog(task, 'bind')
                            },
                            {
                                icon: "iconH1",
                                label: i18n('newHeading'),
                                click: () => this.showBindToBlockDialog(task, 'heading')
                            },
                            {
                                icon: "iconFile",
                                label: i18n('newDocument'),
                                click: () => this.showBindToBlockDialog(task, 'document')
                            }
                        ]
                    });
                }
            }
        } else {
            menu.addItem({
                icon: "iconInfo",
                label: i18n("subscribedTaskReadOnly") || "订阅任务（只读）",
                disabled: true
            });
            menu.addItem({
                icon: "iconEye",
                label: i18n("viewTasks") || "查看任务",
                click: () => this.editTask(task)
            });
            menu.addSeparator();

            // 绑定块功能 (即使是只读订阅任务也允许块操作)
            if (task.blockId || task.docId) {
                menu.addItem({
                    icon: "iconCopy",
                    label: i18n('copyBlockRef'),
                    click: () => this.copyBlockRef(task)
                });
            } else {
                menu.addItem({
                    icon: "iconLink",
                    label: i18n('bindToBlock'),
                    submenu: [
                        {
                            icon: "iconLink",
                            label: i18n('bindToBlock'),
                            click: () => this.showBindToBlockDialog(task, 'bind')
                        },
                        {
                            icon: "iconH1",
                            label: i18n('newHeading'),
                            click: () => this.showBindToBlockDialog(task, 'heading')
                        },
                        {
                            icon: "iconFile",
                            label: i18n('newDocument'),
                            click: () => this.showBindToBlockDialog(task, 'document')
                        }
                    ]
                });
            }
        }

        if (!task.isSubscribed) {
            menu.addItem({
                icon: 'iconTNCopy',
                label: i18n('createCopy'),
                click: () => this.createTaskCopy(task)
            });
        }
        if (!task.isSubscribed || canCreateDidaSubtasks(task)) {
            menu.addItem({
                icon: "iconAdd",
                label: i18n('createSubtask'),
                click: async () => {
                    if (!task.isSubscribed) {
                        this.showCreateTaskDialog(task);
                        return;
                    }
                    try {
                        const dialog = new SubtasksDialog(task.id, this.plugin);
                        await dialog.show({ projectId: this.getTaskRealProjectId(task) });
                    } catch (error) {
                        console.error('Failed to open subscribed subtask editor:', error);
                        showMessage(i18n('createFailed'), 3000, 'error');
                    }
                }
            });
        }

        if (!task.isSubscribed) {
            menu.addItem({
                icon: "iconUp",
                label: i18n('createTaskBeforeCurrent') || '在当前任务前新增任务',
                click: () => this.createTaskAdjacentTo(task, true)
            });

            menu.addItem({
                icon: "iconDown",
                label: i18n('createTaskAfterCurrent') || '在当前任务后新增任务',
                click: () => this.createTaskAdjacentTo(task, false)
            });

            // 粘贴新建子任务
            menu.addItem({
                icon: "iconTNPaste",
                label: i18n('pasteCreateSubtask'),
                click: () => this.showPasteTaskDialog(task)
            });
        }

        // 父子任务管理 (订阅任务不允许修改父子关系)
        if (task.parentId && !task.isSubscribed) {
            menu.addItem({
                icon: "iconLinkOff",
                label: i18n('unsetParentRelation'),
                click: () => this.unsetParentChildRelation(task)
            });
        }
        // 复制子任务为多级 Markdown 列表
        if (childTasks.length > 0) {
            menu.addItem({
                icon: "iconCopy",
                label: i18n('copySubtasksAsList'),
                click: async () => {
                    const childLines = this.buildMarkdownListFromChildren(task.id);
                    if (childLines && childLines.length > 0) {
                        const text = childLines.join('\n');
                        // 复制到剪贴板
                        await platformUtils.writeText(text);
                        showMessage(i18n('copiedSubtasksList'));
                    } else {
                        showMessage(i18n('noSubtasksToCopy'));
                    }
                }
            });
        }

        menu.addSeparator();
        // Helper: quick date submenu items (快速调整日期)
        const createQuickDateMenuItems = (targetTask: any, onlyThisInstance: boolean = false) => {
            const items: any[] = [];
            const todayStr = getLogicalDateString();
            const tomorrowStr = getRelativeDateString(1);
            const dayAfterStr = getRelativeDateString(2);
            const nextWeekStr = getRelativeDateString(7);
            const isSpanningTask = !!(targetTask.date && targetTask.endDate && targetTask.endDate !== targetTask.date);

            const getOriginalInstanceDate = () =>
                (targetTask.id && targetTask.id.includes('_')) ? targetTask.id.split('_').pop()! : targetTask.date;

            const applyStartDate = async (newDate: string | null) => {
                try {
                    const reminderData = await this.getReminders();
                    if (targetTask.isRepeatInstance && onlyThisInstance) {
                        const originalInstanceDate = getOriginalInstanceDate();
                        const originalReminder = reminderData[targetTask.originalId];
                        if (!originalReminder) {
                            showMessage(i18n("reminderNotExist"));
                            return;
                        }

                        if (newDate === null) {
                            patchRepeatInstanceState(originalReminder, originalInstanceDate, { date: null, endDate: undefined });
                        } else {
                            const patch: any = { date: newDate };
                            if (originalReminder.endDate && originalReminder.date) {
                                const span = getDaysDifference(originalReminder.date, originalReminder.endDate);
                                patch.endDate = addDaysToDate(newDate, span);
                            }
                            patchRepeatInstanceState(originalReminder, originalInstanceDate, patch);
                        }

                        await this.loadTasks();
                        showMessage(i18n("instanceTimeUpdated") || "实例时间已更新");

                        saveReminders(this.plugin, reminderData).then(() => {
                            this.dispatchReminderUpdate(true);
                        }).catch(err => {
                            console.error("Failed to save instance date:", err);
                        });
                    } else {
                        const targetId = targetTask.isRepeatInstance ? targetTask.originalId : targetTask.id;
                        const reminder = reminderData[targetId];
                        if (!reminder) {
                            showMessage(i18n("reminderNotExist"));
                            return;
                        }

                        const oldDate: string | undefined = reminder.date;
                        const oldEndDate: string | undefined = reminder.endDate;

                        if (newDate === null) {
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

                        await this.loadTasks();
                        showMessage(i18n("operationSuccessful"));

                        saveReminders(this.plugin, reminderData).then(() => {
                            this.dispatchReminderUpdate(true);
                        }).catch(err => {
                            console.error("Failed to save date:", err);
                        });
                    }
                } catch (err) {
                    console.error("Failed to quickly adjust date:", err);
                    showMessage(i18n("operationFailed"));
                }
            };

            const applyEndDate = async (newDate: string) => {
                try {
                    const reminderData = await this.getReminders();
                    if (targetTask.isRepeatInstance && onlyThisInstance) {
                        const originalInstanceDate = getOriginalInstanceDate();
                        const originalReminder = reminderData[targetTask.originalId];
                        if (!originalReminder) {
                            showMessage(i18n("reminderNotExist"));
                            return;
                        }

                        const state = getRepeatInstanceState(originalReminder, originalInstanceDate);
                        const modifiedDate = getInstanceField(state, 'date', undefined);
                        const startDate = modifiedDate !== undefined && modifiedDate !== null ? modifiedDate : originalInstanceDate;
                        if (startDate && compareDateStrings(newDate, startDate) < 0) {
                            setRepeatInstanceOverride(originalReminder, originalInstanceDate, 'endDate', startDate);
                            showMessage(i18n('endDateAdjusted') || '结束日期已自动调整为开始日期');
                        } else {
                            setRepeatInstanceOverride(originalReminder, originalInstanceDate, 'endDate', newDate);
                        }

                        await this.loadTasks();
                        showMessage(i18n("instanceTimeUpdated") || "实例时间已更新");

                        saveReminders(this.plugin, reminderData).then(() => {
                            this.dispatchReminderUpdate(true);
                        }).catch(err => {
                            console.error("Failed to save instance end date:", err);
                        });
                    } else {
                        const targetId = targetTask.isRepeatInstance ? targetTask.originalId : targetTask.id;
                        const reminder = reminderData[targetId];
                        if (!reminder) {
                            showMessage(i18n("reminderNotExist"));
                            return;
                        }

                        const startDate = reminder.date || reminder.endDate;
                        if (startDate && compareDateStrings(newDate, startDate) < 0) {
                            reminder.endDate = startDate;
                            showMessage(i18n('endDateAdjusted') || '结束日期已自动调整为开始日期');
                        } else {
                            reminder.endDate = newDate;
                        }

                        await this.loadTasks();
                        showMessage(i18n("operationSuccessful"));

                        saveReminders(this.plugin, reminderData).then(() => {
                            this.dispatchReminderUpdate(true);
                        }).catch(err => {
                            console.error("Failed to save end date:", err);
                        });
                    }
                } catch (err) {
                    console.error("Failed to quickly adjust end date:", err);
                    showMessage(i18n("operationFailed"));
                }
            };

            return buildQuickDateMenuItems({
                plugin: this.plugin,
                targetTask,
                onlyThisInstance,
                eventSource: this.kanbanInstanceId,
                onApplyStartDate: applyStartDate,
                onApplyEndDate: applyEndDate,
                onSaved: async (savedTask?: any) => {
                    if (savedTask) {
                        if (targetTask.isRepeatInstance && onlyThisInstance && targetTask.originalId) {
                            const originalInstanceDate = getOriginalInstanceDate();
                            if (this.reminderData && this.reminderData[targetTask.originalId]) {
                                const originalReminder = this.reminderData[targetTask.originalId];
                                patchRepeatInstanceState(originalReminder, originalInstanceDate, {
                                    date: savedTask.date,
                                    time: savedTask.time,
                                    endDate: savedTask.endDate,
                                    endTime: savedTask.endTime
                                });
                            }
                        } else if (this.reminderData) {
                            const targetId = targetTask.isRepeatInstance ? targetTask.originalId : targetTask.id;
                            if (this.reminderData[targetId]) {
                                this.reminderData[targetId] = {
                                    ...this.reminderData[targetId],
                                    date: savedTask.date,
                                    time: savedTask.time,
                                    endDate: savedTask.endDate,
                                    endTime: savedTask.endTime
                                };
                            }
                        }
                    }
                    this.dispatchReminderUpdate(true);
                    await this.loadTasks();
                }
            });
        };

        const isPinned = !!task.pinned;
        // 置顶任务
        menu.addItem({
            icon: isPinned ? "iconUnpin" : "iconPin",
            label: isPinned ? (i18n("unpinTask") || "取消置顶任务") : (i18n("pinTask") || "置顶任务"),
            click: () => this.setReminderPinned(task, !isPinned)
        });

        if (isEditable) {
            // 快速调整日期
            menu.addItem({
                icon: "iconCalendar",
                label: i18n('quickReschedule') || '快速调整日期',
                submenu: createQuickDateMenuItems(task, !!task.isRepeatInstance)
            });

            // 添加提醒时间
            menu.addItem({
                icon: "iconTNNotification",
                label: i18n("addReminderTime") || "添加提醒时间",
                click: () => {
                    showAddTaskReminderTimeDialog(
                        this.plugin,
                        task.isRepeatInstance ? task.originalId : task.id,
                        task.date,
                        async () => {
                            await this.getReminders(true);
                            this.dispatchReminderUpdate(true);
                            await this.loadTasks();
                        }
                    );
                }
            });

            // 设置优先级子菜单
            const priorityMenuItems = [];
            const priorities = [
                { key: 'high', label: i18n('priorityHigh'), icon: 'iconTNPriorityHigh' },
                { key: 'medium', label: i18n('priorityMedium'), icon: 'iconTNPriorityMedium' },
                { key: 'low', label: i18n('priorityLow'), icon: 'iconTNPriorityLow' },
                { key: 'none', label: i18n('none'), icon: 'iconTNPriorityNone' }
            ];

            const currentPriority = task.priority || 'none';
            priorities.forEach(priority => {
                priorityMenuItems.push({
                    icon: priority.icon,
                    label: priority.label,
                    current: currentPriority === priority.key,
                    click: () => this.setPriority(task, priority.key)
                });
            });

            menu.addItem({
                icon: "iconTNPriority",
                label: i18n('setPriority'),
                submenu: priorityMenuItems
            });

            // 状态切换：显示“设置状态”子菜单，列出所有可用状态（优先使用项目自定义的看板状态）
            const currentStatus = this.getTaskStatus(task);

            const statuses = (this.kanbanStatuses && this.kanbanStatuses.length > 0)
                ? this.kanbanStatuses
                : this.projectManager.getDefaultKanbanStatuses();

            let statusCandidates = statuses;
            const taskGroupId = task.customGroupId;
            if (taskGroupId && taskGroupId !== 'ungrouped') {
                try {
                    const projectGroups = await this.projectManager.getProjectCustomGroups(this.projectId);
                    const taskGroup = projectGroups.find((group: any) => group.id === taskGroupId);
                    if (taskGroup) {
                        const visibleStatusIdSet = new Set(this.getVisibleStatusesForGroup(taskGroup).map(status => status.id));
                        const filteredStatuses = statuses.filter(status => visibleStatusIdSet.has(status.id));
                        if (filteredStatuses.length > 0) {
                            statusCandidates = filteredStatuses;
                        }
                    }
                } catch (error) {
                    console.warn("[Kanban] Failed to load group visible statuses; using all statuses:", error);
                }
            }

            const statusMenuItems: any[] = [];
            statusCandidates.forEach((s: any) => {
                statusMenuItems.push({
                    iconHTML: createStatusMenuIcon(s.color),
                    label: s.name || s.id,
                    current: currentStatus === s.id,
                    click: () => this.changeTaskStatus(task, s.id)
                });
            });

            menu.addItem({
                icon: "iconTNStatus",
                label: i18n('setStatus') || '设置状态',
                submenu: statusMenuItems
            });

            // 设置分组子菜单（仅在项目有自定义分组时显示）
            try {
                const { ProjectManager } = await import('../dataManager/projectManager');
                const projectManager = ProjectManager.getInstance(this.plugin);
                const projectGroups = await projectManager.getProjectCustomGroups(this.projectId);

                // 过滤掉已归档的分组
                const activeGroups = projectGroups.filter((g: any) => !g.archived);

                if (activeGroups.length > 0) {
                    const groupMenuItems = [];
                    const currentGroupId = task.customGroupId;

                    // 添加"移除分组"选项
                    groupMenuItems.push({
                        icon: "iconClose",
                        label: i18n('removeGroup'),
                        current: !currentGroupId,
                        // 传入 task 对象（setTaskCustomGroup 期望第一个参数为 task 对象）
                        click: () => this.setTaskCustomGroup(task, null)
                    });

                    // 添加所有未归档分组选项
                    activeGroups.forEach((group: any) => {
                        groupMenuItems.push({
                            icon: 'iconTNProject',
                            label: group.name,
                            current: currentGroupId === group.id,
                            // 传入 task 对象（setTaskCustomGroup 期望第一个参数为 task 对象）
                            click: () => this.setTaskCustomGroup(task, group.id)
                        });
                    });

                    menu.addItem({
                        icon: "iconTNProject",
                        label: i18n('setGroup'),
                        submenu: groupMenuItems
                    });
                }
            } catch (error) {
                console.error("Failed to load group information:", error);
            }
            // 设置标签子菜单始终保留编辑入口，也可用于创建首个标签。
            try {
                const projectTags = await this.projectManager.getProjectTags(this.getTaskRealProjectId(task) || this.projectId);
                menu.addItem({
                    icon: "iconTags",
                    label: i18n('setTags'),
                    submenu: this.buildTaskTagMenuItems(task, projectTags)
                });
            } catch (error) {
                console.error("Failed to load project tags:", error);
            }

            // 设置里程碑子菜单
            try {
                const projectManager = this.projectManager;
                const projectGroups = await projectManager.getProjectCustomGroups(this.projectId);
                const projectData = await this.plugin.loadProjectData() || {};
                const project = projectData[this.projectId];

                const currentMilestoneId = task.milestoneId;
                const taskGroupId = task.customGroupId;

                let availableMilestones = [];
                if (!taskGroupId || taskGroupId === 'ungrouped') {
                    availableMilestones = (project?.milestones || []).filter((m: any) => !m.archived);
                } else {
                    const group = projectGroups.find((g: any) => g.id === taskGroupId);
                    availableMilestones = (group?.milestones || []).filter((m: any) => !m.archived);
                }

                if (availableMilestones.length > 0) {
                    const milestoneMenuItems = [];

                    // 添加“移除里程碑”选项
                    milestoneMenuItems.push({
                        icon: "iconClose",
                        label: i18n('noMilestone') || '无里程碑',
                        current: !currentMilestoneId,
                        click: () => this.setTaskMilestone(task, null)
                    });

                    availableMilestones.forEach(ms => {
                        milestoneMenuItems.push({
                            label: `${ms.icon || '🚩'} ${ms.name}`,
                            current: currentMilestoneId === ms.id,
                            click: () => this.setTaskMilestone(task, ms.id)
                        });
                    });

                    menu.addItem({
                        icon: "iconTNMilestoneOutline",
                        label: i18n('setMilestone') || "设置里程碑",
                        submenu: milestoneMenuItems
                    });
                }
            } catch (error) {
                console.error("Failed to load project milestones:", error);
            }
        }

        menu.addSeparator();

        // 番茄钟
        const pomodoroDirectStart2 = this.plugin?.settings?.pomodoroDirectStart;
        menu.addItem({
            icon: "iconTNPomodoro",
            label: i18n('startPomodoro'),
            ...(pomodoroDirectStart2
                ? { click: () => this.startPomodoro(task) }
                : { submenu: this.createPomodoroStartSubmenu(task) })
        });

        menu.addItem({
            icon: "iconTNStopwatch",
            label: i18n('startStopwatch'),
            click: () => this.startPomodoroCountUp(task)
        });
        menu.addItem({
            icon: "iconTNStatistic",
            label: i18n("viewPomodoros") || "查看番茄钟",
            click: () => this.showPomodoroSessions(task)
        });

        if (isDeletable) {
            menu.addSeparator();

            // 删除任务 - 针对周期任务显示不同选项
            if (task.isRepeatInstance) {
                // 周期事件实例 - 显示删除此实例和删除所有实例
                menu.addItem({
                    icon: "iconTrashcan",
                    label: i18n('deleteThisInstance'),
                    click: () => this.deleteInstanceOnly(task)
                });
                menu.addItem({
                    icon: "iconTrashcan",
                    label: i18n('deleteAllInstances'),
                    click: () => this.deleteTask(task)
                });
            } else {
                // 普通任务或原始周期事件
                menu.addItem({
                    icon: "iconTrashcan",
                    label: i18n('deleteTask'),
                    click: () => this.deleteTask(task)
                });
            }
        }

        menu.open({
            x: event.clientX,
            y: event.clientY
        });
    }

    /**
     * 显示任务的番茄钟会话记录
     */
    private async showPomodoroSessions(task: any) {
        const { PomodoroSessionsDialog } = await import("../dialog/PomodoroSessionsDialog");

        // 重复实例需要使用实例 ID，才能命中实例级番茄记录；
        // 普通任务和原始周期任务仍使用自身 ID。
        const reminderId = task.id;
        const dialog = new PomodoroSessionsDialog(reminderId, this.plugin, () => {
            // 关闭后可按需刷新，这里保持轻量不主动刷新
        });
        dialog.show();
    }

    public async toggleTaskCompletion(task: any, completed: boolean) {
        // 1. 乐观更新 UI (Optimistic UI Update)
        const optimisticTasks = this.tasks;
        const optimisticTask = optimisticTasks.find(t => t.id === task.id);
        // 状态页签只挂载当前状态，其他页签没有可供移动卡片的容器。
        const refreshTabsFromTasks = completed && !!optimisticTask && !task.isRepeatInstance && !task.isSubscribed
            && this.kanbanMode === 'custom' && this.getCustomGroupStatusDisplayMode() === 'tabs'
            && (this.selectedDateFilters.size === 0 || this.selectedDateFilters.has('all'));
        if (optimisticTask) {
            optimisticTask.completed = completed;
            this.syncCustomProgressOnCompletion(optimisticTask, completed);
            if (completed) {
                // 设置一个临时的完成时间用于排序
                optimisticTask.completedTime = getLocalDateTimeString(new Date());
            } else {
                delete optimisticTask.completedTime;
            }

            // 乐观更新所有子任务
            const childIds: string[] = [];
            if (completed) {
                const descendantIds = this.getAllDescendantIds(task.id, this.tasks);
                descendantIds.forEach(childId => {
                    const localChild = this.tasks.find(t => t.id === childId);
                    if (localChild && !localChild.completed) {
                        const childStatus = this.getTaskStatus(localChild);
                        if (!this.isAbandonedStatus(childStatus)) {
                            localChild.completed = true;
                            this.syncCustomProgressOnCompletion(localChild, true);
                            localChild.completedTime = optimisticTask.completedTime;
                            childIds.push(childId);
                        }
                    }
                });
            }

            // 子任务在父任务树内完成时，应重绘当前父子树，而不是把子任务移动到“已完成”列。
            const isRenderedChild = !refreshTabsFromTasks && optimisticTask.parentId && this.isTaskRenderedInParentTree(optimisticTask.id);
            // 当不显示已完成子任务时，先保留勾选态展示完成动画，再延迟刷新父子树让其消失
            const useDelayedRefresh = completed && isRenderedChild && !this.showCompletedSubtasks;

            let refreshedParentTree = false;
            if (isRenderedChild && !useDelayedRefresh) {
                refreshedParentTree = this.refreshTaskTreeAround(optimisticTask.id);
            }

            if (!refreshedParentTree) {
                // 仅更新当前任务的 DOM，避免整页重渲染引发滚动条跳动
                this.updateTaskElementDOM(task.id, {
                    completed,
                    completedTime: optimisticTask.completedTime,
                    __deferTabsRender: refreshTabsFromTasks,
                    __deferStatusMoveMs: completed && !useDelayedRefresh ? 300 : 0,
                    __skipStatusMove: useDelayedRefresh
                });
                // 同时更新所有子任务的 DOM，避免界面显示不同步
                if (completed && childIds.length > 0) {
                    childIds.forEach(childId => {
                        this.updateTaskElementDOM(childId, {
                            completed: true,
                            completedTime: optimisticTask.completedTime,
                            __deferTabsRender: refreshTabsFromTasks,
                            __deferStatusMoveMs: useDelayedRefresh ? 0 : 300,
                            __skipStatusMove: useDelayedRefresh
                        });
                    });
                }
            }

            if (useDelayedRefresh) {
                this.lifecycle.timeout(() => {
                    this.refreshTaskTreeAround(optimisticTask.id);
                }, 300);
            }
        }

        // 2. 后台执行保存逻辑
        (async () => {
            try {
                if (task.isRepeatInstance && task.originalId) {
                    // 对于重复实例,使用不同的完成逻辑
                    await this.toggleRepeatInstanceCompletion(task, completed);
                } else {
                    // 对于普通任务
                    const reminderData = await this.getReminders();
                    const undo = new TaskActionUndo(this.plugin, reminderData);
                    if (reminderData[task.id]) {
                        reminderData[task.id].completed = completed;
                        this.syncCustomProgressOnCompletion(reminderData[task.id], completed);
                        const affectedBlockIds = new Set<string>();
                        if (task.blockId || task.docId) {
                            affectedBlockIds.add(task.blockId || task.docId);
                        }

                        const completedTaskIds: string[] = [];
                        let childIds: string[] = [];
                        if (completed) {
                            reminderData[task.id].completedTime = getLocalDateTimeString(new Date());
                            // 父任务完成时，自动完成所有子任务
                            childIds = await this.completeAllChildTasks(task.id, reminderData, affectedBlockIds);
                            completedTaskIds.push(task.id, ...childIds);
                            childIds.forEach(childId => {
                                const localChild = this.tasks.find(t => t.id === childId);
                                if (!localChild || !reminderData[childId]) return;
                                localChild.completed = true;
                                this.syncCustomProgressOnCompletion(localChild, true);
                                localChild.completedTime = reminderData[childId].completedTime;
                            });
                            if (!refreshTabsFromTasks && task.parentId && childIds.length > 0) {
                                if (!this.showCompletedSubtasks) {
                                    // 不显示已完成子任务时，与乐观更新的延迟刷新保持一致，避免打断勾选动画
                                    this.lifecycle.timeout(() => this.refreshTaskTreeAround(task.id), 300);
                                } else {
                                    this.refreshTaskTreeAround(task.id);
                                }
                            }
                        } else {
                            delete reminderData[task.id].completedTime;
                            // 取消完成父任务时，通常不自动取消子任务
                        }

                        await undo.save(reminderData);

                        if (refreshTabsFromTasks) {
                            if (this.tasks === optimisticTasks && !this.isLoading) {
                                this.scheduleCompletionTabsRender(optimisticTasks);
                            } else {
                                // 刷新时若已换过任务快照，重新读取已落盘的状态。
                                void this.queueLoadTasks();
                            }
                        }

                        // 取消已完成任务的移动端通知
                        if (completed && this.plugin?.cancelMobileNotification) {
                            for (const taskId of completedTaskIds) {
                                try {
                                    await this.plugin.cancelMobileNotification(taskId);
                                } catch (e) {
                                    console.warn("Failed to cancel mobile notifications:", taskId, e);
                                }
                            }
                        }

                        // 更新所有受影响块的书签状态
                        for (const bId of affectedBlockIds) {
                            try {
                                await updateBindBlockAtrrs(bId, this.plugin);
                            } catch (err) {
                                console.warn("Failed to update block bookmark:", bId, err);
                            }
                        }

                        // 广播更新事件
                        this.dispatchReminderUpdate(true);
                        undo.show(completed ? i18n("taskCompleted") : i18n("taskUncompleted"));
                        // 标记完成后不再触发整页 queueLoadTasks 刷新，避免滚动条跳动
                        // 但如果是父任务完成（有子任务被级联完成），必须刷新以保持子任务DOM和层级结构一致
                        // 取消完成时仍保留兜底刷新，确保状态回退一致
                        // 子任务完成且显示已完成子任务时，乐观更新已足够，无需整页刷新
                        const needsFullReload = !completed ||
                            (completed && childIds.length > 0) ||
                            (completed && task.parentId && !this.showCompletedSubtasks);
                        if (!refreshTabsFromTasks && needsFullReload) {
                            if (completed && task.parentId && !this.showCompletedSubtasks) {
                                // 不显示已完成子任务时，等勾选动画播放完再触发整页刷新，避免子任务提前消失
                                this.lifecycle.timeout(() => this.queueLoadTasks(), 300);
                            } else {
                                this.queueLoadTasks();
                            }
                        }
                    } else {
                        this.queueLoadTasks();
                    }
                }
            } catch (error) {
                console.error("Failed to toggle task completion:", error);
                showMessage(i18n("operationFailedRestoring"));
                this.queueLoadTasks(); // 失败回滚
            }
        })();
    }

    /**
     * 切换重复实例的完成状态
     * @param task 重复实例任务
     * @param completed 是否完成
     */
    private async toggleRepeatInstanceCompletion(task: any, completed: boolean) {
        try {
            const reminderData = await this.getReminders();
            const undo = new TaskActionUndo(this.plugin, reminderData);
            const originalReminder = reminderData[task.originalId];
            let affectedBlockIds: Set<string>;
            const recurringOriginalIds = new Set<string>([task.originalId]);

            if (!originalReminder) {
                showMessage(i18n("originalRepeatTaskNotFound"));
                return;
            }

            const instanceDate = getRepeatInstanceOriginalKey(task);

            const completedTaskIds: string[] = [];
            if (completed) {
                setRepeatInstanceCompletion(originalReminder, instanceDate, true, getLocalDateTimeString(new Date()));

                // 收集受影响的块 ID
                affectedBlockIds = new Set<string>();
                // 完成实例时，ghost 子任务也会写入 completedInstances，需要一起重建通知
                this.getAllDescendantIds(task.originalId, reminderData).forEach((id) => recurringOriginalIds.add(id));

                // 递归完成所有子任务的对应实例或本身，包括普通子任务
                const childIds = await this.completeAllChildInstances(task.originalId, instanceDate, reminderData, affectedBlockIds, task.id);
                completedTaskIds.push(task.id, ...childIds);
            } else {
                setRepeatInstanceCompletion(originalReminder, instanceDate, false);
            }

            await undo.save(reminderData);

            // 取消已完成任务的移动端通知
            if (completed && this.plugin?.cancelMobileNotification) {
                for (const taskId of completedTaskIds) {
                    try {
                        await this.plugin.cancelMobileNotification(taskId);
                    } catch (e) {
                        console.warn("Failed to cancel mobile notifications:", taskId, e);
                    }
                }
            }

            await this.refreshRecurringMobileNotifications(reminderData, recurringOriginalIds);

            // 如果是标记为完成，更新受影响子任务的块属性
            if (completed) {
                // 必须在 saveReminders 之后执行，以确保 updateBindBlockAtrrs 读取到最新的 reminderData
                // (虽然 updateBindBlockAtrrs 内部会重新读取，但最好保证数据一致)
                // 实际上 updateBindBlockAtrrs 会读取 block 属性并更新样式，它依赖的是插件的 reminder 数据是否已更新完成状态
                // 这里 affectedBlockIds 可能包含普通子任务的 blockId
                for (const bId of affectedBlockIds) {
                    try {
                        await updateBindBlockAtrrs(bId, this.plugin);
                    } catch (err) {
                        console.warn("Failed to update block bookmark:", bId, err);
                    }
                }
            }

            // 更新本地缓存
            const localTask = this.tasks.find(t => t.id === task.id);
            if (localTask) {
                localTask.completed = completed;
                this.syncCustomProgressOnCompletion(localTask, completed);
                if (completed) {
                    localTask.completedTime = getRepeatInstanceCompletedTime(originalReminder, instanceDate);
                } else {
                    delete localTask.completedTime;
                }

                // 更新 DOM
                this.updateTaskElementDOM(localTask.id, {
                    completed,
                    completedTime: localTask.completedTime
                });
            }

            // 广播更新事件
            this.dispatchReminderUpdate(true);
            // 重复实例完成/取消完成后，需要立即重算实例列表（例如补出下一个实例）
            await this.queueLoadTasks();
            undo.show(completed ? i18n("taskCompleted") : i18n("taskUncompleted"));
        } catch (error) {
            console.error("Failed to toggle repeat instance completion:", error);
            showMessage(task.subscriptionType === 'dida' && error instanceof Error ? error.message : i18n("operationFailedRetry"));
            this.queueLoadTasks();
        }
    }

    private async changeTaskStatus(task: any, newStatus: string) {
        try {
            // 保存旧状态,用于后续的DOM移动
            const oldStatus = this.getTaskStatus(task);
            const instanceDate = task.isRepeatInstance ? this.getRepeatInstanceOriginalDate(task) : task.date;
            if (task.isRepeatInstance && !instanceDate) {
                console.warn("[Kanban] Cannot parse repeat instance date; status update cancelled", task);
                showMessage(i18n("operationFailed"));
                return;
            }

            // 如果当前是通过拖拽触发的状态变更，并且任务有设置日期且该日期为今天或已过
            // 则阻止直接把它移出 "进行中"，提示用户需要修改任务时间才能移出。
            try {
                const today = getLogicalDateString();
                // 如果任务未完成且有设置日期，且该日期为今天或已过，且目标状态不是“进行中/完成”，
                // 无论是通过拖拽还是右键菜单修改，都应提示用户：系统会自动将该任务显示在“进行中”列，
                // 如要移出“进行中”需先修改任务的日期或时间。
                if (
                    task &&
                    !task.completed &&
                    task.date &&
                    compareDateStrings(this.getTaskLogicalDate(task.date, task.time), today) <= 0 &&
                    newStatus !== 'doing' &&
                    newStatus !== 'completed' &&
                    !this.isAbandonedStatus(newStatus)
                ) {
                    const dialog = new Dialog({
                        title: i18n("hintTitle"),
                        content: `
                            <div class="b3-dialog__content">
                                <p>${i18n("kanbanAutoDoingHint")}</p>
                                <p>${i18n("kanbanMoveOutDoingHint")}</p>
                            </div>
                            <div class="b3-dialog__action">
                                <button class="b3-button b3-button--cancel" id="cancelBtn">${i18n("cancel")}</button>
                                <button class="b3-button b3-button--primary" id="editBtn">${i18n("editTaskTime")}</button>
                            </div>
                        `,
                        width: "420px"
                    });

                    const cancelBtn = dialog.element.querySelector('#cancelBtn') as HTMLButtonElement;
                    const editBtn = dialog.element.querySelector('#editBtn') as HTMLButtonElement;

                    cancelBtn.addEventListener('click', () => dialog.destroy());
                    editBtn.addEventListener('click', async () => {
                        dialog.destroy();
                        // 打开编辑对话框以便用户修改时间
                        await this.editTask(task);
                    });

                    return; // 中断后续状态切换
                }
            } catch (err) {
                // ignore parsing errors and continue
            }
            const reminderData = await this.getReminders();
            const undo = new TaskActionUndo(this.plugin, reminderData);

            // 对于周期实例，使用 originalId；否则使用 task.id
            const actualTaskId = task.isRepeatInstance ? task.originalId : task.id;

            if (reminderData[actualTaskId]) {
                const affectedBlockIds = new Set<string>();
                if (task.blockId || task.docId) {
                    affectedBlockIds.add(task.blockId || task.docId);
                }

                // 收集所有已完成的任务ID用于取消移动端通知
                const completedTaskIds: string[] = [];
                // 收集完成状态发生变更的重复系列原始任务，用于重建移动端提醒
                const recurringOriginalIds = new Set<string>();

                // 如果是周期实例，需要更新实例的完成状态
                if (task.isRepeatInstance) {
                    recurringOriginalIds.add(actualTaskId);
                    // 处理周期实例的完成状态
                    if (newStatus === 'completed') {
                        // 标记这个特定日期的实例为已完成
                        setRepeatInstanceCompletion(reminderData[actualTaskId], instanceDate, true);
                        this.getAllDescendantIds(actualTaskId, reminderData).forEach((id) => recurringOriginalIds.add(id));

                        // 周期实例完成时，也自动完成所有子任务的对应实例
                        const childIds = await this.completeAllChildInstances(actualTaskId, instanceDate, reminderData, affectedBlockIds, task.id);
                        completedTaskIds.push(task.id, ...childIds);
                    } else {
                        // [FIX] 对于周期实例的状态修改，应该只影响该实例及其 Ghost 子任务
                        // 而不是修改原始任务的全局状态
                        // Use originalId if available for recursion
                        const targetId = task.isRepeatInstance ? task.originalId : task.id;
                        const originalIdsToUpdate = [targetId, ...this.getAllDescendantIds(targetId, reminderData)];
                        originalIdsToUpdate.forEach((id) => recurringOriginalIds.add(id));

                        const parentTask = reminderData[targetId];
                        let originalParentStatus = '';
                        if (parentTask) {
                            const parentInstState = getRepeatInstanceState(parentTask, instanceDate);
                            const tempParentInst = {
                                ...parentTask,
                                isRepeatInstance: true,
                                originalId: parentTask.id,
                                date: instanceDate,
                                kanbanStatus: getInstanceField(parentInstState, 'kanbanStatus', undefined),
                                completed: getInstanceField(parentInstState, 'completed', undefined)
                            };
                            originalParentStatus = this.getTaskStatus(tempParentInst);
                        }

                        for (const oid of originalIdsToUpdate) {
                            const originalTask = reminderData[oid];
                            if (!originalTask) continue;

                            let shouldUpdateStatus = (oid === targetId);
                            if (!shouldUpdateStatus) {
                                const subInstState = getRepeatInstanceState(originalTask, instanceDate);
                                const isCompleted = isRepeatInstanceCompleted(originalTask, instanceDate);
                                const tempSubInst = {
                                    ...originalTask,
                                    isRepeatInstance: true,
                                    originalId: originalTask.id,
                                    date: instanceDate,
                                    kanbanStatus: getInstanceField(subInstState, 'kanbanStatus', undefined),
                                    completed: getInstanceField(subInstState, 'completed', undefined)
                                };
                                const originalItemStatus = this.getTaskStatus(tempSubInst);
                                if (newStatus === 'abandoned') {
                                    shouldUpdateStatus = !isCompleted;
                                } else {
                                    shouldUpdateStatus = (originalItemStatus === originalParentStatus);
                                }
                            }

                            if (shouldUpdateStatus) {
                                // 1. Update instance status
                                setRepeatInstanceOverride(originalTask, instanceDate, 'kanbanStatus', newStatus);

                                // 2. Ensure not marked as completed for this date (un-complete if needed)
                                setRepeatInstanceCompletion(originalTask, instanceDate, false);

                                // 3. Collect affected blocks
                                if (originalTask.blockId || originalTask.docId) {
                                    affectedBlockIds.add(originalTask.blockId || originalTask.docId);
                                }
                            }
                        }
                    }
                } else {
                    // 非周期实例的正常处理
                    if (newStatus === 'completed') {
                        reminderData[actualTaskId].completed = true;
                        this.syncCustomProgressOnCompletion(reminderData[actualTaskId], true);
                        reminderData[actualTaskId].completedTime = getLocalDateTimeString(new Date());

                        // 父任务完成时，自动完成所有子任务
                        const childIds = await this.completeAllChildTasks(actualTaskId, reminderData, affectedBlockIds);
                        completedTaskIds.push(actualTaskId, ...childIds);
                    } else {
                        const parentTask = reminderData[actualTaskId];
                        const originalParentStatus = parentTask ? this.getTaskStatus(parentTask) : '';

                        reminderData[actualTaskId].completed = false;
                        delete reminderData[actualTaskId].completedTime;

                        // 根据新状态设置kanbanStatus
                        if (newStatus === 'doing') {
                            reminderData[actualTaskId].kanbanStatus = 'doing';
                        } else {
                            // 支持自定义 kanban status id（非 long_term/short_term/doing）
                            reminderData[actualTaskId].kanbanStatus = newStatus;
                        }

                        // 传播状态变化到非周期子任务
                        const descIds = this.getAllDescendantIds(actualTaskId, reminderData);
                        for (const did of descIds) {
                            const desc = reminderData[did];
                            if (!desc) continue;

                            let shouldUpdateStatus = false;
                            const originalItemStatus = this.getTaskStatus(desc);
                            if (newStatus === 'abandoned') {
                                shouldUpdateStatus = !desc.completed;
                            } else {
                                shouldUpdateStatus = (originalItemStatus === originalParentStatus);
                            }

                            if (shouldUpdateStatus) {
                                desc.completed = false;
                                delete desc.completedTime;
                                desc.kanbanStatus = newStatus === 'doing' ? 'doing' : newStatus;
                                if (desc.blockId || desc.docId) {
                                    affectedBlockIds.add(desc.blockId || desc.docId);
                                }
                            }
                        }
                    }

                    // 重复模板任务被放弃时，记录“放弃前快照实例”；离开放弃状态时清理快照信息
                    if (reminderData[actualTaskId]?.repeat?.enabled) {
                        if (newStatus === 'abandoned') {
                            const repeatTask = reminderData[actualTaskId];
                            const abandonedAt = getLogicalDateString();
                            repeatTask.repeat.abandonedAt = abandonedAt;

                            const isLunarRepeat = repeatTask.repeat.type === 'lunar-monthly' || repeatTask.repeat.type === 'lunar-yearly';
                            const repeatInstances = generateRepeatInstancesWithFutureGuarantee(repeatTask, abandonedAt, {
                                isLunarRepeat,
                                settings: this.reminderSkipSettings || this.plugin?.settings,
                                holidayData: this.reminderSkipHolidayData
                            });
                            const pickedInstance = this.pickSingleDisplayInstance(repeatInstances, abandonedAt);
                            if (pickedInstance) {
                                repeatTask.repeat.abandonedInstanceDate = getRepeatInstanceOriginalKey(pickedInstance);
                            } else {
                                delete repeatTask.repeat.abandonedInstanceDate;
                            }
                        } else {
                            delete reminderData[actualTaskId].repeat.abandonedAt;
                            delete reminderData[actualTaskId].repeat.abandonedInstanceDate;
                        }
                    }
                }

                await undo.save(reminderData);

                // 取消已完成任务的移动端通知
                if (newStatus === 'completed' && this.plugin?.cancelMobileNotification) {
                    for (const taskId of completedTaskIds) {
                        try {
                            await this.plugin.cancelMobileNotification(taskId);
                        } catch (e) {
                            console.warn("Failed to cancel mobile notifications:", taskId, e);
                        }
                    }
                }

                await this.refreshRecurringMobileNotifications(reminderData, recurringOriginalIds);

                // 更新受影响块的书签状态
                for (const bId of affectedBlockIds) {
                    try {
                        await updateBindBlockAtrrs(bId, this.plugin);
                    } catch (err) {
                        console.warn("Failed to update block bookmark:", bId, err);
                    }
                }

                // 触发更新事件（debounced 由 listener 自动处理）
                this.dispatchReminderUpdate(true);

                // 如果是拖拽操作,尝试使用智能DOM移动
                if (this.isDragging) {
                    // 更新本地缓存
                    const localTask = this.tasks.find(t => t.id === actualTaskId);
                    if (localTask) {
                        if (newStatus === 'done') {
                            localTask.completed = true;
                            this.syncCustomProgressOnCompletion(localTask, true);
                            localTask.completedTime = reminderData[actualTaskId].completedTime;
                        } else {
                            localTask.completed = false;
                            delete localTask.completedTime;
                            localTask.kanbanStatus = newStatus;
                        }
                    }

                    // 尝试智能移动DOM
                    const taskEl = this.container.querySelector(`[data-task-id="${actualTaskId}"]`) as HTMLElement;
                    if (taskEl) {
                        const moved = this.moveTaskCardToColumn(taskEl, oldStatus, newStatus);
                        if (moved) {
                            // 刷新任务元素以应用新的样式（如已完成状态的透明度）
                            this.refreshTaskElement(actualTaskId);
                        } else {
                            // 移动失败,重新加载
                            await this.queueLoadTasks();
                        }
                    } else {
                        // 找不到元素,重新加载
                        await this.queueLoadTasks();
                    }
                } else {
                    // 非拖拽操作,重新加载以确保正确性
                    await this.queueLoadTasks();
                }
                undo.show(getTaskStatusUndoMessage(newStatus));
            }
        } catch (error) {
            console.error("Failed to toggle task state:", error);
            showMessage(i18n("statusSwitchFailed"));
        }
    }

    /**
     * 当父任务完成时，自动完成所有子任务
     * @param parentId 父任务ID
     * @param reminderData 任务数据
     */
    private async completeAllChildTasks(parentId: string, reminderData: any, affectedBlockIds?: Set<string>): Promise<string[]> {
        const completedTaskIds: string[] = [];
        try {
            // 获取所有子任务ID（递归获取所有后代）
            const descendantIds = this.getAllDescendantIds(parentId, reminderData);

            if (descendantIds.length === 0) {
                return completedTaskIds; // 没有子任务，返回空数组
            }

            const currentTime = getLocalDateTimeString(new Date());
            let completedCount = 0;

            // 自动完成所有子任务
            for (const childId of descendantIds) {
                const childTask = reminderData[childId];
                if (childTask && !childTask.completed) {
                    const originalItemStatus = this.getTaskStatus(childTask);
                    if (this.isAbandonedStatus(originalItemStatus)) {
                        continue;
                    }

                    childTask.completed = true;
                    this.syncCustomProgressOnCompletion(childTask, true);
                    childTask.completedTime = currentTime;
                    completedCount++;
                    completedTaskIds.push(childId);

                    // 收集需要更新的块ID
                    if (affectedBlockIds && (childTask.blockId || childTask.docId)) {
                        affectedBlockIds.add(childTask.blockId || childTask.docId);
                    }
                }
            }

            if (completedCount > 0) {
                showMessage(i18n('autoCompleteSubtasks', { count: String(completedCount) }), 2000);
            }
        } catch (error) {
            console.error("Failed to automatically complete subtasks:", error);
            // 不要阻止父任务的完成，只是记录错误
        }
        return completedTaskIds;
    }

    /**
     * 当周期任务实例完成时，自动完成所有子任务的对应实例或子任务本身
     * @param parentId 父任务原始ID
     * @param date 实例日期
     * @param reminderData 全量任务数据
     */
    private async completeAllChildInstances(parentId: string, date: string, reminderData: any, affectedBlockIds?: Set<string>, instanceId?: string): Promise<string[]> {
        const completedTaskIds: string[] = [];
        try {
            const currentTime = getLocalDateTimeString(new Date());
            let completedCount = 0;

            // 1. 处理 Ghost 子任务 (基于 originalId 的后代)
            const ghostDescendantIds = this.getAllDescendantIds(parentId, reminderData);

            for (const childId of ghostDescendantIds) {
                const childTask = reminderData[childId];
                if (!childTask) continue;

                // Check if already completed or abandoned for this date
                const childInstState = getRepeatInstanceState(childTask, date);
                const tempChildInst = {
                    ...childTask,
                    isRepeatInstance: true,
                    originalId: childTask.id,
                    date: date,
                    kanbanStatus: getInstanceField(childInstState, 'kanbanStatus', undefined),
                    completed: getInstanceField(childInstState, 'completed', undefined)
                };
                const originalItemStatus = this.getTaskStatus(tempChildInst);

                if (this.isAbandonedStatus(originalItemStatus)) {
                    continue;
                }

                // 记录实例完成状态
                if (!isRepeatInstanceCompleted(childTask, date)) {
                    setRepeatInstanceCompletion(childTask, date, true, currentTime);
                    completedCount++;

                    // 收集需要更新的块ID
                    if (affectedBlockIds && (childTask.blockId || childTask.docId)) {
                        affectedBlockIds.add(childTask.blockId || childTask.docId);
                    }
                }
            }

            // 2. 处理普通子任务 (直接绑定到 instanceId 的后代)
            // 如果未传入 instanceId，尝试构造可能的 instanceId
            const currentInstanceId = instanceId || `reminder_${parentId}_${date}`;

            // 获取该实例 of 直接后代（普通子任务）
            const realDescendantIds = this.getAllDescendantIds(currentInstanceId, reminderData);

            for (const childId of realDescendantIds) {
                const childTask = reminderData[childId];
                if (childTask && !childTask.completed) {
                    const originalItemStatus = this.getTaskStatus(childTask);
                    if (this.isAbandonedStatus(originalItemStatus)) {
                        continue;
                    }

                    childTask.completed = true;
                    this.syncCustomProgressOnCompletion(childTask, true);
                    childTask.completedTime = currentTime;
                    completedCount++;
                    completedTaskIds.push(childId);

                    // 收集需要更新的块ID
                    if (affectedBlockIds && (childTask.blockId || childTask.docId)) {
                        affectedBlockIds.add(childTask.blockId || childTask.docId);
                    }
                }
            }

            if (completedCount > 0) {
                showMessage(i18n('autoCompleteSubtasks', { count: String(completedCount) }), 2000);
            }
        } catch (error) {
            console.error("Failed to automatically complete subtask instances:", error);
            // 不要阻止父任务的完成，只是记录错误
        }
        return completedTaskIds;
    }

    /**
     * 递归获取所有后代任务ID
     * @param parentId 父任务ID
     * @param reminderData 任务数据
     * @returns 所有后代任务ID数组
     */
    private getAllDescendantIds(parentId: string, reminderData: any): string[] {
        const result: string[] = [];
        const visited = new Set<string>(); // 防止循环引用

        const getChildren = (currentParentId: string) => {
            if (visited.has(currentParentId)) {
                return; // avoid cycles
            }
            visited.add(currentParentId);

            // Normalize reminderData into iterable list
            let values: any[] = [];
            try {
                if (!reminderData) values = [];
                else if (reminderData instanceof Map) values = Array.from(reminderData.values());
                else if (Array.isArray(reminderData)) values = reminderData;
                else values = Object.values(reminderData);
            } catch (e) {
                values = [];
            }

            for (const task of values) {
                if (task && task.parentId === currentParentId) {
                    result.push(task.id);
                    getChildren(task.id);
                }
            }
        };

        getChildren(parentId);
        return result;
    }

    /**
     * 收集给定任务ID集合的所有后代任务ID（基于 this.tasks）
     * @param taskIds 初始任务ID集合
     */
    private collectDescendantIds(taskIds: Set<string>): Set<string> {
        const hierarchy = new TaskHierarchyIndex(this.tasks);
        const visited = new Set<string>();
        const result = new Set<string>();
        const stack = Array.from(taskIds);

        while (stack.length > 0) {
            const id = stack.pop();
            if (!id || visited.has(id)) continue;
            visited.add(id);
            for (const t of hierarchy.children(id)) {
                if (!result.has(t.id)) {
                    result.add(t.id);
                    stack.push(t.id);
                }
            }
        }
        return result;
    }

    /**
     * 扩展一组任务，使其包含所有后代任务（可能包括已完成的子任务），以便在父任务下显示
     * @param tasksParam 需要扩展的任务数组（顶层任务列表）
     */
    private augmentTasksWithDescendants(tasksParam: any[], groupId?: string | null): any[] {
        if (!tasksParam || tasksParam.length === 0) return [];
        const idToTask = new Map(this.tasks.map(t => [t.id, t]));
        const resultMap = new Map<string, any>();

        // 初始添加（包含传入的任务）
        for (const t of tasksParam) {
            resultMap.set(t.id, t);
        }

        // 收集所有顶层任务 id
        const rootIds = new Set<string>(tasksParam.map(t => t.id));
        const descIds = this.collectDescendantIds(rootIds);
        for (const dId of descIds) {
            const dt = idToTask.get(dId);
            // 仅当子任务没有被分配到另一个自定义分组或其 customGroupId 与当前 groupId 匹配时，才作为后代添加
            if (dt) {
                if (!groupId || !dt.customGroupId || dt.customGroupId === groupId) {
                    resultMap.set(dId, dt);
                }
            }
        }

        // 返回数组形式，保持原来 tasksParam 的顺序尽可能不变：先原数组，然后添加后代（按 this.tasks 的顺序）
        const result: any[] = [];
        for (const t of tasksParam) result.push(t);
        for (const t of this.tasks) {
            if (resultMap.has(t.id) && !rootIds.has(t.id)) {
                result.push(t);
            }
        }
        return result;
    }



    private async showFilterMenu(event: MouseEvent) {
        // 如果菜单已打开，则关闭它（切换行为）
        if (this.filterDropdownMenu) {
            this.filterDropdownMenu.remove();
            this.filterDropdownMenu = null;
            return;
        }

        // 获取项目标签
        let tags: Array<{ id: string, name: string, color: string }> = [];
        const tagNameToIds: Map<string, string[]> = new Map();

        if (this.isAggregateView) {
            const allTags: Array<{ id: string, name: string, color: string }> = [];
            const projectIds = this.aggregateProjectIds || [];
            for (const projId of projectIds) {
                const projTags = await this.projectManager.getProjectTags(projId);
                allTags.push(...projTags);
            }

            // Merge by name
            const mergedTagsMap = new Map<string, { id: string, name: string, color: string }>();
            for (const tag of allTags) {
                const nameKey = tag.name.trim();
                if (!nameKey) continue;
                if (!tagNameToIds.has(nameKey)) {
                    tagNameToIds.set(nameKey, []);
                }
                tagNameToIds.get(nameKey)!.push(tag.id);

                if (!mergedTagsMap.has(nameKey)) {
                    mergedTagsMap.set(nameKey, {
                        id: tag.id, // Use one of the ids as representative
                        name: tag.name,
                        color: tag.color
                    });
                }
            }
            tags = Array.from(mergedTagsMap.values());
            // Sort tags by name alphabetically for better UI
            tags.sort((a, b) => a.name.localeCompare(b.name, 'zh'));
        } else {
            tags = await this.projectManager.getProjectTags(this.projectId);
            for (const tag of tags) {
                tagNameToIds.set(tag.name.trim(), [tag.id]);
            }
        }

        const allTagIds: string[] = [];
        tagNameToIds.forEach(ids => {
            allTagIds.push(...ids);
        });
        allTagIds.push('__no_tag__');

        // 如果未激活筛选，则激活并默认全选（仅针对标签，日期默认为空即全选）
        if (!this.isFilterActive) {
            this.isFilterActive = true;
            allTagIds.forEach(id => this.selectedFilterTags.add(id));
            this.queueLoadTasks(); // This might be redundant if we just opened the menu, but keeps state consistent
        }

        // 创建弹窗容器
        const menu = document.createElement('div');
        menu.className = 'filter-dropdown-menu';
        menu.style.cssText = `
            display: block; 
            position: fixed; 
            z-index: 1000; 
            background-color: var(--b3-theme-background); 
            border: 1px solid var(--b3-border-color); 
            border-radius: 6px;
            box-shadow: rgba(0, 0, 0, 0.15) 0px 2px 8px; 
            min-width: 320px;
            max-width: 360px;
            max-height: 520px;
            overflow-y: auto; 
            padding: 10px;
        `;

        // 计算定位
        const rect = (event.target as HTMLElement).getBoundingClientRect();

        // --- Helper to render section title ---
        const renderSectionTitle = (title: string) => {
            const div = document.createElement('div');
            div.style.cssText = `
                font-size: 12px;
                font-weight: 600;
                color: var(--b3-theme-on-surface-light);
                margin: 8px 0 4px 0;
                padding-left: 4px;
            `;
            div.textContent = title;
            menu.appendChild(div);
        };

        const syncTagCheckboxState = (checkbox: HTMLInputElement) => {
            const item = checkbox.closest('.kanban-tag-picker-item') as HTMLElement;
            if (item) {
                this.syncTagPickerItemState(item, checkbox.checked);
            }
        };

        // --- Helper to render checkbox item ---
        const renderItem = (
            id: string,
            name: string,
            type: 'tag' | 'date',
            color?: string,
            icon?: string,
            checked?: boolean,
            onChange?: (isChecked: boolean) => void,
            description?: string,
            target: HTMLElement = menu
        ) => {
            const isChecked = checked !== undefined ? checked : (type === 'tag' ? this.selectedFilterTags.has(id) : this.selectedDateFilters.has(id));

            if (type === 'tag') {
                const label = this.createTagPickerItem({
                    id,
                    name,
                    color,
                    icon,
                    description,
                    checked: isChecked,
                    datasetType: type,
                    onChange: (nextChecked) => {
                        if (onChange) {
                            onChange(nextChecked);
                        } else {
                            if (nextChecked) this.selectedFilterTags.add(id);
                            else this.selectedFilterTags.delete(id);
                            this.queueLoadTasks();
                            this.updateFilterButtonState(allTagIds.length);
                        }
                    }
                });
                target.appendChild(label);
                return;
            }

            const label = document.createElement('label');
            label.style.cssText = 'display: flex; align-items: center; padding: 6px 8px; cursor: pointer; user-select: none; border-radius: 4px; transition: background 0.1s;';
            label.addEventListener('mouseenter', () => label.style.backgroundColor = 'var(--b3-theme-surface-light)');
            label.addEventListener('mouseleave', () => label.style.backgroundColor = '');

            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.className = 'b3-switch'; // Or standard checkbox
            checkbox.style.cssText = 'margin-right: 8px;';
            checkbox.dataset.type = type;
            if (id) checkbox.dataset.val = id;

            checkbox.checked = isChecked;

            checkbox.addEventListener('change', () => {
                if (onChange) {
                    onChange(checkbox.checked);
                } else {
                    if (type === 'tag') {
                        if (checkbox.checked) this.selectedFilterTags.add(id);
                        else this.selectedFilterTags.delete(id);
                    } else {
                        if (checkbox.checked) this.selectedDateFilters.add(id);
                        else this.selectedDateFilters.delete(id);
                    }
                    this.queueLoadTasks();
                    this.updateFilterButtonState(allTagIds.length);
                }
            });

            // Color/Icon
            let iconHtml = '';
            if (icon) {
                iconHtml = `<span style="margin-right: 6px;">${type === 'date' ? renderTaskMetadataText(icon) : icon}</span>`;
            } else if (color) {
                iconHtml = `<span style="display: inline-block; width: 10px; height: 10px; border-radius: 50%; background-color: ${color}; margin-right: 8px;"></span>`;
            }

            const span = document.createElement('span');
            span.innerHTML = `${iconHtml}${name}`;
            span.style.cssText = 'display: flex; align-items: center; flex: 1;';

            label.appendChild(checkbox);
            label.appendChild(span);
            target.appendChild(label);
        };

        // --- Date Section ---
        renderSectionTitle(i18n('date'));

        // Date Action Buttons
        const dateActions = document.createElement('div');
        dateActions.style.cssText = 'display: flex; gap: 8px; margin: 4px 8px 8px 8px;';

        const selectAllDatesBtn = document.createElement('button');
        selectAllDatesBtn.className = 'b3-button b3-button--text';
        selectAllDatesBtn.style.cssText = 'flex: 1; justify-content: center; font-size: 12px; height: 24px; line-height: 24px; padding: 0;';
        selectAllDatesBtn.textContent = i18n('selectAll') || '全选';
        selectAllDatesBtn.addEventListener('click', () => {
            // Select all specific date filters
            ['today', 'tomorrow', 'other_date', 'no_date', 'completed_today'].forEach(id => this.selectedDateFilters.add(id));
            this.selectedDateFilters.delete('all'); // Explicitly not "All Dates"

            const checkboxes = menu.querySelectorAll('input[data-type="date"]') as NodeListOf<HTMLInputElement>;
            checkboxes.forEach(cb => {
                const val = cb.dataset.val;
                if (val !== 'all') cb.checked = true;
                else cb.checked = false;
            });
            this.queueLoadTasks();
            this.updateFilterButtonState(allTagIds.length);
        });

        const clearDatesBtn = document.createElement('button');
        clearDatesBtn.className = 'b3-button b3-button--text';
        clearDatesBtn.style.cssText = 'flex: 1; justify-content: center; font-size: 12px; height: 24px; line-height: 24px; padding: 0;';
        clearDatesBtn.textContent = i18n('clearSelection');
        clearDatesBtn.addEventListener('click', () => {
            this.selectedDateFilters.clear();
            // Clearing date filters means none selected -> effectively "All Dates" logic in loadTasks IF empty set means no filter?
            // Actually, my loadTasks logic: if (size > 0 && !has('all')) filter.
            // So empty set = All Dates.

            const checkboxes = menu.querySelectorAll('input[data-type="date"]') as NodeListOf<HTMLInputElement>;
            checkboxes.forEach(cb => {
                if (cb.dataset.val !== 'all') cb.checked = false;
                else cb.checked = true; // "All Dates" is active
            });
            this.queueLoadTasks();
            this.updateFilterButtonState(allTagIds.length);
        });

        dateActions.appendChild(selectAllDatesBtn);
        dateActions.appendChild(clearDatesBtn);
        menu.appendChild(dateActions);

        // All Dates
        renderItem('all', i18n('allDates'), 'date', undefined, '📅', this.selectedDateFilters.size === 0 || this.selectedDateFilters.has('all'), (checked) => {
            if (checked) {
                this.selectedDateFilters.clear(); // Clear all specific date filters
                // Uncheck others
                const checkboxes = menu.querySelectorAll('input[data-type="date"]') as NodeListOf<HTMLInputElement>;
                checkboxes.forEach(cb => {
                    if (cb.dataset.val !== 'all') cb.checked = false;
                });
            } else {
                // Unchecking "All Dates" doesn't strictly mean anything unless we select something else.
                // But logically, if I uncheck "All Dates", I might expect to show nothing?
                // Or it just removes the "explicit" state. 
                // Let's say if we uncheck All, we essentially are in "Custom" mode but with nothing selected yet => Show Nothing (if strict).
                // However, my loadTasks logic says: if selectedDateFilters.size > 0 && !has('all') -> filter.
                // If size == 0, show all.
                // So unchecking 'all' (clearing the set) actually Shows All.
                // To make it intuitive: "All Dates" is a radio-like behavior.
                // If I select "Today", "All Dates" should be unchecked.
            }
            this.queueLoadTasks();
            this.updateFilterButtonState(allTagIds.length);
        });

        const dateFilters = [

            { id: 'today', name: i18n('today') || '今日', icon: '📅' },
            { id: 'tomorrow', name: i18n('tomorrow') || '明日', icon: '🗓️️' },
            { id: 'other_date', name: i18n('otherDate'), icon: '📆' },

            { id: 'no_date', name: i18n('noDateReminders') || '无日期', icon: '🚫' },
            { id: 'completed_today', name: i18n('todayCompletedReminders') || '今日完成', icon: '✅' }
        ];

        dateFilters.forEach(f => {
            renderItem(f.id, f.name, 'date', undefined, f.icon, this.selectedDateFilters.has(f.id), (checked) => {
                if (checked) {
                    this.selectedDateFilters.add(f.id);
                    this.selectedDateFilters.delete('all');
                    // Uncheck "All Dates"
                    const allDatesCb = menu.querySelector('input[data-val="all"]') as HTMLInputElement;
                    if (allDatesCb) allDatesCb.checked = false;
                } else {
                    this.selectedDateFilters.delete(f.id);
                    // If no dates selected, check "All Dates" ?
                    if (this.selectedDateFilters.size === 0) {
                        const allDatesCb = menu.querySelector('input[data-val="all"]') as HTMLInputElement;
                        if (allDatesCb) allDatesCb.checked = true;
                    }
                }
                this.queueLoadTasks();
                this.updateFilterButtonState(allTagIds.length);
            });
        });

        const divider = document.createElement('div');
        divider.style.cssText = 'border-top: 1px solid var(--b3-border-color); margin: 8px 0px;';
        menu.appendChild(divider);

        // --- Tags Section ---
        renderSectionTitle(i18n('tags') || '标签');

        // Tags Action Buttons
        const tagsActions = document.createElement('div');
        tagsActions.style.cssText = 'display: flex; gap: 8px; margin: 4px 8px 8px 8px;';

        const selectAllTagsBtn = document.createElement('button');
        selectAllTagsBtn.className = 'b3-button b3-button--text';
        selectAllTagsBtn.style.cssText = 'flex: 1; justify-content: center; font-size: 12px; height: 24px; line-height: 24px; padding: 0;';
        selectAllTagsBtn.textContent = i18n('selectAll') || '全选';
        selectAllTagsBtn.addEventListener('click', () => {
            allTagIds.forEach(id => this.selectedFilterTags.add(id));
            const checkboxes = menu.querySelectorAll('input[data-type="tag"]') as NodeListOf<HTMLInputElement>;
            checkboxes.forEach(cb => {
                cb.checked = true;
                syncTagCheckboxState(cb);
            });
            this.queueLoadTasks();
            this.updateFilterButtonState(allTagIds.length);
        });

        const clearTagsBtn = document.createElement('button');
        clearTagsBtn.className = 'b3-button b3-button--text';
        clearTagsBtn.style.cssText = 'flex: 1; justify-content: center; font-size: 12px; height: 24px; line-height: 24px; padding: 0;';
        clearTagsBtn.textContent = i18n('clearSelection');
        clearTagsBtn.addEventListener('click', () => {
            this.selectedFilterTags.clear();
            const checkboxes = menu.querySelectorAll('input[data-type="tag"]') as NodeListOf<HTMLInputElement>;
            checkboxes.forEach(cb => {
                cb.checked = false;
                syncTagCheckboxState(cb);
            });
            this.queueLoadTasks();
            this.updateFilterButtonState(allTagIds.length);
        });

        tagsActions.appendChild(selectAllTagsBtn);
        tagsActions.appendChild(clearTagsBtn);
        menu.appendChild(tagsActions);

        const tagsList = document.createElement('div');
        this.styleTagPickerContainer(tagsList, 260);
        menu.appendChild(tagsList);

        renderItem('__no_tag__', i18n('noTag') || '无标签', 'tag', undefined, '🚫', undefined, undefined, undefined, tagsList);
        tags.forEach(tag => {
            const ids = tagNameToIds.get(tag.name.trim()) || [tag.id];
            const isChecked = ids.some(tid => this.selectedFilterTags.has(tid));
            renderItem(
                tag.id,
                tag.name,
                'tag',
                tag.color,
                undefined,
                isChecked,
                (nextChecked) => {
                    if (nextChecked) {
                        ids.forEach(tid => this.selectedFilterTags.add(tid));
                    } else {
                        ids.forEach(tid => this.selectedFilterTags.delete(tid));
                    }
                    this.queueLoadTasks();
                    this.updateFilterButtonState(allTagIds.length);
                },
                this.getProjectTagDescription(tag),
                tagsList
            );
        });

        // 添加到 body 并计算自适应位置
        document.body.appendChild(menu);
        this.filterDropdownMenu = menu;

        // 计算自适应位置，防止超出屏幕
        const menuWidth = menu.offsetWidth;
        const menuHeight = menu.offsetHeight;
        const windowWidth = window.innerWidth;
        const windowHeight = window.innerHeight;

        // 检查右侧是否超出屏幕，如果是则向左偏移
        if (rect.left + menuWidth > windowWidth) {
            menu.style.left = `${Math.max(8, rect.right - menuWidth)}px`;
        } else {
            menu.style.left = `${rect.left}px`;
        }

        // 检查底部是否超出屏幕，如果是则向上显示
        if (rect.bottom + 4 + menuHeight > windowHeight) {
            menu.style.top = `${Math.max(8, rect.top - menuHeight - 4)}px`;
        } else {
            menu.style.top = `${rect.bottom + 4}px`;
        }

        // 点击外部关闭
        let removeClickListener = () => {};
        const closePopup = this.lifecycle.addCleanup(() => {
            menu.remove();
            if (this.filterDropdownMenu === menu) this.filterDropdownMenu = null;
            removeClickListener();
        });
        const closeHandler = (e: MouseEvent) => {
            if (!menu.contains(e.target as Node) && !this.filterButton.contains(e.target as Node)) {
                closePopup();
            }
        };
        this.lifecycle.timeout(() => {
            if (menu.isConnected) removeClickListener = this.lifecycle.listen(document, 'click', closeHandler);
        }, 0);
    }

    private updateFilterButtonState(totalTagCount: number) {
        // Tag filter active if not all tags selected (assuming default is all selected)
        // Actually, logic is: user customized filter.
        // My logic: if selectedFilterTags.size != totalTagCount (including no_tag) OR selectedDateFilters.size > 0
        const isTagFiltered = this.selectedFilterTags.size !== totalTagCount;
        const isDateFiltered = this.selectedDateFilters.size > 0 && !this.selectedDateFilters.has('all');

        if (isTagFiltered || isDateFiltered) {
            this.filterButton.classList.add('b3-button--primary');
            this.filterButton.classList.remove('b3-button--outline');
        } else {
            this.filterButton.classList.remove('b3-button--primary');
            this.filterButton.classList.add('b3-button--outline');
        }
    }

    private showSortMenu(_event: MouseEvent) {
        try {
            const dialog = new SortMenuDialog({
                plugin: this.plugin,
                currentCriteria: this.getActiveSortCriteria(),
                availableMethods: this.getKanbanSortAvailableMethods(),
                onSave: async (criteria) => {
                    await this.saveKanbanSortConfig(criteria);
                    this.updateSortButtonTitle();
                    this.sortTasks();
                    await this.renderKanban();
                },
                onChange: async (criteria) => {
                    await this.saveKanbanSortConfig(criteria);
                    this.updateSortButtonTitle();
                    this.sortTasks();
                    await this.renderKanban();
                }
            });
            dialog.show();
        } catch (error) {
            console.error("Failed to show sort menu:", error);
        }
    }

    private showDoneSortMenu(event: MouseEvent) {
        const menu = new Menu("kanbanDoneSortMenu");

        const addMenuItem = (label: string, sortKey: string, sortOrder: 'asc' | 'desc') => {
            menu.addItem({
                label: label,
                current: this.doneSort === sortKey && this.doneSortOrder === sortOrder,
                click: () => {
                    this.doneSort = sortKey;
                    this.doneSortOrder = sortOrder;

                    this.updateDoneSortButtonTitle();
                    this.renderKanban();
                    // 持久化已完成列排序设置
                    if (this.isAggregateView) {
                        this.saveFolderKanbanSetting({ doneSort: sortKey, doneSortOrder: sortOrder });
                    }
                }
            });
        };

        addMenuItem(`${i18n('sortByCompletedTime')} (${i18n('descendingOrder')})`, 'completedTime', 'desc');
        addMenuItem(`${i18n('sortByCompletedTime')} (${i18n('ascendingOrder')})`, 'completedTime', 'asc');
        menu.addSeparator();
        addMenuItem(`${i18n('sortingPriority')} (${i18n('descendingOrder')})`, 'priority', 'desc');
        addMenuItem(`${i18n('sortingPriority')} (${i18n('ascendingOrder')})`, 'priority', 'asc');
        menu.addSeparator();
        addMenuItem(`${i18n('sortBySetTime')} (${i18n('descendingOrder')})`, 'time', 'desc');
        addMenuItem(`${i18n('sortBySetTime')} (${i18n('ascendingOrder')})`, 'time', 'asc');
        menu.addSeparator();
        addMenuItem(`${i18n('sortingTitle')} (${i18n('ascendingOrder')})`, 'title', 'asc');
        addMenuItem(`${i18n('sortingTitle')} (${i18n('descendingOrder')})`, 'title', 'desc');
        menu.addSeparator();
        addMenuItem(`${i18n('sortByCreated')} (${i18n('descendingOrder')})`, 'createdAt', 'desc');
        addMenuItem(`${i18n('sortByCreated')} (${i18n('ascendingOrder')})`, 'createdAt', 'asc');

        menu.open({
            x: event.clientX,
            y: event.clientY
        });
    }

    private resolveTaskForInsertion(targetTask: any, reminderData: any): any | null {
        if (!targetTask) return null;
        if (targetTask.isRepeatInstance && targetTask.originalId) {
            return reminderData[targetTask.originalId] || this.tasks.find(t => t.id === targetTask.originalId) || targetTask;
        }
        return reminderData[targetTask.id] || targetTask;
    }

    private calculateAdjacentInsertSort(targetTask: any, insertBefore: boolean, reminderData: any): number | undefined {
        try {
            if (!targetTask) return undefined;

            const targetSort = this.getTaskSortValue(targetTask);
            const targetParentId = targetTask.parentId || null;
            const targetStatus = this.getTaskStatus(targetTask);
            const targetProjectId = this.isAggregateView ? this.getTaskRealProjectId(targetTask) : this.projectId;
            const targetGroupId = (this.isAggregateView ? this.getTaskRealCustomGroupId(targetTask) : targetTask.customGroupId) || 'ungrouped';
            const targetPriority = targetTask.priority || 'none';

            const siblings = Object.values(reminderData).filter((item: any) => {
                if (!item || item.projectId !== targetProjectId) return false;
                if ((item.parentId || null) !== targetParentId) return false;

                if (targetParentId) {
                    return true;
                }

                return this.getTaskStatus(item) === targetStatus &&
                    (item.customGroupId || 'ungrouped') === targetGroupId &&
                    (item.priority || 'none') === targetPriority;
            }).sort((a: any, b: any) => this.getTaskSortValue(a) - this.getTaskSortValue(b));

            const targetIndex = siblings.findIndex((item: any) => item.id === targetTask.id);
            if (targetIndex === -1) {
                return Number.isFinite(targetSort) ? targetSort : undefined;
            }

            let nextSort = targetSort;
            if (insertBefore) {
                const prevTask = siblings[targetIndex - 1];
                const prevSort = prevTask ? this.getTaskSortValue(prevTask) : targetSort - 2000;
                nextSort = (targetSort + prevSort) / 2;
            } else {
                const afterTask = siblings[targetIndex + 1];
                const afterSort = afterTask ? this.getTaskSortValue(afterTask) : targetSort + 2000;
                nextSort = (targetSort + afterSort) / 2;
            }

            if (!Number.isFinite(nextSort)) return Number.isFinite(targetSort) ? targetSort : undefined;

            if (nextSort === targetSort) {
                const offset = insertBefore ? -1 : 1;
                nextSort = targetSort + offset;
            }

            return nextSort;
        } catch (error) {
            console.warn("Failed to calculate adjacent insertion sort value; using default order", error);
            return undefined;
        }
    }

    private tryPlaceCreatedTaskAdjacent(createdTaskId: string, targetTaskId: string, insertBefore: boolean): boolean {
        try {
            const createdEl = this.container.querySelector(`[data-task-id="${createdTaskId}"]`) as HTMLElement | null;
            const targetEl = this.container.querySelector(`[data-task-id="${targetTaskId}"]`) as HTMLElement | null;
            if (!createdEl || !targetEl) return false;

            const targetContainer = targetEl.parentElement;
            if (!targetContainer) return false;

            if (createdEl.parentElement) {
                createdEl.parentElement.removeChild(createdEl);
            }

            if (insertBefore) {
                targetContainer.insertBefore(createdEl, targetEl);
            } else {
                const nextSibling = targetEl.nextSibling;
                if (nextSibling) targetContainer.insertBefore(createdEl, nextSibling);
                else targetContainer.appendChild(createdEl);
            }

            return true;
        } catch (error) {
            console.warn("Failed to insert new adjacent task locally", error);
            return false;
        }
    }

    private async createTaskAdjacentTo(targetTask: any, insertBefore: boolean): Promise<void> {
        try {
            const reminderData = await this.getReminders();
            const effectiveTask = this.resolveTaskForInsertion(targetTask, reminderData);
            if (!effectiveTask) {
                showMessage(i18n('operationFailed') || '操作失败');
                return;
            }

            let parentTask: any = undefined;
            if (effectiveTask.parentId) {
                parentTask = this.tasks.find(t => t.id === effectiveTask.parentId) || reminderData[effectiveTask.parentId];
                if (!parentTask) {
                    parentTask = {
                        id: effectiveTask.parentId,
                        categoryId: effectiveTask.categoryId,
                        priority: effectiveTask.priority,
                        customGroupId: effectiveTask.customGroupId,
                        milestoneId: effectiveTask.milestoneId,
                        kanbanStatus: this.getTaskStatus(effectiveTask)
                    };
                }
            }

            const defaultSort = this.calculateAdjacentInsertSort(effectiveTask, insertBefore, reminderData);
            const defaultStatus = this.getTaskStatus(effectiveTask);
            const defaultPriority = targetTask?.priority ?? effectiveTask?.priority;
            this.showCreateTaskDialog(
                parentTask,
                effectiveTask.customGroupId ?? null,
                defaultStatus,
                effectiveTask.milestoneId,
                defaultSort,
                { targetTaskId: effectiveTask.id, insertBefore },
                defaultPriority
            );
        } catch (error) {
            console.error("Failed to create adjacent task:", error);
            showMessage(i18n('operationFailed') || '操作失败');
        }
    }

    // 使用 QuickReminderDialog 创建任务
    private showCreateTaskDialog(
        parentTask?: any,
        defaultCustomGroupId?: string | null,
        defaultStatus?: any,
        defaultMilestoneId?: string,
        defaultSortOverride?: number,
        adjacentContext?: { targetTaskId: string, insertBefore: boolean },
        defaultPriorityOverride?: string
    ) {
        // Calculate max sort value to place new task at the end
        const maxSort = this.tasks.reduce((max, task) => Math.max(max, task.sort || 0), 0);
        const defaultSort = Number.isFinite(defaultSortOverride as number) ? (defaultSortOverride as number) : (maxSort + 10000);
        const createDefaults = this.resolveCreateDefaults(defaultCustomGroupId, parentTask);

        const quickDialog = new QuickReminderDialog(
            undefined, // 项目看板创建任务默认不设置日期
            undefined, // 无初始时间
            async (savedTask: any) => {
                // 保存成功后尝试增量更新 DOM
                if (savedTask && typeof savedTask === 'object') {
                    try {
                        // 重复模板任务必须走全量重算：
                        // 局部插入会先插入原始任务卡片，导致右键菜单不是“实例菜单”。
                        if (savedTask.repeat?.enabled) {
                            this.reminderData = null;
                            await this.queueLoadTasks();
                            this.dispatchReminderUpdate(true);
                            return;
                        }

                        if (!this.isTaskInCurrentView(savedTask)) {
                            this.tasks = this.tasks.filter(t => t.id !== savedTask.id);
                            this.renderKanban();
                            this.dispatchReminderUpdate(true);
                            return;
                        }

                        const savedTaskForView = this.toViewTask(savedTask);

                        // 1. 更新本地缓存
                        if (this.reminderData) {
                            this.reminderData[savedTask.id] = savedTask;
                        }
                        const savedTaskParentId = savedTask.parentId;
                        const hadSiblingBefore = savedTaskParentId
                            ? this.tasks.some(t => t.id !== savedTask.id && t.parentId === savedTaskParentId)
                            : false;

                        // 确保 task 不重复添加
                        const existingIndex = this.tasks.findIndex(t => t.id === savedTask.id);

                        // 兼容性处理：新任务只有 createdAt，补齐 createdTime 以便排序
                        if (savedTask.createdAt && !savedTask.createdTime) {
                            savedTask.createdTime = savedTask.createdAt;
                        }
                        const savedSortNumber = Number(savedTask.sort);
                        if (!Number.isFinite(savedSortNumber) && Number.isFinite(defaultSort)) {
                            savedTask.sort = defaultSort;
                        }

                        if (existingIndex >= 0) {
                            this.tasks[existingIndex] = savedTaskForView;
                        } else {
                            this.tasks.push(savedTaskForView);
                        }

                        // 立即排序，确保乐观更新时顺序正确
                        this.sortTasks();

                        // 分组/状态页签的渲染闭包只包含当次数据，新建后重绘以更新页签和隐藏状态的内容，
                        // 同时避免非当前页签分组走局部回退渲染时被插到外层看板容器造成错位。
                        if ((this.kanbanMode === 'custom' && (this.customGroupTabsMode || this.getCustomGroupStatusDisplayMode() === 'tabs')) ||
                            (this.kanbanMode === 'status' && this.customGroupTabsMode)) {
                            this.captureScrollState();
                            await this.renderKanban();
                            this.dispatchReminderUpdate(true);
                            return;
                        }

                        if (savedTaskParentId) {
                            // 预加载备注图片，避免子任务插入父树时图片先空白再显示
                            await TaskRenderer.preloadNoteImages(savedTaskForView.note || '');
                            if (!hadSiblingBefore) {
                                this.collapsedTasks.delete(savedTaskParentId);
                                this.taskCollapseOverrides.set(savedTaskParentId, false);
                            }
                            const refreshed = this.refreshTaskTreeAround(savedTaskParentId);
                            if (!refreshed) {
                                await this.renderKanban();
                            }
                            this.dispatchReminderUpdate(true);
                            return;
                        }

                        // 2. 优先只插入单张任务卡片，避免整列重绘导致滚动抖动
                        const inserted = await this.insertCreatedTaskCard(savedTaskForView);
                        if (!inserted) {
                            // 回退：无法局部插入时再做整列增量渲染
                            this.captureScrollState();
                            if (this.kanbanMode === 'custom') {
                                const group = (await this.getProjectCustomGroupsForView()).find((g: any) => g.id === savedTaskForView.customGroupId);
                                if (group) {
                                    const groupTasks = this.tasks.filter(t => t.customGroupId === group.id);
                                    this.renderCustomGroupColumn(group, groupTasks);
                                } else {
                                    const ungroupedTasks = this.tasks.filter(t => !t.customGroupId);
                                    this.renderUngroupedColumn(ungroupedTasks);
                                }
                            } else {
                                const status = this.getTaskStatus(savedTaskForView);
                                // 过滤出该状态列的所有任务
                                // 使用 getTaskStatus 确保逻辑一致（处理完成状态、日期自动归档、忽略自定义分组ID对列的影响）
                                const tasksInColumn = this.tasks.filter(t => this.getTaskStatus(t) === status);
                                this.renderColumn(status, tasksInColumn);
                            }

                            // 渲染后恢复滚动位置，避免新建任务导致分组滚动条跳回顶部
                            this.restoreScrollState();
                        }

                        // 相邻插入场景下，强制将新任务临时定位到目标任务前/后，确保立即可见
                        if (adjacentContext?.targetTaskId) {
                            const placed = this.tryPlaceCreatedTaskAdjacent(savedTaskForView.id, adjacentContext.targetTaskId, adjacentContext.insertBefore);
                            if (!placed) {
                                // 兜底重绘，避免由于容器变化导致新卡片不可见
                                await this.queueLoadTasks();
                            }
                        }

                        this.dispatchReminderUpdate(true);
                    } catch (e) {
                        console.error("Failed to update new task incrementally; reloading all tasks", e);
                        await this.loadTasks();
                    }
                } else {
                    await this.loadTasks();
                }
            },
            undefined, // 无时间段选项
            {
                defaultProjectId: createDefaults.projectId, // 默认项目ID
                defaultParentId: parentTask?.id, // 传递父任务ID
                defaultCategoryId: parentTask?.categoryId || this.project.categoryId, // 如果是子任务，继承父任务分类；否则使用项目分类
                defaultPriority: parentTask?.priority ?? defaultPriorityOverride, // 如果是子任务，继承父任务优先级；否则可使用外部传入优先级
                defaultTitle: parentTask ? '' : undefined, // 子任务不预填标题
                // 传入默认 custom group id（可能为 undefined 或 null）
                defaultCustomGroupId: createDefaults.customGroupId,
                // 传入默认里程碑 id（优先使用父任务的里程碑）
                defaultMilestoneId: parentTask?.milestoneId ?? defaultMilestoneId,
                hideProjectSelector: false, // 项目看板新建/编辑任务，不要隐藏项目选择
                allowedProjectIds: this.isAggregateView ? this.aggregateProjectIds : undefined, // 聚合看板只显示包含的项目
                showKanbanStatus: 'term', // 显示任务类型选择
                // 使用父任务的状态优先；否则使用传入的 defaultStatus 或上一次选择的 status
                defaultStatus: parentTask ? this.getTaskStatus(parentTask) : (defaultStatus || this.lastSelectedStatus),
                plugin: this.plugin, // 传入plugin实例
                eventSource: this.kanbanInstanceId,
                defaultSort: defaultSort
            }
        );

        quickDialog.show();

        // 重写保存回调，保存用户选择的 status 和自定义分组
        const originalOnSaved = quickDialog['onSaved'];
        quickDialog['onSaved'] = async (savedTask: any) => {
            if (originalOnSaved) {
                originalOnSaved(savedTask);
            }

            // 保存用户选择的 status 到内存中
            try {
                const selectedStatus = quickDialog['dialog']?.element?.querySelector('#quickStatusSelector .task-status-option.selected') as HTMLElement;
                const status = selectedStatus?.getAttribute('data-status-type');
                if (status && status !== this.lastSelectedStatus) {
                    this.lastSelectedStatus = status;
                }
            } catch (error) {
                console.error("Failed to save last selected status:", error);
            }

            // 保存用户选择的自定义分组到内存中（空字符串视为 null）
            try {
                const groupEl = quickDialog['dialog']?.element?.querySelector('#quickCustomGroupSelector') as HTMLSelectElement;
                if (groupEl) {
                    const val = groupEl.value;
                    const groupId = (val === '' ? null : val);
                    if (groupId !== this.lastSelectedCustomGroupId) {
                        this.lastSelectedCustomGroupId = groupId;
                    }
                }
            } catch (error) {
                console.error("Failed to save last selected custom group:", error);
            }
        };
    }

    private handleTaskNoteClick(task: any, e: Event): void {
        const mouseEvent = e as MouseEvent;
        if (this.handleMultiSelectTaskClick(task, mouseEvent)) {
            return;
        }

        if (this.handleQuickMultiSelectClick(task, mouseEvent)) {
            return;
        }

        this.showTaskNotePreview(task);
    }

    /** 原地更新任务卡片的备注节点，避免备注变更触发整板重绘。 */
    private updateTaskNoteElement(taskEl: HTMLElement, task: any): void {
        const currentNote = taskEl.querySelector<HTMLElement>('.reminder-item__note');
        const updatedNote = TaskRenderer.createNoteElement(task, {
            plugin: this.plugin,
            today: getLogicalDateString(),
            lute: this.lute,
        }, (clickedTask, event) => {
            this.handleTaskNoteClick(clickedTask, event);
        });
        if (currentNote && updatedNote) {
            currentNote.replaceChildren(...Array.from(updatedNote.childNodes));
            currentNote.style.cssText = updatedNote.style.cssText;
        } else if (currentNote) {
            currentNote.remove();
        } else if (updatedNote) {
            const info = taskEl.querySelector('.reminder-item__info');
            const before = info && Array.from(info.children).find(child => ![
                'reminder-item__title-container',
                'reminder-item__time-container',
                'reminder-item__pomodoro-count',
                'reminder-item__completed-time',
                'reminder-item__ignored-time',
            ].some(className => child.classList.contains(className)));
            info?.insertBefore(updatedNote, before || null);
        }
    }

    /** 原地同步备注保存结果，减少看板整板重绘并避免重复实例读取旧快照。 */
    private async handleOptimisticNoteSaved(savedTask: any, targetTask?: any): Promise<void> {
        if (!savedTask || typeof savedTask !== 'object') return;

        const targetId = targetTask?.id || savedTask.id;
        const parsed = (typeof targetId === 'string' ? parseReminderInstanceId(targetId) : null)
            || (typeof savedTask.id === 'string' ? parseReminderInstanceId(savedTask.id) : null);
        const isRepeatInstance = !!savedTask.isRepeatInstance
            || !!savedTask.isInstance
            || !!targetTask?.isRepeatInstance
            || parsed !== null;
        const originalId = savedTask.originalId || targetTask?.originalId || parsed?.originalId || savedTask.id;
        const instanceDate = savedTask.instanceDate
            || (targetTask?.isRepeatInstance && typeof this.getRepeatInstanceOriginalDate === 'function'
                ? this.getRepeatInstanceOriginalDate(targetTask)
                : undefined)
            || parsed?.instanceDate
            || savedTask.date;

        if ((savedTask.repeat?.enabled || targetTask?.repeat?.enabled) && !isRepeatInstance) {
            this.reminderData = null;
            await this.queueLoadTasks();
            return;
        }

        if (!isRepeatInstance && !this.isTaskInCurrentView(savedTask)) {
            const taskIndex = this.tasks.findIndex(t => t.id === savedTask.id);
            if (taskIndex >= 0) {
                this.tasks.splice(taskIndex, 1);
            }
            if (this.reminderData) {
                // 转出任务只从当前看板的 tasks 移除，全量数据仍需保留。
                this.reminderData[savedTask.id] = savedTask;
            }
            this.sortTasks();
            await this.renderKanban();
            return;
        }

        await TaskRenderer.preloadNoteImages(savedTask.note || '');

        if (savedTask.createdAt && !savedTask.createdTime) {
            savedTask.createdTime = savedTask.createdAt;
        }

        const existingTask = this.tasks.find(t => t.id === targetId)
            || (savedTask.id && savedTask.id !== targetId ? this.tasks.find(t => t.id === savedTask.id) : undefined);

        const syncNoteField = (item: any) => {
            if (!item) return;
            if (savedTask.note) {
                item.note = savedTask.note;
            } else {
                delete item.note;
            }
            if (savedTask.notes !== undefined) {
                item.notes = savedTask.notes;
            } else {
                delete item.notes;
            }
            if (savedTask.noteId) item.noteId = savedTask.noteId;
            else delete item.noteId;
            if (savedTask.noteSummary) item.noteSummary = savedTask.noteSummary;
            else delete item.noteSummary;
            if (Array.isArray(savedTask.noteAssets) && savedTask.noteAssets.length > 0) {
                item.noteAssets = savedTask.noteAssets;
            } else {
                delete item.noteAssets;
            }
        };

        // 现有事件回调持有任务对象引用，原地同步备注，避免再次打开备注弹窗读取旧值。
        syncNoteField(existingTask);
        if (targetTask && targetTask !== existingTask) {
            syncNoteField(targetTask);
        }

        if (this.reminderData) {
            if (isRepeatInstance && originalId && instanceDate) {
                const originalReminder = this.reminderData[originalId];
                if (originalReminder) {
                    patchRepeatInstanceState(originalReminder, instanceDate, {
                        note: savedTask.note,
                        notes: savedTask.notes,
                        noteSummary: savedTask.noteSummary,
                        noteAssets: savedTask.noteAssets,
                    });
                }
            } else if (savedTask.id) {
                const existingRaw = this.reminderData[savedTask.id];
                this.reminderData[savedTask.id] = existingRaw
                    ? { ...existingRaw, ...savedTask }
                    : savedTask;
            }
        }

        if (this.searchKeyword && this.searchKeyword.trim()) {
            this.sortTasks();
            await this.renderKanban();
            return;
        }

        const displayTask = existingTask || targetTask || savedTask;
        const displayTaskId = displayTask?.id || targetId;
        if (displayTaskId && this.container?.querySelectorAll) {
            const matchedEls = Array.from(this.container.querySelectorAll<HTMLElement>(`[data-task-id="${displayTaskId}"]`));
            matchedEls.forEach(taskEl => this.updateTaskNoteElement(taskEl, displayTask));
        } else if (displayTaskId && this.container?.querySelector) {
            const taskEl = this.container.querySelector<HTMLElement>(`[data-task-id="${displayTaskId}"]`);
            if (taskEl) {
                this.updateTaskNoteElement(taskEl, displayTask);
            }
        }
    }

    public async showTaskNotePreview(task: any, onNoteSaved?: (savedTask: any) => void) {
        try {
            let taskToEdit = task;
            const isRepeatInstance = !!task.isRepeatInstance;
            const originalId = task.originalId;
            const isInstanceEdit = isRepeatInstance && !!originalId;
            const originalInstanceDate = isRepeatInstance ? this.getRepeatInstanceOriginalDate(task) : task.date;

            if (isRepeatInstance && originalId) {
                const reminderData = await this.getReminders();
                const originalReminder = reminderData[originalId];
                if (!originalReminder) {
                    showMessage(i18n("originalRepeatEventNotExist"));
                    return;
                }
                taskToEdit = originalReminder;
            } else if (this.isAggregateView) {
                const reminderData = await this.getReminders();
                taskToEdit = reminderData[task.id] || {
                    ...task,
                    projectId: this.getTaskRealProjectId(task),
                    customGroupId: this.getTaskRealCustomGroupId(task) || undefined
                };
            }

            const callback = async (savedTask?: any) => {
                if (savedTask) {
                    await this.handleOptimisticNoteSaved(savedTask, task);
                    if (onNoteSaved) onNoteSaved(savedTask);
                }
                this.dispatchReminderUpdate(true);
            };

            const noteDialog = new QuickReminderDialog(
                undefined, undefined, callback, undefined,
                {
                    plugin: this.plugin,
                    mode: 'note',
                    reminder: isInstanceEdit ? {
                        ...taskToEdit,
                        id: task.id,
                        isInstance: true,
                        originalId: originalId,
                        instanceDate: originalInstanceDate
                    } : taskToEdit,
                    isInstanceEdit: isInstanceEdit,
                    eventSource: this.kanbanInstanceId,
                    defaultProjectId: taskToEdit.projectId,
                    defaultCustomGroupId: taskToEdit.customGroupId,
                    allowedProjectIds: this.isAggregateView ? this.aggregateProjectIds : undefined
                }
            );
            noteDialog.show();
        } catch (error) {
            console.error("Failed to open note preview dialog:", error);
            showMessage(i18n("openNotePreviewFailed"));
        }
    }

    public async editTask(task: any) {
        try {
            // 对于周期实例，需要编辑原始周期事件
            // 注意：不能直接使用实例对象，需要从数据中读取原始事件
            let taskToEdit = task;

            if (task.isRepeatInstance && task.originalId) {
                const reminderData = await this.getReminders();
                const originalReminder = reminderData[task.originalId];
                if (!originalReminder) {
                    showMessage(i18n("originalRepeatEventNotExist"));
                    return;
                }
                // 使用原始事件对象而不是实例对象
                taskToEdit = originalReminder;
            } else if (this.isAggregateView) {
                const reminderData = await this.getReminders();
                taskToEdit = reminderData[task.id] || {
                    ...task,
                    projectId: this.getTaskRealProjectId(task),
                    customGroupId: this.getTaskRealCustomGroupId(task) || undefined
                };
            }

            // 优化：乐观更新 + 立即渲染 + 后台数据刷新
            const callback = async (savedTask?: any) => {
                if (savedTask) {
                    // 编辑重复模板任务（例如“修改所有实例”）后，必须全量重算实例列表，
                    // 否则当前看板可能仍停留在旧的实例状态展示。
                    if (savedTask.repeat?.enabled || taskToEdit?.repeat?.enabled) {
                        this.reminderData = null;
                        await this.queueLoadTasks();
                        this.dispatchReminderUpdate(true);
                        return;
                    }

                    // 1. 乐观更新内存中的任务数据
                    const taskIndex = this.tasks.findIndex(t => t.id === savedTask.id);
                    // 兼容性处理：如果返回的任务只有 createdAt，补齐 createdTime
                    if (savedTask.createdAt && !savedTask.createdTime) {
                        savedTask.createdTime = savedTask.createdAt;
                    }

                    if (taskIndex >= 0) {
                        // 保留原有的 status、pomodoroCount、focusTime 等衍生字段
                        const oldTask = this.tasks[taskIndex];
                        if (!this.isTaskInCurrentView(savedTask)) {
                            this.tasks.splice(taskIndex, 1);
                        } else {
                            const savedTaskForView = this.toViewTask(savedTask);
                            this.tasks[taskIndex] = {
                                ...savedTaskForView,
                                status: oldTask.status || this.getTaskStatus(savedTask),
                                pomodoroCount: oldTask.pomodoroCount || 0,
                                focusTime: oldTask.focusTime || 0,
                                totalRepeatingPomodoroCount: oldTask.totalRepeatingPomodoroCount || 0,
                                totalRepeatingFocusTime: oldTask.totalRepeatingFocusTime || 0
                            };
                        }
                    } else {
                        // 理论上编辑任务不应该走到这里，但以防万一
                        if (this.isTaskInCurrentView(savedTask)) {
                            const savedTaskForView = this.toViewTask(savedTask);
                            this.tasks.push({
                                ...savedTaskForView,
                                status: this.getTaskStatus(savedTask),
                                pomodoroCount: 0,
                                focusTime: 0
                            });
                        }
                    }

                    if (this.reminderData) {
                        // 转出任务只从当前看板的 tasks 移除，全量数据仍需保留。
                        this.reminderData[savedTask.id] = savedTask;
                    }

                    // 2. 立即重新排序和渲染（无延迟）
                    this.sortTasks();
                    this.renderKanban();
                }

                this.dispatchReminderUpdate(true);
            };

            const editDialog = new QuickReminderDialog(undefined, undefined, callback, undefined, {
                mode: 'edit',
                reminder: taskToEdit,
                plugin: this.plugin,
                eventSource: this.kanbanInstanceId,
                defaultProjectId: taskToEdit.projectId,
                defaultCustomGroupId: taskToEdit.customGroupId,
                hideProjectSelector: false,
                allowedProjectIds: this.isAggregateView ? this.aggregateProjectIds : undefined // 聚合看板只显示包含的项目
            });
            editDialog.show();
        } catch (error) {
            console.error("Failed to open edit dialog:", error);
            showMessage(i18n("openEditDialogFailed"));
        }
    }

    private async showPasteTaskDialog(parentTask?: any, customGroupId?: string, defaultStatus?: string, showSelectors: boolean = false) {
        const createDefaults = this.resolveCreateDefaults(customGroupId, parentTask);
        // 如果需要显示选择器，获取项目配置
        let projectGroups: any[] = [];
        let projectMilestones: any[] = [];
        let kanbanStatuses: any[] = this.kanbanStatuses;

        if (showSelectors && !parentTask) {
            try {
                projectGroups = await this.projectManager.getProjectCustomGroups(createDefaults.projectId);
                projectMilestones = await this.projectManager.getProjectMilestones(createDefaults.projectId);
            } catch (error) {
                console.error("Failed to get project configuration:", error);
            }
        }

        // 如果有父任务，则默认采用父任务的状态；否则使用传入的 defaultStatus
        const effectiveDefaultStatus = parentTask ? this.getTaskStatus(parentTask) : defaultStatus;

        const dialog = new PasteTaskDialog({
            plugin: this.plugin,
            parentTask,
            projectId: createDefaults.projectId,
            customGroupId: createDefaults.customGroupId || undefined,
            defaultStatus: effectiveDefaultStatus,
            showStatusSelector: showSelectors && !parentTask, // 只在非子任务且显示选择器时显示
            showGroupSelector: showSelectors && !parentTask,  // 只在非子任务且显示选择器时显示
            projectGroups,
            projectMilestones,
            kanbanStatuses,
            onSuccess: async (totalCount) => {
                showMessage(i18n("tasksCreatedCount", { count: String(totalCount) }));
                this.reminderData = null; // 清理缓存，确保 loadTasks 读取最新数据
                await this.loadTasks();
                this.dispatchReminderUpdate(true);
            }
        });
        dialog.show();
    }

    private async deleteTask(task: any) {
        const isRecurring = task.isRepeatInstance || task.repeat?.enabled;
        // 对于周期实例，删除原始周期事件（所有实例）
        const taskToDelete = task.isRepeatInstance ?
            { ...task, id: task.originalId, isRepeatInstance: false } : task;

        // 先尝试读取数据以计算所有后代任务数量，用于更准确的确认提示
        let confirmMessage = task.isRepeatInstance ?
            i18n('confirmDeleteRepeat', { title: task.title }) :
            i18n('confirmDeleteTask', { title: task.title });
        let descendantDescription: string | undefined;
        try {
            const reminderDataForPreview = await this.getReminders();
            const descendantIdsPreview = this.getAllDescendantIds(taskToDelete.id, reminderDataForPreview);
            if (descendantIdsPreview.length > 0) {
                descendantDescription = i18n('includesNSubtasks', { count: String(descendantIdsPreview.length) });
                confirmMessage += `\n\n${descendantDescription}`;
            }
        } catch (err) {
            // 无法读取数据时，仍然显示通用提示
        }

        const performDelete = async (keepCompletedInstances: boolean = false) => {
            // --- Optimistic UI Update ---
            const parentIdsToRefresh = new Set<string>();
            try {
                const idsToRemove = new Set<string>();

                // 1. Identify main tasks to remove
                if (isRecurring) {
                    // If deleting all instances of a recurring task, find all instances in the current view
                    const originalId = taskToDelete.id;
                    this.tasks.forEach(t => {
                        if (t.id === originalId || t.originalId === originalId) {
                            idsToRemove.add(t.id);
                        }
                    });
                } else {
                    idsToRemove.add(taskToDelete.id);
                }

                // 2. Identify descendants (using local cache)
                const initialTargets = Array.from(idsToRemove);
                for (const parentId of initialTargets) {
                    const descendantIds = this.getAllDescendantIds(parentId, this.tasks);
                    descendantIds.forEach(id => idsToRemove.add(id));
                }
                if (keepCompletedInstances) {
                    this.tasks.forEach(t => {
                        if (t.completed) idsToRemove.delete(t.id);
                    });
                }

                idsToRemove.forEach(id => {
                    const currentTask = this.tasks.find(t => t.id === id);
                    if (currentTask?.parentId && !idsToRemove.has(currentTask.parentId)) {
                        parentIdsToRefresh.add(currentTask.parentId);
                    }
                });

                // 3. Remove from DOM and local cache
                idsToRemove.forEach(id => {
                    const el = this.container.querySelector(`[data-task-id="${id}"]`);
                    if (el) el.remove();
                });

                this.tasks = this.tasks.filter(t => !idsToRemove.has(t.id));

                parentIdsToRefresh.forEach(parentId => {
                    this.refreshTaskTreeAround(parentId);
                });

            } catch (e) {
                console.error("Optimistic UI update failed:", e);
            }
            // -----------------------------

            try {
                // 重读数据以确保删除时数据为最新
                const reminderData = { ...await this.getReminders(true) };
                const undo = new TaskActionUndo(this.plugin, reminderData);

                // 获取所有后代任务ID（递归）
                const descendantIds = this.getAllDescendantIds(taskToDelete.id, reminderData);

                const tasksToDelete = new Set([taskToDelete.id, ...descendantIds]);
                // 一并处理单独存储的实例，避免系列删除后留下未完成记录。
                for (const id of Object.keys(reminderData)) {
                    const originalId = parseReminderInstanceId(id)?.originalId;
                    if (originalId && tasksToDelete.has(originalId)) tasksToDelete.add(id);
                }
                const completedReminders = keepCompletedInstances
                    ? createCompletedRemindersForDeletion(reminderData, tasksToDelete, {
                        settings: this.reminderSkipSettings || this.plugin?.settings,
                        holidayData: this.reminderSkipHolidayData
                    })
                    : {};
                const boundIdsToUpdate = new Set<string>();

                // 删除并收集需要更新的绑定块ID
                for (const taskId of tasksToDelete) {
                    const t = reminderData[taskId];
                    if (t) {
                        // 收集绑定了块或文档的ID
                        if (t.blockId || t.docId) {
                            boundIdsToUpdate.add(t.blockId || t.docId);
                        }
                        Object.values(t.repeat?.instances || {}).forEach((state: any) => {
                            if (state?.blockId || state?.docId) boundIdsToUpdate.add(state.blockId || state.docId);
                        });
                        // 取消移动端通知
                        await this.plugin.cancelMobileNotification(taskId);
                        if (t.isSubscribed) {
                            await deleteSubscriptionReminderTask(this.plugin, t);
                        }
                        // 删除数据项
                        delete reminderData[taskId];
                    }
                }

                // 先保存数据
                Object.assign(reminderData, completedReminders);
                await undo.save(reminderData);
                this.reminderData = null;

                // 保存后再批量更新块的书签状态（忽略错误）
                for (const boundId of boundIdsToUpdate) {
                    try {
                        await updateBindBlockAtrrs(boundId, this.plugin);
                    } catch (err) {
                        console.warn("Failed to update deleted task attributes: ", boundId, err);
                    }
                }

                // 触发更新事件
                this.dispatchReminderUpdate(true);

                // 当前看板会忽略同源事件，需要主动刷新一次以更新折叠、计数和分页等衍生状态
                await this.queueLoadTasks();

                undo.show(i18n("reminderDeleted"));
            } catch (error) {
                console.error("Failed to delete task:", error);
                showMessage(i18n("deleteTaskFailed"));
                // Keep UI consistent or facilitate retry by reloading
                await this.getReminders(true);
                await this.loadTasks();
            }
        };
        if (isRecurring) {
            showDeleteRepeatTaskDialog({
                title: task.title,
                description: descendantDescription,
                onConfirm: performDelete
            });
        } else {
            confirm(i18n('deleteTask'), confirmMessage, () => { void performDelete(); });
        }
    }

    private createPomodoroStartSubmenu(task: any): any[] {
        return createPomodoroStartSubmenu({
            source: task,
            plugin: this.plugin,
            startPomodoro: (workDurationOverride?: number) => this.startPomodoro(task, workDurationOverride)
        });
    }

    private startPomodoro(task: any, workDurationOverride?: number) {
        if (!this.plugin) {
            showMessage(i18n('pomodoroUnavailable'));
            return;
        }

        // 检查是否已经有活动的番茄钟
        const currentTimer = this.pomodoroManager.getCurrentPomodoroTimer();
        if (currentTimer && currentTimer.isWindowActive()) {
            const currentState = currentTimer.getCurrentState();
            const currentTitle = currentState.reminderTitle || i18n('currentPomodoroTask');
            const newTitle = task.title || i18n('newPomodoroTask');

            let confirmMessage = `${i18n('currentPomodoroTask')}："${currentTitle}"，${i18n('switchPomodoroTask')}："${newTitle}"？`;

            if (currentState.isRunning && !currentState.isPaused) {
                try {
                    this.pomodoroManager.pauseCurrentTimer();
                } catch (error) {
                    console.error("Failed to pause current pomodoro timer:", error);
                }

                confirmMessage += `\n\n${i18n('switchAndInherit')}`;
            }

            confirm(
                i18n('switchPomodoroTask'),
                confirmMessage,
                () => {
                    this.performStartPomodoro(task, currentState, workDurationOverride);
                },
                () => {
                    if (currentState.isRunning && !currentState.isPaused) {
                        try {
                            this.pomodoroManager.resumeCurrentTimer();
                        } catch (error) {
                            console.error("Failed to resume pomodoro timer:", error);
                        }
                    }
                }
            );
        } else {
            this.performStartPomodoro(task, undefined, workDurationOverride);
        }
    }

    private startPomodoroCountUp(task: any) {
        if (!this.plugin) {
            showMessage(i18n('pomodoroUnavailable'));
            return;
        }

        // 检查是否已经有活动的番茄钟
        const currentTimer = this.pomodoroManager.getCurrentPomodoroTimer();
        if (currentTimer && currentTimer.isWindowActive()) {
            const currentState = currentTimer.getCurrentState();
            const currentTitle = currentState.reminderTitle || i18n('currentPomodoroTask');
            const newTitle = task.title || i18n('newPomodoroTask');

            let confirmMessage = `${i18n('currentPomodoroTask')}："${currentTitle}"，${i18n('switchToStopwatch')}："${newTitle}"？`;

            if (currentState.isRunning && !currentState.isPaused) {
                try {
                    this.pomodoroManager.pauseCurrentTimer();
                } catch (error) {
                    console.error("Failed to pause current pomodoro timer:", error);
                }

                confirmMessage += `\n\n${i18n('switchAndInherit')}`;
            }

            confirm(
                i18n('switchToStopwatch'),
                confirmMessage,
                () => {
                    this.performStartPomodoroCountUp(task, currentState);
                },
                () => {
                    if (currentState.isRunning && !currentState.isPaused) {
                        try {
                            this.pomodoroManager.resumeCurrentTimer();
                        } catch (error) {
                            console.error("Failed to resume pomodoro timer:", error);
                        }
                    }
                }
            );
        } else {
            this.performStartPomodoroCountUp(task);
        }
    }

    private async performStartPomodoro(task: any, inheritState?: any, workDurationOverride?: number) {
        const settings = await this.plugin.getPomodoroSettings();
        const runtimeSettings = workDurationOverride && workDurationOverride > 0
            ? { ...settings, workDuration: workDurationOverride }
            : settings;

        // 检查是否已有独立窗口存在
        const hasStandaloneWindow = this.plugin && this.plugin.pomodoroWindowId;

        if (hasStandaloneWindow) {
            // 如果存在独立窗口，更新独立窗口中的番茄钟

            const reminder = {
                id: task.id,
                title: task.title,
                blockId: task.blockId,
                isRepeatInstance: false,
                originalId: task.id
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

            const reminder = {
                id: task.id,
                title: task.title,
                blockId: task.blockId,
                isRepeatInstance: false,
                originalId: task.id
            };

            const pomodoroTimer = new PomodoroTimer(reminder, runtimeSettings, false, inheritState, this.plugin);
            this.pomodoroManager.setCurrentPomodoroTimer(pomodoroTimer);
            pomodoroTimer.show();

            // 如果继承了状态且原来正在运行，显示继承信息
            if (inheritState && inheritState.isRunning && !inheritState.isPaused) {
                const phaseText = inheritState.isWorkPhase ? i18n("workTime") : i18n("breakTime");
                showMessage(i18n("switchedTaskPreservingProgress", { phase: String(phaseText) }), 2000);
            }
        }
    }

    private async performStartPomodoroCountUp(task: any, inheritState?: any) {
        const settings = await this.plugin.getPomodoroSettings();

        // 检查是否已有独立窗口存在
        const hasStandaloneWindow = this.plugin && this.plugin.pomodoroWindowId;

        if (hasStandaloneWindow) {
            // 如果存在独立窗口，更新独立窗口中的番茄钟

            const reminder = {
                id: task.id,
                title: task.title,
                blockId: task.blockId,
                isRepeatInstance: false,
                originalId: task.id
            };

            if (typeof this.plugin.openPomodoroWindow === 'function') {
                await this.plugin.openPomodoroWindow(reminder, settings, true, inheritState);

                // 如果继承了状态且原来正在运行，显示继承信息
                if (inheritState && inheritState.isRunning && !inheritState.isPaused) {
                    const phaseText = inheritState.isWorkPhase ? i18n('workTime') : i18n('breakTime');
                    showMessage(i18n('switchToStopwatchWithInherit', { phase: phaseText }), 2000);
                } else {
                    showMessage(i18n('startStopwatchSuccess'), 2000);
                }
            }
        } else {
            // 没有独立窗口，在当前窗口显示番茄钟 Dialog（默认行为）

            // 如果已经有活动的番茄钟，先关闭它
            this.pomodoroManager.closeCurrentTimer();

            const reminder = {
                id: task.id,
                title: task.title,
                blockId: task.blockId,
                isRepeatInstance: false,
                originalId: task.id
            };

            const pomodoroTimer = new PomodoroTimer(reminder, settings, true, inheritState, this.plugin);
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



    // 设置任务优先级
    private async setReminderPinned(task: any, pinned: boolean) {
        try {
            const reminderData = await this.getReminders();
            const targetId = task.isRepeatInstance ? task.originalId : task.id;

            if (!targetId || !reminderData[targetId]) {
                showMessage(i18n("reminderNotExist"));
                return;
            }

            if (pinned) {
                reminderData[targetId].pinned = true;
            } else {
                delete reminderData[targetId].pinned;
            }

            await saveReminders(this.plugin, reminderData);

            // Sync local cache
            this.tasks.forEach(item => {
                const itemTargetId = item.isRepeatInstance ? item.originalId : item.id;
                if (itemTargetId === targetId) {
                    if (pinned) {
                        item.pinned = true;
                    } else {
                        delete item.pinned;
                    }
                }
            });

            showMessage(pinned ? (i18n("taskPinned") || "任务已置顶") : (i18n("taskUnpinned") || "已取消任务置顶"));
            this.dispatchReminderUpdate(true);
            await this.queueLoadTasks();
        } catch (error) {
            console.error("Failed to set task pin state:", error);
            showMessage(i18n("operationFailed"));
        }
    }

    private async setPriority(task: any, priority: string) {
        // 1. 乐观更新内存数据和 DOM
        const optimisticTask = this.tasks.find(t => t.id === task.id);
        if (optimisticTask) {
            optimisticTask.priority = priority;
        }

        const taskEl = this.container.querySelector(`.kanban-task[data-task-id="${task.id}"]`) as HTMLElement;
        if (taskEl) {
            // 更新 CSS 类（同步 reminder-priority-* 以保持备注等优先级样式一致）
            const normalizedPriority = priority || 'none';
            taskEl.classList.remove(
                'kanban-task-priority-high', 'kanban-task-priority-medium', 'kanban-task-priority-low',
                'reminder-priority-high', 'reminder-priority-medium', 'reminder-priority-low', 'reminder-priority-none'
            );
            if (normalizedPriority !== 'none') {
                taskEl.classList.add(`kanban-task-priority-${normalizedPriority}`);
            }
            taskEl.classList.add(`reminder-priority-${normalizedPriority}`);
            taskEl.setAttribute('data-priority', normalizedPriority);

            // 更新背景和边框
            const checkbox = taskEl.querySelector('.kanban-task-checkbox, .reminder-task-checkbox') as HTMLInputElement;
            const displayStyle = TaskRenderer.getPriorityDisplayStyle({ plugin: this.plugin });
            TaskRenderer.applyPriorityDisplayStyle(taskEl, checkbox, priority, displayStyle);

            // 更新优先级标签
            let priorityEl = taskEl.querySelector('.kanban-task-priority') as HTMLElement;
            if (priority === 'none') {
                if (priorityEl) priorityEl.remove();
            } else {
                if (!priorityEl) {
                    priorityEl = document.createElement('div');
                    priorityEl.className = 'kanban-task-priority';
                    const infoEl = taskEl.querySelector('.kanban-task-info');
                    if (infoEl) infoEl.appendChild(priorityEl);
                }
                const priorityNames = {
                    'high': i18n("high"),
                    'medium': i18n("medium"),
                    'low': i18n("low")
                };
                priorityEl.className = `kanban-task-priority priority-label-${priority}`;
                priorityEl.innerHTML = `<span class="priority-dot ${priority}"></span><span>${priorityNames[priority]}</span>`;
            }
        }

        // 2. 后台保存数据
        try {
            const reminderData = await this.getReminders();

            // 如果是重复实例，修改实例的优先级
            if (task.isRepeatInstance && task.originalId) {
                // [FIX] 更新所有相关 Ghost 子实例的优先级
                const instanceDate = task.date;
                const originalIdsToUpdate = [task.originalId, ...this.getAllDescendantIds(task.originalId, reminderData)];

                for (const oid of originalIdsToUpdate) {
                    const originalTask = reminderData[oid];
                    if (!originalTask) continue;

                    setRepeatInstanceOverride(originalTask, instanceDate, 'priority', priority);
                }

                await saveReminders(this.plugin, reminderData);
            } else {
                // 普通任务或原始重复事件，直接修改
                if (reminderData[task.id]) {
                    reminderData[task.id].priority = priority;

                    // 如果是重复事件，清除所有实例的优先级覆盖（因为修改主任务通常意味着重置/统一优先级，或者看具体需求，这里保持原有逻辑）
                    if (reminderData[task.id].repeat?.enabled && reminderData[task.id].repeat?.instances) {
                        Object.keys(reminderData[task.id].repeat.instances).forEach(date => {
                            if (getInstanceField(getRepeatInstanceState(reminderData[task.id], date), 'priority', undefined) !== undefined) {
                                setRepeatInstanceOverride(reminderData[task.id], date, 'priority', undefined);
                            }
                        });
                    }

                    await saveReminders(this.plugin, reminderData);
                } else {
                    // 任务不存在
                    return;
                }
            }
            // 防抖加载
            this.queueLoadTasks();
            // 保存成功后，分发更新事件（通知其他视图），但不请求重新加载当前视图（因为已经乐观更新了）
            this.dispatchReminderUpdate(true);

        } catch (error) {
            console.error("Failed to set priority:", error);
            showMessage(i18n("setPriorityFailedRestoring"));
            // 如果失败，强制重载以恢复正确状态
            await this.queueLoadTasks();
        }
    }

    // 复制块引用
    private async copyBlockRef(task: any) {
        try {
            const blockId = task.blockId;
            if (!blockId) {
                showMessage(i18n("cannotGetBlockId"));
                return;
            }

            const title = task.title || i18n("unnamedTask");
            const blockRef = `((${blockId} "${title}"))`;

            await platformUtils.writeText(blockRef);
            showMessage(i18n("blockRefCopied"));
        } catch (error) {
            console.error("Failed to copy block reference:", error);
            showMessage(i18n("copyBlockRefFailed"));
        }
    }

    // 显示绑定到块的对话框（支持绑定现有块或创建新文档并绑定）
    private showBindToBlockDialog(reminder: any, defaultTab: 'bind' | 'document' | 'heading' = 'heading') {
        const blockBindingDialog = new BlockBindingDialog(this.plugin, async (blockId: string) => {
            try {
                await this.bindReminderToBlock(reminder, blockId);
                showMessage(i18n("reminderBoundToBlock"));
                this.queueLoadTasks();
            } catch (error) {
                console.error("Failed to bind reminder to block:", error);
                showMessage(i18n("bindToBlockFailed"));
            }
        }, {
            defaultTab: defaultTab,
            defaultParentId: reminder.parentId,
            defaultProjectId: this.projectId, // 使用当前项目ID
            defaultCustomGroupId: reminder.customGroupId,
            reminder: reminder
        });
        blockBindingDialog.show();
    }



    /**
     * 将提醒绑定到指定的块（adapted from ReminderPanel）
     */
    private async bindReminderToBlock(reminder: any, blockId: string) {
        // 1. 乐观更新内存数据和 DOM
        const optimisticTask = this.tasks.find(t => t.id === reminder.id);
        if (optimisticTask) {
            optimisticTask.blockId = blockId;
        }

        const taskEl = this.container.querySelector(`.kanban-task[data-task-id="${reminder.id}"]`) as HTMLElement;
        if (taskEl) {
            const titleEl = taskEl.querySelector('.kanban-task-title') as HTMLElement;
            if (titleEl) {
                // 直接更新样式和行为，避免全量重绘导致的闪烁
                titleEl.style.color = 'var(--b3-protyle-inline-blockref-color)';
                titleEl.style.textDecoration = 'underline dotted';
                titleEl.style.cursor = 'pointer';
                titleEl.classList.add('ariaLabel'); titleEl.setAttribute('aria-label', i18n('clickToOpenBoundBlock', { title: reminder.title || i18n('noContentHint') }));

                const newTitleEl = titleEl.cloneNode(true) as HTMLElement;
                newTitleEl.addEventListener('click', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    this.openBlockTab(blockId);
                });
                titleEl.parentNode?.replaceChild(newTitleEl, titleEl);
            }
        }

        try {
            let reminderData = await this.getReminders();
            let reminderId = reminder.isRepeatInstance ? reminder.originalId : reminder.id;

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
                reminderData[reminderId].isQuickReminder = false; // 移除快速提醒标记

                await saveReminders(this.plugin, reminderData);

                // 将绑定的块添加项目ID属性 custom-task-projectId
                const projectId = reminderData[reminderId].projectId;
                if (projectId) {
                    const { addBlockProjectId } = await import('../../api');
                    await addBlockProjectId(blockId, projectId);
                }

                // 更新块的书签状态（添加⏰书签）
                await updateBindBlockAtrrs(blockId, this.plugin);
                // 防抖加载
                this.queueLoadTasks();
                // 触发更新事件
                this.dispatchReminderUpdate(true);


            } else {
                throw new Error(i18n("reminderMissing"));
            }
        } catch (error) {
            console.error("Failed to bind reminder to block:", error);
            // 失败时回滚/刷新
            this.queueLoadTasks();
            throw error;
        }
    }


    /**
     * 打开块标签页
     * @param blockId 块ID
     */
    private async openBlockTab(blockId: string) {
        try {
            openBlock(blockId);
        } catch (error) {
            console.error("Failed to open block:", error);

            // 询问用户是否删除无效的绑定
            await confirm(
                i18n("openBlockFailed"),
                i18n("deletedBlockUnbindConfirm"),
                async () => {
                    // 解除任务的块绑定
                    await this.unbindTaskFromBlock(blockId);
                },
                () => {
                    showMessage(i18n("openBlockFailed"));
                }
            );
        }
    }

    /**
     * 打开项目笔记
     * @param blockId 项目笔记的块ID
     */
    private async openProjectNote(blockId: string) {
        try {
            openBlock(blockId);
        } catch (error) {
            console.error("Failed to open project note:", error);
            showMessage(i18n("openProjectNoteFailed"));
        }
    }

    /**
     * 解除任务与块的绑定
     * @param blockId 块ID
     */
    private async unbindTaskFromBlock(blockId: string) {
        try {
            const reminderData = await this.getReminders();
            let unboundCount = 0;

            // 找到所有绑定到该块的任务并解除绑定
            Object.keys(reminderData).forEach(taskId => {
                const task = reminderData[taskId];
                if (task && task.blockId === blockId) {
                    delete task.blockId;
                    delete task.docId;
                    unboundCount++;
                }
            });

            if (unboundCount > 0) {
                await saveReminders(this.plugin, reminderData);

                // 触发更新事件
                this.dispatchReminderUpdate(true);

                showMessage(i18n("tasksBlockUnboundCount", { count: String(unboundCount) }));
                await this.queueLoadTasks();
            } else {
                showMessage(i18n("noRelatedTaskBindings"));
            }
        } catch (error) {
            console.error("Failed to unbind block:", error);
            showMessage(i18n("unbindBlockFailed"));
        }
    }

    /** 与任务侧栏共用长按手势：按住 220ms 进入可拖拽就绪态，移动即拖拽；持续按住 850ms 未明显移动弹出上下文菜单。 */
    private ensureMobileTaskDrag(): void {
        if (this.mobileTaskDrag) return;
        this.mobileTaskDrag = new LongPressTaskDrag(this.container, {
            getSource: target => {
                if (this.disposed || this.isLoading) return null;
                if (!target.closest || target.closest('button, input, textarea, select, [contenteditable="true"], [contenteditable=""], .reminder-item__progress-wrap')) return null;
                const link = target.closest('a, [data-type="a"], [data-href]');
                if (link && !link.classList.contains('reminder-item__title')) return null;
                const element = target.closest<HTMLElement>('.kanban-task[data-task-id]');
                if (!element || !this.container.contains(element)) return null;
                const task = this.getTaskFromElement(element);
                return task ? { element, task, title: task.title || '', draggable: !this.isMultiSelectMode } : null;
            },
            onStart: ({ element, task }) => {
                this.isDragging = true;
                this.draggedElement = element;
                this.draggedTask = task;
            },
            onMove: (task, point) => {
                const target = this.getMobileTaskDropTarget(task, point);
                if (target) {
                    this.updateIndicator(target.action === 'parent' ? 'parentChild' : 'sort', target.element,
                        target.action === 'parent' ? 'middle' : target.insertBefore ? 'top' : 'bottom', point);
                } else this.updateIndicator('none', null, null);
            },
            onDrop: (task, point) => { void this.handleMobileTaskDrop(task, point); },
            onEnd: () => {
                this.isDragging = false;
                this.draggedElement = null;
                this.draggedTask = null;
                this.stopDragScroll();
                this.clearDropZoneHighlights();
            },
            onContextMenu: ({ task }, point) => {
                if (this.disposed || this.isLoading) return;
                if (this.isMultiSelectMode) {
                    if (!this.selectedTaskIds.has(task.id)) {
                        this.toggleTaskSelection(task.id, true);
                    }
                    this.lastClickedTaskId = task.id;
                    void this.showBatchContextMenu(point);
                    return;
                }
                if (task.isSubscribed && !isWritableSubscriptionType(task.subscriptionType)) {
                    this.showSubscribedTaskContextMenu(point, task);
                    return;
                }
                void this.showTaskContextMenu(point, task);
            },
            autoScroll: (point, elapsed) => this.scrollMobileTaskDrag(point, elapsed),
            dragDelayMs: 220,
            contextMenuDelayMs: 850,
        });
    }

    private getMobileTaskDropTarget(task: any, point: TaskDragPoint) {
        if (this.disposed || this.isLoading || this.isMultiSelectMode) return null;
        const element = document.elementFromPoint(point.clientX, point.clientY)
            ?.closest<HTMLElement>('.kanban-task[data-task-id]');
        if (!element || !this.container.contains(element)) return null;
        // 松手时重新读取当前任务，避免使用刷新、删除之前的对象。
        const source = this.tasks.find(item => item.id === task.id);
        const target = this.getTaskFromElement(element);
        if (!source || !target || source.id === target.id || this.isDescendant(target, source)) return null;
        const rect = element.getBoundingClientRect();
        const edge = point.clientY <= rect.top + rect.height * 0.2 || point.clientY >= rect.bottom - rect.height * 0.2;
        const insertBefore = point.clientY < rect.top + rect.height / 2;
        const involvesDida = this.involvesDidaTask(source, target);
        const canChangeLocalRelation = !source.isSubscribed && !target.isSubscribed && !source.isRepeatInstance && !target.isRepeatInstance;
        if (!edge && (canChangeLocalRelation || involvesDida) && this.canSetAsParentChild(source, target)) {
            return { source, target, element, insertBefore, action: 'parent' as const };
        }
        if (!edge && involvesDida) return null;
        if (edge && canChangeLocalRelation && this.canBecomeSiblingOf(source, target)) {
            return { source, target, element, insertBefore, action: 'sibling' as const };
        }
        const targetStatus = this.kanbanMode === 'custom'
            ? element.closest<HTMLElement>('.custom-status-group')?.dataset.status
            : this.getTaskStatus(target);
        const structuralChange = (!source.isSubscribed || isWritableSubscriptionType(source.subscriptionType)) && (
            (targetStatus && targetStatus !== this.getTaskStatus(source)) ||
            target.customGroupId !== source.customGroupId ||
            (target.priority || 'none') !== (source.priority || 'none') ||
            target.parentId !== source.parentId
        );
        if (this.canDropForSort(source, target) || structuralChange) {
            return { source, target, element, insertBefore, action: 'sort' as const };
        }
        return null;
    }

    private async handleMobileTaskDrop(task: any, point: TaskDragPoint): Promise<void> {
        const drop = this.getMobileTaskDropTarget(task, point);
        if (!drop) return;
        try {
            if (drop.action === 'parent') {
                await this.setParentChildRelation(drop.source, drop.target);
                showMessage(i18n('taskSetAsSubtask', { childTitle: drop.source.title, parentTitle: drop.target.title }));
            } else if (drop.action === 'sibling') {
                await this.handleBecomeSiblingDrop(drop.source, drop.target, { clientY: point.clientY, target: drop.element });
            } else {
                await this.reorderTasks(drop.source, drop.target, drop.insertBefore);
            }
        } catch (error) {
            console.error('Failed to move task by touch:', error);
            showMessage(i18n('moveTaskFailed'));
        }
    }

    /** 按实际命中的滚动层级处理纵向列表及横向看板，手指停住时也继续滚动。 */
    private scrollMobileTaskDrag(point: TaskDragPoint, elapsed: number): boolean {
        let element = document.elementFromPoint(point.clientX, point.clientY) as HTMLElement | null;
        if (!element || !this.container.contains(element)) return false;
        let scrolled = false;
        let movedX = false, movedY = false;
        while (element) {
            const rect = element.getBoundingClientRect();
            const style = getComputedStyle(element);
            for (const axis of ['x', 'y'] as const) {
                if (axis === 'x' ? movedX : movedY) continue;
                const overflow = axis === 'x' ? style.overflowX : style.overflowY;
                if (overflow !== 'auto' && overflow !== 'scroll') continue;
                const start = axis === 'x' ? rect.left : rect.top;
                const end = axis === 'x' ? rect.right : rect.bottom;
                const position = axis === 'x' ? point.clientX : point.clientY;
                const edge = Math.min(50, (end - start) / 3);
                if (edge <= 0 || position < start || position > end) continue;
                const speed = position < start + edge ? -12 * (1 - (position - start) / edge)
                    : position > end - edge ? 12 * (1 - (end - position) / edge) : 0;
                const property = axis === 'x' ? 'scrollLeft' : 'scrollTop';
                const previous = element[property];
                element[property] += speed * elapsed / 16;
                if (element[property] !== previous) {
                    scrolled = true;
                    if (axis === 'x') movedX = true;
                    else movedY = true;
                }
            }
            if (element === this.container) break;
            element = element.parentElement;
        }
        return scrolled;
    }

    /** 从卡片及所在分组获取当前任务信息。 */
    private getTaskFromElement(element: HTMLElement): any {
        const taskId = element.dataset.taskId;
        if (!taskId) return null;

        // Find the task in our tasks array
        const task = this.tasks.find(t => t.id === taskId);
        if (!task) return null;

        // Clone the task to avoid modifying the original
        const taskCopy = { ...task };

        // Extract customGroupId from DOM structure
        // Look for the closest custom-status-group element first
        const statusGroup = element.closest('.custom-status-group') as HTMLElement;
        if (statusGroup && statusGroup.dataset.groupId) {
            // In custom mode with status sub-groups
            const groupId = statusGroup.dataset.groupId;
            taskCopy.customGroupId = groupId === 'ungrouped' ? undefined : groupId;
        } else {
            // Look for the closest kanban-column element
            const column = element.closest('.kanban-column') as HTMLElement;
            if (column && column.dataset.groupId) {
                const groupId = column.dataset.groupId;
                taskCopy.customGroupId = groupId === 'ungrouped' ? undefined : groupId;
            }
        }

        return taskCopy;
    }

    private canDropForSort(draggedTask: any, targetTask: any): boolean {
        if (!draggedTask || !targetTask) return false;

        // 情况1：同级顶层任务之间排序
        if (!draggedTask.parentId && !targetTask.parentId) {
            // 允许跨优先级拖拽，后续在 reorderTasks 中会自动更新优先级
            return true;
        }

        // 情况2：子任务之间排序（同一个父任务下）
        if (draggedTask.parentId && targetTask.parentId) {
            return draggedTask.parentId === targetTask.parentId;
        }

        // 情况3：不允许顶层任务与子任务之间排序
        return false;
    }

    private involvesDidaTask(source: any, target: any): boolean {
        return source?.subscriptionType === 'dida' || target?.subscriptionType === 'dida';
    }

    /**
     * Checks if a dragged task can become a sibling of a target task.
     * This is true if the target is a subtask and the dragged task is not an ancestor of the target.
     * @param draggedTask The task being dragged
     * @param targetTask The drop target task
     * @returns boolean
     */
    private canBecomeSiblingOf(draggedTask: any, targetTask: any): boolean {
        if (!draggedTask || !targetTask) return false;
        if (this.involvesDidaTask(draggedTask, targetTask)) return false;

        // Either the target task must be a subtask, OR the dragged task is a subtask moving to top level.
        if (!targetTask.parentId && !draggedTask.parentId) return false;

        // Dragged task cannot be the same as the target task.
        if (draggedTask.id === targetTask.id) return false;

        // Dragged task cannot be the parent of the target task.
        if (draggedTask.id === targetTask.parentId) return false;

        // If dragged task is already a sibling, this case is handled by canDropForSort.
        if (draggedTask.parentId === targetTask.parentId) return false;

        // To prevent circular dependencies, the dragged task cannot be an ancestor of the target task.
        if (this.isDescendant(targetTask, draggedTask)) return false;

        return true;
    }

    /**
     * 检查是否可以设置父子任务关系
     * @param draggedTask 被拖拽的任务
     * @param targetTask 目标任务（潜在的父任务）
     * @returns 是否可以设置为父子关系
     */
    private canSetAsParentChild(draggedTask: any, targetTask: any): boolean {
        if (!draggedTask || !targetTask) return false;

        // 不能将任务拖拽到自己身上
        if (draggedTask.id === targetTask.id) return false;

        if ((draggedTask.isSubscribed || targetTask.isSubscribed) && !canSetDidaTaskParent(draggedTask, targetTask)) return false;

        // 如果两个任务都是子任务且属于同一个父任务，不显示父子关系提示
        // （应该显示排序提示）
        if (draggedTask.parentId && targetTask.parentId &&
            draggedTask.parentId === targetTask.parentId) {
            return false;
        }

        // 不能将父任务拖拽到自己的子任务上（防止循环依赖）
        if (this.isDescendant(targetTask, draggedTask)) return false;

        // 不能将任务拖拽到已经是其父任务的任务上
        if (draggedTask.parentId === targetTask.id) return false;

        return true;
    }

    /**
     * 检查 potential_child 是否是 potential_parent 的后代
     * @param potentialChild 潜在的子任务
     * @param potentialParent 潜在的父任务
     * @returns 是否是后代关系
     */
    private isDescendant(potentialChild: any, potentialParent: any): boolean {
        if (!potentialChild || !potentialParent) return false;

        let currentTask = potentialChild;
        const visited = new Set(); // 防止无限循环

        while (currentTask && currentTask.parentId && !visited.has(currentTask.id)) {
            visited.add(currentTask.id);

            if (currentTask.parentId === potentialParent.id) {
                return true;
            }

            // 查找父任务
            currentTask = this.tasks.find(t => t.id === currentTask.parentId);
        }

        return false;
    }

    /**
     * 统一的指示器更新方法，避免频繁的DOM操作导致闪烁
     * @param type 指示器类型
     * @param target 目标元素
     * @param position 位置
     * @param event 可选的拖拽事件
     */
    private updateIndicator(
        type: 'none' | 'sort' | 'parentChild',
        target: HTMLElement | null,
        position: 'top' | 'bottom' | 'middle' | null,
        event?: Pick<DragEvent, 'clientY'>
    ) {
        // 检查是否需要更新
        const needsUpdate = this.currentIndicatorType !== type ||
            this.currentIndicatorTarget !== target ||
            this.currentIndicatorPosition !== position;

        if (!needsUpdate) {
            return; // 状态没有改变，不需要更新
        }

        // 清除现有的所有指示器
        this.clearAllIndicators();

        // 更新状态
        this.currentIndicatorType = type;
        this.currentIndicatorTarget = target;
        this.currentIndicatorPosition = position;

        // 显示新的指示器
        switch (type) {
            case 'sort':
                if (target && event) {
                    this.createSortIndicator(target, event);
                }
                break;
            case 'parentChild':
                if (target && position === 'top') {
                    this.createParentChildIndicator(target, 'top');
                } else if (target) {
                    this.createParentChildIndicator(target);
                }
                break;
            case 'none':
            default:
                // 已经清除了所有指示器，无需额外操作
                break;
        }
    }

    /**
     * 清除所有指示器
     */
    private clearAllIndicators() {
        // 移除排序指示器
        this.container.querySelectorAll('.drop-indicator').forEach(indicator => indicator.remove());

        // 移除父子关系指示器
        this.container.querySelectorAll('.parent-child-indicator').forEach(indicator => indicator.remove());
        this.container.querySelectorAll('.parent-child-drop-target').forEach(el => {
            el.classList.remove('parent-child-drop-target');
        });

        // 重置position样式
        this.container.querySelectorAll('.kanban-task').forEach((el: HTMLElement) => {
            if (el.style.position === 'relative') {
                el.style.position = '';
            }
        });
    }

    /**
     * 创建排序指示器
     * @param element 目标元素
     * @param event 拖拽事件
     */
    private createSortIndicator(element: HTMLElement, event: Pick<DragEvent, 'clientY'>) {
        const rect = element.getBoundingClientRect();
        const midpoint = rect.top + rect.height / 2;

        const indicator = document.createElement('div');
        indicator.className = 'drop-indicator';
        indicator.style.cssText = `
            position: absolute;
            left: 0;
            right: 0;
            height: 2px;
            background-color: var(--b3-theme-primary);
            z-index: 1000;
            pointer-events: none;
            box-shadow: 0 0 4px var(--b3-theme-primary);
        `;

        element.style.position = 'relative';

        if (event.clientY < midpoint) {
            indicator.style.top = '-1px';
        } else {
            indicator.style.bottom = '-1px';
        }

        // 不再添加排序提示文字，只显示蓝色指示线
        element.appendChild(indicator);
    }

    /**
     * 创建父子任务指示器
     * @param element 目标元素
     */
    /**
     * 创建父子任务指示器，支持指定位置
     */
    private createParentChildIndicator(element: HTMLElement, _position: 'top' | 'middle' = 'middle') {
        element.classList.add('parent-child-drop-target');

    }

    /**
     * 处理父子任务拖拽放置
     * @param targetTask 目标任务（将成为父任务）
     */
    private async handleParentChildDrop(targetTask: any) {
        const childTask = this.draggedTask;
        if (!childTask) return;
        try {
            await this.setParentChildRelation(childTask, targetTask);
            showMessage(i18n("taskSetAsSubtask", { childTitle: childTask.title, parentTitle: targetTask.title }));
        } catch (error) {
            showMessage(i18n('setParentChildFailed'), 3000, 'error');
        }
    }

    /**
     * 设置任务的父子关系
     * @param childTask 子任务
     * @param parentTask 父任务
     */
    private async setParentChildRelation(childTask: any, parentTask: any) {
        try {
            if (this.involvesDidaTask(childTask, parentTask)) {
                await setDidaSubscriptionTaskParent(this.plugin, childTask, parentTask);
                this.reminderData = null;
                this.collapsedTasks.delete(parentTask.id);
                this.taskCollapseOverrides.set(parentTask.id, false);
                this.dispatchReminderUpdate(true);
                await this.queueLoadTasks();
                return;
            }
            const reminderData = await this.getReminders();

            if (!reminderData[childTask.id]) {
                throw new Error(i18n("subtaskMissing"));
            }

            if (!reminderData[parentTask.id]) {
                throw new Error(i18n("parentTaskNotExist"));
            }

            // 设置子任务的父任务ID
            reminderData[childTask.id].parentId = parentTask.id;

            // 子任务继承父任务的状态和分组
            const parentInDb = reminderData[parentTask.id];
            const childInDb = reminderData[childTask.id];
            const parentStatus = this.getTaskStatus(parentInDb);

            // 1. 继承状态
            if (parentStatus === 'completed') {
                if (!childInDb.completed) {
                    childInDb.kanbanStatus = 'completed';
                    childInDb.completed = true;
                    this.syncCustomProgressOnCompletion(childInDb, true);
                    childInDb.completedTime = getLocalDateTimeString(new Date());
                }
            } else {
                // 如果父任务未完成，子任务跟随父任务状态，并重置完成状态
                childInDb.kanbanStatus = parentStatus;
                if (childInDb.completed) {
                    childInDb.completed = false;
                    delete childInDb.completedTime;
                }
            }

            // 2. 继承分组
            if (childInDb.customGroupId !== parentInDb.customGroupId) {
                if (parentInDb.customGroupId === undefined) {
                    delete childInDb.customGroupId;
                } else {
                    childInDb.customGroupId = parentInDb.customGroupId;
                }
            }

            // 3. 继承项目 (新增)
            if (parentInDb.projectId) {
                childInDb.projectId = parentInDb.projectId;
            } else if (childInDb.projectId) {
                delete childInDb.projectId;
            }

            await saveReminders(this.plugin, reminderData);

            // 更新本地缓存
            const localChild = this.tasks.find(t => t.id === childTask.id);
            if (localChild) {
                localChild.parentId = parentTask.id;
                // 同步本地缓存状态
                if (parentStatus === 'completed') {
                    localChild.kanbanStatus = 'completed';
                    localChild.completed = true;
                    this.syncCustomProgressOnCompletion(localChild, true);
                    localChild.completedTime = getLocalDateTimeString(new Date());
                } else {
                    localChild.kanbanStatus = parentStatus;
                    localChild.completed = false;
                    delete localChild.completedTime;
                }
                // 同步本地缓存分组
                localChild.customGroupId = parentInDb.customGroupId;
                // 同步本地缓存项目 (新增)
                localChild.projectId = parentInDb.projectId;
            }

            this.dispatchReminderUpdate(true);

            // 父子关系改变会影响任务层级显示,需要重新加载
            // 但只在拖拽操作时使用防抖,避免频繁重载
            await this.queueLoadTasks();
        } catch (error) {
            console.error("Failed to set parent-child relationship:", error);
            throw error;
        }
    }

    /**
     * 解除任务的父子关系
     * @param childTask 子任务
     */
    private async unsetParentChildRelation(childTask: any) {
        try {
            const reminderData = await this.getReminders();

            if (!reminderData[childTask.id]) {
                throw new Error(i18n("taskNotExist"));
            }

            if (!childTask.parentId) {
                return; // 没有父任务，不需要解除关系
            }

            // 查找父任务的标题用于提示
            const parentTask = reminderData[childTask.parentId];
            const parentTitle = parentTask ? parentTask.title : i18n("unknownTask");

            // 移除父任务ID
            delete reminderData[childTask.id].parentId;

            await saveReminders(this.plugin, reminderData);

            // 更新本地缓存
            const localTask = this.tasks.find(t => t.id === childTask.id);
            if (localTask) {
                delete localTask.parentId;
            }

            this.dispatchReminderUpdate(true);


            // 解除父子关系会影响任务层级显示,需要重新加载
            // 使用防抖避免频繁重载
            await this.queueLoadTasks();
        } catch (error) {
            console.error("Failed to remove parent-child relationship:", error);
            showMessage(i18n("unlinkParentChildFailed"));
        }
    }

    private async handleSortDrop(targetTask: any, event: DragEvent) {
        if (!this.draggedTask) return;

        try {
            const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
            const midpoint = rect.top + rect.height / 2;
            const insertBefore = event.clientY < midpoint;

            // 如果是订阅任务且试图改变状态（KanbanStatus），则由于只读限制应阻止（除了同状态内的排序）
            // 但如果 reorderTasks 中处理了这些逻辑，我们直接调用

            // 不再进行乐观 DOM 更新；等待后端保存并由 reorderTasks 在成功后更新 DOM
            await this.reorderTasks(this.draggedTask, targetTask, insertBefore);

        } catch (error) {
            console.error("Failed to handle drag-and-drop sorting:", error);
            showMessage(i18n("sortUpdateFailed") || "排序更新失败");
        }
    }

    /**
     * Handles the drop event for making a task a sibling of another and sorting it.
     * @param draggedTask The task that was dragged
     * @param targetTask The task that was the drop target
     * @param event The drop event
     */
    private async handleBecomeSiblingDrop(draggedTask: any, targetTask: any, event: Pick<DragEvent, 'clientY' | 'target'>) {
        if (!draggedTask || !targetTask) return;
        // If both are top level, it should have been handled by canDropForSort/handleSortDrop
        if (!targetTask.parentId && !draggedTask.parentId) return;

        try {
            const reminderData = await this.getReminders();
            const draggedTaskInDb = reminderData[draggedTask.id];
            if (!draggedTaskInDb) {
                throw new Error("Dragged task not found in data");
            }

            const newParentId = targetTask.parentId;

            // 1. Set/Clear parentId for the dragged task
            if (newParentId) {
                const parentTaskInDb = reminderData[newParentId];
                if (!parentTaskInDb) {
                    throw new Error("Parent task not found in data");
                }
                draggedTaskInDb.parentId = newParentId;

                // Sync group from parent
                try {
                    const parentGroup = parentTaskInDb.customGroupId === undefined ? null : parentTaskInDb.customGroupId;
                    if (parentGroup === null) {
                        delete draggedTaskInDb.customGroupId;
                    } else {
                        draggedTaskInDb.customGroupId = parentGroup;
                    }
                } catch (err) { }

                // Inherit status from parent
                const parentStatus = this.getTaskStatus(parentTaskInDb);
                if (!draggedTaskInDb.completed) {
                    draggedTaskInDb.kanbanStatus = (parentStatus === 'long_term' || parentStatus === 'short_term') ? parentStatus : 'doing';
                }
            } else {
                // Moving to top level - clear parentId
                delete draggedTaskInDb.parentId;

                // Inherit status and group from the target task (since we are placing it near it)
                const targetTaskInDb = reminderData[targetTask.id];
                if (targetTaskInDb) {
                    const targetStatus = this.getTaskStatus(targetTaskInDb);
                    if (!draggedTaskInDb.completed) {
                        if (targetStatus === 'completed') {
                            draggedTaskInDb.completed = true;
                            this.syncCustomProgressOnCompletion(draggedTaskInDb, true);
                            draggedTaskInDb.completedTime = getLocalDateTimeString(new Date());
                            draggedTaskInDb.kanbanStatus = 'completed';
                        } else {
                            draggedTaskInDb.kanbanStatus = targetStatus;
                        }
                    }
                    const targetGroup = targetTaskInDb.customGroupId === undefined ? null : targetTaskInDb.customGroupId;
                    if (targetGroup === null) delete draggedTaskInDb.customGroupId;
                    else draggedTaskInDb.customGroupId = targetGroup;
                }
            }

            // 3. Reorder siblings
            const siblingTasks = Object.values(reminderData)
                .filter((r: any) => r && r.projectId === this.projectId && r.parentId === newParentId && r.id !== draggedTask.id)
                .sort((a: any, b: any) => (a.sort || 0) - (b.sort || 0));

            const targetElement = event.target as HTMLElement;
            if (!targetElement) throw new Error("Event target is null");
            const taskElement = targetElement.closest('.kanban-task') as HTMLElement;
            if (!taskElement) throw new Error("Could not find task element");

            const rect = taskElement.getBoundingClientRect();
            const midpoint = rect.top + rect.height / 2;
            const insertBefore = event.clientY < midpoint;

            const targetIndex = siblingTasks.findIndex((t: any) => t.id === targetTask.id);
            const insertIndex = insertBefore ? targetIndex : targetIndex + 1;

            siblingTasks.splice(insertIndex, 0, draggedTaskInDb);
            siblingTasks.forEach((task: any, index: number) => {
                reminderData[task.id].sort = index * 10;
            });

            await saveReminders(this.plugin, reminderData);

            // 更新本地缓存的 sort 值，避免编辑时使用旧值
            siblingTasks.forEach((task: any) => {
                const localTask = this.tasks.find(t => t.id === task.id);
                if (localTask) {
                    localTask.sort = task.sort;
                }
            });

            // 依然要重新刷新DOM，避免乐观更新错误
            await this.queueLoadTasks();
            this.dispatchReminderUpdate(true);

        } catch (error) {
            console.error('Failed to set task as sibling and sort:', error);
            showMessage(i18n("moveTaskFailed"));
        }
    }

    /**
     * 处理重复实例的高级排序（收集所有任务和实例，统一排序）
     */
    private async handleAdvancedInstanceReorder(
        reminderData: any,
        draggedTask: any,
        targetTask: any,
        insertBefore: boolean,
        targetStatus?: string,
        targetGroup?: string | null,
        targetPriority: string = 'none',
        undo?: TaskActionUndo
    ): Promise<boolean> {
        try {
            const isDraggedInstance = draggedTask.isRepeatInstance && draggedTask.originalId;
            const isTargetInstance = targetTask.isRepeatInstance && targetTask.originalId;
            const recurringOriginalIds = new Set<string>();

            const draggedOriginalId = isDraggedInstance ? draggedTask.originalId : draggedTask.id;
            // 使用原始日期（从 ID 中提取），因为 date 可能已被修改
            const draggedInstanceDate = isDraggedInstance ? draggedTask.id.split('_').pop() : null;

            const targetOriginalId = isTargetInstance ? targetTask.originalId : targetTask.id;
            // 使用原始日期（从 ID 中提取），因为 date 可能已被修改
            const targetInstanceDate = isTargetInstance ? targetTask.id.split('_').pop() : null;
            const targetProjectIdForReorder = this.isAggregateView ? this.getTaskRealProjectId(targetTask) : this.projectId;

            // 收集该状态下所有任务；重复实例拖动排序统一落到原始任务
            const items: Array<{
                id: string;
                originalId: string;
                date?: string;
                sort: number;
                isInstance: boolean;
                status: string;
                group: string | null;
                priority: string;
            }> = [];
            const addedOriginalIds = new Set<string>();

            // 收集普通任务（属于当前项目、匹配目标状态/分组/优先级）
            Object.values(reminderData).forEach((task: any) => {
                if (!task || task.projectId !== targetProjectIdForReorder) return;
                if (task.parentId) return; // 只收集顶层任务
                if (task.repeat?.enabled) return; // 跳过重复任务模板，只收集实例

                const taskStatus = this.getTaskStatus(task);
                const taskGroup = task.customGroupId === undefined ? null : task.customGroupId;
                const taskPriority = task.priority || 'none';

                // 匹配目标状态/分组/优先级
                const statusMatch = targetStatus === undefined || taskStatus === targetStatus;
                const groupMatch = targetGroup === undefined || taskGroup === targetGroup;
                const priorityMatch = taskPriority === targetPriority;

                if (statusMatch && groupMatch && priorityMatch) {
                    addedOriginalIds.add(task.id);
                    items.push({
                        id: task.id,
                        originalId: task.id,
                        sort: task.sort || 0,
                        isInstance: false,
                        status: taskStatus,
                        group: taskGroup,
                        priority: taskPriority
                    });
                }
            });

            // 收集重复实例，但排序条目只保留到原始任务粒度
            Object.values(reminderData).forEach((task: any) => {
                if (!task || !task.repeat?.enabled || !task.repeat?.instances) return;
                if (task.projectId !== targetProjectIdForReorder) return;

                Object.entries(task.repeat.instances).forEach(([date, mod]: [string, any]) => {
                    if (!mod) return;

                    const instStatus = getInstanceField(mod, 'kanbanStatus', this.getTaskStatus(task));
                    const instGroup = getInstanceField(mod, 'customGroupId', task.customGroupId === undefined ? null : task.customGroupId);
                    const instPriority = getInstanceField(mod, 'priority', task.priority || 'none');

                    // 匹配目标状态/分组/优先级
                    const statusMatch = targetStatus === undefined || instStatus === targetStatus;
                    const groupMatch = targetGroup === undefined || instGroup === targetGroup;
                    const priorityMatch = instPriority === targetPriority;

                    if (statusMatch && groupMatch && priorityMatch && !addedOriginalIds.has(task.id)) {
                        addedOriginalIds.add(task.id);
                        items.push({
                            id: task.id,
                            originalId: task.id,
                            date: date,
                            sort: task.sort || 0,
                            isInstance: false,
                            status: instStatus,
                            group: instGroup,
                            priority: instPriority
                        });
                    }
                });
            });

            // 确保拖拽项在列表中
            const draggedFullId = draggedOriginalId;
            const draggedExists = items.some(item => item.id === draggedFullId);
            if (!draggedExists) {
                const sort = reminderData[draggedOriginalId]?.sort || 0;
                items.push({
                    id: draggedFullId,
                    originalId: draggedOriginalId,
                    date: draggedInstanceDate || undefined,
                    sort: sort,
                    isInstance: false,
                    status: targetStatus || this.getTaskStatus(draggedTask),
                    group: targetGroup !== undefined ? targetGroup : (draggedTask.customGroupId === undefined ? null : draggedTask.customGroupId),
                    priority: targetPriority
                });
            }

            // 确保目标项在列表中
            const targetFullId = targetOriginalId;
            const targetExists = items.some(item => item.id === targetFullId);
            if (!targetExists) {
                const sort = reminderData[targetOriginalId]?.sort || 0;
                items.push({
                    id: targetFullId,
                    originalId: targetOriginalId,
                    date: targetInstanceDate || undefined,
                    sort: sort,
                    isInstance: false,
                    status: targetStatus || this.getTaskStatus(targetTask),
                    group: targetGroup !== undefined ? targetGroup : (targetTask.customGroupId === undefined ? null : targetTask.customGroupId),
                    priority: targetPriority
                });
            }

            // 按 sort 排序
            items.sort((a, b) => a.sort - b.sort);

            // 找到目标索引和拖拽索引
            const targetIndex = items.findIndex(item => item.id === targetFullId);
            const draggedIndex = items.findIndex(item => item.id === draggedFullId);

            if (targetIndex === -1 || draggedIndex === -1) {
                console.error("Dragged or target task not found", { draggedFullId, targetFullId, items: items.map(i => i.id) });
                return false;
            }

            // 计算插入位置
            let insertIndex = insertBefore ? targetIndex : targetIndex + 1;

            // 重新排序
            const draggedItem = items[draggedIndex];
            items.splice(draggedIndex, 1);

            // 调整插入索引
            if (draggedIndex < insertIndex) {
                insertIndex--;
            }

            const validInsertIndex = Math.max(0, Math.min(insertIndex, items.length));
            items.splice(validInsertIndex, 0, draggedItem);

            // 更新排序值
            items.forEach((item, index) => {
                const newSort = index * 10;
                if (reminderData[item.originalId]) {
                    reminderData[item.originalId].sort = newSort;
                }
            });

            // 如果被拖拽的是实例，状态/优先级更新原始任务；分组仍保留实例级
            if (isDraggedInstance) {
                const original = reminderData[draggedOriginalId];
                if (original) {
                    const instanceCompletedTime = getLocalDateTimeString(new Date());
                    if (targetStatus !== undefined) {
                        const normalizedStatus = targetStatus === 'doing' ? 'doing' : targetStatus;
                        setRepeatInstanceOverride(original, draggedInstanceDate!, 'kanbanStatus', normalizedStatus);
                        setRepeatInstanceCompletion(original, draggedInstanceDate!, targetStatus === 'completed', instanceCompletedTime);
                    }
                    if (targetGroup !== undefined) setRepeatInstanceOverride(original, draggedInstanceDate!, 'customGroupId', targetGroup);
                    if (targetPriority !== undefined) {
                        original.priority = targetPriority;
                        if (original.repeat?.instances) {
                            Object.keys(original.repeat.instances).forEach(date => {
                                if (getInstanceField(getRepeatInstanceState(original, date), 'priority', undefined) !== undefined) {
                                    setRepeatInstanceOverride(original, date, 'priority', undefined);
                                }
                            });
                        }
                    }

                    // 递归更新 ghost 子任务
                    const originalIdsToUpdate = [draggedOriginalId, ...this.getAllDescendantIds(draggedOriginalId, reminderData)];
                    if (targetStatus !== undefined) {
                        originalIdsToUpdate.forEach((id) => recurringOriginalIds.add(id));
                    }

                    const parentTask = reminderData[draggedOriginalId];
                    let originalParentStatus = '';
                    if (parentTask) {
                        const parentInstState = getRepeatInstanceState(parentTask, draggedInstanceDate!);
                        const tempParentInst = {
                            ...parentTask,
                            isRepeatInstance: true,
                            originalId: parentTask.id,
                            date: draggedInstanceDate!,
                            kanbanStatus: getInstanceField(parentInstState, 'kanbanStatus', undefined),
                            completed: getInstanceField(parentInstState, 'completed', undefined)
                        };
                        originalParentStatus = this.getTaskStatus(tempParentInst);
                    }

                    for (const oid of originalIdsToUpdate) {
                        const originalTask = reminderData[oid];
                        if (!originalTask) continue;

                        let shouldUpdateStatus = (oid === draggedOriginalId);
                        if (!shouldUpdateStatus && targetStatus !== undefined) {
                            const subInstState = getRepeatInstanceState(originalTask, draggedInstanceDate!);
                            const isCompleted = isRepeatInstanceCompleted(originalTask, draggedInstanceDate!);
                            const tempSubInst = {
                                ...originalTask,
                                isRepeatInstance: true,
                                originalId: originalTask.id,
                                date: draggedInstanceDate!,
                                kanbanStatus: getInstanceField(subInstState, 'kanbanStatus', undefined),
                                completed: getInstanceField(subInstState, 'completed', undefined)
                            };
                            const originalItemStatus = this.getTaskStatus(tempSubInst);
                            if (targetStatus === 'abandoned') {
                                shouldUpdateStatus = !isCompleted;
                            } else {
                                shouldUpdateStatus = (originalItemStatus === originalParentStatus);
                            }
                        }

                        if (targetStatus !== undefined && shouldUpdateStatus) {
                            const normalizedStatus = targetStatus === 'doing' ? 'doing' : targetStatus;
                            setRepeatInstanceOverride(originalTask, draggedInstanceDate!, 'kanbanStatus', normalizedStatus);
                            setRepeatInstanceCompletion(originalTask, draggedInstanceDate!, targetStatus === 'completed', instanceCompletedTime);
                        }
                        if (targetGroup !== undefined) setRepeatInstanceOverride(originalTask, draggedInstanceDate!, 'customGroupId', targetGroup);
                        if (targetPriority !== undefined) {
                            originalTask.priority = targetPriority;
                            if (originalTask.repeat?.instances) {
                                Object.keys(originalTask.repeat.instances).forEach(date => {
                                    if (getInstanceField(getRepeatInstanceState(originalTask, date), 'priority', undefined) !== undefined) {
                                        setRepeatInstanceOverride(originalTask, date, 'priority', undefined);
                                    }
                                });
                            }
                        }
                    }
                }
            }

            // 如果被拖拽的是普通任务，直接更新其属性
            if (!isDraggedInstance && reminderData[draggedOriginalId]) {
                const task = reminderData[draggedOriginalId];
                if (targetStatus !== undefined) {
                    if (targetStatus === 'completed') {
                        task.completed = true;
                        this.syncCustomProgressOnCompletion(task, true);
                        task.completedTime = getLocalDateTimeString(new Date());
                    } else {
                        task.completed = false;
                        delete task.completedTime;
                        task.kanbanStatus = targetStatus;
                    }
                }
                if (targetGroup !== undefined) {
                    if (targetGroup === null) delete task.customGroupId;
                    else task.customGroupId = targetGroup;
                }
                if (targetPriority !== undefined) {
                    task.priority = targetPriority;
                }

                // 递归更新子任务
                const descIds = this.getAllDescendantIds(draggedOriginalId, reminderData);
                const parentTask = reminderData[draggedOriginalId];
                const originalParentStatus = parentTask ? this.getTaskStatus(parentTask) : '';

                for (const did of descIds) {
                    const desc = reminderData[did];
                    if (!desc) continue;

                    let shouldUpdateStatus = false;
                    if (targetStatus !== undefined) {
                        const originalItemStatus = this.getTaskStatus(desc);
                        if (targetStatus === 'abandoned') {
                            shouldUpdateStatus = !desc.completed;
                        } else {
                            shouldUpdateStatus = (originalItemStatus === originalParentStatus);
                        }
                    }

                    if (targetStatus !== undefined && shouldUpdateStatus) {
                        if (targetStatus === 'completed') {
                            desc.completed = true;
                            this.syncCustomProgressOnCompletion(desc, true);
                            desc.completedTime = getLocalDateTimeString(new Date());
                            desc.kanbanStatus = 'completed';
                        } else {
                            desc.completed = false;
                            delete desc.completedTime;
                            desc.kanbanStatus = targetStatus === 'doing' ? 'doing' : targetStatus;
                        }
                    }
                    if (targetGroup !== undefined) {
                        if (targetGroup === null) delete desc.customGroupId;
                        else desc.customGroupId = targetGroup;
                    }
                    if (targetPriority !== undefined) {
                        desc.priority = targetPriority;
                    }
                }
            }

            await (undo ? undo.save(reminderData) : saveReminders(this.plugin, reminderData));
            await this.refreshRecurringMobileNotifications(reminderData, recurringOriginalIds);

            // 更新本地缓存
            items.forEach(item => {
                this.tasks
                    .filter(t => t.id === item.id || t.originalId === item.originalId)
                    .forEach(localTask => {
                        localTask.sort = reminderData[item.originalId]?.sort ?? item.sort;
                        localTask.priority = reminderData[item.originalId]?.priority ?? localTask.priority;
                        localTask.completed = !!reminderData[item.originalId]?.completed;
                        localTask.completedTime = reminderData[item.originalId]?.completedTime;
                        localTask.kanbanStatus = reminderData[item.originalId]?.kanbanStatus ?? localTask.kanbanStatus;
                    });
            });

            this.dispatchReminderUpdate(true);

            // 尝试立即更新 DOM
            try {
                const domUpdated = this.reorderTasksDOM(draggedFullId, targetFullId, insertBefore);
                if (domUpdated) this.refreshTaskElement(draggedFullId);
            } catch (err) {
                // 忽略 DOM 更新错误
            }

            await this.queueLoadTasks();
            undo?.show(getTaskStatusUndoMessage(targetStatus));
            return true;
        } catch (err) {
            if (err instanceof DidaTransferCancelled) throw err;
            console.warn('Advanced instance reorder failed', err);
            return false;
        }
    }

    private async reorderTasks(draggedTask: any, targetTask: any, insertBefore: boolean): Promise<boolean> {
        try {
            const reminderData = await this.getReminders();
            const undo = this.getTaskStatus(draggedTask) !== this.getTaskStatus(targetTask)
                ? new TaskActionUndo(this.plugin, reminderData) : undefined;

            const draggedId = draggedTask.id;
            const targetId = targetTask.id;

            const draggedOriginalId = draggedTask.isRepeatInstance ? (draggedTask.originalId || draggedId) : draggedId;
            const targetOriginalId = targetTask.isRepeatInstance ? (targetTask.originalId || targetId) : targetId;

            // 同步置顶状态
            if (reminderData[draggedOriginalId] && reminderData[targetOriginalId]) {
                const targetPinned = !!reminderData[targetOriginalId].pinned;
                const draggedPinned = !!reminderData[draggedOriginalId].pinned;

                if (targetPinned !== draggedPinned) {
                    if (targetPinned) {
                        reminderData[draggedOriginalId].pinned = true;
                        draggedTask.pinned = true;
                    } else {
                        delete reminderData[draggedOriginalId].pinned;
                        draggedTask.pinned = false;
                    }
                }
            }

            let draggedTaskInDb = reminderData[draggedId];
            let targetTaskInDb = reminderData[targetId];

            // 支持对重复实例排序：如果被拖拽项或目标项为实例（有 originalId 且实例本身不在 reminderData 中），
            // 则将该实例的 sort 写入原始提醒的 repeat.instanceModifications[date].sort
            const handleInstanceReorder = async (): Promise<boolean> => {
                try {
                    // 处理被拖拽项为实例的情况
                    const isDraggedInstance = draggedTask.isRepeatInstance && draggedTask.originalId;
                    // 处理目标为实例的情况
                    const isTargetInstance = targetTask.isRepeatInstance && targetTask.originalId;

                    if (isDraggedInstance || isTargetInstance) {
                        // 获取目标状态/分组/优先级信息
                        let targetStatus: string | undefined;
                        let targetGroup: string | null | undefined;
                        let targetPriority: string = 'none';
                        const uiTargetStatus = this.getTaskStatus(targetTask);
                        const uiTargetGroup = targetTask.customGroupId === undefined ? null : targetTask.customGroupId;
                        const uiTargetPriority = targetTask.priority || 'none';

                        if (targetTaskInDb) {
                            targetStatus = uiTargetStatus;
                            targetGroup = uiTargetGroup;
                            targetPriority = uiTargetPriority;
                        } else if (isTargetInstance && reminderData[targetTask.originalId]) {
                            targetStatus = uiTargetStatus;
                            targetGroup = uiTargetGroup;
                            targetPriority = uiTargetPriority;
                        } else if (targetTask) {
                            targetStatus = uiTargetStatus;
                            targetGroup = uiTargetGroup;
                            targetPriority = uiTargetPriority;
                        }

                        // 使用改进的排序逻辑：收集所有相关任务（普通任务+实例），统一排序
                        const success = await this.handleAdvancedInstanceReorder(
                            reminderData,
                            draggedTask,
                            targetTask,
                            insertBefore,
                            targetStatus,
                            targetGroup,
                            targetPriority,
                            undo
                        );
                        if (success) return true;
                    }
                    return false;
                } catch (err) {
                    if (err instanceof DidaTransferCancelled) throw err;
                    console.warn('Instance reorder failed', err);
                    return false;
                }
            };

            // 如果任一端是实例，尝试实例排序处理（实例的排序信息存储在原始任务的 instanceModifications 中）
            if (draggedTask.isRepeatInstance || targetTask.isRepeatInstance) {
                const instHandled = await handleInstanceReorder();
                if (instHandled) return true;
            }

            if (!draggedTaskInDb || !targetTaskInDb) {
                throw new Error("Task not found in data");
            }

            // --- Subtask check logic moved early to prevent state changes ---
            const isSubtaskReorder = draggedTaskInDb.parentId && targetTaskInDb.parentId &&
                draggedTaskInDb.parentId === targetTaskInDb.parentId;

            if (isSubtaskReorder) {
                const parentId = draggedTaskInDb.parentId;
                const siblingTasks = Object.values(reminderData)
                    .filter((r: any) => r && r.parentId === parentId && r.id !== draggedId)
                    .sort((a: any, b: any) => (a.sort || 0) - (b.sort || 0));

                const targetIndex = siblingTasks.findIndex((t: any) => t.id === targetId);
                const insertIndex = insertBefore ? targetIndex : targetIndex + 1;

                const oldPriority = draggedTaskInDb.priority || 'none';
                const targetPriority = targetTaskInDb.priority || 'none';
                if (oldPriority !== targetPriority) {
                    draggedTaskInDb.priority = targetPriority;
                }

                siblingTasks.splice(insertIndex, 0, draggedTaskInDb);
                siblingTasks.forEach((task: any, index: number) => {
                    reminderData[task.id].sort = index * 10;
                });
                await (undo ? undo.save(reminderData) : saveReminders(this.plugin, reminderData));
                siblingTasks.forEach((task: any) => {
                    const localTask = this.tasks.find(t => t.id === task.id);
                    if (localTask) {
                        localTask.sort = task.sort;
                        localTask.priority = task.priority;
                    }
                });
                const oldStatus = this.getTaskStatus(draggedTaskInDb);
                const newStatus = this.getTaskStatus(targetTaskInDb);
                const oldGroup = (draggedTaskInDb.customGroupId === undefined) ? null : draggedTaskInDb.customGroupId;
                const newGroup = (targetTaskInDb.customGroupId === undefined) ? null : targetTaskInDb.customGroupId;

                // 仅在属于相同列/分组时执行乐观 DOM 排序，避免跨列拖拽时出现瞬间的状态错误（视觉重排）
                if (oldStatus === newStatus && oldGroup === newGroup) {
                    this.reorderTasksDOM(draggedId, targetId, insertBefore);
                }

                // 依然要重新刷新DOM，避免乐观更新错误
                await this.queueLoadTasks();
                this.dispatchReminderUpdate(true);
                undo?.show(getTaskStatusUndoMessage(newStatus));
                return true;
            }

            const oldStatus = this.getTaskStatus(draggedTaskInDb);
            const newStatus = this.getTaskStatus(targetTaskInDb);

            // 如果尝试通过拖拽改变状态，且任务未完成且任务日期为今天或已过，弹窗提示用户
            try {
                const today = getLogicalDateString();
                if (
                    oldStatus !== newStatus &&
                    !draggedTaskInDb.completed &&
                    draggedTaskInDb.date &&
                    compareDateStrings(this.getTaskLogicalDate(draggedTaskInDb.date, draggedTaskInDb.time), today) <= 0 &&
                    !this.isAbandonedStatus(newStatus)
                ) {
                    // 弹窗：取消 / 编辑任务时间
                    const dialog = new Dialog({
                        title: i18n("hintTitle"),
                        content: `
                            <div class="b3-dialog__content">
                                <p>${i18n("kanbanAutoDoingHint")}</p>
                                <p>${i18n("kanbanMoveOutDoingHint")}</p>
                            </div>
                            <div class="b3-dialog__action">
                                <button class="b3-button b3-button--cancel" id="cancelBtn">${i18n("cancel")}</button>
                                <button class="b3-button b3-button--primary" id="editBtn">${i18n("editTaskTime")}</button>
                            </div>
                        `,
                        width: "460px"
                    });

                    const choice = await new Promise<string>((resolve) => {
                        const cancelBtn = dialog.element.querySelector('#cancelBtn') as HTMLButtonElement;
                        const editBtn = dialog.element.querySelector('#editBtn') as HTMLButtonElement;

                        cancelBtn.addEventListener('click', () => { dialog.destroy(); resolve('cancel'); });
                        editBtn.addEventListener('click', () => { dialog.destroy(); resolve('edit'); });
                    });

                    if (choice === 'cancel') {
                        return false; // 中断移动
                    }
                    if (choice === 'edit') {
                        await this.editTask(draggedTaskInDb);
                        return false; // 中断，等待用户编辑
                    }
                    // 如果选择 'force' 则继续后续逻辑并强制变更状态
                }
            } catch (err) {
                // 忽略日期解析错误，继续执行
            }


            // 如果当前为自定义分组看板模式，且目标任务所在分组与被拖拽任务不同，
            // 则将被拖拽任务移动到目标任务的分组（上下放置时也应修改分组）并在该分组内重新排序
            // 如果当前为自定义分组看板模式，且目标任务所在分组与被拖拽任务不同，
            // 则将被拖拽任务移动到目标任务的分组（上下放置时也应修改分组）并在该分组内重新排序
            if (this.kanbanMode === 'custom') {
                // --- 解析被拖拽任务的真实分组信息 ---
                // 普通看板：直接读 DB 中的 customGroupId
                // 聚合看板：DB 中存真实 groupId，但 task.customGroupId 是虚拟 ID，
                //           需通过 __realCustomGroupId / __realProjectId 获取真实值
                const draggedRealProjectId = this.isAggregateView
                    ? (this.getTaskRealProjectId(draggedTask) || this.getTaskRealProjectId(draggedTaskInDb))
                    : this.projectId;
                const draggedGroup = draggedTaskInDb.customGroupId === undefined ? null : draggedTaskInDb.customGroupId;

                // --- 解析目标任务的真实分组信息 ---
                // targetTask.customGroupId 在聚合看板中是虚拟 ID（agg_xxx_yyy），
                // 必须通过 aggregateGroupTargetMap 解析回真实的 { projectId, customGroupId }
                let actualTargetGroup: string | null;
                let actualTargetProjectId: string;
                if (this.isAggregateView) {
                    const virtualGroupId = targetTask.customGroupId;
                    const resolved = this.resolveAggregateGroupTarget(virtualGroupId);
                    if (resolved) {
                        actualTargetProjectId = resolved.projectId;
                        actualTargetGroup = resolved.customGroupId;  // 真实的原始 customGroupId（或 null）
                    } else {
                        // 无法解析时回退到真实字段
                        actualTargetProjectId = this.getTaskRealProjectId(targetTask) || draggedRealProjectId;
                        actualTargetGroup = this.getTaskRealCustomGroupId(targetTask);
                    }
                } else {
                    actualTargetProjectId = this.projectId;
                    actualTargetGroup = targetTask.customGroupId === undefined ? null : targetTask.customGroupId;
                }

                // 1. Update projectId if different (聚合看板跨项目拖拽)
                if (this.isAggregateView && draggedRealProjectId !== actualTargetProjectId) {
                    reminderData[draggedId].projectId = actualTargetProjectId;
                }

                // 2. Update Group if different
                if (draggedGroup !== actualTargetGroup) {
                    if (actualTargetGroup === null) {
                        delete reminderData[draggedId].customGroupId;
                    } else {
                        reminderData[draggedId].customGroupId = actualTargetGroup;
                    }
                }

                // 2. Update Status if different
                if (oldStatus !== newStatus) {
                    if (newStatus === 'completed') {
                        draggedTaskInDb.completed = true;
                        this.syncCustomProgressOnCompletion(draggedTaskInDb, true);
                        draggedTaskInDb.completedTime = getLocalDateTimeString(new Date());
                    } else {
                        draggedTaskInDb.completed = false;
                        delete draggedTaskInDb.completedTime;

                        // Update kanbanStatus based on newStatus
                        if (newStatus === 'long_term' || newStatus === 'short_term') {
                            draggedTaskInDb.kanbanStatus = newStatus;
                        } else if (newStatus === 'doing') {
                            draggedTaskInDb.kanbanStatus = 'doing';
                        }
                    }
                }

                // ... (priority update and sorting logic for custom mode) ...
                const oldPriority = draggedTaskInDb.priority || 'none';
                const targetPriority = targetTaskInDb.priority || 'none';
                let newPriority = oldPriority;

                if (oldPriority !== targetPriority) {
                    newPriority = targetPriority;
                    draggedTaskInDb.priority = newPriority;
                }

                // 注意：sourceList 和 targetList 都从 reminderData（DB 数据）中过滤，
                // reminderData 中的任务是原始数据，直接用 r.projectId 和 r.customGroupId 比对真实值。
                const matchesProjectAndGroupInDb = (r: any, projectId: string, groupId: string | null): boolean => {
                    if (r.projectId !== projectId) return false;
                    const rGroup = (r.customGroupId === undefined) ? null : r.customGroupId;
                    return rGroup === groupId;
                };

                let sourceList: any[] = [];
                // Source list cleanup - filter by BOTH group AND status
                if (draggedGroup !== actualTargetGroup || oldStatus !== newStatus || oldPriority !== newPriority
                    || (this.isAggregateView && draggedRealProjectId !== actualTargetProjectId)) {
                    sourceList = Object.values(reminderData)
                        .filter((r: any) => r && !r.parentId)
                        .filter((r: any) => matchesProjectAndGroupInDb(r, draggedRealProjectId, draggedGroup))
                        .filter((r: any) => {
                            // Filter by status as well
                            const rStatus = this.getTaskStatus(r);
                            return rStatus === oldStatus;
                        })
                        .filter((r: any) => r.id !== draggedId) // Exclude the dragged task
                        .sort((a: any, b: any) => (a.sort || 0) - (b.sort || 0));

                    sourceList.forEach((t: any, index: number) => {
                        reminderData[t.id].sort = index * 10;
                    });
                    // update local cache for source list
                    sourceList.forEach((task: any) => {
                        const localTask = this.tasks.find(t => t.id === task.id);
                        if (localTask) localTask.sort = task.sort;
                    });
                }

                // Target list update - filter by BOTH group AND status
                // 注意：被拖拽任务的 projectId/customGroupId 已在上面更新到 reminderData 中，
                // 所以这里 filter 时它已经属于目标分组，需排除后再插入
                const targetList = Object.values(reminderData)
                    .filter((r: any) => r && !r.parentId)
                    .filter((r: any) => matchesProjectAndGroupInDb(r, actualTargetProjectId, actualTargetGroup))
                    .filter((r: any) => {
                        // Filter by status as well (using the NEW status after update)
                        const rStatus = this.getTaskStatus(r);
                        return rStatus === newStatus;
                    })
                    .filter((r: any) => r.id !== draggedId)
                    .sort((a: any, b: any) => (a.sort || 0) - (b.sort || 0));


                // 在保存前，将相同的状态/分组更新级联到所有后代任务
                try {
                    const descendantIds = this.getAllDescendantIds(draggedId, reminderData);
                    for (const did of descendantIds) {
                        const desc = reminderData[did];
                        if (!desc) continue;
                        // 同步分组
                        if (actualTargetGroup === null) {
                            if (desc.customGroupId !== undefined) {
                                delete desc.customGroupId;
                            }
                        } else {
                            if (desc.customGroupId !== actualTargetGroup) {
                                desc.customGroupId = actualTargetGroup;
                            }
                        }
                        // 同步项目 ID（聚合看板跨项目时）
                        if (this.isAggregateView && desc.projectId !== actualTargetProjectId) {
                            desc.projectId = actualTargetProjectId;
                        }
                        // 同步状态
                        let shouldUpdateStatus = false;
                        const originalItemStatus = this.getTaskStatus(desc);
                        if (newStatus === 'abandoned') {
                            shouldUpdateStatus = !desc.completed;
                        } else {
                            shouldUpdateStatus = (originalItemStatus === oldStatus);
                        }

                        if (shouldUpdateStatus) {
                            if (newStatus === 'completed') {
                                if (!desc.completed) {
                                    desc.completed = true;
                                    this.syncCustomProgressOnCompletion(desc, true);
                                    desc.completedTime = getLocalDateTimeString(new Date());
                                    desc.kanbanStatus = 'completed';
                                }
                            } else {
                                if (desc.completed || desc.kanbanStatus !== newStatus) {
                                    desc.completed = false;
                                    delete desc.completedTime;
                                    desc.kanbanStatus = newStatus === 'doing' ? 'doing' : newStatus;
                                }
                            }
                        }
                        // 同步优先级
                        if (desc.priority !== newPriority) {
                            desc.priority = newPriority;
                        }

                    }
                } catch (err) {
                    console.warn('Cascade update for descendants failed', err);
                }

                const targetIndex = targetList.findIndex((t: any) => t.id === targetId);
                const insertIndex = insertBefore ? targetIndex : (targetIndex === -1 ? targetList.length : targetIndex + 1);

                targetList.splice(insertIndex, 0, reminderData[draggedId]);

                targetList.forEach((task: any, index: number) => {

                    reminderData[task.id].sort = index * 10;
                });

                await (undo ? undo.save(reminderData) : saveReminders(this.plugin, reminderData));

                // Update local cache for ALL tasks involved (to keep status/priority/sort in sync)
                [...sourceList, ...targetList].forEach((task: any) => {
                    const localTask = this.tasks.find(t => t.id === task.id);
                    if (localTask) {
                        localTask.sort = task.sort;
                        localTask.priority = task.priority;
                        localTask.kanbanStatus = task.kanbanStatus;
                        localTask.customGroupId = task.customGroupId;
                        localTask.completed = task.completed;
                        localTask.completedTime = task.completedTime;
                    }
                });

                // Also update local cache for descendants so UI updates immediately
                try {
                    const descendantIdsForDragged = this.getAllDescendantIds(draggedId, reminderData);
                    for (const did of descendantIdsForDragged) {
                        const rd = reminderData[did];
                        if (!rd) continue;
                        const localDesc = this.tasks.find(t => t.id === did);
                        if (localDesc) {
                            localDesc.customGroupId = rd.customGroupId === undefined ? undefined : rd.customGroupId;
                            localDesc.kanbanStatus = rd.kanbanStatus;
                            localDesc.completed = !!rd.completed;
                            localDesc.completedTime = rd.completedTime;
                            localDesc.milestoneId = rd.milestoneId;
                            localDesc.projectId = rd.projectId;
                            // update DOM element for the descendant
                            this.updateTaskElementDOM(did, { completed: localDesc.completed, kanbanStatus: localDesc.kanbanStatus, customGroupId: localDesc.customGroupId });
                        }
                    }
                } catch (err) { console.warn('Update local descendants failed', err); }

                // Optimistic DOM update
                const domUpdated = this.reorderTasksDOM(draggedId, targetId, insertBefore);

                // Refresh the dragged task's visual appearance to reflect changes in priority/status
                if (domUpdated) {
                    this.refreshTaskElement(draggedId);
                }

                // 依然要重新刷新DOM，避免乐观更新错误
                await this.queueLoadTasks();

                this.dispatchReminderUpdate(true);
                undo?.show(getTaskStatusUndoMessage(newStatus));
                return true;
            }

            // --- Fallback (Status Mode) Logic ---

            // 0. Update Custom Group if different (Enhanced Fallback)
            const draggedGroup = draggedTaskInDb.customGroupId === undefined ? null : draggedTaskInDb.customGroupId;
            const targetGroup = targetTaskInDb.customGroupId === undefined ? null : targetTaskInDb.customGroupId;
            if (draggedGroup !== targetGroup) {
                if (targetGroup === null) {
                    delete reminderData[draggedId].customGroupId;
                } else {
                    reminderData[draggedId].customGroupId = targetGroup;
                }
            }

            // ... (top level logic) ...
            const oldPriority = draggedTaskInDb.priority || 'none';
            const targetPriority = targetTaskInDb.priority || 'none';
            let newPriority = oldPriority;

            if (oldPriority !== targetPriority) {
                newPriority = targetPriority;
                draggedTaskInDb.priority = newPriority;
            }

            const targetProjectId = this.isAggregateView
                ? (targetTaskInDb.projectId || draggedTaskInDb.projectId || this.getDefaultProjectIdForCreate())
                : this.projectId;

            // --- Update Project (New) ---
            if (targetProjectId && draggedTaskInDb.projectId !== targetProjectId) {
                draggedTaskInDb.projectId = targetProjectId;
            }

            // --- Update status of dragged task (Enhanced) ---
            // NOTE: Do NOT clear parentId here. parentId should only be cleared in handleBecomeSiblingDrop
            // when the user explicitly drags a subtask to be a sibling of a non-same-parent task.
            // Clearing it here would incorrectly remove the parent-child relationship when a subtask
            // is dragged between status columns.
            if (oldStatus !== newStatus) {
                if (newStatus === 'completed') {
                    draggedTaskInDb.completed = true;
                    this.syncCustomProgressOnCompletion(draggedTaskInDb, true);
                    draggedTaskInDb.completedTime = getLocalDateTimeString(new Date());
                } else {
                    draggedTaskInDb.completed = false;
                    delete draggedTaskInDb.completedTime;

                    // Update kanbanStatus based on newStatus
                    if (newStatus === 'long_term' || newStatus === 'short_term') {
                        draggedTaskInDb.kanbanStatus = newStatus;
                    } else if (newStatus === 'doing') {
                        draggedTaskInDb.kanbanStatus = 'doing';
                    }
                }
            }

            let sourceList: any[] = [];

            // 将状态/分组的变更级联到后代
            try {
                const descendantIds = this.getAllDescendantIds(draggedId, reminderData);
                for (const did of descendantIds) {
                    const desc = reminderData[did];
                    if (!desc) continue;
                    // 分组
                    if (targetGroup === null) {
                        if (desc.customGroupId !== undefined) {
                            delete desc.customGroupId;
                        }
                    } else {
                        if (desc.customGroupId !== targetGroup) {
                            desc.customGroupId = targetGroup;
                        }
                    }
                    // 状态
                    if (oldStatus !== newStatus) {
                        let shouldUpdateStatus = false;
                        const originalItemStatus = this.getTaskStatus(desc);
                        if (newStatus === 'abandoned') {
                            shouldUpdateStatus = !desc.completed;
                        } else {
                            shouldUpdateStatus = (originalItemStatus === oldStatus);
                        }

                        if (shouldUpdateStatus) {
                            if (newStatus === 'completed') {
                                if (!desc.completed) {
                                    desc.completed = true;
                                    this.syncCustomProgressOnCompletion(desc, true);
                                    desc.completedTime = getLocalDateTimeString(new Date());
                                    desc.kanbanStatus = 'completed';
                                }
                            } else {
                                if (desc.completed || desc.kanbanStatus !== newStatus) {
                                    desc.completed = false;
                                    delete desc.completedTime;
                                    desc.kanbanStatus = newStatus === 'doing' ? 'doing' : newStatus;
                                }
                            }
                        }
                    }
                    // 同步项目 (新增)
                    // 同步项目 (新增)
                    if (targetProjectId && desc.projectId !== targetProjectId) {
                        desc.projectId = targetProjectId;
                    }

                    // 同步优先级
                    if (desc.priority !== newPriority) {
                        desc.priority = newPriority;
                    }
                }
            } catch (err) { console.warn('Cascade fallback failed', err); }
            // --- Reorder source list ---
            if (oldStatus !== newStatus || oldPriority !== newPriority) {
                sourceList = Object.values(reminderData)
                    .filter((r: any) => r && r.projectId === targetProjectId && !r.parentId && this.getTaskStatus(r) === oldStatus && (r.priority || 'none') === oldPriority && r.id !== draggedId)
                    .sort((a: any, b: any) => (a.sort || 0) - (b.sort || 0));

                sourceList.forEach((task: any, index: number) => {
                    reminderData[task.id].sort = index * 10;
                });
                // update local cache for source
                sourceList.forEach((task: any) => {
                    const localTask = this.tasks.find(t => t.id === task.id);
                    if (localTask) localTask.sort = task.sort;
                });
            }

            // --- Reorder target list ---
            const targetList = Object.values(reminderData)
                .filter((r: any) => r && r.projectId === targetProjectId && !r.parentId && this.getTaskStatus(r) === newStatus && (r.priority || 'none') === newPriority && r.id !== draggedId)
                .sort((a: any, b: any) => (a.sort || 0) - (b.sort || 0));

            const targetIndex = targetList.findIndex((t: any) => t.id === targetId);
            const insertIndex = insertBefore ? targetIndex : targetIndex + 1;
            targetList.splice(insertIndex, 0, draggedTaskInDb);
            targetList.forEach((task: any, index: number) => {
                reminderData[task.id].sort = index * 10;
            });
            console.log('[Kanban] handleSortDrop DB update:', { draggedId, newStatus, newPriority, targetProjectId: this.projectId });
            await (undo ? undo.save(reminderData) : saveReminders(this.plugin, reminderData));

            // Update local cache for ALL tasks involved
            [...sourceList, ...targetList].forEach((task: any) => {
                const localTask = this.tasks.find(t => t.id === task.id);
                if (localTask) {
                    localTask.sort = task.sort;
                    localTask.priority = task.priority;
                    localTask.kanbanStatus = task.kanbanStatus;
                    localTask.customGroupId = task.customGroupId;
                    localTask.completed = task.completed;
                    localTask.completedTime = task.completedTime;
                }
            });

            // Also update local cache for descendants so UI updates immediately (fallback branch)
            try {
                const descendantIdsForDragged = this.getAllDescendantIds(draggedId, reminderData);
                for (const did of descendantIdsForDragged) {
                    const rd = reminderData[did];
                    if (!rd) continue;
                    const localDesc = this.tasks.find(t => t.id === did);
                    if (localDesc) {
                        localDesc.customGroupId = rd.customGroupId === undefined ? undefined : rd.customGroupId;
                        localDesc.kanbanStatus = rd.kanbanStatus;
                        localDesc.completed = !!rd.completed;
                        localDesc.completedTime = rd.completedTime;
                        localDesc.milestoneId = rd.milestoneId;
                        localDesc.projectId = rd.projectId;
                        this.updateTaskElementDOM(did, { completed: localDesc.completed, kanbanStatus: localDesc.kanbanStatus, customGroupId: localDesc.customGroupId });
                    }
                }
            } catch (err) { console.warn('Update local descendants (fallback) failed', err); }

            // 尝试直接更新DOM(乐观更新)，随后重新加载以避免状态错误
            const domUpdated = this.reorderTasksDOM(draggedId, targetId, insertBefore);
            if (domUpdated) {
                // Refresh the dragged task's visual appearance
                this.refreshTaskElement(draggedId);
            }
            // 依然要重新刷新DOM，避免乐观更新错误
            await this.queueLoadTasks();

            this.dispatchReminderUpdate(true);

            undo?.show(getTaskStatusUndoMessage(newStatus));
            return true;
        } catch (error) {
            if (error instanceof DidaTransferCancelled) return false;
            console.error("Failed to reorder tasks:", error);
            throw error;
        }
    }

    /**
     * 递归收集指定父任务的所有直接子任务和后代，保持原有的任务顺序。
     * 返回一个按层级组织的节点数组，节点包含 task 对象和 level。
     */
    private collectChildrenRecursively(parentId: string): Array<{ task: any; level: number }> {
        const result: Array<{ task: any; level: number }> = [];

        const children = this.tasks.filter(t => t.parentId === parentId);

        const walk = (items: any[], level: number) => {
            for (const it of items) {
                result.push({ task: it, level });
                const sub = this.tasks.filter(t => t.parentId === it.id);
                if (sub && sub.length > 0) {
                    walk(sub, level + 1);
                }
            }
        };

        walk(children, 0);
        return result;
    }

    /**
     * 编辑周期任务的单个实例
     */
    private async editInstanceReminder(task: any) {
        try {
            const reminderData = await this.getReminders();
            const originalReminder = reminderData[task.originalId];

            if (!originalReminder) {
                showMessage(i18n("originalRepeatEventNotExist"));
                return;
            }

            // 从 instanceId (格式: originalId_YYYY-MM-DD) 中提取原始生成日期
            const originalInstanceDate = (() => {
                if (!task.id) return task.date;
                const lastUnderscoreIndex = task.id.lastIndexOf('_');
                return lastUnderscoreIndex >= 0 ? task.id.substring(lastUnderscoreIndex + 1) : task.date;
            })();

            // 检查实例级别的修改（包括备注）
            const instanceState = getRepeatInstanceState(originalReminder, originalInstanceDate);

            // 创建实例数据，包含当前实例的特定信息
            const instanceData = {
                ...originalReminder,
                id: task.id,
                title: getInstanceField(instanceState, 'title', originalReminder.title),
                date: task.date,
                endDate: task.endDate,
                time: task.time,
                endTime: task.endTime,
                ...resolveExpandedInstanceNoteFields(originalReminder, instanceState, originalInstanceDate),
                priority: getInstanceField(instanceState, 'priority', originalReminder.priority || 'none'),
                projectId: getInstanceField(instanceState, 'projectId', originalReminder.projectId),
                customGroupId: getInstanceField(instanceState, 'customGroupId', originalReminder.customGroupId),
                milestoneId: getInstanceField(instanceState, 'milestoneId', originalReminder.milestoneId),
                kanbanStatus: getInstanceField(instanceState, 'kanbanStatus', originalReminder.kanbanStatus),
                reminderTimes: getInstanceField(instanceState, 'reminderTimes', originalReminder.reminderTimes),
                estimatedPomodoroDuration: getInstanceField(instanceState, 'estimatedPomodoroDuration', originalReminder.estimatedPomodoroDuration),
                treatStartDateAsDeadline: getInstanceField(instanceState, 'treatStartDateAsDeadline', originalReminder.treatStartDateAsDeadline),
                isInstance: true,
                originalId: task.originalId,
                instanceDate: originalInstanceDate  // 使用原始生成日期而非当前显示日期
            };

            // 优化：只通过 reminderUpdated 事件触发刷新，避免重复更新
            // 事件监听器会调用 queueLoadTasks() 进行防抖刷新
            const callback = async () => {
                // 清除缓存，确保 queueLoadTasks 能读取到最新的实例完成时间
                this.reminderData = null;
                await this.queueLoadTasks();
                this.dispatchReminderUpdate(true);
            };

            const editDialog = new QuickReminderDialog(
                undefined,
                undefined,
                callback,
                undefined,
                {
                    mode: 'edit',
                    reminder: instanceData,
                    plugin: this.plugin,
                    eventSource: this.kanbanInstanceId,
                    isInstanceEdit: true,
                    hideProjectSelector: false,
                    allowedProjectIds: this.isAggregateView ? this.aggregateProjectIds : undefined // 聚合看板只显示包含的项目
                }
            );
            editDialog.show();
        } catch (error) {
            console.error("Failed to open instance edit dialog:", error);
            showMessage(i18n("openEditDialogFailed"));
        }
    }

    /**
     * 删除周期任务的单个实例
     */
    private async deleteInstanceOnly(task: any) {
        await confirm(
            i18n('deleteThisInstance'),
            i18n('confirmDeleteInstanceOf', { title: task.title, date: task.date }),
            async () => {
                // --- Optimistic UI Update ---
                try {
                    const el = this.container.querySelector(`[data-task-id="${task.id}"]`);
                    if (el) el.remove();
                    this.tasks = this.tasks.filter(t => t.id !== task.id);
                } catch (e) {
                    console.error("Optimistic UI update failed (instance):", e);
                }
                // -----------------------------

                try {
                    const originalId = task.originalId;
                    const instanceDate = task.date;

                    // 将当前日期添加到 excludeDates（适用于普通重复实例和 ghost 子任务）
                    const undo = await this.addExcludedDate(originalId, instanceDate);

                    // 如果该实例绑定了块或文档，更新块属性（忽略错误）
                    if (task.blockId || task.docId) {
                        try {
                            await updateBindBlockAtrrs(task.blockId || task.docId, this.plugin);
                        } catch (err) {
                            console.warn("Failed to update block bookmark for deleted instance:", err);
                        }
                    }

                    undo.show(i18n("instanceDeleted"));
                    this.dispatchReminderUpdate(true);
                } catch (error) {
                    console.error("Failed to delete recurring instance:", error);
                    showMessage(i18n("deleteInstanceFailed"));
                    await this.loadTasks();
                }
            }
        );
    }

    /**
     * 为原始周期事件添加排除日期（适用于普通重复实例和 ghost 子任务）
     */
    private async addExcludedDate(originalId: string, excludeDate: string): Promise<TaskActionUndo> {
        const reminderData = await this.getReminders();
        return saveExcludedTaskInstance(this.plugin, reminderData, originalId, excludeDate);
    }

    /**
     * 根据父任务ID生成多级 Markdown 列表文本数组，每行为一行 Markdown。
     * 对于绑定块的任务，使用 siyuan://blocks/<id> 格式的链接。
     */
    private buildMarkdownListFromChildren(parentId: string): string[] {
        const nodes = this.collectChildrenRecursively(parentId);
        if (!nodes || nodes.length === 0) return [];

        const lines: string[] = [];
        for (const node of nodes) {
            const indent = '  '.repeat(node.level);
            const t = node.task;
            let title = t.title || i18n("unnamedTask");
            if (t.blockId || t.docId) {
                // 使用思源块链接
                const targetId = t.blockId || t.docId;
                title = `[${title}](siyuan://blocks/${targetId})`;
            }
            lines.push(`${indent}- ${title}`);
        }
        return lines;
    }
    /**
     * 触发reminderUpdated事件，带源标识
     * @param skipSelfUpdate 是否跳过自己的更新（默认true）
     */
    private extractSiYuanBlockIds(value: unknown): string[] {
        if (typeof value !== 'string' || !value) return [];
        const matches = value.match(/\b\d{14}-[a-z0-9]{7}\b/gi) || [];
        return [...new Set(matches)];
    }

    public bindProjectTabDropTarget(header?: HTMLElement) {
        this.unbindProjectTabDropTarget();
        // 聚合页签没有唯一目标项目，仍通过看板中的具体项目分组接收任务。
        if (this.disposed || !header || this.isAggregateView) return;
        const controller = new AbortController();
        this.projectTabDropController = controller;
        const isTaskDrag = (event: DragEvent) => this.canCreateTask &&
            event.dataTransfer?.types.includes('application/vnd.siyuan.kanban-task-move');
        header.addEventListener('dragover', event => {
            if (!isTaskDrag(event)) return;
            event.preventDefault();
            event.stopPropagation();
            event.dataTransfer!.dropEffect = 'move';
            header.classList.add('kanban-project-tab-drop-active');
        }, { signal: controller.signal });
        header.addEventListener('dragleave', event => {
            if (!header.contains(event.relatedTarget as Node)) {
                header.classList.remove('kanban-project-tab-drop-active');
            }
        }, { signal: controller.signal });
        header.addEventListener('drop', async event => {
            if (!isTaskDrag(event)) return;
            event.preventDefault();
            event.stopPropagation();
            header.classList.remove('kanban-project-tab-drop-active');
            const taskIds = this.getDroppedTaskIds(event.dataTransfer!);
            if (taskIds.length) {
                await this.batchUpdateTasks(taskIds, { projectId: this.projectId });
            }
        }, { signal: controller.signal });
        controller.signal.addEventListener('abort', () => header.classList.remove('kanban-project-tab-drop-active'));
    }

    public unbindProjectTabDropTarget() {
        this.projectTabDropController?.abort();
        this.projectTabDropController = undefined;
    }

    private getDroppedTaskIds(dataTransfer: DataTransfer): string[] {
        for (const type of ['application/vnd.siyuan.kanban-tasks', 'application/vnd.siyuan.kanban-task-move']) {
            const raw = dataTransfer.getData(type);
            if (!raw) continue;
            try {
                const ids = JSON.parse(raw);
                if (Array.isArray(ids)) return [...new Set(ids.filter(id => typeof id === 'string' && id.length > 0))];
            } catch { /* 忽略无效拖拽数据，继续尝试兼容格式。 */ }
        }
        try {
            const payload = JSON.parse(dataTransfer.getData('application/x-reminder') || 'null');
            if (typeof payload?.id === 'string' && payload.id) return [payload.id];
        } catch { /* 普通文本和思源文档块仍由原有路径处理。 */ }
        return [];
    }

    private isTaskDrag(dataTransfer: DataTransfer | null): boolean {
        return !!dataTransfer?.types.some(type => [
            'application/vnd.siyuan.kanban-tasks',
            'application/vnd.siyuan.kanban-task-move',
            'application/x-reminder',
            'text/plain',
        ].includes(type));
    }

    private async handleDrop(event: DragEvent, status: string, customGroupId: string | null = null, options?: { targetTask?: any, insertBefore?: boolean }) {
        event.preventDefault();
        event.stopPropagation();

        const dt = event.dataTransfer;
        if (!dt) return;

        // 跨看板拖到任务卡片上也进入这里；任务 ID 应更新现有任务，而不是按文档块新建。
        const taskIds = this.getDroppedTaskIds(dt);
        if (taskIds.length) {
            if (!this.canCreateTask || (options?.targetTask && taskIds.includes(options.targetTask.id))) return;
            const reminderData = await this.getReminders();
            const sourceTask = this.findOrCreateUiTask(taskIds[0], reminderData);
            const updates = await this.buildCustomGroupDropUpdates(sourceTask, customGroupId);
            updates.kanbanStatus = status;
            const sort = options?.targetTask
                ? this.calculateAdjacentInsertSort(options.targetTask, !!options.insertBefore, reminderData)
                : undefined;
            const sortStep = sort !== undefined && options?.targetTask
                ? Math.abs(this.getTaskSortValue(options.targetTask) - sort) / (taskIds.length + 1)
                : undefined;
            await this.batchUpdateTasks(taskIds, { ...updates, sort, sortStep });
            return;
        }

        let blockIds: string[] = [];
        const types = Array.from(dt.types);

        // helper to extract IDs from dragElement for file drops (handling multi-select)
        const getIdsFromDragElement = () => {
            const ele: HTMLElement = (window as any).siyuan?.dragElement;
            if (ele && ele.innerText) {
                const blockIdStr = ele.innerText;
                return blockIdStr.split(',').map(id => id.trim()).filter(id => id && id !== '/');
            }
            return [];
        };

        const gutterType = types.find(t => t.startsWith(Constants.SIYUAN_DROP_GUTTER));
        if (gutterType) {
            // 思源 1d9589e363 起将 data 改为合法 JSON，但实际选中块 ID 仍编码在 MIME 类型中。
            // 始终优先解析 MIME，避免 JSON.parse 成功后因 payload 不含 id 而丢失拖动块。
            const meta = gutterType.replace(Constants.SIYUAN_DROP_GUTTER, '');
            const info = meta.split('\u200b'); // ZWSP
            if (info.length >= 3) {
                blockIds = this.extractSiYuanBlockIds(info[2]);
            }

            const data = dt.getData(gutterType) || dt.getData(Constants.SIYUAN_DROP_GUTTER);
            if (blockIds.length === 0 && data) {
                try {
                    const parsed = JSON.parse(data);
                    if (Array.isArray(parsed)) {
                        blockIds = parsed.map(item => item.id);
                    } else if (parsed && parsed.id) {
                        blockIds = [parsed.id];
                    }
                } catch (e) {
                    blockIds = this.extractSiYuanBlockIds(data);
                    if (blockIds.length === 0) {
                        console.error('Parse SIYUAN_DROP_GUTTER failed', e);
                    }
                }
            }
        } else if (types.includes(Constants.SIYUAN_DROP_FILE)) {
            // 优先尝试从 dragElement 获取ID，这对于多选拖拽更可靠
            const idsFromEle = getIdsFromDragElement();
            if (idsFromEle.length > 0) {
                blockIds = idsFromEle;
            } else {
                const data = dt.getData(Constants.SIYUAN_DROP_FILE);
                if (data) {
                    try {
                        const parsed = JSON.parse(data);
                        if (Array.isArray(parsed)) {
                            blockIds = parsed.map(item => item.id || item);
                        } else if (parsed && parsed.id) {
                            blockIds = [parsed.id];
                        } else {
                            if (typeof parsed === 'string') blockIds = [parsed];
                        }
                    } catch (e) {
                        blockIds = [data];
                    }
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

        if (blockIds.length > 0) {
            // Calculate sort order if dropping onto a target task
            let targetSortPercentage = 0; // default for no target
            let useSort = false;
            let targetPriority = 'none';

            if (options?.targetTask) {
                const targetTask = options.targetTask;
                // If dropping onto a task, we might want to adopt its priority if it's not the default
                if (targetTask.priority && targetTask.priority !== 'none') {
                    targetPriority = targetTask.priority;
                }

                const reminderData = await this.getReminders();
                const calculatedSort = this.calculateAdjacentInsertSort(targetTask, !!options.insertBefore, reminderData);
                if (calculatedSort !== undefined) {
                    targetSortPercentage = calculatedSort;
                    useSort = true;
                }
            }

            // Iterate and add/update
            // If multiple items, we need to distribute their sort values so they appear in order
            let currentSort = useSort ? targetSortPercentage : 0;
            // sort 值始终按从小到大表示从前到后，拖拽/插入只修改 sort，不影响当前排序方式。
            const sortStep = 10;

            // Reverse blockIds if we are inserting 'before' in DESC mode or 'after' in ASC mode?
            // Dragging multiple items usually keeps their relative order.
            // If we calculate `currentSort` as the starting point, we should increment/decrement for subsequent items.

            for (let i = 0; i < blockIds.length; i++) {
                const id = blockIds[i];
                const itemSort = useSort ? (currentSort + (i * sortStep)) : undefined; // distribute
                await this.addItemByBlockId(id, status, customGroupId, itemSort, targetPriority);
            }
            // Explicitly reload to ensure UI reflects new tasks
            this.dispatchReminderUpdate(true);

            // Immediate UI update sequence
            this.sortTasks();
            this.renderKanban();

            // Sync with storage fully
            this.queueLoadTasks();

            showMessage(i18n('taskCreated') || '任务已创建');
        }
    }

    private async addItemByBlockId(blockId: string, status: string, customGroupId: string | null = null, sort?: number, priority: string = 'none') {
        if (!blockId) return;
        try {
            const groupTarget = this.resolveAggregateGroupTarget(customGroupId);
            const targetProjectId = this.isAggregateView
                ? (groupTarget?.projectId || this.getDefaultProjectIdForCreate())
                : this.projectId;
            const targetCustomGroupId = this.isAggregateView
                ? (groupTarget?.customGroupId ?? null)
                : customGroupId;
            if (!targetProjectId) {
                showMessage(i18n('projectNotExist') || '项目不存在', 3000, 'error');
                return;
            }

            await refreshSql();
            const block = await getBlockByID(blockId);
            if (!block) {
                // Since this might happen in loop, just log warn to avoid spamming UI
                console.warn(`Block ${blockId} not found`);
                return;
            }

            const reminderData = await this.plugin.loadReminderData();

            // Check if already bound
            const existingReminder = Object.values(reminderData).find((r: any) => r && r.blockId === blockId && r.projectId === targetProjectId);
            if (existingReminder) {
                // If exists in same project, just update its status and group
                const updates: any = {
                    kanbanStatus: status,
                    customGroupId: targetCustomGroupId,
                    projectId: targetProjectId
                };
                if (sort !== undefined) updates.sort = sort;
                if (priority !== 'none') updates.priority = priority;

                await this.batchUpdateTasks([(existingReminder as any).id], updates);
                // showMessage(i18n('taskUpdated') || '任务已更新');
                return;
            }

            const reminderId = window.Lute?.NewNodeID?.() || `reminder_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

            let title = block.content || i18n('unnamedNote') || '未命名任务';
            if (title.length > 100) title = title.substring(0, 100) + '...';

            const newReminder: any = {
                id: reminderId,
                title: title.trim(),
                blockId: blockId,
                docId: block.root_id || (block.type === 'd' ? block.id : null),
                projectId: targetProjectId,
                categoryId: (this.aggregateProjectContext.get(targetProjectId)?.project || this.project)?.categoryId || undefined,
                kanbanStatus: status,
                customGroupId: targetCustomGroupId,
                priority: priority,
                createdAt: new Date().toISOString(),
                createdTime: new Date().toISOString(),
                completed: status === 'completed',
                sort: sort !== undefined ? sort : ((this.tasks.reduce((max, t) => Math.max(max, t.sort || 0), 0)) + 10)
            };

            reminderData[reminderId] = newReminder;
            await saveReminders(this.plugin, reminderData);

            // Update local cache to prevent task disappearing on next loadTasks
            if (!this.reminderData) {
                this.reminderData = reminderData;
            } else {
                this.reminderData[reminderId] = newReminder;
            }

            await updateBindBlockAtrrs(blockId, this.plugin);
            await addBlockProjectId(blockId, targetProjectId);

            this.tasks.push(this.toViewTask(newReminder));
            // Don't full sort here, we handle bulk refresh later or queueLoadTasks will do it
        } catch (error) {
            console.error('addItemByBlockId failed:', error);
            showMessage(i18n('createFailed') || '创建失败', 3000, 'error');
        }
    }

    private dispatchReminderUpdate(skipSelfUpdate: boolean = true, refreshAllProjects: boolean = false) {

        window.dispatchEvent(new CustomEvent('reminderUpdated', {
            detail: {
                source: skipSelfUpdate ? this.kanbanInstanceId : null,
                projectId: this.isAggregateView || refreshAllProjects ? undefined : this.projectId
            }
        }));
    }

    private clearCompletionMoveTimer(taskId: string): void {
        const timerId = this.completionMoveTimers.get(taskId);
        if (timerId) {
            this.lifecycle.clearTimeout(timerId);
            this.completionMoveTimers.delete(taskId);
        }
    }

    private scheduleCompletionTabsRender(tasks: any[]): void {
        if (this.disposed) return;
        if (this.completionTabsRenderTimer !== undefined) {
            this.lifecycle.clearTimeout(this.completionTabsRenderTimer);
        }
        this.completionTabsRenderTimer = this.lifecycle.timeout(() => {
            this.completionTabsRenderTimer = undefined;
            if (this.tasks !== tasks || this.isLoading) {
                void this.queueLoadTasks();
                return;
            }
            void this.renderKanban().catch(error => {
                console.error('Failed to render kanban completion:', error);
                void this.queueLoadTasks();
            });
        }, 300);
    }

    private scheduleDelayedMoveToStatusColumn(taskId: string, delayMs: number): void {
        if (this.disposed) return;
        this.clearCompletionMoveTimer(taskId);
        const timerId = this.lifecycle.timeout(() => {
            this.completionMoveTimers.delete(taskId);

            const taskEl = this.container.querySelector(`[data-task-id="${taskId}"]`) as HTMLElement | null;
            if (!taskEl) return;
            const task = this.tasks.find(t => t.id === taskId);
            if (!task) return;

            const statusAncestor = taskEl.closest('[data-status]') as HTMLElement | null;
            const currentStatus = statusAncestor?.dataset.status || null;
            const targetStatus = this.getTaskStatus(task);
            if (currentStatus === targetStatus) return;

            const moved = this.moveTaskCardToColumn(taskEl, currentStatus, targetStatus);
            if (!moved) {
                this.queueLoadTasks();
            }
        }, Math.max(0, delayMs));
        this.completionMoveTimers.set(taskId, timerId);
    }



    /**
     * 更新任务DOM元素
     * @param taskId 任务ID
     * @param updates 更新的字段
     */
    private updateTaskElementDOM(taskId: string, updates: Partial<any>) {
        const deferTabsRender = !!updates.__deferTabsRender;
        const taskEl = this.container.querySelector(`[data-task-id="${taskId}"]`) as HTMLElement;
        if (!taskEl) {
            // 如果找不到DOM元素，可能需要重新渲染
            if (!deferTabsRender) this.queueLoadTasks();
            return;
        }

        const task = this.tasks.find(t => t.id === taskId);
        if (!task) return;

        // 根据更新内容选择性更新 DOM
        if ('title' in updates) {
            const titleEl = taskEl.querySelector<HTMLElement>('.kanban-task-title, .reminder-item__title');
            if (titleEl) {
                // 保留子任务数量指示器
                const subtaskIndicator = titleEl.querySelector('.subtask-indicator');
                const boundBlockId = task.blockId || task.docId;
                const titleText = renderTaskTitleContent(titleEl, task.title || i18n('noContentHint'), boundBlockId);
                titleEl.setAttribute('aria-label', boundBlockId ? i18n('openBoundBlockTooltip', { title: titleText }) : titleText);
                if (subtaskIndicator) {
                    titleEl.appendChild(subtaskIndicator);
                }
            }
        }

        if ('completed' in updates || 'kanbanStatus' in updates) {
            const checkbox = taskEl.querySelector('.kanban-task-checkbox, .reminder-task-checkbox') as HTMLInputElement;
            if (checkbox) {
                checkbox.checked = !!task.completed;
                const status = this.getTaskStatus(task);
                if (!task.completed && status === 'abandoned') {
                    checkbox.classList.add('reminder-task-checkbox--abandoned');
                } else {
                    checkbox.classList.remove('reminder-task-checkbox--abandoned');
                }
            }
            if ('completed' in updates) {
                taskEl.style.opacity = task.completed ? '0.5' : '1';

                // 更新完成时间显示
                const infoEl = taskEl.querySelector('.kanban-task-info, .reminder-item__info') as HTMLElement;
                if (infoEl) {
                    let completedTimeEl = infoEl.querySelector('.kanban-task-completed-time, .reminder-item__completed-time') as HTMLElement;
                    if (task.completed && task.completedTime) {
                        if (!completedTimeEl) {
                            completedTimeEl = createTaskCompletedTimeElement(task.completedTime);
                            infoEl.insertBefore(completedTimeEl, infoEl.firstChild);
                        } else {
                            updateTaskCompletedTimeElement(completedTimeEl, task.completedTime);
                        }
                    } else if (completedTimeEl) {
                        completedTimeEl.remove();
                    }
                }
            }
        }

        if ('note' in updates) {
            this.updateTaskNoteElement(taskEl, task);
        }

        if ('priority' in updates) {
            // 移除旧的优先级类（同步 reminder-priority-* 以保持备注等优先级样式一致）
            const normalizedPriority = task.priority || 'none';
            taskEl.classList.remove(
                'kanban-task-priority-high', 'kanban-task-priority-medium', 'kanban-task-priority-low',
                'reminder-priority-high', 'reminder-priority-medium', 'reminder-priority-low', 'reminder-priority-none'
            );
            if (normalizedPriority !== 'none') {
                taskEl.classList.add(`kanban-task-priority-${normalizedPriority}`);
            }
            taskEl.classList.add(`reminder-priority-${normalizedPriority}`);
            taskEl.setAttribute('data-priority', normalizedPriority);

            // 更新优先级背景色和边框
            const checkbox = taskEl.querySelector('.kanban-task-checkbox, .reminder-task-checkbox') as HTMLInputElement;
            const displayStyle = TaskRenderer.getPriorityDisplayStyle({ plugin: this.plugin });
            TaskRenderer.applyPriorityDisplayStyle(taskEl, checkbox, task.priority, displayStyle);
        }

        if ('tagIds' in updates) {
            const newTagIds = task.tagIds || [];
            const tagContainer = taskEl.querySelector('.reminder-item__project-tags') as HTMLElement | null;

            if (tagContainer) {
                if (newTagIds.length === 0) {
                    tagContainer.style.display = 'none';
                    tagContainer.innerHTML = '';
                } else {
                    (async () => {
                        try {
                            const projectId = task.projectId || this.projectId;
                            const projectTags = await this.projectManager.getProjectTags(projectId);
                            const tagMap = new Map(projectTags.map((t: any) => [t.id, t]));
                            const validTagIds = newTagIds.filter((id: string) => tagMap.has(id));

                            tagContainer.innerHTML = '';
                            tagContainer.style.display = 'flex';
                            for (const tagId of validTagIds) {
                                const tag = tagMap.get(tagId);
                                if (!tag) continue;
                                const tagEl = document.createElement('span');
                                tagEl.className = 'reminder-item__tag tn-project-tag';
                                applyProjectTagColor(tagEl, tag.color);
                                tagEl.textContent = `#${tag.name}`;
                                tagEl.classList.add('ariaLabel');
                                tagEl.setAttribute('aria-label', tag.name);
                                tagContainer.appendChild(tagEl);
                            }
                            if (tagContainer.children.length === 0) {
                                tagContainer.style.display = 'none';
                            }
                        } catch (error) {
                            console.error("Failed to update task tag DOM:", error);
                            this.refreshTaskElement(taskId);
                        }
                    })();
                }
            } else if (newTagIds.length > 0) {
                // 没有专用标签容器但新增了标签，回退到重绘当前卡片
                this.refreshTaskElement(taskId);
            }
        }

        // 如果状态改变，智能移动任务卡片到新列
        const skipStatusMove = !!(updates as any).__skipStatusMove;
        if (!deferTabsRender && ('kanbanStatus' in updates || 'completed' in updates || 'date' in updates)) {
            const deferStatusMoveMs = (typeof (updates as any).__deferStatusMoveMs === 'number')
                ? Math.max(0, Number((updates as any).__deferStatusMoveMs))
                : 0;
            const newStatus = this.getTaskStatus(task);
            // 尝试从最近的带 data-status 的祖先元素获取当前状态，兼容自定义分组模式下的子状态容器
            const statusAncestor = taskEl.closest('[data-status]') as HTMLElement | null;
            const currentStatus = statusAncestor?.dataset.status || null;

            if (currentStatus !== newStatus && !skipStatusMove) {
                if (deferStatusMoveMs > 0 && newStatus === 'completed') {
                    // 勾选完成时，先保留完成态视觉反馈，再延迟移入已完成列
                    this.scheduleDelayedMoveToStatusColumn(taskId, deferStatusMoveMs);
                } else {
                    this.clearCompletionMoveTimer(taskId);
                    // 尝试智能移动任务卡片
                    const moved = this.moveTaskCardToColumn(taskEl, currentStatus, newStatus);
                    if (!moved) {
                        // 如果移动失败，才重新渲染
                        this.queueLoadTasks();
                    }
                }
            } else {
                this.clearCompletionMoveTimer(taskId);
            }
        }

        // 乐观更新完成状态/自定义进度后，局部重绘当前任务及祖先任务，
        // 确保进度条（含父任务聚合进度）立即与最新数据一致
        if (!deferTabsRender && ('completed' in updates || 'customProgress' in updates)) {
            if (skipStatusMove) {
                // 子任务完成动画期间不刷新自身，避免替换 DOM 导致勾选动画被打断，只刷新祖先进度
                this.refreshAncestorProgress(taskId);
            } else {
                this.refreshTaskAndAncestorProgress(taskId);
            }
        }
    }

    private getAncestorTaskIds(taskId: string): string[] {
        const taskMap = new Map<string, any>(this.tasks.map(t => [t.id, t]));
        const ancestorIds: string[] = [];
        const visited = new Set<string>();
        let current = taskMap.get(taskId);

        while (current?.parentId && !visited.has(current.parentId)) {
            const parentId = current.parentId;
            visited.add(parentId);
            ancestorIds.push(parentId);
            current = taskMap.get(parentId);
        }

        return ancestorIds;
    }

    private refreshAncestorProgress(taskId: string): void {
        this.getAncestorTaskIds(taskId).forEach(id => {
            const el = this.container.querySelector(`[data-task-id="${id}"]`) as HTMLElement | null;
            if (el) this.refreshTaskElement(id);
        });
    }

    private refreshTaskAndAncestorProgress(taskId: string): void {
        const ids = Array.from(new Set([taskId, ...this.getAncestorTaskIds(taskId)]));
        ids.forEach(id => {
            const el = this.container.querySelector(`[data-task-id="${id}"]`) as HTMLElement | null;
            if (el) this.refreshTaskElement(id);
        });
    }

    /**
     * 智能移动任务卡片到新列
     * @param taskEl 任务DOM元素
     * @param fromStatus 原状态
     * @param toStatus 目标状态
     * @returns 是否成功移动
     */
    private moveTaskCardToColumn(taskEl: HTMLElement, fromStatus: string | null | undefined, toStatus: string): boolean {
        try {
            let targetContent: HTMLElement | null = null;
            let targetColumn: HTMLElement | null = null;
            const targetStatus = (toStatus === 'done' || toStatus === 'completed') ? 'completed' : toStatus;

            if (this.kanbanMode === 'custom') {
                // 自定义分组模式：在当前分组内移动到对应的状态子分组 (使用 completed)
                const groupColumn = taskEl.closest('.kanban-column') as HTMLElement;
                if (!groupColumn) {
                    console.warn("Task group column not found");
                    return false;
                }

                targetColumn = groupColumn.querySelector(`.custom-status-${targetStatus}`) as HTMLElement;
                if (!targetColumn) {
                    console.warn("Target status group not found:", targetStatus);
                    return false;
                }
                targetContent = targetColumn.querySelector('.custom-status-group-tasks') as HTMLElement;
            } else {
                // 状态模式：使用 completed

                targetColumn = this.container.querySelector(`.kanban-column-${targetStatus}`) as HTMLElement;
                if (!targetColumn) {
                    console.warn("Target column not found:", targetStatus);
                    return false;
                }

                // 状态模式下，如果启用了自定义分组，需要找到具体的子容器
                const statusGroupTasks = targetColumn.querySelector(`.status-stable-group[data-status="${targetStatus}"] .status-stable-group-tasks`) as HTMLElement;
                if (statusGroupTasks) {
                    // 尝试根据任务的 groupId 找容器
                    const groupId = taskEl.dataset.groupId || (this.draggedTask?.customGroupId) || 'ungrouped';
                    const customGroupContainer = statusGroupTasks.querySelector(`.custom-group-in-status[data-group-id="${groupId}"] .custom-group-tasks`) as HTMLElement;

                    if (customGroupContainer) {
                        targetContent = customGroupContainer;
                    } else {
                        // 如果没找到具体的自定义分组容器（可能该组在目标列当前为空），
                        // 返回 false 以触发 queueLoadTasks 进行全量重新渲染，确保生成正确的分组结构
                        return false;
                    }
                } else {
                    targetContent = targetColumn.querySelector('.kanban-column-content') as HTMLElement;
                }
            }

            if (!targetContent) {
                console.warn("Target content area not found");
                return false;
            }

            // 移除当前位置的任务卡片
            taskEl.remove();

            // 插入到目标容器 (已完成状态按时间倒序排列)
            if (targetStatus === 'completed') {
                const existingTasks = Array.from(targetContent.querySelectorAll('.kanban-task')) as HTMLElement[];
                const currentTask = this.tasks.find(t => t.id === taskEl.dataset.taskId);

                const insertBeforeTask = existingTasks.find(el => {
                    const elId = el.dataset.taskId;
                    const elTask = this.tasks.find(t => t.id === elId);
                    if (!elTask || !elTask.completed || !elTask.completedTime) return false;
                    if (!currentTask || !currentTask.completedTime) return false;

                    const timeCurrent = new Date(currentTask.completedTime).getTime();
                    const timeEl = new Date(elTask.completedTime).getTime();
                    return timeCurrent > timeEl; // 倒序：新的在前
                });

                if (insertBeforeTask) {
                    targetContent.insertBefore(taskEl, insertBeforeTask);
                } else {
                    targetContent.appendChild(taskEl);
                }
            } else {
                targetContent.appendChild(taskEl);
            }

            // 更新列的任务计数
            if (this.kanbanMode === 'custom') {
                try {
                    // 在自定义分组模式下，更新具体分组下的子状态计数（如果存在）
                    const sourceGroupColumn = (taskEl as HTMLElement).closest('.kanban-column') as HTMLElement | null;
                    const targetGroupColumn = (targetContent as HTMLElement).closest('.kanban-column') as HTMLElement | null;

                    const adjustCount = (col: HTMLElement | null, statusKey: string, delta: number) => {
                        if (!col) return;
                        const countEl = col.querySelector(`.custom-status-${statusKey} .custom-status-group-count`) as HTMLElement | null;
                        if (countEl) {
                            const cur = parseInt(countEl.textContent || '0', 10);
                            countEl.textContent = Math.max(0, cur + delta).toString();
                        } else {
                            // fallback: 更新列顶部计数
                            const topCountEl = col.querySelector('.kanban-column-count') as HTMLElement | null;
                            if (topCountEl) {
                                const cur = parseInt(topCountEl.textContent || '0', 10);
                                topCountEl.textContent = Math.max(0, cur + delta).toString();
                            }
                        }
                    };

                    if (fromStatus) adjustCount(sourceGroupColumn, fromStatus, -1);
                    adjustCount(targetGroupColumn, toStatus, 1);
                } catch (e) {
                    // 如果出错，回退到通用的列计数更新
                    if (fromStatus) this.updateColumnCount(fromStatus, -1);
                    this.updateColumnCount(toStatus, 1);
                }
            } else {
                if (fromStatus) {
                    this.updateColumnCount(fromStatus, -1);
                }
                this.updateColumnCount(toStatus, 1);
            }

            return true;
        } catch (error) {
            console.error("Failed to move task card:", error);
            return false;
        }
    }

    /**
     * 更新列的任务计数
     * @param status 列状态
     * @param delta 变化量
     */
    private updateColumnCount(status: string, delta: number) {
        try {
            const column = this.container.querySelector(`.kanban-column-${status}`) as HTMLElement;
            if (!column) return;

            const countEl = column.querySelector('.kanban-column-count') as HTMLElement;
            if (!countEl) return;

            const currentCount = parseInt(countEl.textContent || '0', 10);
            const newCount = Math.max(0, currentCount + delta);
            countEl.textContent = newCount.toString();
        } catch (error) {
            console.error("Failed to update column count:", error);
        }
    }

    /**
     * 新建任务后优先做局部插入，避免整列重绘造成滚动抖动
     */
    private async insertCreatedTaskCard(task: any): Promise<boolean> {
        try {
            if (!task || task.parentId) return false;

            // 预加载备注中的插件资源图片，避免新卡片插入后图片先空白再显示
            await TaskRenderer.preloadNoteImages(task.note || '');

            const status = this.getTaskStatus(task);

            const bumpCount = (el: HTMLElement | null, delta: number = 1) => {
                if (!el) return;
                const current = parseInt(el.textContent || '0', 10);
                el.textContent = Math.max(0, current + delta).toString();
            };

            if (this.kanbanMode === 'custom') {
                const groupId = task.customGroupId || 'ungrouped';
                const column = this.container.querySelector(`.kanban-column[data-group-id="${groupId}"]`) as HTMLElement | null;
                if (!column) return false;

                const statusGroup = column.querySelector(`.custom-status-group[data-status="${status}"]`) as HTMLElement | null;
                const tasksContainer = statusGroup?.querySelector('.custom-status-group-tasks') as HTMLElement | null;
                if (!tasksContainer) return false;

                this.insertTaskElementIntoContainer(tasksContainer, task, status);

                bumpCount(statusGroup?.querySelector('.custom-status-group-count') as HTMLElement | null, 1);
                bumpCount(column.querySelector('.kanban-column-count') as HTMLElement | null, 1);
                return true;
            }

            if (this.kanbanMode === 'status') {
                const column = this.container.querySelector(`.kanban-column-${status}`) as HTMLElement | null;
                if (!column) return false;

                const stableGroup = column.querySelector(`.status-stable-group[data-status="${status}"]`) as HTMLElement | null;
                if (!stableGroup) return false;

                const groupId = task.customGroupId || 'ungrouped';
                const customGroup = stableGroup.querySelector(`.custom-group-in-status[data-group-id="${groupId}"]`) as HTMLElement | null;

                // 如果项目配置了自定义分组，但当前分组 DOM 不存在，必须回退到整列渲染以渲染分组头
                if (this.hasCustomGroups && !customGroup) {
                    return false;
                }

                let tasksContainer: HTMLElement | null = null;
                if (customGroup) {
                    tasksContainer = customGroup.querySelector('.custom-group-tasks') as HTMLElement | null;
                } else {
                    tasksContainer = stableGroup.querySelector('.status-stable-group-tasks') as HTMLElement | null;
                }
                if (!tasksContainer) return false;

                this.insertTaskElementIntoContainer(tasksContainer, task, status);

                if (customGroup) {
                    bumpCount(customGroup.querySelector('.custom-group-count') as HTMLElement | null, 1);
                } else {
                    bumpCount(stableGroup.querySelector('.status-stable-group-count') as HTMLElement | null, 1);
                }
                bumpCount(column.querySelector('.kanban-column-count') as HTMLElement | null, 1);
                return true;
            }

            return false;
        } catch (error) {
            console.warn("Failed to insert new task locally; rerendering entire column:", error);
            return false;
        }
    }

    private insertTaskElementIntoContainer(container: HTMLElement, task: any, status: string) {
        const taskEl = this.createTaskElement(task, 0);
        const loadMoreEl = container.querySelector('.kanban-scroll-sentinel, .kanban-load-more') as HTMLElement | null;
        const children = Array.from(container.children) as HTMLElement[];
        const existingTaskEls = children.filter(el => el.classList?.contains('kanban-task'));

        // 已完成列保持按完成时间倒序插入
        if (status === 'completed' && task.completedTime) {
            const insertBeforeEl = existingTaskEls.find(el => {
                const id = el.dataset.taskId;
                if (!id) return false;
                const existing = this.tasks.find(t => t.id === id);
                if (!existing || !existing.completedTime) return false;
                const currentTime = new Date(task.completedTime).getTime();
                const existingTime = new Date(existing.completedTime).getTime();
                return currentTime > existingTime;
            });

            if (insertBeforeEl) {
                container.insertBefore(taskEl, insertBeforeEl);
                return;
            }
        }

        // 非完成列按当前排序规则就近插入，避免新建后总是落在末尾
        if (status !== 'completed') {
            const criteria = this.getActiveSortCriteria();
            const insertBeforeEl = existingTaskEls.find(el => {
                const id = el.dataset.taskId;
                if (!id) return false;
                const existing = this.tasks.find(t => t.id === id);
                if (!existing || existing.parentId) return false;
                return this.sortByCriteria(task, existing, criteria) < 0;
            });

            if (insertBeforeEl) {
                container.insertBefore(taskEl, insertBeforeEl);
                return;
            }
        }

        if (loadMoreEl) {
            container.insertBefore(taskEl, loadMoreEl);
        } else {
            container.appendChild(taskEl);
        }
    }

    /**
     * 刷新单个任务元素的显示（不重绘整列）
     * @param taskId 任务ID
     */
    private refreshTaskElement(taskId: string) {
        try {
            const oldEl = this.container.querySelector(`[data-task-id="${taskId}"]`) as HTMLElement;
            if (!oldEl) return;

            const task = this.tasks.find(t => t.id === taskId);
            if (!task) return;

            // 优先根据最新的任务数据计算嵌套层级，以保证缩进样式正确
            const level = this.calculateTaskLevel(taskId);
            const newEl = this.createTaskElement(task, level);

            oldEl.replaceWith(newEl);
        } catch (error) {
            console.error("Failed to refresh task element:", error);
        }
    }

    /**
     * 拖拽排序后直接更新DOM,避免重新加载
     * @param draggedTaskId 被拖拽的任务ID
     * @param targetTaskId 目标任务ID
     * @param insertBefore 是否插入到目标任务之前
     * @returns 是否成功更新DOM
     */
    private reorderTasksDOM(draggedTaskId: string, targetTaskId: string, insertBefore: boolean): boolean {
        try {
            // 1. 找到被拖拽的任务元素
            const draggedEl = this.container.querySelector(`[data-task-id="${draggedTaskId}"]`) as HTMLElement;
            if (!draggedEl) {
                console.warn("Dragged task element not found:", draggedTaskId);
                return false;
            }

            // 2. 找到目标任务元素
            const targetEl = this.container.querySelector(`[data-task-id="${targetTaskId}"]`) as HTMLElement;
            if (!targetEl) {
                console.warn("Target task element not found:", targetTaskId);
                return false;
            }

            // 3. 获取父容器
            const parentContainer = targetEl.parentElement;
            if (!parentContainer) {
                console.warn("Parent container not found");
                return false;
            }

            // 4. 移除被拖拽的元素
            draggedEl.remove();

            // 5. 插入到正确位置
            if (insertBefore) {
                parentContainer.insertBefore(draggedEl, targetEl);
            } else {
                // 插入到目标元素之后
                const nextSibling = targetEl.nextSibling;
                if (nextSibling) {
                    parentContainer.insertBefore(draggedEl, nextSibling);
                } else {
                    parentContainer.appendChild(draggedEl);
                }
            }

            return true;
        } catch (error) {
            console.error("DOM reordering failed:", error);
            return false;
        }
    }

    private async handleBatchSortDrop(taskIds: string[], targetTask: any, insertBefore: boolean, event: DragEvent) {
        try {
            // 执行批量重排并在成功后再更新 DOM，避免用户在弹窗取消时造成 DOM 已经变更的视觉问题
            const proceeded = await this.batchReorderTasks(taskIds, targetTask, insertBefore);
            if (proceeded) {
                this.batchReorderTasksDOM(taskIds, targetTask.id, insertBefore);
            }
            // 依然要重新刷新DOM，避免乐观更新错误
            await this.queueLoadTasks();
        } catch (error) {
            if (error instanceof DidaTransferCancelled) return;
            console.error("Batch sorting failed:", error);
            showMessage(i18n("sortUpdateFailed") || "排序更新失败");
            await this.queueLoadTasks(); // Revert on failure
        }
    }

    private batchReorderTasksDOM(taskIds: string[], targetTaskId: string, insertBefore: boolean): boolean {
        try {
            const targetEl = this.container.querySelector(`[data-task-id="${targetTaskId}"]`) as HTMLElement;
            if (!targetEl) return false;
            const parentContainer = targetEl.parentElement;
            if (!parentContainer) return false;

            let referenceNode = insertBefore ? targetEl : targetEl.nextSibling;

            for (const taskId of taskIds) {
                const el = this.container.querySelector(`[data-task-id="${taskId}"]`) as HTMLElement;
                if (el) {
                    parentContainer.insertBefore(el, referenceNode);
                    // For inserts, we just keep inserting before the reference. 
                    // This creates correct order [A, B, C] + Ref
                }
            }
            return true;
        } catch (e) {
            console.error(e);
            return false;
        }
    }

    private async batchReorderTasks(taskIds: string[], targetTask: any, insertBefore: boolean): Promise<boolean> {
        try {
            const reminderData = await this.getReminders();
            const undo = new TaskActionUndo(this.plugin, reminderData);
            const blocksToUpdate = new Set<string>();
            const targetId = targetTask.id;
            const targetTaskInDb = reminderData[targetId];
            if (!targetTaskInDb) throw new Error("Target task not found");

            const newStatus = this.getTaskStatus(targetTaskInDb);
            const targetGroup = targetTaskInDb.customGroupId === undefined ? null : targetTaskInDb.customGroupId;
            const targetPriority = targetTaskInDb.priority || 'none';
            const targetProjectId = this.isAggregateView
                ? (targetTaskInDb.projectId || this.getTaskRealProjectId(targetTask) || this.getDefaultProjectIdForCreate())
                : this.projectId;

            // Filter out tasks that are not found
            const validTaskIds = taskIds.filter(id => reminderData[id]);

            // 如果尝试将一组任务移动到另一个状态，且其中有未完成且日期为今天或已过的任务，弹窗提示用户
            try {
                const today = getLogicalDateString();
                const offending = validTaskIds.filter(id => {
                    const t = reminderData[id];
                    if (!t) return false;
                    const oldStatus = this.getTaskStatus(t);
                    if (oldStatus === newStatus) return false; // 状态未变则不算
                    if (t.completed) return false; // 已完成的忽略
                    if (!t.date) return false; // 无日期的忽略
                    if (this.isAbandonedStatus(newStatus)) return false; // 放弃状态允许移动
                    try {
                        const logical = this.getTaskLogicalDate(t.date, t.time);
                        return compareDateStrings(logical, today) <= 0;
                    } catch (err) {
                        return false;
                    }
                });

                if (offending.length > 0) {
                    const listHtml = offending.slice(0, 6).map(id => `- ${(reminderData[id] && reminderData[id].title) || id}`).join('<br>');
                    const dialog = new Dialog({
                        title: i18n("hintTitle"),
                        content: `
                            <div class="b3-dialog__content">
                                <p>${i18n("kanbanSelectedAutoDoingHint")}</p>
                                <div style="max-height:180px;overflow:auto;margin:8px 0;padding:6px;border:1px solid var(--b3-border);">${listHtml}${offending.length > 6 ? '<div>...</div>' : ''}</div>
                                <p>${i18n("kanbanMoveSelectedOutDoingHint")}</p>
                            </div>
                            <div class="b3-dialog__action">
                                <button class="b3-button b3-button--cancel" id="cancelBtn">${i18n("cancel")}</button>
                                <button class="b3-button" id="continueBtn">${i18n("continueSkipTasks")}</button>
                                <button class="b3-button b3-button--primary" id="editBtn">${i18n("editFirstTaskTime")}</button>
                            </div>
                        `,
                        width: "520px"
                    });

                    const choice = await new Promise<string>((resolve) => {
                        const cancelBtn = dialog.element.querySelector('#cancelBtn') as HTMLButtonElement;
                        const continueBtn = dialog.element.querySelector('#continueBtn') as HTMLButtonElement;
                        const editBtn = dialog.element.querySelector('#editBtn') as HTMLButtonElement;

                        cancelBtn.addEventListener('click', () => { dialog.destroy(); resolve('cancel'); });
                        continueBtn.addEventListener('click', () => { dialog.destroy(); resolve('continue'); });
                        editBtn.addEventListener('click', () => { dialog.destroy(); resolve('edit'); });
                    });

                    if (choice === 'cancel') {
                        return false; // 中断批量移动
                    }
                    if (choice === 'edit') {
                        await this.editTask(reminderData[offending[0]]);
                        return false; // 中断，等待用户编辑
                    }
                    if (choice === 'continue') {
                        // 从 validTaskIds 中移除 offending
                        for (const id of offending) {
                            const idx = validTaskIds.indexOf(id);
                            if (idx !== -1) validTaskIds.splice(idx, 1);
                        }
                        if (validTaskIds.length === 0) {
                            showMessage(i18n('noTasksToMove') || '没有可移动的任务');
                            return false;
                        }
                    }
                }
            } catch (err) {
                // 忽略日期解析错误，继续执行批量重排
            }
            // Current Target List (based on target context)
            const targetList = Object.values(reminderData)
                .filter((r: any) => r && r.projectId === targetProjectId && !r.parentId)
                .filter((r: any) => {
                    const rGroup = (r.customGroupId === undefined) ? null : r.customGroupId;
                    const rStatus = this.getTaskStatus(r);
                    const tPriority = r.priority || 'none';
                    return rGroup === targetGroup && rStatus === newStatus && tPriority === targetPriority;
                })
                .filter((r: any) => !validTaskIds.includes(r.id)) // Exclude dragged tasks
                .sort((a: any, b: any) => (a.sort || 0) - (b.sort || 0));

            // Find insertion index
            let insertIndex = targetList.findIndex((t: any) => t.id === targetId);
            if (insertIndex === -1 && targetList.length > 0) {
                // Fallback if target logic fails
                insertIndex = targetList.length;
            } else {
                if (!insertBefore) insertIndex += 1;
            }

            // Update dragged tasks and their descendants
            const allToUpdateIds: string[] = [];
            validTaskIds.forEach(originalId => {
                allToUpdateIds.push(originalId);
                allToUpdateIds.push(...this.getAllDescendantIds(originalId, reminderData));
            });

            // Ensure unique IDs in case of overlap (though unlikely)
            const uniqueToUpdateIds = Array.from(new Set(allToUpdateIds));

            uniqueToUpdateIds.forEach(uid => {
                const task = reminderData[uid];
                if (!task) return;

                let itemChanged = false;

                // Update Status
                const oldStatus = this.getTaskStatus(task);
                if (oldStatus !== newStatus) {
                    if (newStatus === 'completed') {
                        if (!task.completed) {
                            task.completed = true;
                            this.syncCustomProgressOnCompletion(task, true);
                            task.completedTime = getLocalDateTimeString(new Date());
                            task.kanbanStatus = 'completed';
                            itemChanged = true;
                        }
                    } else {
                        if (task.completed || task.kanbanStatus !== newStatus) {
                            task.completed = false;
                            delete task.completedTime;
                            task.kanbanStatus = newStatus === 'doing' ? 'doing' : newStatus;
                            itemChanged = true;
                        }
                    }
                }

                // Update Group
                const oldGroup = task.customGroupId === undefined ? null : task.customGroupId;
                if (oldGroup !== targetGroup) {
                    if (targetGroup === null) {
                        delete task.customGroupId;
                    } else {
                        task.customGroupId = targetGroup;
                    }
                    itemChanged = true;
                }

                if (targetProjectId && task.projectId !== targetProjectId) {
                    task.projectId = targetProjectId;
                    itemChanged = true;
                }

                // Update Priority
                const oldPrio = task.priority || 'none';
                if (oldPrio !== targetPriority) {
                    task.priority = targetPriority;
                    itemChanged = true;
                }

                // Parent detachment: only for the primary tasks being dragged 
                // AND only if they have a parent in the current view context
                if (validTaskIds.includes(uid) && task.parentId) {
                    // If we moved it to a new location, it becomes a top-level task in that context
                    delete task.parentId;
                    itemChanged = true;
                }

                if (itemChanged && (task.blockId || task.docId)) {
                    blocksToUpdate.add(task.blockId || task.docId);
                }
            });

            // Get the primary dragged tasks for insertion into targetList
            const draggedTasks = validTaskIds.map(id => reminderData[id]);

            // Insert
            targetList.splice(insertIndex, 0, ...draggedTasks);

            // Re-sort entire list
            targetList.forEach((task: any, index: number) => {
                reminderData[task.id].sort = index * 10;
            });

            await undo.save(reminderData);

            // Update local cache
            validTaskIds.forEach(id => {
                const task = reminderData[id];
                const local = this.tasks.find(t => t.id === id);
                if (local) {
                    local.sort = task.sort;
                    local.priority = task.priority;
                    local.kanbanStatus = task.kanbanStatus;
                    local.customGroupId = task.customGroupId;
                    local.completed = task.completed;
                    local.completedTime = task.completedTime;
                }
            });
            targetList.forEach((task: any) => {
                const local = this.tasks.find(t => t.id === task.id);
                if (local) local.sort = task.sort;
            });

            this.dispatchReminderUpdate(true);
            validTaskIds.forEach(id => this.refreshTaskElement(id));

            undo.show(getTaskStatusUndoMessage(newStatus));
            return true;

        } catch (e) {
            console.error(e);
            throw e;
        }
    }

    // ==================== 批量多选功能 ====================



    /**
     * 批量保存任务
     */
    private async saveTasks(tasks: any[]): Promise<void> {
        try {
            let reminderData = await this.getReminders();

            for (const task of tasks) {
                const taskForSave = { ...task };
                if (this.isAggregateView) {
                    const realProjectId = this.getTaskRealProjectId(taskForSave);
                    const realGroupId = this.getTaskRealCustomGroupId(taskForSave);
                    if (realProjectId) taskForSave.projectId = realProjectId;
                    if (realGroupId) taskForSave.customGroupId = realGroupId;
                    else delete taskForSave.customGroupId;
                    delete taskForSave.__realProjectId;
                    delete taskForSave.__realCustomGroupId;
                }
                reminderData[task.id] = {
                    ...reminderData[task.id],
                    ...taskForSave,
                    projectId: taskForSave.projectId || this.projectId,
                    updatedAt: new Date().toISOString()
                };
            }

            await saveReminders(this.plugin, reminderData);

            // 触发更新事件
            this.dispatchReminderUpdate(true);
        } catch (error) {
            console.error("Failed to save tasks in batch:", error);
            throw error;
        }
    }

    /**
     * 切换多选模式
     */
    private toggleMultiSelectMode(): void {
        this.isMultiSelectMode = !this.isMultiSelectMode;

        if (!this.isMultiSelectMode) {
            // 退出多选模式时清空选择
            this.selectedTaskIds.clear();
            this.lastClickedTaskId = null;
            this.hideBatchToolbar();
        } else {
            this.lastClickedTaskId = null;
        }

        this.updateMultiSelectButtonState();

        // 重新渲染看板以显示/隐藏多选复选框
        this.renderKanban();

        // 无论是否选中任务，只要开启多选模式就显示工具栏
        this.updateBatchToolbar();

        showMessage(this.isMultiSelectMode ? (i18n('batchSelectModeOn') || '已进入批量选择模式') : (i18n('batchSelectModeOff') || '已退出批量选择模式'));
    }

    private updateMultiSelectButtonState(): void {
        const multiSelectBtn = this.container.querySelector('#multiSelectBtn') as HTMLButtonElement;
        if (multiSelectBtn) {
            if (this.isMultiSelectMode) {
                multiSelectBtn.classList.add('b3-button--primary');
                multiSelectBtn.classList.remove('b3-button--outline');
                multiSelectBtn.innerHTML = `<svg class="b3-button__icon"><use xlink:href="#iconClose"></use></svg> ${i18n('exitBatchSelect')}`;
            } else {
                multiSelectBtn.classList.remove('b3-button--primary');
                multiSelectBtn.classList.add('b3-button--outline');
                multiSelectBtn.innerHTML = `<svg class="b3-button__icon"><use xlink:href="#iconCheck"></use></svg> ${i18n('batchSelect') || '批量选择'}`;
            }
        }
    }

    private enterMultiSelectModeFromTask(taskId: string): void {
        this.isMultiSelectMode = true;
        this.selectedTaskIds.clear();
        this.selectedTaskIds.add(taskId);
        this.lastClickedTaskId = taskId;
        this.updateMultiSelectButtonState();
        this.renderKanban();
        this.updateBatchToolbar();
        showMessage(i18n('batchSelectModeOn') || '已进入批量选择模式');
    }

    private handleQuickMultiSelectClick(task: any, event: MouseEvent): boolean {
        if (!task?.id || (!event.ctrlKey && !event.metaKey)) return false;

        event.preventDefault();
        event.stopPropagation();

        if (!this.isMultiSelectMode) {
            this.enterMultiSelectModeFromTask(task.id);
            return true;
        }

        this.lastClickedTaskId = task.id;
        this.toggleTaskSelection(task.id, !this.selectedTaskIds.has(task.id));
        return true;
    }

    private handleMultiSelectTaskClick(task: any, event: MouseEvent): boolean {
        if (!task?.id || !this.isMultiSelectMode) return false;

        event.preventDefault();
        event.stopPropagation();

        if (event.shiftKey) {
            const anchorTaskId = this.lastClickedTaskId || Array.from(this.selectedTaskIds).pop() || null;
            if (anchorTaskId && this.selectTaskRange(anchorTaskId, task.id)) {
                this.lastClickedTaskId = task.id;
                return true;
            }
        }

        this.lastClickedTaskId = task.id;
        this.toggleTaskSelection(task.id, !this.selectedTaskIds.has(task.id));
        return true;
    }

    private getVisibleTaskIdsInDomOrder(): string[] {
        const ids: string[] = [];
        const seen = new Set<string>();
        this.container.querySelectorAll('.kanban-task[data-task-id]').forEach((el) => {
            const taskId = (el as HTMLElement).dataset.taskId;
            if (taskId && !seen.has(taskId)) {
                seen.add(taskId);
                ids.push(taskId);
            }
        });
        return ids;
    }

    private selectTaskRange(anchorTaskId: string, targetTaskId: string): boolean {
        const visibleTaskIds = this.getVisibleTaskIdsInDomOrder();
        const anchorIndex = visibleTaskIds.indexOf(anchorTaskId);
        const targetIndex = visibleTaskIds.indexOf(targetTaskId);
        if (anchorIndex === -1 || targetIndex === -1) return false;

        const start = Math.min(anchorIndex, targetIndex);
        const end = Math.max(anchorIndex, targetIndex);
        for (let i = start; i <= end; i++) {
            this.selectedTaskIds.add(visibleTaskIds[i]);
        }

        this.syncVisibleTaskSelectionStyles();
        this.updateBatchToolbar();
        return true;
    }

    private getTaskElementsById(taskId: string): HTMLElement[] {
        return Array.from(this.container.querySelectorAll('.kanban-task[data-task-id]'))
            .filter((el): el is HTMLElement => (el as HTMLElement).dataset.taskId === taskId);
    }

    private applyTaskSelectionElementState(taskEl: HTMLElement, selected: boolean): void {
        if (selected) {
            taskEl.classList.add('kanban-task-selected', 'reminder-item--selected');
            taskEl.style.boxShadow = '0 0 0 2px var(--b3-theme-primary)';
        } else {
            taskEl.classList.remove('kanban-task-selected', 'reminder-item--selected');
            taskEl.style.boxShadow = '';
        }

        const checkbox = taskEl.querySelector('.kanban-task-multiselect-checkbox') as HTMLInputElement;
        if (checkbox) checkbox.checked = selected;
    }

    private syncVisibleTaskSelectionStyles(): void {
        this.container.querySelectorAll('.kanban-task[data-task-id]').forEach((el) => {
            const taskEl = el as HTMLElement;
            const taskId = taskEl.dataset.taskId;
            this.applyTaskSelectionElementState(taskEl, !!taskId && this.selectedTaskIds.has(taskId));
        });
    }

    /**
     * 切换任务选中状态
     */
    private toggleTaskSelection(taskId: string, selected: boolean): void {
        if (selected) {
            this.selectedTaskIds.add(taskId);
        } else {
            this.selectedTaskIds.delete(taskId);
        }

        // 更新任务卡片样式
        this.getTaskElementsById(taskId).forEach(taskEl => {
            this.applyTaskSelectionElementState(taskEl, selected);
        });

        // 更新批量工具栏
        this.updateBatchToolbar();
    }

    /**
     * 显示/更新批量操作工具栏
     */
    private updateBatchToolbar(): void {
        const selectedCount = this.selectedTaskIds.size;

        if (!this.isMultiSelectMode) {
            this.hideBatchToolbar();
            return;
        }

        if (!this.batchToolbar) {
            this.createBatchToolbar();
        }

        // 更新计数显示
        const countEl = this.batchToolbar?.querySelector('.batch-toolbar-count') as HTMLElement;
        if (countEl) {
            countEl.textContent = `${selectedCount} ${i18n('tasksSelected') || '个任务已选择'}`;
        }

        // 更新操作按钮的禁用状态
        const actionButtons = this.batchToolbar?.querySelectorAll('.b3-button--small:not(.b3-button--text)');
        if (actionButtons) {
            actionButtons.forEach(btn => {
                const button = btn as HTMLButtonElement;
                if (selectedCount === 0) {
                    button.disabled = true;
                    button.style.opacity = '0.5';
                    button.style.cursor = 'not-allowed';
                } else {
                    button.disabled = false;
                    button.style.opacity = '1';
                    button.style.cursor = 'pointer';
                }
            });
        }

        // 更新里程碑按钮可见性
        const milestoneBtn = this.batchToolbar?.querySelector('#batchSetMilestoneBtn') as HTMLElement;
        if (milestoneBtn) {
            let showMilestoneBtn = false;
            if (selectedCount > 0) {
                const firstId = this.selectedTaskIds.values().next().value;
                const firstTask = this.tasks.find(t => t.id === firstId);
                if (firstTask) {
                    const targetGroupId = firstTask.customGroupId;
                    // Verify if all selected tasks are in the same group
                    const allSameGroup = Array.from(this.selectedTaskIds).every(id => {
                        const t = this.tasks.find(task => task.id === id);
                        return t && t.customGroupId === targetGroupId;
                    });

                    if (allSameGroup) {
                        // Check for milestones availability in the target group (or project)
                        if (targetGroupId) {
                            const group = this.project?.customGroups?.find((g: any) => g.id === targetGroupId);
                            if (group && group.milestones && group.milestones.length > 0) {
                                if (group.milestones.some((m: any) => !m.archived)) {
                                    showMilestoneBtn = true;
                                }
                            }
                        } else {
                            // Ungrouped - check project milestones
                            if (this.project?.milestones && this.project.milestones.length > 0) {
                                if (this.project.milestones.some((m: any) => !m.archived)) {
                                    showMilestoneBtn = true;
                                }
                            }
                        }
                    }
                }
            }
            milestoneBtn.style.display = showMilestoneBtn ? 'inline-flex' : 'none';
        }
    }

    /**
     * 创建批量操作工具栏
     */
    private createBatchToolbar(): void {
        this.batchToolbar = document.createElement('div');
        this.batchToolbar.className = 'kanban-batch-toolbar';
        this.batchToolbar.style.cssText = `
            position: absolute;
            bottom: 48px;
            left: 50%;
            transform: translateX(-50%);
            background: var(--b3-theme-background);
            border: 1px solid var(--b3-theme-border);
            border-radius: 8px;
            padding: 12px 20px;
            display: flex;
            align-items: center;
            gap: 16px;
            box-shadow: 0 4px 20px rgba(0, 0, 0, 0.15);
            z-index: 10;
            width: auto;
        `;

        // 选择计数
        const countEl = document.createElement('span');
        countEl.className = 'batch-toolbar-count';
        countEl.style.cssText = `
            font-weight: 600;
            color: var(--b3-theme-primary);
            min-width: 100px;
        `;
        countEl.textContent = `0 ${i18n('tasksSelected') || '个任务已选择'}`;
        this.batchToolbar.appendChild(countEl);

        // 分隔线
        const divider = document.createElement('div');
        divider.style.cssText = `
            width: 1px;
            height: 24px;
            background: var(--b3-theme-border);
        `;
        this.batchToolbar.appendChild(divider);


        // 右侧：全选和取消按钮
        const rightGroup = document.createElement('div');
        rightGroup.style.cssText = `
            display: flex;
            gap: 8px;
            flex-wrap: wrap;
        `;

        // 全选按钮
        const selectAllBtn = document.createElement('button');
        selectAllBtn.className = 'b3-button b3-button--text b3-button--small';
        selectAllBtn.textContent = i18n('selectAll') || '全选';
        selectAllBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            this.selectAllTasks();
        });
        rightGroup.appendChild(selectAllBtn);

        // 全选未完成按钮
        const selectUnfinishedBtn = document.createElement('button');
        selectUnfinishedBtn.className = 'b3-button b3-button--text b3-button--small';
        selectUnfinishedBtn.textContent = i18n('selectAllUnfinished') || '全选未完成';
        selectUnfinishedBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            this.selectAllUnfinishedTasks();
        });
        rightGroup.appendChild(selectUnfinishedBtn);

        // 取消选择按钮
        const clearBtn = document.createElement('button');
        clearBtn.className = 'b3-button b3-button--text b3-button--small';
        clearBtn.textContent = i18n('clearSelection');
        clearBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            this.clearSelection();
        });
        rightGroup.appendChild(clearBtn);

        // 退出多选按钮
        const exitMultiSelectBtn = document.createElement('button');
        exitMultiSelectBtn.className = 'b3-button b3-button--text b3-button--small';
        exitMultiSelectBtn.textContent = i18n('exitBatchSelect');
        exitMultiSelectBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            this.toggleMultiSelectMode();
        });
        rightGroup.appendChild(exitMultiSelectBtn);

        this.batchToolbar.appendChild(rightGroup);

        // 添加到容器
        this.container.appendChild(this.batchToolbar);
    }

    /**
     * 隐藏批量操作工具栏
     */
    private hideBatchToolbar(): void {
        if (this.batchToolbar) {
            this.batchToolbar.remove();
            this.batchToolbar = null;
        }
    }

    /**
     * 选择所有任务
     */
    private selectAllTasks(): void {
        this.tasks.forEach(task => {
            this.selectedTaskIds.add(task.id);
        });
        this.renderKanban();
        this.updateBatchToolbar();
    }

    /**
     * 选择所有未完成的任务
     */
    private selectAllUnfinishedTasks(): void {
        this.selectedTaskIds.clear();
        this.tasks.forEach(task => {
            if (!task.completed) {
                this.selectedTaskIds.add(task.id);
            }
        });
        this.renderKanban();
        this.updateBatchToolbar();
    }

    /**
     * 清空选择
     */
    private clearSelection(): void {
        this.selectedTaskIds.clear();
        this.renderKanban();
        this.updateBatchToolbar();
    }

    /**
     * 批量设置日期
     */
    private async batchSetDate(): Promise<void> {
        const selectedIds = Array.from(this.selectedTaskIds);
        if (selectedIds.length === 0) return;

        const langTag = (window as any).siyuan?.config?.lang?.replace('_', '-') || 'en-US';
        const _now = new Date();
        const today = `${_now.getFullYear()}-${String(_now.getMonth() + 1).padStart(2, '0')}-${String(_now.getDate()).padStart(2, '0')}`;

        // 创建日期选择对话框（仿照 QuickReminderDialog 的日期区域）
        const dialog = new Dialog({
            title: i18n('batchSetDate') || '批量设置日期',
            content: `
                <div class="b3-dialog__content" style="padding: 16px; display: flex; flex-direction: column; gap: 12px;">
                    <!-- 开始日期/时间行 -->
                    <div class="b3-form__group" style="margin-bottom: 0;">
                        <label class="b3-form__label">${i18n('startLabel') || '开始：'}</label>
                        <div style="display: flex; flex-direction: column; gap: 8px;">
                            <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                                <div style="display: flex; align-items: center; gap: 8px; flex: 1 1 140px; min-width: 120px;">
                                    <input type="date" id="batchStartDate" class="b3-text-field" max="9999-12-31" style="flex: 1; min-width: 0;" lang="${langTag}">
                                    <button type="button" id="batchClearStartDateBtn" class="b3-button b3-button--outline ariaLabel" aria-label="${i18n('clearDate') || '清除日期'}" style="padding: 4px 8px; font-size: 12px; flex: 0 0 auto;">
                                        <svg class="b3-button__icon" style="width: 14px; height: 14px;"><use xlink:href="#iconTrashcan"></use></svg>
                                    </button>
                                </div>
                                <div style="display: flex; align-items: center; gap: 8px; flex: 0 0 auto; white-space: nowrap; min-width: 110px; margin-left: auto;">
                                    <input type="time" id="batchStartTime" class="b3-text-field" style="flex: 0 0 auto; min-width: 100px;" lang="${langTag}">
                                    <button type="button" id="batchClearStartTimeBtn" class="b3-button b3-button--outline ariaLabel" aria-label="${i18n('clearTime') || '清除时间'}" style="padding: 4px 8px; font-size: 12px;">
                                        <svg class="b3-button__icon" style="width: 14px; height: 14px;"><use xlink:href="#iconTrashcan"></use></svg>
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                    <!-- 结束日期/时间行 -->
                    <div class="b3-form__group" style="margin-bottom: 0;">
                        <label class="b3-form__label">${i18n('endLabel') || '结束：'}</label>
                        <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                            <div style="display: flex; align-items: center; gap: 8px; flex: 1 1 140px; min-width: 120px;">
                                <input type="date" id="batchEndDate" class="b3-text-field" placeholder="${i18n('endDateOptional') || '结束日期（可选）'}" max="9999-12-31" style="flex: 1; min-width: 0;" lang="${langTag}">
                                <button type="button" id="batchClearEndDateBtn" class="b3-button b3-button--outline ariaLabel" aria-label="${i18n('clearDate') || '清除日期'}" style="padding: 4px 8px; font-size: 12px; flex: 0 0 auto;">
                                    <svg class="b3-button__icon" style="width: 14px; height: 14px;"><use xlink:href="#iconTrashcan"></use></svg>
                                </button>
                            </div>
                            <div style="display: flex; align-items: center; gap: 8px; flex: 0 0 auto; white-space: nowrap; min-width: 110px; margin-left: auto;">
                                <input type="time" id="batchEndTime" class="b3-text-field" placeholder="${i18n('endTimeOptional') || '结束时间 (可选)'}" style="flex: 0 0 auto; min-width: 100px;" lang="${langTag}">
                                <button type="button" id="batchClearEndTimeBtn" class="b3-button b3-button--outline ariaLabel" aria-label="${i18n('clearTime') || '清除时间'}" style="padding: 4px 8px; font-size: 12px;">
                                    <svg class="b3-button__icon" style="width: 14px; height: 14px;"><use xlink:href="#iconTrashcan"></use></svg>
                                </button>
                            </div>
                        </div>
                    </div>
                    <!-- 清空所有日期选项 -->
                    <div class="b3-form__group" style="margin-bottom: 0;">
                        <label class="b3-checkbox" style="display: flex; align-items: center; gap: 8px; cursor: pointer;">
                            <input type="checkbox" class="b3-switch" id="batchClearAllDatesCheck">
                            <span class="b3-checkbox__graphic"></span>
                            <span class="b3-checkbox__label" style="font-size: 13px;">${i18n('clearDate') || '清空日期'}</span>
                            <span style="font-size: 12px; color: var(--b3-theme-on-surface-light);">${i18n('clearDateHint') || '勾选后将清空所选任务的日期'}</span>
                        </label>
                    </div>
                </div>
                <div class="b3-dialog__action">
                    <button class="b3-button b3-button--cancel" id="batchDateCancel">${i18n('cancel')}</button>
                    <button class="b3-button b3-button--primary" id="batchDateConfirm">${i18n('confirm')}</button>
                </div>
            `,
            width: '460px'
        });

        const startDateInput = dialog.element.querySelector('#batchStartDate') as HTMLInputElement;
        const startTimeInput = dialog.element.querySelector('#batchStartTime') as HTMLInputElement;
        const endDateInput = dialog.element.querySelector('#batchEndDate') as HTMLInputElement;
        const endTimeInput = dialog.element.querySelector('#batchEndTime') as HTMLInputElement;
        const clearAllCheck = dialog.element.querySelector('#batchClearAllDatesCheck') as HTMLInputElement;
        const cancelBtn = dialog.element.querySelector('#batchDateCancel') as HTMLButtonElement;
        const confirmBtn = dialog.element.querySelector('#batchDateConfirm') as HTMLButtonElement;

        // 设置今天为默认开始日期
        startDateInput.value = today;

        // 清除开始日期按钮
        dialog.element.querySelector('#batchClearStartDateBtn')?.addEventListener('click', () => {
            startDateInput.value = '';
        });

        // 清除开始时间按钮
        dialog.element.querySelector('#batchClearStartTimeBtn')?.addEventListener('click', () => {
            startTimeInput.value = '';
        });

        // 清除结束日期按钮
        dialog.element.querySelector('#batchClearEndDateBtn')?.addEventListener('click', () => {
            endDateInput.value = '';
        });

        // 清除结束时间按钮
        dialog.element.querySelector('#batchClearEndTimeBtn')?.addEventListener('click', () => {
            endTimeInput.value = '';
        });

        // 结束日期变化时自动修正
        endDateInput.addEventListener('change', () => {
            if (startDateInput.value && endDateInput.value && endDateInput.value < startDateInput.value) {
                showMessage(i18n('endDateAdjusted') || '结束日期已自动调整为开始日期');
                endDateInput.value = startDateInput.value;
            }
        });

        // 勾选"清空日期"时禁用所有日期/时间输入
        clearAllCheck.addEventListener('change', () => {
            const disabled = clearAllCheck.checked;
            [startDateInput, startTimeInput, endDateInput, endTimeInput].forEach(el => {
                el.disabled = disabled;
                el.style.opacity = disabled ? '0.4' : '1';
            });
            ['#batchClearStartDateBtn', '#batchClearStartTimeBtn', '#batchClearEndDateBtn', '#batchClearEndTimeBtn'].forEach(sel => {
                const btn = dialog.element.querySelector(sel) as HTMLButtonElement;
                if (btn) {
                    btn.disabled = disabled;
                    btn.style.opacity = disabled ? '0.4' : '1';
                }
            });
        });

        cancelBtn.addEventListener('click', () => dialog.destroy());

        confirmBtn.addEventListener('click', async () => {
            const clearAll = clearAllCheck.checked;
            const startDate = startDateInput.value;
            const startTime = startTimeInput.value;
            const endDate = endDateInput.value;
            const endTime = endTimeInput.value;
            const shouldClearDate = clearAll || !startDate;

            // 校验：结束日期不能早于开始日期
            if (!shouldClearDate && endDate && endDate < startDate) {
                showMessage(i18n('endDateCannotBeEarlier') || '结束日期不能早于开始日期');
                return;
            }

            dialog.destroy();

            try {
                const reminderData = await this.getReminders();
                const handledTargetIds = new Set<string>();
                const recurringOriginalIds = new Set<string>();
                let successCount = 0;

                for (const taskId of selectedIds) {
                    const uiTask = this.findOrCreateUiTask(taskId, reminderData);
                    if (!uiTask) continue;

                    const targetId = (uiTask.isRepeatInstance && uiTask.originalId) ? uiTask.originalId : uiTask.id;
                    if (!targetId || handledTargetIds.has(targetId)) continue;
                    handledTargetIds.add(targetId);

                    const reminder = reminderData[targetId];
                    if (!reminder) continue;

                    let changed = false;

                    if (shouldClearDate) {
                        if (reminder.date !== undefined) {
                            delete reminder.date;
                            changed = true;
                        }
                        if (reminder.time !== undefined) {
                            delete reminder.time;
                            changed = true;
                        }
                        if (reminder.endDate !== undefined) {
                            delete reminder.endDate;
                            changed = true;
                        }
                        if (reminder.endTime !== undefined) {
                            delete reminder.endTime;
                            changed = true;
                        }

                        // 清空日期时，重复任务自动取消重复
                        if (reminder.repeat?.enabled) {
                            reminder.repeat.enabled = false;
                            delete reminder.repeat.abandonedAt;
                            delete reminder.repeat.abandonedInstanceDate;
                            recurringOriginalIds.add(targetId);
                            changed = true;
                        }
                    } else {
                        if (reminder.date !== startDate) {
                            reminder.date = startDate;
                            changed = true;
                        }

                        if (startTime) {
                            if (reminder.time !== startTime) {
                                reminder.time = startTime;
                                changed = true;
                            }
                        } else if (reminder.time !== undefined) {
                            delete reminder.time;
                            changed = true;
                        }

                        if (endDate) {
                            if (reminder.endDate !== endDate) {
                                reminder.endDate = endDate;
                                changed = true;
                            }
                        } else if (reminder.endDate !== undefined) {
                            delete reminder.endDate;
                            changed = true;
                        }

                        if (endTime) {
                            if (reminder.endTime !== endTime) {
                                reminder.endTime = endTime;
                                changed = true;
                            }
                        } else if (reminder.endTime !== undefined) {
                            delete reminder.endTime;
                            changed = true;
                        }
                    }

                    if (changed) {
                        if (!this.isAggregateView) {
                            reminder.projectId = this.projectId;
                        }
                        reminder.updatedAt = new Date().toISOString();
                        successCount++;
                    }
                }

                if (successCount > 0) {
                    await saveReminders(this.plugin, reminderData);
                    await this.refreshRecurringMobileNotifications(reminderData, recurringOriginalIds);
                    // 触发更新事件
                    this.dispatchReminderUpdate(true);
                }

                showMessage(i18n('batchUpdateSuccess', { count: String(successCount) }) || `成功更新 ${successCount} 个任务`);
                this.queueLoadTasks();
            } catch (error) {
                console.error("Failed to set dates in batch:", error);
                showMessage(i18n('batchUpdateFailed') || '批量更新失败');
            }
        });
    }

    /**
     * 批量设置状态
     */
    private async batchSetStatus(): Promise<void> {
        const selectedIds = Array.from(this.selectedTaskIds);
        if (selectedIds.length === 0) return;

        // 获取可用的状态列表（kanbanStatuses 已包含已完成状态）
        const statuses = this.kanbanStatuses.length > 0 ? this.kanbanStatuses : this.projectManager.getDefaultKanbanStatuses();

        const statusOptions = statuses.map(s =>
            `<option value="${s.id}">${s.icon ? s.icon + ' ' : ''}${s.name}</option>`
        ).join('');

        const dialog = new Dialog({
            title: i18n('batchSetStatus') || '批量设置状态',
            content: `
                <div class="b3-dialog__content">
                    <div class="b3-form__group">
                        <label class="b3-form__label">${i18n('selectStatus') || '选择状态'}</label>
                        <select id="batchStatusSelect" class="b3-select" style="width: 100%;">
                            ${statusOptions}
                        </select>
                    </div>
                </div>
                <div class="b3-dialog__action">
                    <button class="b3-button b3-button--cancel" id="batchStatusCancel">${i18n('cancel')}</button>
                    <button class="b3-button b3-button--primary" id="batchStatusConfirm">${i18n('confirm')}</button>
                </div>
            `,
            width: '320px'
        });

        const statusSelect = dialog.element.querySelector('#batchStatusSelect') as HTMLSelectElement;
        const cancelBtn = dialog.element.querySelector('#batchStatusCancel') as HTMLButtonElement;
        const confirmBtn = dialog.element.querySelector('#batchStatusConfirm') as HTMLButtonElement;

        cancelBtn.addEventListener('click', () => dialog.destroy());

        confirmBtn.addEventListener('click', async () => {
            const newStatus = statusSelect.value;
            dialog.destroy();

            try {
                // 统一走 batchUpdateTasks，避免重复实例被当作独立任务写入 reminderData 产生拷贝键
                await this.batchUpdateTasks(selectedIds, { kanbanStatus: newStatus });
            } catch (error) {
                console.error("Failed to set statuses in batch:", error);
                showMessage(i18n('batchUpdateFailed') || '批量更新失败');
            }
        });
    }

    /**
     * 批量设置已完成
     */
    private async batchSetCompleted(): Promise<void> {
        const selectedIds = Array.from(this.selectedTaskIds);
        if (selectedIds.length === 0) return;

        try {
            await this.batchUpdateTasks(selectedIds, { kanbanStatus: 'completed' });
        } catch (error) {
            console.error("Failed to mark completed in batch:", error);
            showMessage(i18n('batchUpdateFailed') || '批量更新失败');
        }
    }



    private clearDropZoneHighlights() {
        this.container.querySelectorAll('.kanban-drop-zone-active, .kanban-drop-hover').forEach(el => {
            el.classList.remove('kanban-drop-zone-active', 'kanban-drop-hover');
        });
        this.updateIndicator('none', null, null);
    }

    private findOrCreateUiTask(taskId: string, reminderData: any) {
        let uiTask = this.tasks.find(t => t.id === taskId);
        if (uiTask) return uiTask;

        // 改进：识别 YYYYMMDD 或 YYYY-MM-DD 格式的实例后缀
        const isInstance = /_(\d{8}|\d{4}-\d{2}-\d{2})$/.test(taskId);
        const dbId = isInstance ? taskId.substring(0, taskId.lastIndexOf('_')) : taskId;

        const taskInDb = reminderData[dbId];
        if (taskInDb) {
            return {
                ...taskInDb,
                id: taskId,
                isRepeatInstance: isInstance,
                originalId: isInstance ? dbId : undefined,
                date: isInstance ? taskId.split('_').pop() : taskInDb.date
            };
        }
        console.warn('[Kanban] findOrCreateUiTask: Task not found in DB', { taskId, dbId, isInstance });
        return null;
    }

    /**
     * 跨项目移动前清理项目专属字段，并确定需要解除的父子关系。
     */
    private async prepareCrossProjectMove(taskIds: string[], reminderData: any, targetProjectId?: string | null): Promise<Set<string>> {
        const changedIds = new Set<string>();
        if (!targetProjectId) return changedIds;
        const movingIds = new Set<string>();
        for (const taskId of taskIds) {
            const task = this.findOrCreateUiTask(taskId, reminderData);
            const dbId = task?.isRepeatInstance ? task.originalId : task?.id;
            if (!dbId || !reminderData[dbId]) continue;
            movingIds.add(dbId);
            this.getAllDescendantIds(dbId, reminderData).forEach(id => movingIds.add(id));
        }
        const crossProjectIds = [...movingIds].filter(id => reminderData[id].projectId !== targetProjectId);
        if (!crossProjectIds.length) return changedIds;
        const statuses = await this.projectManager.getProjectKanbanStatuses(targetProjectId);
        const validStatuses = new Set(statuses.map(status => status.id));
        const fallbackStatus = statuses.find(status => status.id === 'doing') || statuses.find(status => status.id !== 'completed');
        for (const id of crossProjectIds) {
            const task = reminderData[id];
            // 这些 ID 属于源项目，目标分组等显式值随后由批量更新写入。
            delete task.customGroupId;
            delete task.milestoneId;
            delete task.tagIds;
            if (!task.completed && !validStatuses.has(task.kanbanStatus) && fallbackStatus) {
                task.kanbanStatus = fallbackStatus.id;
            }
            if (task.parentId && !movingIds.has(task.parentId) && reminderData[task.parentId]?.projectId !== targetProjectId) {
                delete task.parentId;
            }
            changedIds.add(id);
        }
        return changedIds;
    }

    /** 批量更新任务属性（用于拖拽）。 */
    private async batchUpdateTasks(taskIds: string[], updates: { kanbanStatus?: string, customGroupId?: string | null, tagIds?: string[], milestoneId?: string | null, projectId?: string | null, priority?: string, sort?: number, sortStep?: number }) {
        // console.log('[Kanban] batchUpdateTasks called:', { taskIds, updates });
        try {
            if (updates.kanbanStatus === 'completed' && this.plugin?.playTaskCompleteSound) {
                this.plugin.playTaskCompleteSound();
            }
            const reminderData = await this.getReminders();
            const undo = updates.kanbanStatus ? new TaskActionUndo(this.plugin, reminderData) : undefined;
            // 如果尝试修改状态（尤其是将任务移出 doing/completed），在执行前先检查是否有未完成且日期为今天或已过的任务。
            // 若存在此类任务，提示用户需先修改任务时间才能移出“进行中”。
            try {
                const today = getLogicalDateString();
                const offendingTasks: any[] = [];
                if (updates.kanbanStatus) {
                    for (const tid of taskIds) {
                        const uiTask = this.findOrCreateUiTask(tid, reminderData);
                        if (!uiTask) continue;
                        if (uiTask.completed) continue;
                        if (uiTask.date && compareDateStrings(this.getTaskLogicalDate(uiTask.date, uiTask.time), today) <= 0) {
                            const target = updates.kanbanStatus;
                            if (target !== 'doing' && target !== 'completed' && !this.isAbandonedStatus(target)) {
                                offendingTasks.push(uiTask);
                            }
                        }
                    }
                }

                if (offendingTasks.length > 0) {
                    // 弹窗提示：告知哪些任务为今天或已过。用户可选择：取消、继续移动其余任务（跳过这些任务）、编辑首个任务时间。
                    const untitledText = i18n('untitledTask') || '无标题';
                    const listHtml = offendingTasks.slice(0, 6).map(t => `<li style="margin-bottom:4px;">${t.title || `（${untitledText}）`}</li>`).join('');
                    const moreTasksText = i18n('andMoreTasks', { count: String(offendingTasks.length - 6) }) || `... 还有 ${offendingTasks.length - 6} 个任务`;
                    const moreNote = offendingTasks.length > 6 ? `<div style="margin-top:6px; color:var(--b3-theme-on-surface-light);">${moreTasksText}</div>` : '';
                    const dialog = new Dialog({
                        title: i18n('warnTodayOrPastTasks') || '警告：包含今日/已过任务',
                        content: `
                            <div class="b3-dialog__content">
                                <p>${i18n('tasksDateTodayOrPast', { count: String(offendingTasks.length) }) || `所选任务中有 <strong>${offendingTasks.length}</strong> 个任务的日期为今天或已过，系统会将这些任务自动显示在“进行中”列。`}</p>
                                <p>${i18n('moveOutDoingHint') || '要将这些任务移出“进行中”，请先修改它们的日期或时间。'}</p>
                                <ul style="margin-top:8px; padding-left:16px;">${listHtml}</ul>
                                ${moreNote}
                            </div>
                            <div class="b3-dialog__action">
                                <button class="b3-button b3-button--cancel" id="cancelBtn">${i18n('cancel')}</button>
                                <button class="b3-button b3-button--outline" id="continueBtn">${i18n('continueMoveRest') || '继续移动其余任务（跳过这些）'}</button>
                                <button class="b3-button b3-button--primary" id="editBtn">${i18n('editFirstTaskTime') || '编辑第一个任务时间'}</button>
                            </div>
                        `,
                        width: "520px"
                    });

                    const choice = await new Promise<string>((resolve) => {
                        const cancelBtn = dialog.element.querySelector('#cancelBtn') as HTMLButtonElement;
                        const continueBtn = dialog.element.querySelector('#continueBtn') as HTMLButtonElement;
                        const editBtn = dialog.element.querySelector('#editBtn') as HTMLButtonElement;

                        cancelBtn.addEventListener('click', () => { dialog.destroy(); resolve('cancel'); });
                        continueBtn.addEventListener('click', () => { dialog.destroy(); resolve('continue'); });
                        editBtn.addEventListener('click', async () => { dialog.destroy(); resolve('edit'); });
                    });

                    if (choice === 'cancel') {
                        return; // 中断所有操作
                    }

                    if (choice === 'edit') {
                        // 编辑第一个有问题的任务
                        await this.editTask(offendingTasks[0]);
                        return;
                    }

                    if (choice === 'continue') {
                        // 过滤掉有问题的任务，继续处理其余任务
                        const offendingIds = new Set(offendingTasks.map(t => t.id));
                        taskIds = taskIds.filter(id => !offendingIds.has(id));
                        if (taskIds.length === 0) return; // 没有剩余任务可处理
                    }
                }
            } catch (err) {
                // 忽略日期解析错误，继续后续更新
            }
            const movedIds = await this.prepareCrossProjectMove(taskIds, reminderData, updates.projectId);
            const blocksToUpdate = new Set<string>();
            movedIds.forEach(id => {
                const task = reminderData[id];
                if (task.blockId || task.docId) blocksToUpdate.add(task.blockId || task.docId);
            });
            let hasChanges = movedIds.size > 0;
            let updatedCount = 0;
            const recurringOriginalIds = new Set<string>();

            for (const taskId of taskIds) {
                const uiTask = this.findOrCreateUiTask(taskId, reminderData);
                if (!uiTask) {
                    console.log('[Kanban] Skipping task (no uiTask):', taskId);
                    continue;
                }

                // 确定DB中的ID（兼容重复实例）
                const dbId = uiTask.isRepeatInstance ? uiTask.originalId : uiTask.id;
                const taskInDb = reminderData[dbId];
                if (!taskInDb) {
                    console.log('[Kanban] Skipping task (not in DB):', { taskId, dbId });
                    continue;
                }

                // Dida365 stores tags on the recurring task itself.
                if (uiTask.isRepeatInstance && taskInDb.subscriptionType === 'dida' && updates.tagIds !== undefined &&
                    JSON.stringify(taskInDb.tagIds || []) !== JSON.stringify(updates.tagIds)) {
                    taskInDb.tagIds = [...updates.tagIds];
                    hasChanges = true;
                    updatedCount++;
                }

                // console.log('[Kanban] Processing task update:', { taskId, title: taskInDb.title, dbId });

                if (uiTask.isRepeatInstance && uiTask.originalId) {
                    const instanceDate = uiTask.date;
                    // [FIX] 收集包括自身在内的所有相关 ghost 实例对应的原始 ID
                    // 因为 ghost 实例的修改是存储在原始任务的 instanceModifications 中的
                    const originalId = uiTask.originalId;
                    const originalIdsToUpdate = [originalId, ...this.getAllDescendantIds(originalId, reminderData)];
                    if (updates.kanbanStatus) {
                        originalIdsToUpdate.forEach((id) => recurringOriginalIds.add(id));
                    }

                    let instanceDescendantChanged = false;

                    for (const oid of originalIdsToUpdate) {
                        const originalTask = reminderData[oid];
                        if (!originalTask) continue;

                        let instanceChanged = false;
                        const instanceCompletedTime = getLocalDateTimeString(new Date());

                        // 拖动重复实例调整状态：仅更新实例级 kanbanStatus，不修改原始任务全局状态
                        if (updates.kanbanStatus) {
                            const newStatus = updates.kanbanStatus;
                            const normalizedStatus = newStatus === 'doing' ? 'doing' : newStatus;
                            const currentKanbanStatus = getInstanceField(getRepeatInstanceState(originalTask, instanceDate), 'kanbanStatus', undefined);
                            if (currentKanbanStatus !== normalizedStatus) {
                                setRepeatInstanceOverride(originalTask, instanceDate, 'kanbanStatus', normalizedStatus);
                                instanceChanged = true;
                            }
                            if (setRepeatInstanceCompletion(originalTask, instanceDate, newStatus === 'completed', instanceCompletedTime)) {
                                instanceChanged = true;
                            }
                        }

                        // Instance Group Update
                        if (updates.customGroupId !== undefined) {
                            const newGroup = updates.customGroupId;
                            const currentGroupId = getInstanceField(getRepeatInstanceState(originalTask, instanceDate), 'customGroupId', undefined);
                            if (newGroup === null) {
                                if (currentGroupId !== undefined) {
                                    setRepeatInstanceOverride(originalTask, instanceDate, 'customGroupId', undefined);
                                    instanceChanged = true;
                                }
                            } else {
                                if (currentGroupId !== newGroup) {
                                    setRepeatInstanceOverride(originalTask, instanceDate, 'customGroupId', newGroup);
                                    instanceChanged = true;
                                }
                            }
                        }

                        // Dragging an instance should update the original task priority, not an instance override
                        if (updates.priority !== undefined) {
                            const newPriority = updates.priority;
                            if (getInstanceField(getRepeatInstanceState(originalTask, instanceDate), 'priority', undefined) !== undefined) {
                                setRepeatInstanceOverride(originalTask, instanceDate, 'priority', undefined);
                                instanceChanged = true;
                            }
                            if (originalTask.priority !== newPriority) {
                                originalTask.priority = newPriority;
                                instanceChanged = true;
                            }
                        }

                        // Series Project Update (Applied to original task definition)
                        if (updates.projectId !== undefined) {
                            const newProject = updates.projectId;
                            if (newProject === null) {
                                if (originalTask.projectId !== undefined) {
                                    delete originalTask.projectId;
                                    instanceChanged = true;
                                }
                            } else {
                                if (originalTask.projectId !== newProject) {
                                    originalTask.projectId = newProject;
                                    instanceChanged = true;
                                }
                            }
                        }

                        if (instanceChanged) {
                            instanceDescendantChanged = true;
                            if (originalTask.blockId || originalTask.docId) {
                                blocksToUpdate.add(originalTask.blockId || originalTask.docId);
                            }
                        }
                    }

                    // [更正/新增] 同步基准任务定义 (Base Task Definition)
                    // project/group 写入原始定义；状态仅写入实例级覆盖，避免改动原始任务状态
                    const baseTask = reminderData[originalId];
                    if (baseTask) {
                        let baseTaskChanged = false;
                        const instanceCompletedTime = getLocalDateTimeString(new Date());
                        if (updates.projectId !== undefined && baseTask.projectId !== updates.projectId) {
                            baseTask.projectId = updates.projectId;
                            baseTaskChanged = true;
                        }
                        if (updates.customGroupId !== undefined && baseTask.customGroupId !== updates.customGroupId) {
                            if (updates.customGroupId === null) delete baseTask.customGroupId;
                            else baseTask.customGroupId = updates.customGroupId;
                            baseTaskChanged = true;
                        }
                        if (updates.kanbanStatus) {
                            const normalizedStatus = updates.kanbanStatus === 'doing' ? 'doing' : updates.kanbanStatus;
                            const currentBaseKanbanStatus = getInstanceField(getRepeatInstanceState(baseTask, instanceDate), 'kanbanStatus', undefined);
                            if (currentBaseKanbanStatus !== normalizedStatus) {
                                setRepeatInstanceOverride(baseTask, instanceDate, 'kanbanStatus', normalizedStatus);
                                baseTaskChanged = true;
                            }
                            if (setRepeatInstanceCompletion(baseTask, instanceDate, updates.kanbanStatus === 'completed', instanceCompletedTime)) {
                                baseTaskChanged = true;
                            }
                        }

                        if (baseTaskChanged) {
                            if (baseTask.blockId || baseTask.docId) {
                                blocksToUpdate.add(baseTask.blockId || baseTask.docId);
                            }
                            hasChanges = true;
                        }
                    }

                    const originalParentStatus = this.getTaskStatus(uiTask);

                    for (const oid of originalIdsToUpdate) {
                        if (oid === originalId) continue; // 跳过根任务，根任务的普通更新在 instMod 循环外由 normal item 逻辑或后续逻辑处理并不准确，
                        // 实际上这里的逻辑是处理 “当拖动实例 A 时，A 的子任务 B (也是DB中的一条记录) 该如何更新”。

                        const subTaskInDb = reminderData[oid];
                        if (!subTaskInDb) continue;

                        let subTaskChanged = false;
                        const instanceCompletedTime = getLocalDateTimeString(new Date());
                        const isGhostSeriesTask = originalIdsToUpdate.includes(oid);

                        // 同步项目
                        if (updates.projectId !== undefined) {
                            if (subTaskInDb.projectId !== updates.projectId) {
                                subTaskInDb.projectId = updates.projectId;
                                subTaskChanged = true;
                            }
                        }

                        // 同步状态到实例级覆盖（ghost 系列子任务不改原始定义状态）
                        let shouldUpdateStatus = false;
                        if (updates.kanbanStatus) {
                            let isCompleted = false;
                            let originalItemStatus = '';
                            if (isGhostSeriesTask) {
                                const subInstState = getRepeatInstanceState(subTaskInDb, instanceDate);
                                isCompleted = isRepeatInstanceCompleted(subTaskInDb, instanceDate);
                                const tempSubInst = {
                                    ...subTaskInDb,
                                    isRepeatInstance: true,
                                    originalId: subTaskInDb.id,
                                    date: instanceDate,
                                    kanbanStatus: getInstanceField(subInstState, 'kanbanStatus', undefined),
                                    completed: getInstanceField(subInstState, 'completed', undefined)
                                };
                                originalItemStatus = this.getTaskStatus(tempSubInst);
                            } else {
                                isCompleted = !!subTaskInDb.completed;
                                originalItemStatus = this.getTaskStatus(subTaskInDb);
                            }

                            if (updates.kanbanStatus === 'abandoned') {
                                shouldUpdateStatus = !isCompleted;
                            } else {
                                shouldUpdateStatus = (originalItemStatus === originalParentStatus);
                            }
                        }

                        if (updates.kanbanStatus && shouldUpdateStatus) {
                            const normalizedStatus = updates.kanbanStatus === 'doing' ? 'doing' : updates.kanbanStatus;
                            if (isGhostSeriesTask) {
                                const currentSubKanbanStatus = getInstanceField(getRepeatInstanceState(subTaskInDb, instanceDate), 'kanbanStatus', undefined);
                                if (currentSubKanbanStatus !== normalizedStatus) {
                                    setRepeatInstanceOverride(subTaskInDb, instanceDate, 'kanbanStatus', normalizedStatus);
                                    subTaskChanged = true;
                                }
                                if (setRepeatInstanceCompletion(subTaskInDb, instanceDate, updates.kanbanStatus === 'completed', instanceCompletedTime)) {
                                    subTaskChanged = true;
                                }
                            } else if (updates.kanbanStatus === 'completed') {
                                if (!subTaskInDb.completed || subTaskInDb.kanbanStatus !== 'completed') {
                                    subTaskInDb.completed = true;
                                    this.syncCustomProgressOnCompletion(subTaskInDb, true);
                                    subTaskInDb.completedTime = instanceCompletedTime;
                                    subTaskInDb.kanbanStatus = 'completed';
                                    subTaskChanged = true;
                                }
                            } else if (subTaskInDb.completed || subTaskInDb.kanbanStatus !== updates.kanbanStatus) {
                                subTaskInDb.completed = false;
                                delete subTaskInDb.completedTime;
                                subTaskInDb.kanbanStatus = normalizedStatus;
                                subTaskChanged = true;
                            }
                        }

                        if (subTaskChanged) {
                            if (subTaskInDb.blockId || subTaskInDb.docId) {
                                blocksToUpdate.add(subTaskInDb.blockId || subTaskInDb.docId);
                            }
                            hasChanges = true;
                        }
                    }

                    if (instanceDescendantChanged) {
                        hasChanges = true;
                        updatedCount++;
                    }
                } else {
                    // 计算要更新的任务：包括当前任务及其所有后代（基于 reminderData）
                    const toUpdateIds = [dbId, ...this.getAllDescendantIds(dbId, reminderData)];
                    const parentTask = reminderData[dbId];
                    const originalParentStatus = parentTask ? this.getTaskStatus(parentTask) : '';

                    // 对于实例性操作（拖动实例），保留原先的逻辑只对原始任务做更改；但一般拖动应作用于原始与其后代
                    for (const uid of toUpdateIds) {
                        const item = reminderData[uid];
                        if (!item) continue;

                        let itemChanged = false;

                        if (uid === dbId && updates.sort !== undefined) {
                            item.sort = updates.sort + taskIds.indexOf(taskId) * (updates.sortStep ?? 0);
                            itemChanged = true;
                        }

                        let shouldUpdateStatus = (uid === dbId);
                        if (!shouldUpdateStatus && updates.kanbanStatus) {
                            const originalItemStatus = this.getTaskStatus(item);
                            if (updates.kanbanStatus === 'abandoned') {
                                shouldUpdateStatus = !item.completed;
                            } else {
                                shouldUpdateStatus = (originalItemStatus === originalParentStatus);
                            }
                        }

                        // Status Update (只对非实例任务的定义进行修改)
                        if (updates.kanbanStatus && shouldUpdateStatus) {
                            const newStatus = updates.kanbanStatus;
                            if (newStatus === 'completed') {
                                if (!item.completed) {
                                    item.completed = true;
                                    this.syncCustomProgressOnCompletion(item, true);
                                    item.completedTime = getLocalDateTimeString(new Date());
                                    item.kanbanStatus = 'completed';
                                    itemChanged = true;
                                }
                            } else {
                                if (item.completed || item.kanbanStatus !== newStatus) {
                                    item.completed = false;
                                    delete item.completedTime;
                                    item.kanbanStatus = newStatus === 'doing' ? 'doing' : newStatus;
                                    itemChanged = true;
                                }
                            }
                        }

                        // Group Update
                        if (updates.customGroupId !== undefined) {
                            const newGroup = updates.customGroupId;
                            if (newGroup === null) {
                                if (item.customGroupId !== undefined) {
                                    delete item.customGroupId;
                                    itemChanged = true;
                                }
                            } else {
                                if (item.customGroupId !== newGroup) {
                                    item.customGroupId = newGroup;
                                    itemChanged = true;
                                }
                            }
                        }

                        // Tag Update
                        if (updates.tagIds !== undefined) {
                            const newTags = updates.tagIds || [];
                            const currentTags = item.tagIds || [];
                            const hasDifference = currentTags.length !== newTags.length || !newTags.every((t: string) => currentTags.includes(t));
                            if (hasDifference) {
                                item.tagIds = [...newTags];
                                itemChanged = true;
                            }
                        }

                        // Milestone Update
                        if (updates.milestoneId !== undefined) {
                            const newMilestone = updates.milestoneId;
                            if (newMilestone === null) {
                                if (item.milestoneId !== undefined) {
                                    delete item.milestoneId;
                                    itemChanged = true;
                                }
                            } else {
                                if (item.milestoneId !== newMilestone) {
                                    item.milestoneId = newMilestone;
                                    itemChanged = true;
                                }
                            }
                        }

                        // Priority Update
                        if (updates.priority !== undefined) {
                            const newPriority = updates.priority;
                            if (item.priority !== newPriority) {
                                item.priority = newPriority;
                                itemChanged = true;
                            }
                        }

                        // Project Update
                        if (updates.projectId !== undefined) {
                            const newProject = updates.projectId;
                            if (newProject === null) {
                                if (item.projectId !== undefined) {
                                    delete item.projectId;
                                    itemChanged = true;
                                }
                            } else {
                                if (item.projectId !== newProject) {
                                    item.projectId = newProject;
                                    itemChanged = true;
                                }
                            }
                        }

                        if (itemChanged) {
                            // console.log('[Kanban] Task updated in DB cache:', { taskId: item.id, itemChanged, finalProject: item.projectId, finalStatus: item.kanbanStatus });
                            hasChanges = true;
                            updatedCount++;
                            if (item.blockId || item.docId) {
                                blocksToUpdate.add(item.blockId || item.docId);
                            }
                        }
                    }
                }
            }

            if (hasChanges) {
                if (undo) await undo.save(reminderData);
                else await saveReminders(this.plugin, reminderData);
                await this.refreshRecurringMobileNotifications(reminderData, recurringOriginalIds);
                // 跨项目时源看板也要刷新，不能仅广播目标项目。
                this.dispatchReminderUpdate(true, movedIds.size > 0);
                await this.queueLoadTasks(); // Full reload
                if (!undo) showMessage(i18n("batchUpdateSuccess", { count: String(updatedCount) }));

                for (const blockId of blocksToUpdate) {
                    try {
                        await updateBindBlockAtrrs(blockId, this.plugin);
                    } catch (err) { console.warn(err); }
                }
                undo?.show(getTaskStatusUndoMessage(updates.kanbanStatus));
            }

        } catch (e) {
            if (e instanceof DidaTransferCancelled) return;
            console.error("Batch update failed", e);
            showMessage(e instanceof DidaLocalMoveError || e instanceof DidaTagSyncError ? e.message : i18n('operationFailedRetry'));
        }
    }

    /**
     * 批量设置分组
     */
    private async batchSetGroup(): Promise<void> {
        const selectedIds = Array.from(this.selectedTaskIds);
        if (selectedIds.length === 0) return;

        try {
            const { ProjectManager } = await import('../dataManager/projectManager');
            const projectManager = ProjectManager.getInstance(this.plugin);
            const groups = await projectManager.getProjectCustomGroups(this.projectId);

            // 过滤掉已归档的分组
            const activeGroups = groups.filter((g: any) => !g.archived);

            const groupOptions = [
                `<option value="">${i18n('noGroup') || '无分组'}</option>`,
                ...activeGroups.map(g => `<option value="${g.id}">${g.icon || ''} ${g.name}</option>`)
            ].join('');

            const dialog = new Dialog({
                title: i18n('batchSetGroup') || '批量设置分组',
                content: `
                    <div class="b3-dialog__content">
                        <div class="b3-form__group">
                            <label class="b3-form__label">${i18n('selectGroup') || '选择分组'}</label>
                            <select id="batchGroupSelect" class="b3-select" style="width: 100%;">
                                ${groupOptions}
                            </select>
                        </div>
                    </div>
                    <div class="b3-dialog__action">
                        <button class="b3-button b3-button--cancel" id="batchGroupCancel">${i18n('cancel')}</button>
                        <button class="b3-button b3-button--primary" id="batchGroupConfirm">${i18n('confirm')}</button>
                    </div>
                `,
                width: '320px'
            });

            const groupSelect = dialog.element.querySelector('#batchGroupSelect') as HTMLSelectElement;
            const cancelBtn = dialog.element.querySelector('#batchGroupCancel') as HTMLButtonElement;
            const confirmBtn = dialog.element.querySelector('#batchGroupConfirm') as HTMLButtonElement;

            cancelBtn.addEventListener('click', () => dialog.destroy());

            confirmBtn.addEventListener('click', async () => {
                const groupId = groupSelect.value || null;
                dialog.destroy();

                try {
                    await this.batchUpdateTasks(selectedIds, { customGroupId: groupId });
                    this.queueLoadTasks(); // batchUpdateTasks calls saveReminders and dispatch, but we can queue refresh just in case
                } catch (error) {
                    console.error("Failed to set groups in batch:", error);
                    showMessage(i18n('batchUpdateFailed') || '批量更新失败');
                }
            });
        } catch (error) {
            console.error("Failed to get group list:", error);
            showMessage(i18n('loadGroupsFailed') || '加载分组失败');
        }
    }


    /**
     * 批量设置里程碑
     */
    private async batchSetMilestone(): Promise<void> {
        const selectedIds = Array.from(this.selectedTaskIds);
        if (selectedIds.length === 0) return;

        // 再次校验分组一致性
        const firstId = selectedIds[0];
        const firstTask = this.tasks.find(t => t.id === firstId);
        if (!firstTask) return;

        const targetGroupId = firstTask.customGroupId;
        const allSameGroup = selectedIds.every(id => {
            const t = this.tasks.find(task => task.id === id);
            return t && t.customGroupId === targetGroupId;
        });

        if (!allSameGroup) {
            showMessage(i18n('batchMilestoneMixedGroups') || '批量设置里程碑仅支持同一分组内的任务');
            return;
        }

        // 获取可用里程碑
        let milestones: any[] = [];
        try {
            if (targetGroupId) {
                const groups = await this.projectManager.getProjectCustomGroups(this.projectId);
                const group = groups.find((g: any) => g.id === targetGroupId);
                if (group && group.milestones) {
                    milestones = group.milestones.filter((m: any) => !m.archived);
                }
            } else {
                const projectData = await this.plugin.loadProjectData() || {};
                const project = projectData[this.projectId];
                if (project && project.milestones) {
                    milestones = project.milestones.filter((m: any) => !m.archived);
                }
            }
        } catch (e) {
            console.error("Failed to get milestone", e);
        }

        if (milestones.length === 0) {
            showMessage(i18n('noMilestonesInGroup') || '该分组无可用里程碑');
            return;
        }

        const milestoneOptions = [
            `<option value="">${i18n('noMilestone') || '无里程碑'}</option>`,
            ...milestones.map(m => `<option value="${m.id}">${m.icon || '🚩'} ${m.name}</option>`)
        ].join('');

        const dialog = new Dialog({
            title: i18n('batchSetMilestone') || '批量设置里程碑',
            content: `
                <div class="b3-dialog__content">
                    <div class="b3-form__group">
                        <label class="b3-form__label">${i18n('selectMilestone') || '选择里程碑'}</label>
                        <select id="batchMilestoneSelect" class="b3-select" style="width: 100%;">
                            ${milestoneOptions}
                        </select>
                    </div>
                </div>
                <div class="b3-dialog__action">
                    <button class="b3-button b3-button--cancel" id="batchMilestoneCancel">${i18n('cancel')}</button>
                    <button class="b3-button b3-button--primary" id="batchMilestoneConfirm">${i18n('confirm')}</button>
                </div>
            `,
            width: '320px'
        });

        const milestoneSelect = dialog.element.querySelector('#batchMilestoneSelect') as HTMLSelectElement;
        const cancelBtn = dialog.element.querySelector('#batchMilestoneCancel') as HTMLButtonElement;
        const confirmBtn = dialog.element.querySelector('#batchMilestoneConfirm') as HTMLButtonElement;

        cancelBtn.addEventListener('click', () => dialog.destroy());

        confirmBtn.addEventListener('click', async () => {
            const milestoneId = milestoneSelect.value || null;
            dialog.destroy();

            try {
                await this.batchUpdateTasks(selectedIds, { milestoneId: milestoneId });
                this.queueLoadTasks();
            } catch (error) {
                console.error("Failed to set milestones in batch:", error);
                showMessage(i18n('batchUpdateFailed') || '批量更新失败');
            }
        });
    }

    /**
     * 批量设置优先级
     */
    private async batchSetPriority(): Promise<void> {
        const selectedIds = Array.from(this.selectedTaskIds);
        if (selectedIds.length === 0) return;

        const priorities = [
            { id: 'none', name: i18n('noPriority') || '无优先级', icon: '' },
            { id: 'low', name: i18n('lowPriority') || '低优先级', icon: '🔵' },
            { id: 'medium', name: i18n('mediumPriority') || '中优先级', icon: '🟡' },
            { id: 'high', name: i18n('highPriority') || '高优先级', icon: '🔴' }
        ];

        const priorityOptions = priorities.map(p =>
            `<option value="${p.id}">${p.icon} ${p.name}</option>`
        ).join('');

        const dialog = new Dialog({
            title: i18n('batchSetPriority') || '批量设置优先级',
            content: `
                <div class="b3-dialog__content">
                    <div class="b3-form__group">
                        <label class="b3-form__label">${i18n('selectPriority') || '选择优先级'}</label>
                        <select id="batchPrioritySelect" class="b3-select" style="width: 100%;">
                            ${priorityOptions}
                        </select>
                    </div>
                </div>
                <div class="b3-dialog__action">
                    <button class="b3-button b3-button--cancel" id="batchPriorityCancel">${i18n('cancel')}</button>
                    <button class="b3-button b3-button--primary" id="batchPriorityConfirm">${i18n('confirm')}</button>
                </div>
            `,
            width: '320px'
        });

        const prioritySelect = dialog.element.querySelector('#batchPrioritySelect') as HTMLSelectElement;
        const cancelBtn = dialog.element.querySelector('#batchPriorityCancel') as HTMLButtonElement;
        const confirmBtn = dialog.element.querySelector('#batchPriorityConfirm') as HTMLButtonElement;

        cancelBtn.addEventListener('click', () => dialog.destroy());

        confirmBtn.addEventListener('click', async () => {
            const newPriority = prioritySelect.value;
            dialog.destroy();

            try {
                await this.batchUpdateTasks(selectedIds, { priority: newPriority });
                this.queueLoadTasks();
            } catch (error) {
                console.error("Failed to set priorities in batch:", error);
                showMessage(i18n('batchUpdateFailed') || '批量更新失败');
            }
        });
    }

    /**
     * 批量删除任务
     */
    private batchDelete(): void {
        const selectedIds = Array.from(this.selectedTaskIds);
        if (selectedIds.length === 0 || this.isBatchDeletingTasks) return;

        const visibleTasks = new Map(this.tasks.map(task => [task.id, task]));
        const taskIds = selectedIds.map(id => {
            const task = visibleTasks.get(id);
            return task?.subscriptionType === 'dida' && task.isRepeatInstance && task.originalId ? task.originalId : id;
        });
        const message = i18n('confirmKanbanBatchDeleteMessage', { count: String(selectedIds.length) });
        const includesDidaSeries = taskIds.some((id, index) => id !== selectedIds[index]);

        // 确认对话框 - 思源 confirm 使用回调方式
        confirm(
            i18n('confirmBatchDelete'),
            includesDidaSeries ? `${message}<br>${i18n('confirmBatchDeleteDidaSeries')}` : message,
            async () => {
                if (this.isBatchDeletingTasks) return;
                this.isBatchDeletingTasks = true;
                try {
                    await this.deleteTasksByIds(taskIds);
                } catch (error) {
                    console.error("Batch deletion failed:", error);
                    showMessage(i18n('batchDeleteFailed'));
                } finally {
                    this.isBatchDeletingTasks = false;
                }
            }
        );
    }


    /**
     * 批量删除任务
     */
    private async deleteTasksByIds(taskIds: string[]): Promise<void> {
        const reminderData = await getAllReminders(this.plugin, undefined, true, 'none', { strict: true });
        const targetIds = collectTaskDeletionIds(reminderData, taskIds.filter(id => reminderData[id]));
        const localIds = Array.from(targetIds).filter(id => !reminderData[id].isSubscribed);
        const didaTasks = Array.from(targetIds, id => reminderData[id])
            .filter(task => task.isSubscribed && task.subscriptionType === 'dida');

        let undo: TaskActionUndo | undefined;
        if (localIds.length > 0) {
            const nextReminders = { ...reminderData };
            for (const id of localIds) delete nextReminders[id];
            undo = new TaskActionUndo(this.plugin, reminderData);
            await undo.save(nextReminders);
        }

        const deletedIds = new Set(localIds);
        try {
            for (const id of await deleteDidaSubscriptionTasks(this.plugin, didaTasks)) deletedIds.add(id);
        } catch (error) {
            console.warn('Failed to delete the selected Dida365 tasks:', error);
        }
        if (deletedIds.size === 0) {
            showMessage(i18n('batchDeleteFailed'));
            return;
        }

        const boundIds = new Set<string>();
        for (const id of deletedIds) {
            const task = reminderData[id];
            if (task.blockId || task.docId) boundIds.add(task.blockId || task.docId);
            for (const state of Object.values(task.repeat?.instances || {}) as any[]) {
                if (state?.blockId || state?.docId) boundIds.add(state.blockId || state.docId);
            }
            this.selectedTaskIds.delete(id);
        }
        this.tasks = this.tasks.filter(task => {
            if (!deletedIds.has(task.id) && !deletedIds.has(task.originalId)) return true;
            this.selectedTaskIds.delete(task.id);
            return false;
        });
        this.reminderData = null;
        this.updateBatchToolbar();
        this.dispatchReminderUpdate(true);
        void this.queueLoadTasks();

        const counts = { count: String(deletedIds.size), local: String(localIds.length) };
        if (undo) {
            undo.show(i18n(deletedIds.size === localIds.length ? 'reminderDeleted' : 'batchDeleteLocalUndo', counts));
        } else if (deletedIds.size === targetIds.size) {
            showMessage(i18n('batchDeleteSuccess', counts));
        }
        if (deletedIds.size < targetIds.size) {
            showMessage(i18n('batchDeletePartial', { ...counts, remaining: String(targetIds.size - deletedIds.size) }));
        }

        const effects = [
            ...Array.from(deletedIds, id => () => this.plugin.cancelMobileNotification?.(id)),
            ...Array.from(boundIds, id => () => updateBindBlockAtrrs(id, this.plugin)),
        ];
        const results = await Promise.allSettled(effects.map(effect => Promise.resolve().then(effect)));
        for (const result of results) {
            if (result.status === 'rejected') console.warn('Failed to refresh a deleted task:', result.reason);
        }
    }

    private async refreshRecurringMobileNotifications(reminderData: any, originalIds: Iterable<string>): Promise<void> {
        const uniqueIds = Array.from(new Set(Array.from(originalIds || []).filter(Boolean)));
        if (uniqueIds.length === 0) return;

        if (this.plugin?.updateMobileNotification) {
            for (const originalId of uniqueIds) {
                const originalReminder = reminderData?.[originalId];
                if (!originalReminder) continue;
                try {
                    await this.plugin.updateMobileNotification(originalReminder);
                } catch (e) {
                    console.warn("Failed to refresh recurring task mobile notifications in kanban:", originalId, e);
                }
            }
            return;
        }

        // 兼容兜底：无 updateMobileNotification 时，至少清理该系列通知，避免继续提醒
        if (this.plugin?.cancelMobileNotification) {
            for (const originalId of uniqueIds) {
                try {
                    await this.plugin.cancelMobileNotification(originalId);
                } catch (e) {
                    console.warn("Failed to cancel recurring task mobile notifications in kanban:", originalId, e);
                }
            }
        }
    }

    private handleDragScroll(clientX: number, clientY: number, targetEl: HTMLElement) {
        if (this.disposed) return;
        this.lastDragClientX = clientX;
        this.lastDragClientY = clientY;
        this.lastDragTime = Date.now();
        if (this.dragScrollIntervalId !== null) return;

        this.dragScrollIntervalId = window.setInterval(() => {
            if (Date.now() - this.lastDragTime > 200) {
                this.stopDragScroll();
                return;
            }

            if (this.lastDragClientX === null || this.lastDragClientY === null) {
                this.stopDragScroll();
                return;
            }

            // 1. 处理列的垂直滚动
            const columnContent = targetEl.closest('.kanban-column-content') as HTMLElement | null;
            if (columnContent) {
                const rect = columnContent.getBoundingClientRect();
                const threshold = 40; // px near top/bottom to start scrolling
                const maxSpeed = 15; // px per tick

                const distTop = this.lastDragClientY - rect.top;
                const distBottom = rect.bottom - this.lastDragClientY;

                if (distTop >= 0 && distTop < threshold) {
                    const speed = Math.max(2, Math.round((1 - distTop / threshold) * maxSpeed));
                    columnContent.scrollTop -= speed;
                } else if (distBottom >= 0 && distBottom < threshold) {
                    const speed = Math.max(2, Math.round((1 - distBottom / threshold) * maxSpeed));
                    columnContent.scrollTop += speed;
                }
            }

            // 2. 处理主容器的水平滚动
            const kanbanContainer = this.container.querySelector('.project-kanban-container') as HTMLElement | null;
            if (kanbanContainer) {
                const rect = kanbanContainer.getBoundingClientRect();
                const threshold = 60; // px near left/right to start scrolling
                const maxSpeed = 20; // px per tick

                const distLeft = this.lastDragClientX - rect.left;
                const distRight = rect.right - this.lastDragClientX;

                if (distLeft >= 0 && distLeft < threshold) {
                    const speed = Math.max(2, Math.round((1 - distLeft / threshold) * maxSpeed));
                    kanbanContainer.scrollLeft -= speed;
                } else if (distRight >= 0 && distRight < threshold) {
                    const speed = Math.max(2, Math.round((1 - distRight / threshold) * maxSpeed));
                    kanbanContainer.scrollLeft += speed;
                }
            }
        }, 30);
    }

    private stopDragScroll() {
        if (this.dragScrollIntervalId !== null) {
            clearInterval(this.dragScrollIntervalId);
            this.dragScrollIntervalId = null;
        }
        this.lastDragClientX = null;
        this.lastDragClientY = null;
    }

    /** 关闭页签、替换移动端视图和插件卸载都经过同一个幂等清理入口。 */
    public destroy(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.mobileTaskDrag?.dispose();
        this.mobileTaskDrag = null;
        this.clearScrollLoadObservers();
        this.lifecycle.dispose();
        this.unbindProjectTabDropTarget();
        this.stopDragScroll();
        if (this._debounceTimer) this.lifecycle.clearTimeout(this._debounceTimer);
        this._debounceTimer = null;
        this.completionMoveTimers.forEach(timer => this.lifecycle.clearTimeout(timer));
        this.completionMoveTimers.clear();
        this._pendingLoadResolve?.();
        this._pendingLoadResolve = null;
        this._pendingLoadPromise = null;
        this.filterDropdownMenu?.remove();
        this._groupDropIndicator?.remove();
        this._groupDragImageEl?.remove();
        this._columnDropIndicator?.remove();
        this.reminderData = null;
        this.tasks = [];
        this.container.innerHTML = '';
    }

}
