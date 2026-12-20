import { Dialog, showMessage, confirm, Menu } from "siyuan";
import { TaskActionUndo } from "../../utils/taskActionUndo";
import { getReminderBlockByID, updateBindBlockAtrrs, getBlockReminderIds, openBlock } from "../../api";
import { getLocaleTag, getLogicalDateString } from "../../utils/dateUtils";
import { CategoryManager } from "../dataManager/categoryManager";
import { ProjectManager } from "../dataManager/projectManager";
import { i18n } from "../../pluginInstance";
import { TaskRenderer } from "../render/TaskRenderer";
import { PomodoroRecordManager } from "../dataManager/pomodoroRecord";
import { PomodoroManager } from "../dataManager/pomodoroManager";
import { PomodoroTimer } from "../panel/PomodoroTimer";
import { createPomodoroStartSubmenu } from "../../utils/pomodoroPresets";
import { excludeRepeatInstance, resolveRepeatReminderTimes, addDaysToDate, getDaysDifference, generateRepeatInstancesWithFutureGuarantee, getRepeatInstanceOriginalKey, isRepeatInstanceCompleted, getRepeatInstanceCompletedTime, setRepeatInstanceCompletion } from "../dataManager/repeatUtils";
import type { HolidayData } from "../../utils/reminderSkipDate";
import { deleteSubscriptionReminderTask, getAllReminders, saveReminders } from '../../utils/icsSubscription';

/**
 * 块绑定任务查看对话框
 * 显示绑定到特定块的所有任务，支持完成和删除操作
 */
export class BlockRemindersDialog {
    private dialog: Dialog;
    private blockId: string;
    private plugin: any;
    private categoryManager: CategoryManager;
    private projectManager: ProjectManager;
    private pomodoroRecordManager: PomodoroRecordManager;
    private allRemindersMap: Map<string, any> = new Map();
    private milestoneMap: Map<string, any> = new Map();
    private projectDataMap: Map<string, any> = new Map();
    private reminderUpdatedHandler: (event: CustomEvent) => void;
    private holidayData: HolidayData = {};

    constructor(blockId: string, plugin: any) {
        this.blockId = blockId;
        this.plugin = plugin;
        this.categoryManager = CategoryManager.getInstance();
        this.projectManager = ProjectManager.getInstance(plugin);
        this.pomodoroRecordManager = PomodoroRecordManager.getInstance(plugin);
    }

    async show() {
        try {
            // 确保 ProjectManager 已初始化
            await this.projectManager.initialize();
            await this.pomodoroRecordManager.initialize();
            await this.buildMilestoneMap();

            // 获取块信息
            const block = await getReminderBlockByID(this.blockId);
            if (!block) {
                showMessage(i18n("blockNotExistError") || "块不存在", 3000, "error");
                return;
            }

            // 获取绑定的提醒ID
            const reminderIds = await getBlockReminderIds(this.blockId);

            // 获取提醒数据
            const reminderData = await getAllReminders(this.plugin);
            this.holidayData = await this.plugin.loadHolidayData();
            this.allRemindersMap = new Map(Object.entries(reminderData || {}));
            const reminders = this.resolveBoundReminders(reminderData, reminderIds);

            if (reminders.length === 0) {
                showMessage(i18n("noBoundTasks") || "该块没有绑定任务", 3000, "info");
                return;
            }

            // 创建对话框
            this.dialog = new Dialog({
                title: `${i18n("blockBoundTasks") || "块绑定任务"} - ${block.content.substring(0, 30)}${block.content.length > 30 ? '...' : ''}`,
                content: `<div id="blockRemindersContent" style="min-height: 200px; max-height: 500px; overflow-y: auto;padding: 20px;"></div>`,
                width: "600px",
                height: "auto",
                destroyCallback: () => {
                    if (this.reminderUpdatedHandler) {
                        window.removeEventListener('reminderUpdated', this.reminderUpdatedHandler);
                    }
                }
            });

            // 监听提醒更新事件
            this.reminderUpdatedHandler = async () => {
                const updatedReminderData = await getAllReminders(this.plugin);
                this.holidayData = await this.plugin.loadHolidayData();
                this.allRemindersMap = new Map(Object.entries(updatedReminderData || {}));
                await this.buildMilestoneMap();
                const updatedReminderIds = await getBlockReminderIds(this.blockId);
                const updatedReminders = this.resolveBoundReminders(updatedReminderData, updatedReminderIds);
                const updatedContainer = this.dialog.element.querySelector("#blockRemindersContent") as HTMLElement;
                if (updatedContainer) {
                    await this.renderReminders(updatedContainer, updatedReminders);
                }
            };
            window.addEventListener('reminderUpdated', this.reminderUpdatedHandler);

            // 渲染任务列表
            const container = this.dialog.element.querySelector("#blockRemindersContent") as HTMLElement;
            await this.renderReminders(container, reminders);

        } catch (error) {
            console.error("Failed to show block bound tasks:", error);
            showMessage(i18n("loadFailed") || "加载失败", 3000, "error");
        }
    }

