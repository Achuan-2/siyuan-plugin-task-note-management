<script lang="ts">
    import { onDestroy, onMount } from 'svelte';
    import { i18n } from '../../pluginInstance';
    import { CategoryManager } from '../dataManager/categoryManager';
    import { ProjectManager } from '../dataManager/projectManager';
    import { showMessage, confirm, getFrontend } from 'siyuan';
    import { AVAILABLE_SORT_METHODS } from '../../utils/sortConfig';
    import type { SortCriterion } from '../../utils/sortConfig';
    import { getDragHandleIcon } from '../../utils/dragHandleIcon';
    import { LongPressTaskDrag } from '../../utils/longPressTaskDrag';

    export let plugin: any;
    export let onFilterApplied: (filter: FilterConfig) => void;

    type DateFilterType =
        | 'all'
        | 'none'
        | 'start_only'
        | 'yesterday'
        | 'today'
        | 'overdue'
        | 'tomorrow'
        | 'this_week'
        | 'next_7_days'
        | 'past_7_days'
        | 'future_x_days'
        | 'future'
        | 'custom_range'
        | 'yearly_date_range';

    interface DateFilter {
        type: DateFilterType;
        startDate?: string;
        endDate?: string;
        futureDays?: number;
        yearlyStartMonth?: number;
        yearlyStartDay?: number;
        yearlyEndMonth?: number;
        yearlyEndDay?: number;
    }

    interface FilterConfig {
        id: string;
        name: string;
        isBuiltIn: boolean;
        dateFilters: DateFilter[];
        statusFilter: 'all' | 'completed' | 'uncompleted';
        kanbanStatusNameFilters?: string[];
        projectFilters: string[];
        categoryFilters: string[];
        priorityFilters: string[];
        sortMode?: 'global' | 'custom';
        sortCriteria?: SortCriterion[];
    }

    type SortMode = 'global' | 'custom';

    const FILTER_SETTINGS_FILE = 'filter-settings.json';

    let filters: FilterConfig[] = [];
    let selectedFilter: FilterConfig | null = null;
    let isEditing = false;
    let hiddenBuiltInFilters: string[] = [];

    // Drag and drop state
    let draggedFilterId: string | null = null;
    let dragTargetId: string | null = null;
    let dragPosition: 'above' | 'below' | null = null;
    let filterListContentEl: HTMLElement | null = null;
    let mobileFilterDrag: LongPressTaskDrag<FilterConfig> | null = null;
    let isMobileClient = false;
    let categoryManager: CategoryManager;
    let projectManager: ProjectManager;
    let categories: any[] = [];
    let projects: any[] = [];
    let kanbanStatusNameOptions: string[] = [];

    function maxDayOfMonth(month: number): number {
        const daysInMonth = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
        if (month < 1 || month > 12) return 31;
        return daysInMonth[month - 1];
    }

    function clampYearlyDays() {
        yearlyStartMonth = Math.max(1, Math.min(12, yearlyStartMonth));
        yearlyEndMonth = Math.max(1, Math.min(12, yearlyEndMonth));
        yearlyStartDay = Math.max(1, Math.min(maxDayOfMonth(yearlyStartMonth), yearlyStartDay));
        yearlyEndDay = Math.max(1, Math.min(maxDayOfMonth(yearlyEndMonth), yearlyEndDay));
    }

    let filterName = '';
    let selectedDateFilters: DateFilterType[] = [];
    let isMultiSelectDateFilter = false;
    let customRangeStart = '';
    let customRangeEnd = '';
    let futureDays: number = 14;
    let yearlyStartMonth: number = 1;
    let yearlyStartDay: number = 1;
    let yearlyEndMonth: number = 12;
    let yearlyEndDay: number = 31;
    let statusFilter: 'all' | 'completed' | 'uncompleted' = 'all';
    let selectedKanbanStatusNames: string[] = ['all'];
    let selectedProjects: string[] = [];
    let selectedCategories: string[] = [];
    let selectedPriorities: string[] = [];
    let sortMode: SortMode = 'global';
    let selectedSortCriteria: SortCriterion[] = [{ method: 'time', order: 'asc' }];
    let isMultiSelectSort = false;

    function getBuiltInSortDefaults(filterId: string): { sortMode: SortMode; sortCriteria: SortCriterion[] } {
        if (filterId === 'builtin_todayCompleted' || filterId === 'builtin_yesterdayCompleted') {
            return {
                sortMode: 'custom',
                sortCriteria: [{ method: 'completed', order: 'desc' }],
            };
        }

        return {
            sortMode: 'global',
            sortCriteria: [],
        };
    }

    function normalizeSortCriteria(criteria: any): SortCriterion[] {
        const availableMethods = new Set(AVAILABLE_SORT_METHODS.map(item => item.key));
        if (!Array.isArray(criteria) || criteria.length === 0) {
            return [{ method: 'time', order: 'asc' }];
        }

        const normalized = criteria
            .map((item: any) => {
                const method = typeof item?.method === 'string' ? item.method : '';
                const order = item?.order === 'desc' ? 'desc' : 'asc';
                return { method, order };
            })
            .filter((item: SortCriterion) => availableMethods.has(item.method));

        return normalized.length > 0 ? normalized : [{ method: 'time', order: 'asc' }];
    }

    function normalizeKanbanStatusNameFilters(filters: any): string[] {
        if (!Array.isArray(filters) || filters.length === 0) {
            return ['all'];
        }
        const normalized = Array.from(
            new Set(
                filters
                    .filter((item: any) => typeof item === 'string')
                    .map((item: string) => item.trim())
                    .filter((item: string) => !!item)
            )
        );
        return normalized.length > 0 ? normalized : ['all'];
    }

    function normalizeFilterConfig(filter: FilterConfig): FilterConfig {
        const builtInDefaults = getBuiltInSortDefaults(filter.id);
        const defaults =
            filter.isBuiltIn || builtInDefaults.sortMode === 'custom'
                ? builtInDefaults
                : { sortMode: 'global' as SortMode, sortCriteria: [] as SortCriterion[] };
        const mode: SortMode = filter.sortMode === 'custom' ? 'custom' : 'global';
        const finalMode: SortMode = filter.sortMode ? mode : defaults.sortMode;
        const finalCriteria = finalMode === 'custom'
            ? normalizeSortCriteria(
                Array.isArray(filter.sortCriteria) && filter.sortCriteria.length > 0
                    ? filter.sortCriteria
                    : defaults.sortCriteria
            )
            : [];
        const finalKanbanStatusNameFilters = normalizeKanbanStatusNameFilters(filter.kanbanStatusNameFilters);

        return {
            ...filter,
            sortMode: finalMode,
            sortCriteria: finalCriteria,
            kanbanStatusNameFilters: finalKanbanStatusNameFilters,
        };
    }

    function getSortMethodLabel(method: string): string {
        const methodDef = AVAILABLE_SORT_METHODS.find(item => item.key === method);
        return methodDef ? methodDef.label() : method;
    }

    function setSortMode(mode: SortMode) {
        sortMode = mode;
        if (sortMode === 'custom' && selectedSortCriteria.length === 0) {
            selectedSortCriteria = [{ method: 'time', order: 'asc' }];
        }
    }

    function toggleSortMethod(method: string) {
        const existingIndex = selectedSortCriteria.findIndex(item => item.method === method);

        if (isMultiSelectSort) {
            if (existingIndex >= 0) {
                selectedSortCriteria = selectedSortCriteria.filter(item => item.method !== method);
                if (selectedSortCriteria.length === 0) {
                    selectedSortCriteria = [{ method: 'time', order: 'asc' }];
                }
            } else {
                selectedSortCriteria = [...selectedSortCriteria, { method, order: 'asc' }];
            }
            return;
        }

        if (existingIndex >= 0) {
            const order = selectedSortCriteria[existingIndex].order;
            selectedSortCriteria = [{ method, order }];
        } else {
            selectedSortCriteria = [{ method, order: 'asc' }];
        }
    }

    function toggleSortOrder(index: number) {
        selectedSortCriteria = selectedSortCriteria.map((criterion, i) => {
            if (i !== index) return criterion;
            return {
                ...criterion,
                order: criterion.order === 'asc' ? 'desc' : 'asc',
            };
        });
    }

    function removeSortCriterion(index: number) {
        selectedSortCriteria = selectedSortCriteria.filter((_, i) => i !== index);
        if (selectedSortCriteria.length === 0) {
            selectedSortCriteria = [{ method: 'time', order: 'asc' }];
        }
    }

    function moveSortCriterion(index: number, direction: -1 | 1) {
        const targetIndex = index + direction;
        if (targetIndex < 0 || targetIndex >= selectedSortCriteria.length) return;

        const next = [...selectedSortCriteria];
        [next[index], next[targetIndex]] = [next[targetIndex], next[index]];
        selectedSortCriteria = next;
    }

    function handleSortMultiSelectChange() {
        if (!isMultiSelectSort && selectedSortCriteria.length > 1) {
            selectedSortCriteria = [selectedSortCriteria[0]];
        }
        if (isMultiSelectSort && selectedSortCriteria.length === 0) {
            selectedSortCriteria = [{ method: 'time', order: 'asc' }];
        }
    }

    async function loadKanbanStatusNameOptions() {
        try {
            const statusNameSet = new Set<string>();
            projectManager.getDefaultKanbanStatuses().forEach((status: any) => {
                if (!status || status.id === 'completed') return;
                const name = typeof status.name === 'string' ? status.name.trim() : '';
                if (name) statusNameSet.add(name);
            });
            await Promise.all(
                projects.map(async (project: any) => {
                    if (!project?.id) return;
                    try {
                        const statuses = await projectManager.getProjectKanbanStatuses(project.id);
                        statuses.forEach((status: any) => {
                            if (!status || status.id === 'completed') return;
                            const name = typeof status.name === 'string' ? status.name.trim() : '';
                            if (name) statusNameSet.add(name);
                        });
                    } catch (error) {
                        console.warn("Failed to load project kanban statuses:", project.id, error);
                    }
                })
            );
            kanbanStatusNameOptions = Array.from(statusNameSet).sort((a, b) => a.localeCompare(b, 'zh-CN'));
        } catch (error) {
            console.error("Failed to load kanban status name options:", error);
            kanbanStatusNameOptions = [];
        }
    }

    onMount(async () => {
        isMobileClient = getFrontend().endsWith('mobile') || Boolean(plugin?.isInMobileApp);
        initMobileFilterDrag();
        categoryManager = CategoryManager.getInstance(plugin);
        projectManager = ProjectManager.getInstance(plugin);
        await categoryManager.initialize();
        await projectManager.initialize();

        // 获取所有分类
        categories = categoryManager.getCategories();

        // 获取所有未归档的项目，按状态分组顺序展示（与 QuickReminderDialog 保持一致）
        const groupedProjects = projectManager.getProjectsGroupedByStatus();
        projects = [];
        const statusManager = projectManager.getStatusManager();
        // 按照 getProjectsGroupedByStatus 返回的顺序遍历，保持与 QuickReminderDialog 一致的展示顺序
        Object.keys(groupedProjects).forEach(statusKey => {
            const statusProjects = groupedProjects[statusKey] || [];
            const nonArchivedProjects = statusProjects.filter(project => {
                const projectStatus = projectManager.getProjectById(project.id)?.status || 'doing';
                return !statusManager.isArchivedStatus(projectStatus);
            });

            // 在每个状态组内排序：先按优先级，再按sort字段，再按时间
            nonArchivedProjects.sort((a, b) => {
                // 1. 按优先级排序
                const priorityOrder = { high: 3, medium: 2, low: 1, none: 0 };
                const priorityA = priorityOrder[a.priority || 'none'] || 0;
                const priorityB = priorityOrder[b.priority || 'none'] || 0;
                if (priorityA !== priorityB) {
                    return priorityB - priorityA; // 高优先级在前
                }

                // 2. 同优先级内按手动排序字段
                const sortA = a.sort || 0;
                const sortB = b.sort || 0;
                if (sortA !== sortB) {
                    return sortA - sortB; // sort值小的在前
                }

                // 3. 如果sort也相同，按时间排序
                const dateA = a.startDate || a.createdTime || '';
                const dateB = b.startDate || b.createdTime || '';
                return dateA.localeCompare(dateB);
            });

            projects = [...projects, ...nonArchivedProjects];
        });

        await loadKanbanStatusNameOptions();
        await loadFilters();
    });

    onDestroy(() => {
        mobileFilterDrag?.dispose();
        mobileFilterDrag = null;
    });

    function createBuiltInFilters(): FilterConfig[] {
        return [
            {
                id: 'builtin_today',
                name: i18n('todayReminders') || '今日任务',
                isBuiltIn: true,
                dateFilters: [{ type: 'today' }, { type: 'overdue' }, { type: 'start_only' }],
                statusFilter: 'uncompleted',
                projectFilters: ['all'],
                categoryFilters: ['all'],
                priorityFilters: ['all'],
            },
            {
                id: 'builtin_tomorrow',
                name: i18n('tomorrowReminders') || '明日任务',
                isBuiltIn: true,
                dateFilters: [{ type: 'tomorrow' }, { type: 'start_only' }],
                statusFilter: 'uncompleted',
                projectFilters: ['all'],
                categoryFilters: ['all'],
                priorityFilters: ['all'],
            },
            {
                id: 'builtin_future7',
                name: i18n('future7Reminders') || '未来七天',
                isBuiltIn: true,
                dateFilters: [{ type: 'next_7_days' }, { type: 'start_only' }],
                statusFilter: 'uncompleted',
                projectFilters: ['all'],
                categoryFilters: ['all'],
                priorityFilters: ['all'],
            },
            {
                id: 'builtin_thisWeek',
                name: i18n('thisWeekReminders') || '本周任务',
                isBuiltIn: true,
                dateFilters: [{ type: 'this_week' }, { type: 'start_only' }],
                statusFilter: 'uncompleted',
                projectFilters: ['all'],
                categoryFilters: ['all'],
                priorityFilters: ['all'],
            },
            {
                id: 'builtin_futureAll',
                name: i18n('futureReminders') || '未来任务',
                isBuiltIn: true,
                dateFilters: [{ type: 'future' }, { type: 'start_only' }],
                statusFilter: 'uncompleted',
                projectFilters: ['all'],
                categoryFilters: ['all'],
                priorityFilters: ['all'],
            },
            {
                id: 'builtin_overdue',
                name: i18n('overdueReminders') || '过期任务',
                isBuiltIn: true,
                dateFilters: [{ type: 'overdue' }],
                statusFilter: 'uncompleted',
                projectFilters: ['all'],
                categoryFilters: ['all'],
                priorityFilters: ['all'],
            },
            {
                id: 'builtin_all',
                name: i18n('past7Reminders') || '过去七天',
                isBuiltIn: true,
                dateFilters: [{ type: 'past_7_days' }],
                statusFilter: 'all',
                projectFilters: ['all'],
                categoryFilters: ['all'],
                priorityFilters: ['all'],
            },
            {
                id: 'builtin_allUncompleted',
                name: i18n('allUncompletedReminders'),
                isBuiltIn: true,
                dateFilters: [],
                statusFilter: 'uncompleted',
                projectFilters: ['all'],
                categoryFilters: ['all'],
                priorityFilters: ['all'],
            },
            {
                id: 'builtin_noDate',
                name: i18n('noDateReminders'),
                isBuiltIn: true,
                dateFilters: [{ type: 'none' }],
                statusFilter: 'uncompleted',
                projectFilters: ['all'],
                categoryFilters: ['all'],
                priorityFilters: ['all'],
            },
            {
                id: 'builtin_todayCompleted',
                name: i18n('todayCompletedReminders'),
                isBuiltIn: true,
                dateFilters: [{ type: 'today' }],
                statusFilter: 'completed',
                projectFilters: ['all'],
                categoryFilters: ['all'],
                priorityFilters: ['all'],
            },
            {
                id: 'builtin_yesterdayCompleted',
                name: i18n('yesterdayCompletedReminders'),
                isBuiltIn: true,
                dateFilters: [{ type: 'yesterday' }],
                statusFilter: 'completed',
                projectFilters: ['all'],
                categoryFilters: ['all'],
                priorityFilters: ['all'],
            },
            {
                id: 'builtin_completed',
                name: i18n('completedReminders'),
                isBuiltIn: true,
                dateFilters: [],
                statusFilter: 'completed',
                projectFilters: ['all'],
                categoryFilters: ['all'],
                priorityFilters: ['all'],
            },
        ];
    }

    async function loadFilters() {
        const settings = await plugin.loadData(FILTER_SETTINGS_FILE);
        const customFilters = settings?.customFilters || [];
        const filterOrder = settings?.filterOrder || [];
        hiddenBuiltInFilters = settings?.hiddenBuiltInFilters || [];

        const builtInFilters = createBuiltInFilters();

        const normalizedBuiltInFilters = builtInFilters
            .filter(f => !hiddenBuiltInFilters.includes(f.id))
            .map(f => normalizeFilterConfig(f));
        const normalizedCustomFilters = customFilters.map((f: any) =>
            normalizeFilterConfig({
                ...f,
                isBuiltIn: false,
            } as FilterConfig)
        );

        let allFilters = [...normalizedBuiltInFilters, ...normalizedCustomFilters];

        if (filterOrder && filterOrder.length > 0) {
            const filterMap = new Map(allFilters.map(f => [f.id, f]));
            const orderedFilters = [];

            // Add filters in the saved order
            for (const id of filterOrder) {
                if (filterMap.has(id)) {
                    orderedFilters.push(filterMap.get(id));
                    filterMap.delete(id);
                }
            }

            // Add any remaining filters (new built-ins or custom ones not in order list)
            for (const filter of filterMap.values()) {
                orderedFilters.push(filter);
            }

            filters = orderedFilters;
        } else {
            filters = allFilters;
        }
    }

    async function saveFilters(appliedFilter: FilterConfig | null = null) {
        const settings = (await plugin.loadData(FILTER_SETTINGS_FILE)) || {};
        const customFilters = filters.filter(f => !f.isBuiltIn);
        settings.customFilters = customFilters;
        settings.filterOrder = filters.map(f => f.id);
        settings.hiddenBuiltInFilters = hiddenBuiltInFilters;
        await plugin.saveData(FILTER_SETTINGS_FILE, settings);
        // 通知父组件更新filterSelect
        onFilterApplied(appliedFilter);
    }

    function selectFilter(filter: FilterConfig) {
        selectedFilter = filter;
        isEditing = true;

        filterName = filter.name;
        selectedDateFilters = filter.dateFilters.map(df => df.type);
        // 根据日期筛选器数量自动设置多选状态
        isMultiSelectDateFilter = filter.dateFilters.length > 1;
        statusFilter = filter.statusFilter;
        selectedKanbanStatusNames = normalizeKanbanStatusNameFilters(filter.kanbanStatusNameFilters);
        selectedProjects = [...filter.projectFilters];
        selectedCategories = [...filter.categoryFilters];
        selectedPriorities = [...filter.priorityFilters];

        const normalizedFilter = normalizeFilterConfig(filter);
        sortMode = normalizedFilter.sortMode || 'global';
        selectedSortCriteria = sortMode === 'custom'
            ? normalizeSortCriteria(normalizedFilter.sortCriteria)
            : [{ method: 'time', order: 'asc' }];
        isMultiSelectSort = selectedSortCriteria.length > 1;

        const customRange = filter.dateFilters.find(df => df.type === 'custom_range');
        if (customRange) {
            customRangeStart = customRange.startDate || '';
            customRangeEnd = customRange.endDate || '';
        } else {
            customRangeStart = '';
            customRangeEnd = '';
        }

        const futureXDays = filter.dateFilters.find(df => df.type === 'future_x_days');
        if (futureXDays) {
            futureDays = futureXDays.futureDays || 14;
        } else {
            futureDays = 14;
        }

        const yearlyRange = filter.dateFilters.find(df => df.type === 'yearly_date_range');
        if (yearlyRange) {
            yearlyStartMonth = yearlyRange.yearlyStartMonth || 1;
            yearlyStartDay = yearlyRange.yearlyStartDay || 1;
            yearlyEndMonth = yearlyRange.yearlyEndMonth || 12;
            yearlyEndDay = yearlyRange.yearlyEndDay || 31;
        } else {
            yearlyStartMonth = 1;
            yearlyStartDay = 1;
            yearlyEndMonth = 12;
            yearlyEndDay = 31;
        }
    }

    function startNewFilter() {
        selectedFilter = null;
        isEditing = true;

        filterName = '';
        selectedDateFilters = ['all']; // 默认为全部日期
        isMultiSelectDateFilter = false; // 新建过滤器默认为单选模式
        customRangeStart = '';
        customRangeEnd = '';
        statusFilter = 'all';
        selectedKanbanStatusNames = ['all'];
        selectedProjects = ['all']; // 默认为全部项目
        selectedCategories = ['all']; // 默认为全部分类
        selectedPriorities = ['all']; // 默认为全部优先级
        sortMode = 'global';
        selectedSortCriteria = [{ method: 'time', order: 'asc' }];
        isMultiSelectSort = false;
    }

    async function saveFilter() {
        if (!filterName.trim()) {
            showMessage(i18n('pleaseEnterFilterName'));
            return;
        }

        const dateFilters: DateFilter[] = selectedDateFilters.map(type => {
            if (type === 'custom_range') {
                return { type, startDate: customRangeStart, endDate: customRangeEnd };
            }
            if (type === 'future_x_days') {
                return { type, futureDays };
            }
            if (type === 'yearly_date_range') {
                return { type, yearlyStartMonth, yearlyStartDay, yearlyEndMonth, yearlyEndDay };
            }
            return { type };
        });

        const newFilter: FilterConfig = {
            id: selectedFilter?.id || `custom_${Date.now()}`,
            name: filterName,
            isBuiltIn: false,
            dateFilters,
            statusFilter,
            kanbanStatusNameFilters: normalizeKanbanStatusNameFilters(selectedKanbanStatusNames),
            projectFilters: selectedProjects,
            categoryFilters: selectedCategories,
            priorityFilters: selectedPriorities,
            sortMode,
            sortCriteria: sortMode === 'custom' ? normalizeSortCriteria(selectedSortCriteria) : [],
        };

        if (selectedFilter) {
            const index = filters.findIndex(f => f.id === selectedFilter.id);
            if (index !== -1) {
                // 如果修改的是内置过滤器，需要特殊处理
                if (selectedFilter.isBuiltIn) {
                    // 1. 将原内置过滤器添加到隐藏列表
                    hiddenBuiltInFilters = [...hiddenBuiltInFilters, selectedFilter.id];
                    // 2. 在相同位置插入新的自定义过滤器（替换）
                    filters[index] = newFilter;
                } else {
                    // 修改自定义过滤器，直接替换
                    filters[index] = newFilter;
                }
            }
        } else {
            filters = [...filters, newFilter];
        }

        await saveFilters(newFilter);
        showMessage(i18n('filterSaved'));
        isEditing = false;
        selectedFilter = null;
    }

    async function deleteFilter(filter: FilterConfig) {
        await confirm(
            i18n('deleteFilter') || '删除过滤器',
            i18n('confirmDeleteFilter')?.replace('${name}', filter.name) ||
                `确定要删除过滤器"${filter.name}"吗？`,
            async () => {
                if (filter.isBuiltIn) {
                    hiddenBuiltInFilters = [...hiddenBuiltInFilters, filter.id];
                }
                filters = filters.filter(f => f.id !== filter.id);
                await saveFilters();
                showMessage(i18n('filterDeleted'));
                if (selectedFilter?.id === filter.id) {
                    selectedFilter = null;
                    isEditing = false;
                }
            }
        );
    }

    async function restoreDefaultFilters() {
        await confirm(
            i18n('restoreDefaultFilters') || '恢复默认过滤器',
            i18n('confirmRestoreDefaultFilters') ||
                '确定要恢复默认过滤器吗？自定义过滤器会保留，并放在默认过滤器后面。',
            async () => {
                const defaultFilters = createBuiltInFilters().map(f => normalizeFilterConfig(f));
                const builtInFilterIds = new Set(defaultFilters.map(f => f.id));
                const customFilters = filters
                    .filter(f => !f.isBuiltIn && !builtInFilterIds.has(f.id))
                    .map(f => normalizeFilterConfig({ ...f, isBuiltIn: false } as FilterConfig));

                hiddenBuiltInFilters = [];
                filters = [
                    ...defaultFilters,
                    ...customFilters,
                ];
                selectedFilter = null;
                isEditing = false;

                await saveFilters();
                showMessage(i18n('defaultFiltersRestored') || '已恢复默认过滤器');
            }
        );
    }

    function toggleDateFilter(type: DateFilterType) {
        if (type === 'all') {
            // 点击"全部日期"，清空其他选择，只选择"全部"
            selectedDateFilters = ['all'];
        } else {
            // 点击具体日期
            if (selectedDateFilters.includes(type)) {
                // 取消选择该日期
                selectedDateFilters = selectedDateFilters.filter(t => t !== type);
            } else {
                // 选择该日期，同时移除"全部"选项
                selectedDateFilters = selectedDateFilters.filter(t => t !== 'all');
                if (isMultiSelectDateFilter) {
                    // 多选模式：添加到已选列表
                    selectedDateFilters = [...selectedDateFilters, type];
                } else {
                    // 单选模式：只保留当前选择
                    selectedDateFilters = [type];
                }
            }
        }
    }

    function toggleProject(projectId: string) {
        if (projectId === 'all') {
            // 点击"全部项目"，清空其他选择，只选择"全部"
            selectedProjects = ['all'];
        } else {
            // 点击具体项目
            if (selectedProjects.includes(projectId)) {
                // 取消选择该项目
                selectedProjects = selectedProjects.filter(id => id !== projectId);
            } else {
                // 选择该项目，同时移除"全部"选项
                selectedProjects = selectedProjects.filter(id => id !== 'all');
                selectedProjects = [...selectedProjects, projectId];
            }
        }
    }

    function toggleKanbanStatusName(statusName: string) {
        if (statusName === 'all') {
            selectedKanbanStatusNames = ['all'];
            return;
        }

        if (selectedKanbanStatusNames.includes(statusName)) {
            selectedKanbanStatusNames = selectedKanbanStatusNames.filter(name => name !== statusName);
        } else {
            selectedKanbanStatusNames = selectedKanbanStatusNames.filter(name => name !== 'all');
            selectedKanbanStatusNames = [...selectedKanbanStatusNames, statusName];
        }

        if (selectedKanbanStatusNames.length === 0) {
            selectedKanbanStatusNames = ['all'];
        }
    }

    function toggleCategory(categoryId: string) {
        if (categoryId === 'all') {
            // 点击"全部分类"，清空其他选择，只选择"全部"
            selectedCategories = ['all'];
        } else {
            // 点击具体分类
            if (selectedCategories.includes(categoryId)) {
                // 取消选择该分类
                selectedCategories = selectedCategories.filter(id => id !== categoryId);
            } else {
                // 选择该分类，同时移除"全部"选项
                selectedCategories = selectedCategories.filter(id => id !== 'all');
                selectedCategories = [...selectedCategories, categoryId];
            }
        }
    }

    function togglePriority(priority: string) {
        if (priority === 'all') {
            // 点击"全部优先级"，清空其他选择，只选择"全部"
            selectedPriorities = ['all'];
        } else {
            // 点击具体优先级
            if (selectedPriorities.includes(priority)) {
                // 取消选择该优先级
                selectedPriorities = selectedPriorities.filter(p => p !== priority);
            } else {
                // 选择该优先级，同时移除"全部"选项
                selectedPriorities = selectedPriorities.filter(p => p !== 'all');
                selectedPriorities = [...selectedPriorities, priority];
            }
        }
    }

    function handleDragStart(e: DragEvent, filter: FilterConfig) {
        if (!filter) {
            e.preventDefault();
            return;
        }
        draggedFilterId = filter.id;
        if (e.dataTransfer) {
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', filter.id);
        }
    }

    function handleDragOver(e: DragEvent, targetFilter: FilterConfig) {
        e.preventDefault();
        if (!draggedFilterId || draggedFilterId === targetFilter.id) return;

        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
        const midY = rect.top + rect.height / 2;

        dragTargetId = targetFilter.id;
        dragPosition = e.clientY < midY ? 'above' : 'below';
    }

    function handleDragLeave() {
        dragTargetId = null;
        dragPosition = null;
    }

    async function reorderFilters(draggedId: string, targetId: string, position: 'above' | 'below' | null) {
        if (!draggedId || draggedId === targetId || !position) {
            resetDragState();
            return;
        }

        const fromIndex = filters.findIndex(f => f.id === draggedId);
        if (fromIndex === -1) {
            resetDragState();
            return;
        }

        const newFilters = [...filters];
        const [movedItem] = newFilters.splice(fromIndex, 1);

        let toIndex = newFilters.findIndex(f => f.id === targetId);
        if (toIndex === -1) {
            resetDragState();
            return;
        }

        if (position === 'below') {
            toIndex++;
        }

        newFilters.splice(toIndex, 0, movedItem);
        filters = newFilters;

        await saveFilters();
        resetDragState();
    }

    async function handleDrop(e: DragEvent, targetFilter: FilterConfig) {
        e.preventDefault();
        await reorderFilters(draggedFilterId || '', targetFilter.id, dragPosition);
    }

    function resetDragState() {
        draggedFilterId = null;
        dragTargetId = null;
        dragPosition = null;
    }

    function getFilterDropTarget(clientX: number, clientY: number): HTMLElement | null {
        const element = document.elementFromPoint(clientX, clientY);
        return element?.closest?.('.filter-item[data-filter-id]') as HTMLElement | null;
    }

    function getFilterDropInfo(
        sourceId: string,
        clientX: number,
        clientY: number
    ): { targetId: string; position: 'above' | 'below' } | null {
        if (!sourceId) return null;

        let target = getFilterDropTarget(clientX, clientY);
        let targetId = target?.dataset.filterId;

        if ((!target || !targetId) && filterListContentEl) {
            const listRect = filterListContentEl.getBoundingClientRect();
            const margin = 24;
            if (
                clientX >= listRect.left - margin &&
                clientX <= listRect.right + margin &&
                clientY >= listRect.top - margin &&
                clientY <= listRect.bottom + margin
            ) {
                const items = Array.from(
                    filterListContentEl.querySelectorAll<HTMLElement>('.filter-item[data-filter-id]')
                );
                let nearestItem: HTMLElement | null = null;
                let minDistance = Infinity;
                for (const item of items) {
                    const id = item.dataset.filterId;
                    if (!id || id === sourceId) continue;
                    const rect = item.getBoundingClientRect();
                    const distance =
                        clientY < rect.top
                            ? rect.top - clientY
                            : clientY > rect.bottom
                              ? clientY - rect.bottom
                              : 0;
                    if (distance < minDistance) {
                        minDistance = distance;
                        nearestItem = item;
                    }
                }
                if (nearestItem) {
                    target = nearestItem;
                    targetId = nearestItem.dataset.filterId;
                }
            }
        }

        if (!target || !targetId || targetId === sourceId) {
            return null;
        }

        const rect = target.getBoundingClientRect();
        return {
            targetId,
            position: clientY < rect.top + rect.height / 2 ? 'above' : 'below',
        };
    }

    function initMobileFilterDrag() {
        if (!filterListContentEl || mobileFilterDrag) return;
        mobileFilterDrag = new LongPressTaskDrag<FilterConfig>(filterListContentEl, {
            getSource: target => {
                if (!filterListContentEl) return null;
                if (!target.closest || target.closest('button, input, textarea, select')) return null;
                const itemEl = target.closest<HTMLElement>('.filter-item[data-filter-id]');
                if (!itemEl || !filterListContentEl.contains(itemEl)) return null;
                const filterId = itemEl.dataset.filterId;
                const filter = filters.find(f => f.id === filterId);
                if (!filter) return null;
                return {
                    element: itemEl,
                    task: filter,
                    title: filter.name,
                    draggable: true,
                };
            },
            onStart: ({ task }) => {
                draggedFilterId = task.id;
            },
            onMove: (filter, point) => {
                const dropInfo = getFilterDropInfo(filter.id, point.clientX, point.clientY);
                dragTargetId = dropInfo?.targetId ?? null;
                dragPosition = dropInfo?.position ?? null;
            },
            onDrop: (filter, point) => {
                const dropInfo = getFilterDropInfo(filter.id, point.clientX, point.clientY);
                if (dropInfo) {
                    void reorderFilters(filter.id, dropInfo.targetId, dropInfo.position);
                } else {
                    resetDragState();
                }
            },
            onEnd: () => {
                resetDragState();
            },
            onContextMenu: ({ task }) => {
                try {
                    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
                        navigator.vibrate(15);
                    }
                } catch {
                    // ignore vibration errors
                }
                void deleteFilter(task);
            },
            dragDelayMs: 220,
            contextMenuDelayMs: 850,
            moveThresholdPx: 10,
        });
    }