    private async renderReminders(container: HTMLElement, reminders: any[]) {
        container.innerHTML = '';

        if (reminders.length === 0) {
            container.innerHTML = `<div style="text-align: center; padding: 40px; color: var(--b3-theme-on-surface-light);">${i18n("noBoundTasks") || "该块没有绑定任务"}</div>`;
            return;
        }

        // 按完成状态分组
        const incompleteReminders = reminders.filter(r => !r.completed);
        const completedReminders = reminders.filter(r => r.completed);

        // 渲染未完成任务
        if (incompleteReminders.length > 0) {
            const incompleteSection = document.createElement('div');
            incompleteSection.style.marginBottom = '20px';

            const incompleteTitle = document.createElement('h3');
            incompleteTitle.textContent = `${i18n("uncompleted") || "未完成"} (${incompleteReminders.length})`;
            incompleteTitle.style.cssText = 'font-size: 14px; font-weight: bold; margin-bottom: 10px; color: var(--b3-theme-on-surface);';
            incompleteSection.appendChild(incompleteTitle);

            for (const reminder of incompleteReminders) {
                const item = await this.createReminderItem(reminder);
                incompleteSection.appendChild(item);
            }

            container.appendChild(incompleteSection);
        }

        // 渲染已完成任务
        if (completedReminders.length > 0) {
            const completedSection = document.createElement('div');

            const completedTitle = document.createElement('h3');
            completedTitle.textContent = `${i18n("completed") || "已完成"} (${completedReminders.length})`;
            completedTitle.style.cssText = 'font-size: 14px; font-weight: bold; margin-bottom: 10px; color: var(--b3-theme-on-surface); opacity: 0.7;';
            completedSection.appendChild(completedTitle);

            for (const reminder of completedReminders) {
                const item = await this.createReminderItem(reminder);
                completedSection.appendChild(item);
            }

            container.appendChild(completedSection);
        }
    }