</script>

<div class="filter-management">
    <div class="filter-list">
        <div class="filter-list-header">
            <div class="filter-list-actions">
                <button class="b3-button b3-button--outline ariaLabel" on:click={restoreDefaultFilters} aria-label={i18n('restoreDefaultFilters') || '恢复默认过滤器'} title={i18n('restoreDefaultFilters') || '恢复默认过滤器'}>
                    <svg class="b3-button__icon"><use xlink:href="#iconUndo"></use></svg>
                </button>
                <button class="b3-button b3-button--primary" on:click={startNewFilter}>
                    <svg class="b3-button__icon"><use xlink:href="#iconAdd"></use></svg>
                    <span class="filter-action-text">{i18n('newFilter')}</span>
                </button>
            </div>
        </div>
        <div class="filter-list-content" bind:this={filterListContentEl}>
            {#each filters as filter (filter.id)}
                <!-- svelte-ignore a11y-no-static-element-interactions -->
                <div
                    class="filter-item"
                    class:selected={selectedFilter?.id === filter.id}
                    class:dragging={draggedFilterId === filter.id}
                    class:drag-over-above={dragTargetId === filter.id && dragPosition === 'above'}
                    class:drag-over-below={dragTargetId === filter.id && dragPosition === 'below'}
                    data-filter-id={filter.id}
                    draggable={!isMobileClient}
                    on:dragstart={e => handleDragStart(e, filter)}
                    on:dragover={e => handleDragOver(e, filter)}
                    on:dragleave={handleDragLeave}
                    on:drop={e => handleDrop(e, filter)}
                    on:dragend={resetDragState}
                    on:click={() => selectFilter(filter)}
                    on:keydown={() => {}}
                >
                    <div class="filter-item-main">
                        <div class="filter-item-name">
                            <span
                                class="drag-handle"
                            >
                                {@html getDragHandleIcon()}
                            </span>
                            <span class="filter-name-text">{filter.name}</span>
                            {#if filter.isBuiltIn}
                                <span class="filter-badge">{i18n('builtInFilter')}</span>
                            {/if}
                        </div>
                    </div>
                    <div class="filter-item-actions">
                        <button
                            class="b3-button b3-button--outline ariaLabel"
                            on:click|stopPropagation={() => deleteFilter(filter)}
                            aria-label={i18n('deleteFilter')}
                        >
                            <svg class="b3-button__icon">
                                <use xlink:href="#iconTrashcan"></use>
                            </svg>
                        </button>
                    </div>
                </div>
            {/each}
        </div>
    </div>

    <div class="filter-editor">
        {#if isEditing}
            <div class="filter-editor-header-input">
                <div class="b3-form__group" style="margin-bottom: 0;">
                    <label class="b3-form__label" for="filter-name-input">
                        {i18n('filterName')}
                    </label>
                    <input
                        id="filter-name-input"
                        type="text"
                        class="b3-text-field"
                        bind:value={filterName}
                        placeholder={i18n('pleaseEnterFilterName')}
                    />
                </div>
            </div>

            <div class="filter-editor-content">
                <div class="b3-form__group">
                    <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px;">
                        <span class="b3-form__label" style="margin-bottom: 0;">{i18n('dateFilters')}</span>
                        <label style="display: flex; align-items: center; gap: 6px; cursor: pointer; font-size: 13px; color: var(--b3-theme-on-surface);">
                            <input
                                type="checkbox"
                                class="b3-switch"
                                bind:checked={isMultiSelectDateFilter}
                            />
                            <span>{i18n('multiSelect') || '多选'}</span>
                        </label>
                    </div>
                    <div class="filter-options">
                        <div
                            class="filter-option"
                            class:selected={selectedDateFilters.includes('all')}
                            on:click={() => toggleDateFilter('all')}
                        >
                            {i18n('allDates')}
                        </div>
                        <div
                            class="filter-option"
                            class:selected={selectedDateFilters.includes('none')}
                            on:click={() => toggleDateFilter('none')}
                        >
                            {i18n('noDate')}
                        </div>
                        <div
                            class="filter-option"
                            class:selected={selectedDateFilters.includes('start_only')}
                            on:click={() => toggleDateFilter('start_only')}
                        >
                            {i18n('startOnlyDateTasks') || '只有开始日期'}
                        </div>
                        <div
                            class="filter-option"
                            class:selected={selectedDateFilters.includes('overdue')}
                            on:click={() => toggleDateFilter('overdue')}
                        >
                            {i18n('overdueReminders') || '已过期'}
                        </div>
                        <div
                            class="filter-option"
                            class:selected={selectedDateFilters.includes('yesterday')}
                            on:click={() => toggleDateFilter('yesterday')}
                        >
                            {i18n('yesterday')}
                        </div>
                        <div
                            class="filter-option"
                            class:selected={selectedDateFilters.includes('today')}
                            on:click={() => toggleDateFilter('today')}
                        >
                            {i18n('today')}
                        </div>
                        <div
                            class="filter-option"
                            class:selected={selectedDateFilters.includes('tomorrow')}
                            on:click={() => toggleDateFilter('tomorrow')}
                        >
                            {i18n('tomorrow')}
                        </div>
                        <div
                            class="filter-option"
                            class:selected={selectedDateFilters.includes('this_week')}
                            on:click={() => toggleDateFilter('this_week')}
                        >
                            {i18n('thisWeek')}
                        </div>
                        <div
                            class="filter-option"
                            class:selected={selectedDateFilters.includes('past_7_days')}
                            on:click={() => toggleDateFilter('past_7_days')}
                        >
                            {i18n('past7Days')}
                        </div>
                        <div
                            class="filter-option"
                            class:selected={selectedDateFilters.includes('next_7_days')}
                            on:click={() => toggleDateFilter('next_7_days')}
                        >
                            {i18n('next7Days')}
                        </div>
                        <div
                            class="filter-option"
                            class:selected={selectedDateFilters.includes('future_x_days')}
                            on:click={() => toggleDateFilter('future_x_days')}
                        >
                            {i18n('futureXDays')}
                        </div>
                        <div
                            class="filter-option"
                            class:selected={selectedDateFilters.includes('future')}
                            on:click={() => toggleDateFilter('future')}
                        >
                            {i18n('future')}
                        </div>
                        <div
                            class="filter-option"
                            class:selected={selectedDateFilters.includes('yearly_date_range')}
                            on:click={() => toggleDateFilter('yearly_date_range')}
                        >
                            {i18n('yearlyDateRange')}
                        </div>
                        <div
                            class="filter-option"
                            class:selected={selectedDateFilters.includes('custom_range')}
                            on:click={() => toggleDateFilter('custom_range')}
                        >
                            {i18n('customRange')}
                        </div>
                    </div>
                </div>

                {#if selectedDateFilters.includes('custom_range')}
                    <div class="b3-form__group">
                        <label class="b3-form__label" for="custom-range-start">
                            {i18n('dateRange')}
                        </label>
                        <div style="display: flex; gap: 8px; align-items: center;">
                            <input
                                id="custom-range-start"
                                type="date"
                                class="b3-text-field"
                                bind:value={customRangeStart}
                                placeholder={i18n('dateRangeFrom')}
                                style="flex: 1;"
                            />
                            <span>-</span>
                            <input
                                type="date"
                                class="b3-text-field"
                                bind:value={customRangeEnd}
                                placeholder={i18n('dateRangeTo')}
                                style="flex: 1;"
                            />
                        </div>
                    </div>
                {/if}

                {#if selectedDateFilters.includes('future_x_days')}
                    <div class="b3-form__group">
                        <label class="b3-form__label" for="future-days-input">
                            {i18n('futureXDaysConfig')}
                        </label>
                        <div style="display: flex; gap: 8px; align-items: center;">
                            <input
                                id="future-days-input"
                                type="number"
                                class="b3-text-field"
                                bind:value={futureDays}
                                min="1"
                                max="365"
                                style="width: 80px;"
                            />
                            <span>{i18n('days')}</span>
                        </div>
                    </div>
                {/if}

                {#if selectedDateFilters.includes('yearly_date_range')}
                    <div class="b3-form__group">
                        <span class="b3-form__label">
                            {i18n('yearlyDateRangeConfig')}
                        </span>
                        <div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap;">
                            <div style="display: flex; gap: 4px; align-items: center;">
                                <input
                                    type="number"
                                    class="b3-text-field"
                                    bind:value={yearlyStartMonth}
                                    min="1"
                                    max="12"
                                    on:change={clampYearlyDays}
                                    style="width: 60px;"
                                />
                                <span>{i18n('month')}</span>
                                <input
                                    type="number"
                                    class="b3-text-field"
                                    bind:value={yearlyStartDay}
                                    min="1"
                                    max={maxDayOfMonth(yearlyStartMonth)}
                                    on:change={clampYearlyDays}
                                    style="width: 60px;"
                                />
                                <span>{i18n('day')}</span>
                            </div>
                            <span>-</span>
                            <div style="display: flex; gap: 4px; align-items: center;">
                                <input
                                    type="number"
                                    class="b3-text-field"
                                    bind:value={yearlyEndMonth}
                                    min="1"
                                    max="12"
                                    on:change={clampYearlyDays}
                                    style="width: 60px;"
                                />
                                <span>{i18n('month')}</span>
                                <input
                                    type="number"
                                    class="b3-text-field"
                                    bind:value={yearlyEndDay}
                                    min="1"
                                    max={maxDayOfMonth(yearlyEndMonth)}
                                    on:change={clampYearlyDays}
                                    style="width: 60px;"
                                />
                                <span>{i18n('day')}</span>
                            </div>
                        </div>
                    </div>
                {/if}

                <div class="b3-form__group">
                    <span class="b3-form__label">{i18n('sortBy') || '排序方式'}</span>
                    <div class="filter-options">
                        <div
                            class="filter-option"
                            class:selected={sortMode === 'global'}
                            on:click={() => setSortMode('global')}
                        >
                            {i18n('followGlobalSort') || '跟随侧栏全局排序'}
                        </div>
                        <div
                            class="filter-option"
                            class:selected={sortMode === 'custom'}
                            on:click={() => setSortMode('custom')}
                        >
                            {i18n('customSort') || '自定义排序'}
                        </div>
                    </div>

                    {#if sortMode === 'custom'}
                        <div style="margin-top: 12px;">
                            <div
                                style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px;"
                            >
                                <span class="b3-form__label" style="margin-bottom: 0;">
                                    {i18n('sortBy') || '排序方式'}
                                </span>
                                <label
                                    style="display: flex; align-items: center; gap: 6px; cursor: pointer; font-size: 13px; color: var(--b3-theme-on-surface);"
                                >
                                    <input
                                        type="checkbox"
                                        class="b3-switch"
                                        bind:checked={isMultiSelectSort}
                                        on:change={handleSortMultiSelectChange}
                                    />
                                    <span>{i18n('multiSelectSortMode') || '多选排序模式'}</span>
                                </label>
                            </div>

                            <div class="sort-selected-list">
                                {#if selectedSortCriteria.length === 0}
                                    <div class="sort-empty">
                                        {i18n('noSortCriteriaSelected') || '未选择排序条件'}
                                    </div>
                                {:else}
                                    {#each selectedSortCriteria as criterion, index}
                                        <div class="sort-selected-item">
                                            {#if isMultiSelectSort}
                                                <span class="sort-order-num">{index + 1}</span>
                                            {/if}
                                            <span class="sort-method-name">
                                                {getSortMethodLabel(criterion.method)}
                                            </span>
                                            <button
                                                class="b3-button b3-button--outline"
                                                on:click={() => toggleSortOrder(index)}
                                            >
                                                {criterion.order === 'asc'
                                                    ? i18n('ascending') || '升序'
                                                    : i18n('descending') || '降序'}
                                            </button>
                                            {#if isMultiSelectSort}
                                                <button
                                                    class="b3-button b3-button--outline"
                                                    disabled={index === 0}
                                                    on:click={() => moveSortCriterion(index, -1)}
                                                >
                                                    ↑
                                                </button>
                                                <button
                                                    class="b3-button b3-button--outline"
                                                    disabled={index === selectedSortCriteria.length - 1}
                                                    on:click={() => moveSortCriterion(index, 1)}
                                                >
                                                    ↓
                                                </button>
                                                <button
                                                    class="b3-button b3-button--outline"
                                                    on:click={() => removeSortCriterion(index)}
                                                >
                                                    {i18n('remove') || '移除'}
                                                </button>
                                            {/if}
                                        </div>
                                    {/each}
                                {/if}
                            </div>

                            <div style="margin-top: 10px;">
                                <span
                                    class="b3-form__label"
                                    style="margin-bottom: 8px; font-size: 13px; font-weight: 500;"
                                >
                                    {isMultiSelectSort
                                        ? i18n('availableSortMethods') || '可用的排序方式'
                                        : i18n('clickToSelectSort') || '点击选择排序方式'}
                                </span>
                                <div class="filter-options">
                                    {#each AVAILABLE_SORT_METHODS as method}
                                        <div
                                            class="filter-option"
                                            class:selected={selectedSortCriteria.some(
                                                criterion => criterion.method === method.key
                                            )}
                                            on:click={() => toggleSortMethod(method.key)}
                                        >
                                            {method.icon}
                                            {method.label()}
                                        </div>
                                    {/each}
                                </div>
                            </div>
                        </div>
                    {/if}
                </div>

                <div class="b3-form__group">
                    <span class="b3-form__label">{i18n('statusFilters')}</span>
                    <div class="filter-options">
                        <div
                            class="filter-option"
                            class:selected={statusFilter === 'all'}
                            on:click={() => (statusFilter = 'all')}
                        >
                            {i18n('all')}
                        </div>
                        <div
                            class="filter-option"
                            class:selected={statusFilter === 'completed'}
                            on:click={() => (statusFilter = 'completed')}
                        >
                            {i18n('completed')}
                        </div>
                        <div
                            class="filter-option"
                            class:selected={statusFilter === 'uncompleted'}
                            on:click={() => (statusFilter = 'uncompleted')}
                        >
                            {i18n('uncompleted')}
                        </div>
                    </div>
                </div>

                <div class="b3-form__group">
                    <span class="b3-form__label">{i18n('kanbanStatus') || '项目看板状态'}</span>
                    <div class="filter-options">
                        <div
                            class="filter-option"
                            class:selected={selectedKanbanStatusNames.includes('all')}
                            on:click={() => toggleKanbanStatusName('all')}
                        >
                            {i18n('all') || '全部'}（{i18n('excludeAbandoned') || '不含放弃'}）
                        </div>
                        {#each kanbanStatusNameOptions as statusName}
                            <div
                                class="filter-option"
                                class:selected={selectedKanbanStatusNames.includes(statusName)}
                                on:click={() => toggleKanbanStatusName(statusName)}
                            >
                                {statusName}
                            </div>
                        {/each}
                    </div>
                    <div class="b3-label__text" style="margin-top: 6px;">
                        {i18n('kanbanStatusFilterByNameHint') || '按状态名称筛选；不同项目同名状态会合并筛选，且不包含“已完成”状态。'}
                    </div>
                </div>

                <div class="b3-form__group">
                    <span class="b3-form__label">{i18n('projectFilters')}</span>
                    <div class="filter-options">
                        <div
                            class="filter-option"
                            class:selected={selectedProjects.includes('all')}
                            on:click={() => toggleProject('all')}
                        >
                            {i18n('allProjects')}
                        </div>
                        <div
                            class="filter-option"
                            class:selected={selectedProjects.includes('none')}
                            on:click={() => toggleProject('none')}
                        >
                            {i18n('noProject')}
                        </div>
                        {#each projects as project}
                            <div
                                class="filter-option"
                                class:selected={selectedProjects.includes(project.id)}
                                on:click={() => toggleProject(project.id)}
                            >
                                {project.icon || '📋'}
                                {project.name}
                            </div>
                        {/each}
                    </div>
                </div>

                <div class="b3-form__group">
                    <span class="b3-form__label">{i18n('categoryFilters')}</span>
                    <div class="filter-options">
                        <div
                            class="filter-option"
                            class:selected={selectedCategories.includes('all')}
                            on:click={() => toggleCategory('all')}
                        >
                            {i18n('allCategories')}
                        </div>
                        <div
                            class="filter-option"
                            class:selected={selectedCategories.includes('none')}
                            on:click={() => toggleCategory('none')}
                        >
                            {i18n('noCategory')}
                        </div>
                        {#each categories as category}
                            <div
                                class="filter-option"
                                class:selected={selectedCategories.includes(category.id)}
                                on:click={() => toggleCategory(category.id)}
                            >
                                <span
                                    style="background: {category.color}; color: white; padding: 2px 6px; border-radius: 3px; font-size: 12px;"
                                >
                                    {category.icon || ''}
                                    {category.name}
                                </span>
                            </div>
                        {/each}
                    </div>
                </div>

                <div class="b3-form__group">
                    <span class="b3-form__label">{i18n('priorityFilters')}</span>
                    <div class="filter-options">
                        <div
                            class="filter-option"
                            class:selected={selectedPriorities.includes('all')}
                            on:click={() => togglePriority('all')}
                        >
                            {i18n('allPriorities')}
                        </div>
                        <div
                            class="filter-option"
                            class:selected={selectedPriorities.includes('high')}
                            on:click={() => togglePriority('high')}
                        >
                            🔴 {i18n('highPriority')}
                        </div>
                        <div
                            class="filter-option"
                            class:selected={selectedPriorities.includes('medium')}
                            on:click={() => togglePriority('medium')}
                        >
                            🟡 {i18n('mediumPriority')}
                        </div>
                        <div
                            class="filter-option"
                            class:selected={selectedPriorities.includes('low')}
                            on:click={() => togglePriority('low')}
                        >
                            🔵 {i18n('lowPriority')}
                        </div>
                        <div
                            class="filter-option"
                            class:selected={selectedPriorities.includes('none')}
                            on:click={() => togglePriority('none')}
                        >
                            ⚪ {i18n('noPriority')}
                        </div>
                    </div>
                </div>
            </div>
            <div class="filter-editor-actions">
                <button class="b3-button b3-button--cancel" on:click={() => (isEditing = false)}>
                    {i18n('cancel')}
                </button>
                <button class="b3-button b3-button--primary" on:click={saveFilter}>
                    {i18n('save')}
                </button>
            </div>
        {:else}
            <div class="empty-state">
                <svg class="empty-icon"><use xlink:href="#iconFilter"></use></svg>
                <p>{i18n('selectFilterToEdit')}</p>
            </div>
        {/if}
    </div>
</div>

<style>
    /* Override dialog container to prevent outer scrolling; applied via class added in ReminderPanel */
    :global(.filter-management-dialog .b3-dialog__content) {
        overflow: hidden;
        padding: 0; /* remove extra padding so component can control its own spacing */
    }

    .filter-management {
        display: flex;
        width: 100%;
        height: 100%; /* fill dialog content's height */
        overflow: hidden;
        min-height: 0;
        background: var(--b3-theme-background);
        border: 1px solid var(--b3-theme-surface-lighter);
        border-radius: 4px;
        box-sizing: border-box;
        align-items: stretch;
    }

    .filter-list {
        width: 30%;
        display: flex;
        flex-direction: column;
        height: 100%;
        background: var(--b3-theme-surface);
        border-right: 1px solid var(--b3-theme-surface-lighter);
        flex: 0 0 30%;
        max-width: 240px;
        min-width: 0;
        min-height: 0;
    }

    .filter-list-header {
        padding: 12px 16px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        border-bottom: 1px solid var(--b3-theme-surface-lighter);
        flex: 0 0 auto;
    }

    .filter-list-actions {
        display: flex;
        align-items: center;
        gap: 6px;
        flex: 1 1 auto;
        min-width: 0;
    }

    .filter-list-actions .b3-button {
        min-width: 0;
        overflow: hidden;
    }

    .filter-action-text {
        min-width: 0;
        overflow: hidden;
        white-space: nowrap;
        text-overflow: clip;
    }

    .filter-list-content {
        flex: 1;
        overflow-y: auto;
        overflow-x: hidden;
        min-height: 0;
    }

    .filter-item {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 8px 4px 8px 8px;
        margin-bottom: 4px;
        border-radius: 6px;
        cursor: pointer;
        color: var(--b3-theme-on-surface);
        border: 1px solid transparent;
        position: relative;
        touch-action: pan-y;
        user-select: none;
        -webkit-user-select: none;
        -webkit-touch-callout: none;
    }

    .filter-item:hover {
        background: var(--b3-theme-background-light);
    }

    .filter-item.selected {
        background: var(--b3-theme-surface-lighter);
        background-color: rgba(var(--b3-theme-primary-rgb), 0.1);
        border-color: var(--b3-theme-primary);
        color: var(--b3-theme-primary);
    }

    .filter-item.dragging {
        opacity: 0.65;
    }

    .filter-item.drag-over-above {
        border-top: 2px solid var(--b3-theme-primary);
    }

    .filter-item.drag-over-below {
        border-bottom: 2px solid var(--b3-theme-primary);
    }

    .drag-handle {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: grab;
        opacity: 0.35;
        margin-right: 4px;
        flex-shrink: 0;
    }

    .filter-item-main {
        flex: 1;
        min-width: 0;
        width: 100%;
    }

    .filter-item-name {
        width: 100%;
        font-size: 14px;
        display: flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
    }

    .filter-name-text {
        flex: 1 1 auto;
        min-width: 0;
        overflow: hidden;
        white-space: nowrap;
        text-overflow: clip;
    }

    .filter-badge {
        font-size: 10px;
        padding: 1px 5px;
        background: rgba(0, 0, 0, 0.05);
        border-radius: 4px;
        color: var(--b3-theme-on-surface-light);
    }

    .filter-item.selected .filter-badge {
        background: rgba(var(--b3-theme-primary-rgb), 0.15);
        color: var(--b3-theme-primary);
    }

    .filter-item-actions {
        display: flex;
        gap: 4px;
        position: absolute;
        top: 50%;
        right: 6px;
        z-index: 1;
        transform: translateY(-50%);
        border-radius: 4px;
        opacity: 0;
        pointer-events: none;
    }

    .filter-item-actions button {
        padding: 4px;
        border-radius: 4px;
    }

    .filter-item:hover .filter-item-actions {
        background: var(--b3-theme-surface);
        opacity: 1;
        pointer-events: auto;
    }

    @media (hover: none) and (pointer: coarse) {
        .filter-item:hover .filter-item-actions {
            opacity: 0;
            pointer-events: none;
        }
    }

    @media (max-width: 600px) {
        .filter-list-header {
            padding: 8px;
        }

        .filter-list-actions {
            gap: 4px;
            flex-wrap: wrap;
        }

        .filter-list-actions .b3-button {
            padding-left: 6px;
            padding-right: 6px;
        }



        .filter-item {
            gap: 4px;
            padding: 8px 6px;
        }

        .filter-item-actions {
            right: 4px;
        }

        .filter-item-name {
            font-size: 13px;
            gap: 4px;
        }

        .filter-badge {
            display: none;
        }
    }

    .filter-editor {
        flex: 1;
        display: flex;
        flex-direction: column;
        height: 100%;
        overflow: hidden;
        background: var(--b3-theme-background);
        position: relative;
        min-height: 0;
        min-width: 0; /* ensure flex shrinking works if needed, and allows growth */
    }

    .filter-editor-content {
        flex: 1;
        overflow-y: auto;
        overflow-x: hidden;
        padding: 24px;
        min-height: 0;
        width: 100%;
        box-sizing: border-box;
    }

    .filter-editor-header-input {
        padding: 12px 24px 12px;
        background: var(--b3-theme-background);
        flex: 0 0 auto;
        border-bottom: 1px solid var(--b3-theme-surface-lighter);
    }

    .filter-editor-actions {
        padding: 16px 24px;
        border-top: 1px solid var(--b3-theme-surface-lighter);
        display: flex;
        justify-content: flex-end;
        gap: 12px;
        background: var(--b3-theme-background);
        flex: 0 0 auto;
    }

    .filter-options {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        margin-top: 8px;
    }

    .filter-option {
        padding: 6px 14px;
        border-radius: 20px;
        border: 1px solid var(--b3-theme-surface-lighter);
        background: var(--b3-theme-background);
        color: var(--b3-theme-on-surface);
        cursor: pointer;
        font-size: 13px;
        display: flex;
        align-items: center;
        gap: 6px;
    }

    .filter-option:hover {
        border-color: var(--b3-theme-primary);
        color: var(--b3-theme-primary);
        background: var(--b3-theme-surface);
    }

    .filter-option.selected {
        background: var(--b3-theme-primary);
        color: var(--b3-theme-on-primary);
        border-color: var(--b3-theme-primary);
        box-shadow: 0 2px 4px rgba(var(--b3-theme-primary-rgb), 0.2);
    }

    .sort-selected-list {
        display: flex;
        flex-direction: column;
        gap: 8px;
    }

    .sort-selected-item {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 8px 10px;
        border: 1px solid var(--b3-theme-surface-lighter);
        border-radius: 8px;
        background: var(--b3-theme-surface);
    }

    .sort-order-num {
        width: 20px;
        height: 20px;
        border-radius: 50%;
        background: var(--b3-theme-primary);
        color: var(--b3-theme-on-primary);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        font-size: 11px;
        flex-shrink: 0;
    }

    .sort-method-name {
        flex: 1;
        font-size: 13px;
    }

    .sort-empty {
        font-size: 13px;
        color: var(--b3-theme-on-surface-light);
        padding: 6px 0;
    }

    .b3-form__group {
        margin-bottom: 24px;
    }

    .b3-form__label {
        display: block;
        margin-bottom: 12px;
        font-weight: 600;
        font-size: 14px;
        color: var(--b3-theme-on-surface);
    }

    .empty-state {
        height: 100%;
        width: 100%;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        color: var(--b3-theme-on-surface-light);
        padding: 32px;
        text-align: center;
        box-sizing: border-box; /* ensure padding doesn't overflow width */
    }

    .empty-icon {
        width: 64px;
        height: 64px;
        opacity: 0.1;
        margin-bottom: 16px;
    }

    /* Scrollbar styling */
    .filter-list-content::-webkit-scrollbar,
    .filter-editor-content::-webkit-scrollbar {
        width: 6px;
    }

    .filter-list-content::-webkit-scrollbar-thumb,
    .filter-editor-content::-webkit-scrollbar-thumb {
        background-color: var(--b3-theme-on-surface-light);
        border-radius: 3px;
        opacity: 0.2;
    }
</style>