    private resolveBoundReminders(reminderData: any, reminderIds: string[]): any[] {
        const result: any[] = [];
        const today = getLogicalDateString();

        // 撤回后块属性在后台更新，先以任务数据补齐绑定，避免等待旧书签同步。
        const currentIds = new Set(reminderIds);
        for (const [id, task] of Object.entries(reminderData) as [string, any][]) {
            if (task?.blockId === this.blockId) currentIds.add(id);
            for (const [date, state] of Object.entries(task?.repeat?.instances || {}) as [string, any][]) {
                if (state?.blockId === this.blockId && !state.deleted &&
                    !(task.repeat.excludeDates || []).includes(date)) {
                    currentIds.add(`${id}_${date}`);
                }
            }
        }
        for (const id of currentIds) {
            if (reminderData[id]) {
                const reminder = reminderData[id];
                if (reminder.isSubscribed && reminder.blockId !== this.blockId) continue;
                if (reminder.repeat?.enabled) {
                    const isLunarRepeat = reminder.repeat.type === 'lunar-monthly' || reminder.repeat.type === 'lunar-yearly';

                    let repeatInstances: any[] = [];
                    try {
                        repeatInstances = generateRepeatInstancesWithFutureGuarantee(reminder, today, {
                            isLunarRepeat,
                            startDate: reminder.date || today,
                            settings: this.plugin?.settings,
                            holidayData: this.holidayData
                        });
                    } catch (e) {
                        console.error('Failed to generate repeat instances in BlockRemindersDialog:', e);
                    }

                    const completedList = repeatInstances.filter(instance => instance.completed);
                    const uncompletedList = repeatInstances.filter(instance => !instance.completed);

                    // Add all completed instances
                    completedList.forEach(instance => {
                        const originalKey = getRepeatInstanceOriginalKey(instance);
                        result.push({
                            ...reminder,
                            ...instance,
                            id: instance.instanceId || `${reminder.id}_${instance.date}`,
                            originalId: reminder.id,
                            instanceDate: originalKey,
                            completed: true,
                            isRepeatInstance: true,
                            completedAt: instance.completedTime,
                            completedTime: instance.completedTime
                        });
                    });

                    // Add the nearest uncompleted instance
                    if (uncompletedList.length > 0) {
                        const nearestUncompleted = uncompletedList[0];
                        const originalKey = getRepeatInstanceOriginalKey(nearestUncompleted);
                        result.push({
                            ...reminder,
                            ...nearestUncompleted,
                            id: nearestUncompleted.instanceId || `${reminder.id}_${nearestUncompleted.date}`,
                            originalId: reminder.id,
                            instanceDate: originalKey,
                            completed: false,
                            isRepeatInstance: true
                        });
                    }
                } else {
                    result.push(reminder);
                }
            } else {
                // Handle specific instance binding (e.g. originalId_YYYY-MM-DD)
                const splitIndex = id.lastIndexOf('_');
                if (splitIndex > 0) {
                    const originalId = id.substring(0, splitIndex);
                    const instanceDate = id.substring(splitIndex + 1);
                    if (/^\d{4}-\d{2}-\d{2}$/.test(instanceDate)) {
                        const originalReminder = reminderData[originalId];
                        if (originalReminder) {
                            const state = originalReminder.repeat?.instances?.[instanceDate];
                            if (state && state.blockId === this.blockId && !state.deleted) {
                                if (!(originalReminder.repeat?.excludeDates || []).includes(instanceDate)) {
                                    const completed = isRepeatInstanceCompleted(originalReminder, instanceDate);
                                    const completedTime = getRepeatInstanceCompletedTime(originalReminder, instanceDate);

                                    const instanceDateVal = state.date !== undefined ? state.date : instanceDate;
                                    const defaultEndDate = originalReminder.endDate && originalReminder.date
                                        ? addDaysToDate(instanceDateVal, getDaysDifference(originalReminder.date, originalReminder.endDate))
                                        : undefined;
                                    const instanceEndDate = state.endDate !== undefined ? state.endDate : defaultEndDate;
                                    const reminderTimesSource = state.reminderTimes !== undefined ? state.reminderTimes : originalReminder.reminderTimes;
                                    const reminderTimes = state.preservedFromSeriesEdit
                                        ? reminderTimesSource || undefined
                                        : resolveRepeatReminderTimes(
                                            reminderTimesSource,
                                            instanceDateVal,
                                            instanceEndDate,
                                            originalReminder.date,
                                            originalReminder.endDate
                                        );

                                    result.push({
                                        ...originalReminder,
                                        ...state,
                                        id,
                                        originalId,
                                        instanceDate,
                                        isRepeatInstance: true,
                                        completed,
                                        completedAt: completed ? completedTime : undefined,
                                        completedTime: completed ? completedTime : undefined,
                                        date: instanceDateVal,
                                        endDate: instanceEndDate,
                                        time: state.time !== undefined ? state.time : originalReminder.time,
                                        endTime: state.endTime !== undefined ? state.endTime : originalReminder.endTime,
                                        reminderTimes,
                                        projectId: state.projectId !== undefined ? state.projectId : originalReminder.projectId,
                                        customGroupId: state.customGroupId !== undefined ? state.customGroupId : originalReminder.customGroupId,
                                        customGroupName: state.customGroupName !== undefined ? state.customGroupName : originalReminder.customGroupName
                                    });
                                }
                            }
                        }
                    }
                }
            }
        }
        return Array.from(new Map(result.map(reminder => [reminder.id, reminder])).values());
    }

    private async createReminderItem(reminder: any): Promise<HTMLElement> {
        const stats = await this.pomodoroRecordManager.resolveReminderPomodoroStats(reminder, this.allRemindersMap);

        const renderReminder = {
            ...reminder,
            completedTime: reminder.completedTime || reminder.completedAt,
            ...stats
        };
        const projectCache = new Map<string, any>();
        if (renderReminder.projectId) {
            try {
                const projectCacheEntry = this.getProjectCacheEntry(renderReminder);
                if (projectCacheEntry) {
                    projectCache.set(renderReminder.id, projectCacheEntry);
                }
            } catch (error) {
                console.error("Failed to load project information:", error);
            }
        }

        const allTasks = Array.from(this.allRemindersMap.values());
        if (!allTasks.some((task: any) => task.id === renderReminder.id)) {
            allTasks.push(renderReminder);
        }

        const renderedItem = TaskRenderer.render(
            renderReminder,
            {
                plugin: this.plugin,
                today: getLogicalDateString(),
                showProjectBadge: true,
                showCategoryBadge: true,
                allTasks,
                categoryManager: this.categoryManager,
                milestoneMap: this.milestoneMap,
                projectCache,
                isMobileClient: this.plugin?.isInMobileApp,
                isReminderPinned: (t: any) => !!t.pinned,
                formatCompletedTime: (timeStr: string) => this.formatCompletedTime(timeStr)
            },
            {
                onCheckboxClick: (task: any, checked: boolean) => {
                    void this.toggleReminderComplete(task, checked);
                },
                onMoreClick: (task: any, element: HTMLElement, event: MouseEvent) => {
                    this.showReminderActionMenu(task, this.getMenuPosition(element, event));
                },
                onCardDoubleClick: (task: any) => {
                    void this.openEditDialog(task);
                },
                onTitleClick: (task: any) => {
                    const targetId = task.blockId || task.docId;
                    if (targetId) {
                        openBlock(targetId);
                    }
                },
                onNoteClick: (task: any) => {
                    void this.openEditDialog(task, 'note');
                },
                onTimeClick: (task: any) => {
                    void this.openEditDialog(task);
                },
                onProjectClick: (task: any) => {
                    const entry = projectCache.get(task.id);
                    if (!entry?.project) {
                        showMessage(i18n("projectNotExist"));
                        return;
                    }
                    const { project, customGroup } = entry;
                    this.plugin.openProjectKanbanTab(project.id, project.title, {
                        initialCustomGroupId: customGroup?.archived ? undefined : customGroup?.id
                    });
                    this.dialog.destroy();
                },
                onMilestoneClick: (task: any) => {
                    const milestone = task.milestoneId ? this.milestoneMap.get(task.milestoneId) : null;
                    if (milestone?.blockId) {
                        openBlock(milestone.blockId);
                    }
                }
            },
            0,
            allTasks
        );
        renderedItem.setAttribute('draggable', 'false');
        renderedItem.style.marginBottom = '8px';
        return renderedItem;

    }

    private getMenuPosition(element: HTMLElement, event: MouseEvent): { clientX: number; clientY: number } {
        if (event.type === 'contextmenu' || event.clientX || event.clientY) {
            return { clientX: event.clientX, clientY: event.clientY };
        }
        const rect = element.getBoundingClientRect();
        return { clientX: rect.right, clientY: rect.bottom + 4 };
    }

    private showReminderActionMenu(reminder: any, position: { clientX: number; clientY: number }) {
        const menu = new Menu("blockReminderActionMenu");

        menu.addItem({
            icon: "iconEdit",
            label: i18n("edit") || "编辑",
            click: () => {
                void this.openEditDialog(reminder);
            }
        });

        menu.addItem({
            icon: "iconTNPomodoro",
            label: i18n("startPomodoro") || "开始番茄钟",
            ...(this.plugin?.settings?.pomodoroDirectStart
                ? { click: () => this.startReminderTimer(reminder) }
                : {
                    submenu: createPomodoroStartSubmenu({
                        source: reminder,
                        plugin: this.plugin,
                        startPomodoro: (workDurationOverride?: number) => this.startReminderTimer(reminder, false, workDurationOverride)
                    })
                })
        });
        menu.addItem({
            icon: "iconTNStopwatch",
            label: i18n("startCountUp") || "开始正计时",
            click: () => this.startReminderTimer(reminder, true)
        });
        menu.addItem({
            icon: "iconTNStatistic",
            label: i18n("viewPomodoros") || "查看番茄钟",
            click: async () => {
                const { PomodoroSessionsDialog } = await import("./PomodoroSessionsDialog");
                await new PomodoroSessionsDialog(reminder.id, this.plugin).show();
            }
        });
        menu.addSeparator();

        if (!reminder.isSubscribed || reminder.caldavDeletable) {
            menu.addItem({
                icon: "iconTrashcan",
                label: i18n("delete") || "删除",
                click: () => {
                    void this.deleteReminder(reminder);
                }
            });
        }

        menu.open({
            x: position.clientX,
            y: position.clientY
        });
    }

    private async startReminderTimer(reminder: any, isCountUp: boolean = false, workDurationOverride?: number): Promise<void> {
        try {
            const settings = await this.plugin.getPomodoroSettings();
            const runtimeSettings = workDurationOverride && workDurationOverride > 0
                ? { ...settings, workDuration: workDurationOverride }
                : settings;
            const manager = PomodoroManager.getInstance();
            const start = async (inheritState?: any) => {
                try {
                    manager.cleanupInactiveTimer();
                    if (this.plugin.pomodoroWindowId && typeof this.plugin.openPomodoroWindow === 'function') {
                        await this.plugin.openPomodoroWindow(reminder, runtimeSettings, isCountUp, inheritState);
                    } else {
                        manager.closeCurrentTimer();
                        const timer = new PomodoroTimer(reminder, runtimeSettings, isCountUp, inheritState, this.plugin);
                        manager.setCurrentPomodoroTimer(timer);
                        await timer.show();
                    }
                } catch (error) {
                    console.error("Failed to start bound task timer:", error);
                    showMessage(i18n("operationFailed"), 3000, "error");
                }
            };

            if (manager.hasActivePomodoroTimer()) {
                const currentState = manager.getCurrentState();
                const wasRunning = currentState.isRunning && !currentState.isPaused;
                if (wasRunning) {
                    manager.pauseCurrentTimer();
                }
                confirm(
                    i18n("switchPomodoroTask"),
                    i18n("switchPomodoroTaskConfirm", {
                        current: String(currentState.reminderTitle || i18n("untitledTask")),
                        next: String(reminder.title || i18n("untitledTask"))
                    }) + (wasRunning ? i18n("pomodoroSwitchProgressHint") : ''),
                    () => { void start(currentState); },
                    () => {
                        if (wasRunning) {
                            manager.resumeCurrentTimer();
                        }
                    }
                );
            } else {
                await start();
            }
        } catch (error) {
            console.error("Failed to prepare bound task timer:", error);
            showMessage(i18n("operationFailed"), 3000, "error");
        }
    }

    private async openEditDialog(reminder: any, mode: 'edit' | 'note' = 'edit') {
        try {
            const { QuickReminderDialog } = await import('./QuickReminderDialog');
            const dialog = new QuickReminderDialog(undefined, undefined, undefined, undefined, {
                blockId: this.blockId,
                reminder,
                plugin: this.plugin,
                mode
            });
            dialog.show();
        } catch (err) {
            console.error("Failed to open edit dialog:", err);
            showMessage(i18n("openModifyDialogFailed") || '打开修改对话框失败，请重试', 3000, 'error');
        }
    }

    private async buildMilestoneMap() {
        this.milestoneMap.clear();
        try {
            const projectData = await this.loadProjectDataMap();
            Object.entries(projectData).forEach(([projectId, project]: [string, any]) => {
                const projectName = project?.title || project?.name;
                (project?.milestones || []).forEach((milestone: any) => {
                    this.milestoneMap.set(milestone.id, { ...milestone, projectId, projectName });
                });
                (project?.customGroups || []).forEach((group: any) => {
                    (group?.milestones || []).forEach((milestone: any) => {
                        this.milestoneMap.set(milestone.id, {
                            ...milestone,
                            projectId,
                            projectName: group?.name ? `${projectName || ''} - ${group.name}` : projectName
                        });
                    });
                });
            });
        } catch (error) {
            console.error("Failed to build milestone mapping:", error);
        }
    }

    private async loadProjectDataMap(): Promise<Record<string, any>> {
        const loadedProjectData = await this.plugin.loadProjectData?.();
        const projectData = loadedProjectData && typeof loadedProjectData === 'object' ? loadedProjectData : {};

        this.projectDataMap.clear();
        Object.entries(projectData).forEach(([projectId, project]: [string, any]) => {
            if (!projectId.startsWith('_') && project && typeof project === 'object') {
                this.projectDataMap.set(projectId, project);
            }
        });

        return projectData;
    }

    private getProjectCacheEntry(reminder: any): any | null {
        const projectId = reminder?.projectId;
        if (!projectId) return null;

        const storedProject = this.projectDataMap.get(projectId);
        const managerProject = this.projectManager.getProjectById(projectId);
        if (!storedProject && !managerProject) return null;

        const customGroups = Array.isArray(storedProject?.customGroups)
            ? storedProject.customGroups
            : (Array.isArray(managerProject?.customGroups) ? managerProject.customGroups : []);
        const projectName = storedProject?.title || storedProject?.name || managerProject?.name || projectId;
        const project = {
            ...storedProject,
            ...managerProject,
            id: projectId,
            title: storedProject?.title || storedProject?.name || managerProject?.name || projectId,
            name: projectName,
            color: storedProject?.color || managerProject?.color || this.projectManager.getProjectColor(projectId),
            customGroups
        };
        const customGroup = reminder.customGroupId
            ? customGroups.find((group: any) => group?.id === reminder.customGroupId)
            : undefined;

        return {
            project,
            customGroup,
            customGroupName: customGroup?.name || reminder.customGroupName
        };
    }

    private async toggleReminderComplete(reminder: any, completed: boolean) {
        try {
            const reminderData = reminder.isSubscribed
                ? await getAllReminders(this.plugin, undefined, false, 'none', { strict: true })
                : await this.plugin.loadReminderData();
            const save = () => reminder.isSubscribed
                ? saveReminders(this.plugin, reminderData)
                : this.plugin.saveReminderData(reminderData);
            if (reminder.isRepeatInstance && reminder.originalId && reminder.instanceDate && reminderData[reminder.originalId]) {
                const original = reminderData[reminder.originalId];
                setRepeatInstanceCompletion(original, reminder.instanceDate, completed);

                await save();
                await updateBindBlockAtrrs(this.blockId, this.plugin);
                window.dispatchEvent(new CustomEvent('reminderUpdated'));
                showMessage(completed ? (i18n("taskCompleted") || "任务已完成") : (i18n("taskUncompleted") || "任务已取消完成"), 2000);
                return;
            }

            if (reminderData[reminder.id]) {
                reminderData[reminder.id].completed = completed;
                if (completed) {
                    reminderData[reminder.id].completedAt = new Date().toISOString();
                } else {
                    delete reminderData[reminder.id].completedAt;
                }
                await save();

                // 更新块的书签状态
                await updateBindBlockAtrrs(this.blockId, this.plugin);

                // 触发更新事件
                window.dispatchEvent(new CustomEvent('reminderUpdated'));

                showMessage(completed ? (i18n("taskCompleted") || "任务已完成") : (i18n("taskUncompleted") || "任务已取消完成"), 2000);
            }
        } catch (error) {
            console.error("Failed to toggle task completion:", error);
            showMessage(i18n("operationFailed") || "操作失败", 3000, "error");
        }
    }

    private formatCompletedTime(completedTime: string): string {
        const completed = new Date(completedTime);
        const todayStr = getLogicalDateString();
        const completedLogicalStr = getLogicalDateString(completed);
        
        let diffDays = 0;
        if (completedLogicalStr !== todayStr) {
            const todayDate = new Date(todayStr + 'T00:00:00');
            const completedDate = new Date(completedLogicalStr + 'T00:00:00');
            const diffTime = todayDate.getTime() - completedDate.getTime();
            diffDays = Math.round(diffTime / (24 * 60 * 60 * 1000));
        }

        const cleanCompletedTemplate = (template: string) => template.replace(/^[\s(（]+/, '').replace(/[)）\s]+$/, '');
        const completedAtTemplate = cleanCompletedTemplate(i18n("completedAtTemplate") || "完成于 ${time}");
        const completedAtWithDateTemplate = cleanCompletedTemplate(i18n("completedAtWithDateTemplate") || "完成于 ${date} ${time}");
        const timeText = completed.toLocaleTimeString(getLocaleTag(), { hour: '2-digit', minute: '2-digit' });

        if (diffDays === 0) {
            return completedAtTemplate.replace("${time}", `${i18n("today") || "今天"} ${timeText}`);
        } else if (diffDays === 1) {
            return completedAtTemplate.replace("${time}", `${i18n("yesterday") || "昨天"} ${timeText}`);
        } else if (diffDays <= 7) {
            return completedAtTemplate.replace("${time}", `${i18n("daysAgo")?.replace("${days}", diffDays.toString()) || diffDays + "天前"} ${timeText}`);
        } else {
            return completedAtWithDateTemplate
                .replace("${date}", completed.toLocaleDateString(getLocaleTag()))
                .replace("${time}", timeText);
        }
    }

    private async deleteReminder(reminder: any) {
        await confirm(
            i18n("confirmDeleteTitle") || "确认删除",
            (i18n("confirmDeleteTask") || `确定要删除任务 "${reminder.title}"？`).replace("${title}", reminder.title),
            async () => {
                // 用户确认删除
                try {
                    if (reminder.isSubscribed && !reminder.isRepeatInstance) {
                        await deleteSubscriptionReminderTask(this.plugin, reminder);
                        await updateBindBlockAtrrs(this.blockId, this.plugin);
                        window.dispatchEvent(new CustomEvent('reminderUpdated'));
                        showMessage(i18n('taskDeleted'));
                        return;
                    }
                    const reminderData = reminder.isSubscribed
                        ? await getAllReminders(this.plugin, undefined, false, 'none', { strict: true })
                        : await this.plugin.loadReminderData();
                    const undo = new TaskActionUndo(this.plugin, reminderData);
                    if (reminder.isRepeatInstance && reminder.originalId && reminder.instanceDate) {
                        const original = reminderData[reminder.originalId];
                        if (!original) {
                            throw new Error(i18n("originalTaskMissing"));
                        }
                        excludeRepeatInstance(original, reminder.instanceDate);
                    } else {
                        if (!reminderData[reminder.id]) throw new Error(i18n("reminderNotExistError"));
                        delete reminderData[reminder.id];
                        await this.plugin.cancelMobileNotification(reminder.id);
                    }
                    await undo.save(reminderData);

                    // 更新块的书签状态
                    await updateBindBlockAtrrs(this.blockId, this.plugin);

                    // 触发更新事件
                    window.dispatchEvent(new CustomEvent('reminderUpdated'));

                    // 保留空列表，撤回最后一个任务后可以在当前弹窗中直接恢复。
                    undo.show(i18n("taskDeleted"));
                } catch (error) {
                    console.error("Failed to delete task:", error);
                    showMessage(i18n("deleteFailed") || "删除失败", 3000, "error");
                }
            }
        );
    }

}
