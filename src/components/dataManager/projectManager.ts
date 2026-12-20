import { getFile, putFile, removeFile, addBlockProjectId } from '../../api';
import { StatusManager } from './statusManager';
import { i18n } from '../../pluginInstance';

const DEFAULT_INBOX_PROJECT_ID = 'inbox';
const DEFAULT_INBOX_INITIALIZED_KEY = '_initializedDefaultInbox';

interface DefaultInboxEnsureResult {
    dataChanged: boolean;
    created: boolean;
}

export interface Milestone {
    id: string;
    name: string;
    icon?: string;
    archived: boolean;
    blockId?: string;
    startTime?: string;
    endTime?: string;
    sort: number;
    note?: string;
}

export interface MilestoneDateDisplayInfo {
    milestoneId: string;
    displayText: string;
}

export interface ProjectGroup {
    id: string;
    name: string;
    color: string;
    icon?: string;
    sort: number;
    blockId?: string;
    milestones?: Milestone[];
    archived?: boolean;
    visibleStatusIds?: string[]; // 分组可见状态ID，空或未设置表示显示全部状态
}

export type GroupTabCountMode = 'doing' | 'unfinished' | 'all';
export type CustomGroupStatusDisplayMode = 'kanban' | 'tabs' | 'list';

export interface KanbanMilestoneFilterState {
    // 缺少分组键表示全部任务，空数组表示不显示任何任务。
    selections: Record<string, string[]>;
    multiSelectGroups: string[];
}

export interface Project {
    id: string;
    name: string;
    status: string;
    color?: string;
    kanbanMode?: 'status' | 'custom' | 'list';
    customGroups?: ProjectGroup[];
    blockId?: string;
    sortRule?: string;
    sortOrder?: 'asc' | 'desc';
    milestones?: Milestone[];
    tags?: Array<{ id: string; name: string; color: string }>;
    priority?: 'high' | 'medium' | 'low' | 'none';
    sort?: number;
    startDate?: string;
    createdTime?: string;
    categoryId?: string;
    showCompletedSubtasks?: boolean;
    showTaskCategories?: boolean;
    clipTitleToOneLine?: boolean;
    hideEmptyStatusBars?: boolean;
    folderId?: string;
    isSubscription?: boolean;
    subscriptionId?: string;
    customGroupTabsMode?: boolean;
    groupTabCountMode?: GroupTabCountMode;
    customGroupStatusDisplayMode?: CustomGroupStatusDisplayMode;
    milestoneFilterState?: KanbanMilestoneFilterState;
    activeCustomGroupTabId?: string;
    kanbanStatuses?: KanbanStatus[];
    updatedTime?: string;
}

/**
 * 看板状态配置
 */
export interface KanbanStatus {
    id: string;           // 状态ID: 'doing', 'short_term', 'long_term', 'completed', 'abandoned' 或自定义ID
    name: string;         // 显示名称
    color: string;        // 状态颜色
    icon?: string;        // 状态图标（emoji）
    isFixed: boolean;     // 是否固定不可删除（doing、completed、abandoned 为固定）
    sort: number;         // 排序权重
}

export class ProjectManager {
    private static instance: ProjectManager;
    private plugin: any;
    private projects: Project[] = [];
    private projectColors: { [key: string]: string } = {};
    private statusManager: StatusManager;
    private initPromise: Promise<void> | null = null;

    private constructor(plugin: any) {
        this.plugin = plugin;
        this.statusManager = StatusManager.getInstance(this.plugin);
    }

    public static getInstance(plugin?: any): ProjectManager {
        if (!ProjectManager.instance) {
            if (!plugin) {
                throw new Error('ProjectManager需要plugin实例进行初始化');
            }
            ProjectManager.instance = new ProjectManager(plugin);
        } else if (plugin && ProjectManager.instance.plugin !== plugin) {
            ProjectManager.instance.plugin = plugin;
            ProjectManager.instance.statusManager = StatusManager.getInstance(plugin);
            ProjectManager.instance.initialized = false;
            ProjectManager.instance.initPromise = null;
        }
        return ProjectManager.instance;
    }

    async initialize(force: boolean = false) {
        if (this.initialized && !force) return;
        if (!force && this.initPromise) return this.initPromise;
        const pending = (async () => {
            await this.statusManager.initialize(force);
            await this.loadProjects(force);
            this.initialized = true;
        })();
        this.initPromise = pending;
        try {
            await pending;
        } finally {
            if (this.initPromise === pending) this.initPromise = null;
        }
    }

    public async setProjectColor(projectId: string, color: string) {
        try {
            const projectData = await this.plugin.loadProjectData() || {};
            if (projectData[projectId]) {
                projectData[projectId].color = color;
                await this.plugin.saveProjectData(projectData);
            }
            this.projectColors[projectId] = color;
            // 触发项目颜色更新事件，通知日历视图等组件更新颜色缓存
            if (typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent('projectColorUpdated'));
            }
        } catch (error) {
            console.error('Failed to set project color:', error);
            throw error;
        }
    }

    public getProjectColor(projectId: string): string {
        if (!projectId) {
            return '#cccccc'; // 默认颜色
        }
        return this.projectColors[projectId] || this.generateColorFromId(projectId);
    }

    private generateColorFromId(id: string): string {
        if (!id || typeof id !== 'string') {
            return '#cccccc'; // 默认颜色
        }
        let hash = 0;
        for (let i = 0; i < id.length; i++) {
            hash = id.charCodeAt(i) + ((hash << 5) - hash);
        }
        const c = (hash & 0x00FFFFFF)
            .toString(16)
            .toUpperCase();
        return "#" + "00000".substring(0, 6 - c.length) + c;
    }

    /**
     * 检查状态名称是否为默认名称
     */
    private isDefaultStatusName(id: string, name: string): boolean {
        const defaultNames: { [key: string]: string[] } = {
            'doing': ['进行中', 'Doing'],
            'short_term': ['短期', 'Short Term', 'shortTerm'],
            'long_term': ['长期', 'Long Term', 'longTerm'],
            'completed': ['已完成', 'Completed'],
            'abandoned': ['放弃', 'Abandoned']
        };
        return defaultNames[id]?.includes(name) || false;
    }

    private getProjectEntries(projectData: any): [string, any][] {
        if (!projectData || typeof projectData !== 'object') {
            return [];
        }

        return Object.entries(projectData)
            .filter(([key, project]: [string, any]) => !key.startsWith('_') && project && typeof project === 'object');
    }

    private getDefaultInboxProjectName(): string {
        return i18n('defaultInboxProjectName') || '收集箱';
    }

    private isDefaultInboxProjectTitle(title: string): boolean {
        return ['收集箱', 'Inbox', '📥 收集箱', '📥 Inbox'].includes((title || '').trim());
    }

    private getDefaultInboxStatusId(statuses: any[], defaultStatusId: string): string {
        return statuses.some((status: any) => status?.id === 'someday') ? 'someday' : defaultStatusId;
    }

    private createDefaultInboxProject(statusId: string): any {
        const now = new Date().toISOString();
        const settings = this.plugin?.settings || {};

        return {
            id: DEFAULT_INBOX_PROJECT_ID,
            title: this.getDefaultInboxProjectName(),
            status: statusId,
            color: '#4f46e5',
            priority: 'none',
            createdTime: now,
            updatedTime: now,
            sort: 0,
            showCompletedSubtasks: settings.projectKanbanShowCompletedSubtasks !== false,
            showTaskCategories: settings.projectKanbanShowTaskCategories !== false,
            clipTitleToOneLine: settings.projectKanbanClipTitleToOneLine === true
        };
    }

    private ensureDefaultInboxProject(projectData: any, statuses: any[], defaultStatusId: string): DefaultInboxEnsureResult {
        const result: DefaultInboxEnsureResult = {
            dataChanged: false,
            created: false
        };

        if (!projectData || typeof projectData !== 'object') {
            return result;
        }

        const projectEntries = this.getProjectEntries(projectData);

        if (projectEntries.length === 0) {
            if (projectData[DEFAULT_INBOX_INITIALIZED_KEY] === true) {
                return result;
            }

            projectData[DEFAULT_INBOX_PROJECT_ID] = this.createDefaultInboxProject(
                this.getDefaultInboxStatusId(statuses, defaultStatusId)
            );
            projectData[DEFAULT_INBOX_INITIALIZED_KEY] = true;
            result.dataChanged = true;
            result.created = true;
            return result;
        }

        if (projectData[DEFAULT_INBOX_INITIALIZED_KEY] !== true) {
            projectData[DEFAULT_INBOX_INITIALIZED_KEY] = true;
            result.dataChanged = true;
        }

        const inboxProject = projectData[DEFAULT_INBOX_PROJECT_ID];
        if (inboxProject && typeof inboxProject === 'object') {
            if (inboxProject.id !== DEFAULT_INBOX_PROJECT_ID) {
                inboxProject.id = DEFAULT_INBOX_PROJECT_ID;
                result.dataChanged = true;
            }

            if (!inboxProject.title || this.isDefaultInboxProjectTitle(inboxProject.title)) {
                const localizedTitle = this.getDefaultInboxProjectName();
                if (inboxProject.title !== localizedTitle) {
                    inboxProject.title = localizedTitle;
                    result.dataChanged = true;
                }
            }
        }

        return result;
    }

    private async setDefaultUnassignedProjectToInbox(): Promise<void> {
        try {
            const settings = typeof this.plugin?.loadSettings === 'function'
                ? await this.plugin.loadSettings()
                : this.plugin?.settings;

            if (!settings || typeof settings !== 'object') return;
            if (settings.unassignedTasksProjectId === DEFAULT_INBOX_PROJECT_ID) return;

            settings.unassignedTasksProjectId = DEFAULT_INBOX_PROJECT_ID;

            if (typeof this.plugin?.saveSettings === 'function') {
                await this.plugin.saveSettings(settings);
            } else if (this.plugin) {
                this.plugin.settings = settings;
            }

            if (typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent('reminderSettingsUpdated'));
            }
        } catch (error) {
            console.warn("Failed to set default project for unassigned tasks:", error);
        }
    }

    public async loadProjects(forceUpdate: boolean = false) {
        try {
            const projectData = await this.plugin.loadProjectData(forceUpdate) || {};
            if (projectData && typeof projectData === 'object') {
                let statuses = this.statusManager.getStatuses();
                if (!statuses || statuses.length === 0) {
                    await this.statusManager.initialize();
                    statuses = this.statusManager.getStatuses();
                }
                const statusIds = new Set(statuses.map((s: any) => s.id));
                const defaultStatusId = statuses.length > 0 ? statuses[0].id : 'active';

                let dataChanged = false;
                const defaultInboxResult = this.ensureDefaultInboxProject(projectData, statuses, defaultStatusId);
                if (defaultInboxResult.dataChanged) {
                    dataChanged = true;
                }
                let projectEntries = this.getProjectEntries(projectData);

                projectEntries.forEach(([id, project]: [string, any]) => {
                    if (project && typeof project === 'object') {
                        if (!project.id) {
                            project.id = id;
                            dataChanged = true;
                        }

                        if (!project.status && project.hasOwnProperty('archived')) {
                            project.status = project.archived ? 'archived' : 'active';
                            dataChanged = true;
                        } else if (!project.status) {
                            project.status = 'active';
                            dataChanged = true;
                        }

                        if (project.status && !statusIds.has(project.status)) {
                            project.status = defaultStatusId;
                            dataChanged = true;
                        }
                    }
                });

                if (dataChanged) {
                    await this.plugin.saveProjectData(projectData);
                }
                if (defaultInboxResult.created) {
                    await this.setDefaultUnassignedProjectToInbox();
                }

                this.projects = projectEntries
                    .map(([id, project]: [string, any]) => ({
                        ...project,
                        id: id,
                        name: project.title || i18n('unnamedProject'),
                        status: project.status || 'active',
                        color: project.color,
                        blockId: project.blockId,
                        priority: project.priority || 'none',
                        sort: project.sort || 0,
                        startDate: project.startDate,
                        createdTime: project.createdTime,
                        categoryId: project.categoryId,
                        folderId: project.folderId,
                        isSubscription: project.isSubscription,
                        subscriptionId: project.subscriptionId,
                        customGroups: project.customGroups || []
                    }));

                // 从项目中提取颜色到 projectColors
                this.projectColors = {};
                projectEntries.forEach(([id, project]: [string, any]) => {
                    if (project.color) {
                        this.projectColors[id] = project.color;
                    }
                });
            } else {
                this.projects = [];
                this.projectColors = {};
            }
        } catch (error) {
            console.error('Failed to load projects:', error);
            this.projects = [];
            this.projectColors = {};
        }
    }

    public getProjectsGroupedByStatus(): { [key: string]: Project[] } {
        const statuses = this.statusManager.getStatuses();
        const grouped: { [key: string]: Project[] } = {};

        statuses.forEach(status => {
            grouped[status.id] = [];
        });

        this.projects.forEach(project => {
            const status = project.status || 'active';
            if (grouped[status]) {
                grouped[status].push(project);
            } else {
                // Handle projects with statuses that may no longer exist
                if (!grouped.hasOwnProperty('uncategorized')) {
                    grouped['uncategorized'] = [];
                }
                grouped['uncategorized'].push(project);
            }
        });

        // Sort statuses to ensure archived is last
        const sortedGrouped: { [key: string]: Project[] } = {};
        const activeStatuses = statuses.filter(s => !s.isArchived);
        const archivedStatuses = statuses.filter(s => s.isArchived);

        activeStatuses.forEach(status => {
            if (grouped[status.id]?.length > 0) {
                sortedGrouped[status.id] = grouped[status.id];
            }
        });

        archivedStatuses.forEach(status => {
            if (grouped[status.id]?.length > 0) {
                sortedGrouped[status.id] = grouped[status.id];
            }
        });

        if (grouped['uncategorized']?.length > 0) {
            sortedGrouped['uncategorized'] = grouped['uncategorized'];
        }

        return sortedGrouped;
    }

    public getProjects(): Project[] {
        return [...this.projects];
    }

    public getProjectById(id: string): Project | undefined {
        return this.projects.find(p => p.id === id);
    }

    public getProjectName(id: string): string | undefined {
        const project = this.getProjectById(id);
        return project?.name;
    }

    public getStatusManager(): StatusManager {
        return this.statusManager;
    }

    /**
     * 获取项目的看板模式
     */
    public async getProjectKanbanMode(projectId: string): Promise<'status' | 'custom' | 'list'> {
        try {
            const projectData = await this.plugin.loadProjectData() || {};
            const project = projectData[projectId];
            return project?.kanbanMode || 'status';
        } catch (error) {
            console.error("Failed to get project kanban mode:", error);
            return 'status';
        }
    }

    /**
     * 设置项目的看板模式
     */
    public async setProjectKanbanMode(projectId: string, mode: 'status' | 'custom' | 'list'): Promise<void> {
        try {
            const projectData = await this.plugin.loadProjectData() || {};
            if (projectData[projectId]) {
                projectData[projectId].kanbanMode = mode;
                await this.plugin.saveProjectData(projectData);
            }
        } catch (error) {
            console.error("Failed to set project kanban mode:", error);
            throw error;
        }
    }

    /**
     * 获取项目的自定义分组
     */
    public async getProjectCustomGroups(projectId: string): Promise<ProjectGroup[]> {
        try {
            const projectData = await this.plugin.loadProjectData() || {};
            const project = projectData[projectId];
            return project?.customGroups || [];
        } catch (error) {
            console.error("Failed to get project custom groups:", error);
            return [];
        }
    }

    /**
     * 设置项目的自定义分组
     */
    public async setProjectCustomGroups(projectId: string, groups: ProjectGroup[]): Promise<void> {
        try {
            const projectData = await this.plugin.loadProjectData() || {};
            if (projectData[projectId]) {
                projectData[projectId].customGroups = groups;
                await this.plugin.saveProjectData(projectData);
            }
        } catch (error) {
            console.error("Failed to set project custom groups:", error);
            throw error;
        }
    }

    /**
     * 获取项目的默认里程碑（未分组任务使用）
     */
    public async getProjectMilestones(projectId: string): Promise<Milestone[]> {
        try {
            const projectData = await this.plugin.loadProjectData() || {};
            const project = projectData[projectId];
            return project?.milestones || [];
        } catch (error) {
            console.error("Failed to get project milestones:", error);
            return [];
        }
    }

    /**
     * 设置项目的默认里程碑
     */
    public async setProjectMilestones(projectId: string, milestones: Milestone[]): Promise<void> {
        try {
            const projectData = await this.plugin.loadProjectData() || {};
            if (projectData[projectId]) {
                projectData[projectId].milestones = milestones;
                await this.plugin.saveProjectData(projectData);
            }
        } catch (error) {
            console.error("Failed to set project milestones:", error);
            throw error;
        }
    }

    /**
     * 获取分组的里程碑
     */
    public async getGroupMilestones(projectId: string, groupId: string): Promise<Milestone[]> {
        try {
            const groups = await this.getProjectCustomGroups(projectId);
            const group = groups.find(g => g.id === groupId);
            return group?.milestones || [];
        } catch (error) {
            console.error("Failed to get group milestone:", error);
            return [];
        }
    }

    /**
     * 根据ID获取里程碑（包括项目级和分组级）
     */
    public async getMilestoneById(projectId: string, milestoneId: string): Promise<Milestone | undefined> {
        try {
            // 1. 查找项目级里程碑
            const projectMilestones = await this.getProjectMilestones(projectId);
            const projectMilestone = projectMilestones.find(m => m.id === milestoneId);
            if (projectMilestone) return projectMilestone;

            // 2. 查找分组级里程碑
            const groups = await this.getProjectCustomGroups(projectId);
            for (const group of groups) {
                if (group.milestones) {
                    const groupMilestone = group.milestones.find(m => m.id === milestoneId);
                    if (groupMilestone) return groupMilestone;
                }
            }

            return undefined;
        } catch (error) {
            console.error("Failed to get milestone by ID:", error);
            return undefined;
        }
    }

    private findMilestoneByIdFromProjectData(projectData: any, projectId: string, milestoneId: string): Milestone | undefined {
        if (!projectData || typeof projectData !== 'object' || !projectId || !milestoneId) return undefined;
        const project = projectData[projectId];
        if (!project || typeof project !== 'object') return undefined;

        const projectMilestone = Array.isArray(project.milestones)
            ? project.milestones.find((m: Milestone) => m?.id === milestoneId)
            : undefined;
        if (projectMilestone) return projectMilestone;

        const groups = Array.isArray(project.customGroups) ? project.customGroups : [];
        for (const group of groups) {
            const groupMilestone = Array.isArray(group?.milestones)
                ? group.milestones.find((m: Milestone) => m?.id === milestoneId)
                : undefined;
            if (groupMilestone) return groupMilestone;
        }

        return undefined;
    }

    private formatMilestoneDateForDisplay(value?: string): string {
        const safeValue = typeof value === 'string' ? value.trim() : '';
        if (!safeValue) return '';
        const compact = safeValue.replace(/[^\d]/g, '');
        return compact.length === 8 ? compact : safeValue;
    }

    private buildMilestoneDateDisplayInfo(
        projectId: string,
        milestoneIds: string[],
        projectData: any
    ): MilestoneDateDisplayInfo | null {
        const normalizedMilestoneIds = Array.from(new Set((milestoneIds || []).map((id) => String(id || '').trim()).filter(Boolean)));
        if (!projectId || normalizedMilestoneIds.length === 0) return null;

        for (const milestoneId of normalizedMilestoneIds) {
            const milestone = this.findMilestoneByIdFromProjectData(projectData, projectId, milestoneId);
            if (!milestone) continue;

            const startDate = this.formatMilestoneDateForDisplay(milestone.startTime);
            const endDate = this.formatMilestoneDateForDisplay(milestone.endTime);
            const displayText = startDate && endDate
                ? (startDate === endDate ? startDate : `${startDate}-${endDate}`)
                : (startDate || endDate);

            if (!displayText) continue;

            return {
                milestoneId,
                displayText
            };
        }

        return null;
    }

    public getMilestoneDateDisplayInfoSync(projectId: string, milestoneIds: string[]): MilestoneDateDisplayInfo | null {
        try {
            return this.buildMilestoneDateDisplayInfo(projectId, milestoneIds, this.plugin?.projectDataCache);
        } catch (error) {
            console.warn("Failed to synchronously get milestone date display information:", error);
            return null;
        }
    }

    public async getMilestoneDateDisplayInfo(projectId: string, milestoneIds: string[]): Promise<MilestoneDateDisplayInfo | null> {
        try {
            const projectData = await this.plugin.loadProjectData();
            return this.buildMilestoneDateDisplayInfo(projectId, milestoneIds, projectData);
        } catch (error) {
            console.error("Failed to get milestone date display information:", error);
            return null;
        }
    }

    /**
     * 设置分组的里程碑
     */
    public async setGroupMilestones(projectId: string, groupId: string, milestones: Milestone[]): Promise<void> {
        try {
            const groups = await this.getProjectCustomGroups(projectId);
            const groupIndex = groups.findIndex(g => g.id === groupId);
            if (groupIndex !== -1) {
                groups[groupIndex].milestones = milestones;
                await this.setProjectCustomGroups(projectId, groups);
            }
        } catch (error) {
            console.error("Failed to set group milestone:", error);
            throw error;
        }
    }

    /**
     * 生成里程碑ID
     */
    public generateMilestoneId(): string {
        return `ms_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    }

    /**
     * 获取项目的排序规则
     */
    public async getProjectSortRule(projectId: string): Promise<string> {
        try {
            const projectData = await this.plugin.loadProjectData() || {};
            const project = projectData[projectId];
            return project?.sortRule || 'priority';
        } catch (error) {
            console.error("Failed to get project sort rule:", error);
            return 'priority';
        }
    }

    /**
     * 设置项目的排序规则
     */
    public async setProjectSortRule(projectId: string, sortRule: string): Promise<void> {
        try {
            const projectData = await this.plugin.loadProjectData() || {};
            if (projectData[projectId]) {
                projectData[projectId].sortRule = sortRule;
                await this.plugin.saveProjectData(projectData);
            }
        } catch (error) {
            console.error("Failed to set project sort rule:", error);
            throw error;
        }
    }

    /**
     * 获取项目的排序方向
     */
    public async getProjectSortOrder(projectId: string): Promise<'asc' | 'desc'> {
        try {
            const projectData = await this.plugin.loadProjectData() || {};
            const project = projectData[projectId];
            return project?.sortOrder || 'desc';
        } catch (error) {
            console.error("Failed to get project sort direction:", error);
            return 'desc';
        }
    }

    /**
     * 设置项目的排序方向
     */
    public async setProjectSortOrder(projectId: string, sortOrder: 'asc' | 'desc'): Promise<void> {
        try {
            const projectData = await this.plugin.loadProjectData() || {};
            if (projectData[projectId]) {
                projectData[projectId].sortOrder = sortOrder;
                await this.plugin.saveProjectData(projectData);
            }
        } catch (error) {
            console.error("Failed to set project sort direction:", error);
            throw error;
        }
    }





    /**
     * 获取项目的标签列表
     */
    public async getProjectTags(projectId: string, requireProject = false): Promise<Array<{ id: string, name: string, color: string }>> {
        try {
            const projectData = await this.plugin.loadProjectData() || {};
            const project = projectData[projectId];
            if (requireProject && !project) throw new Error('Project not found');
            const tags = project?.tags || [];

            // 兼容旧数据格式
            if (tags.length > 0) {
                // 情况1: 字符串数组 -> 转换为带ID的对象数组
                if (typeof tags[0] === 'string') {
                    const convertedTags = tags.map((tag: string) => ({
                        id: this.generateTagId(),
                        name: tag,
                        color: '#3498db'
                    }));
                    // 自动保存转换后的数据
                    await this.setProjectTags(projectId, convertedTags);
                    return convertedTags;
                }

                // 情况2: 对象数组但没有ID -> 添加ID
                if (!tags[0].id) {
                    const tagsWithId = tags.map((tag: any) => ({
                        id: this.generateTagId(),
                        name: tag.name,
                        color: tag.color || '#3498db'
                    }));
                    // 自动保存添加ID后的数据
                    await this.setProjectTags(projectId, tagsWithId);
                    return tagsWithId;
                }
            }

            return tags;
        } catch (error) {
            if (requireProject) throw error;
            console.error("Failed to get project tags:", error);
            return [];
        }
    }

    /**
     * 设置项目的标签列表
     */
    public async setProjectTags(projectId: string, tags: Array<{ id: string, name: string, color: string }>): Promise<void> {
        try {
            const projectData = await this.plugin.loadProjectData() || {};
            if (projectData[projectId]) {
                projectData[projectId].tags = tags;
                await this.plugin.saveProjectData(projectData);
                const cachedProject = this.getProjectById(projectId);
                if (cachedProject) cachedProject.tags = tags;
                // 标签名称、颜色变化不会修改任务本身，需要通知已打开的看板重绘。
                if (typeof window !== 'undefined') {
                    window.dispatchEvent(new CustomEvent('projectUpdated', { detail: { projectId } }));
                }
            }
        } catch (error) {
            console.error("Failed to set project tags:", error);
            throw error;
        }
    }

    /**
     * 生成唯一的标签ID
     */
    private generateTagId(): string {
        return `tag_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    }

    /**
     * 获取项目的默认看板状态配置
     * 固定状态：doing(进行中), completed(已完成), abandoned(放弃)
     * 默认可自定义状态：short_term(短期), long_term(长期)
     */
    private getBuiltInDefaultKanbanStatuses(): KanbanStatus[] {
        return [
            {
                id: 'doing',
                name: i18n('doing'),
                color: '#e74c3c',
                icon: '⏳',
                isFixed: true,
                sort: 0
            },
            {
                id: 'short_term',
                name: i18n('shortTerm'),
                color: '#3498db',
                icon: '📋',
                isFixed: false,
                sort: 10
            },
            {
                id: 'long_term',
                name: i18n('longTerm'),
                color: '#9b59b6',
                icon: '🤔',
                isFixed: false,
                sort: 20
            },
            {
                id: 'completed',
                name: i18n('completed'),
                color: '#27ae60',
                icon: '✅',
                isFixed: true,
                sort: 100
            },
            {
                id: 'abandoned',
                name: i18n('abandoned') || '放弃',
                color: '#7f8c8d',
                icon: '🚫',
                isFixed: true,
                sort: 110
            }
        ];
    }

    /**
     * 规范化全局看板状态配置：
     * - 过滤非法项
     * - 强制保留 doing / completed / abandoned 三个固定状态
     * - 重新排序
     */
    private normalizeGlobalKanbanStatuses(config: any): KanbanStatus[] | null {
        if (!Array.isArray(config) || config.length === 0) return null;

        const builtInDefaults = this.getBuiltInDefaultKanbanStatuses();
        const builtInMap = new Map<string, KanbanStatus>(
            builtInDefaults.map(status => [status.id, status])
        );

        const normalized: KanbanStatus[] = [];
        const seenIds = new Set<string>();

        config.forEach((item: any, index: number) => {
            if (!item || typeof item !== 'object') return;

            const id = typeof item.id === 'string' ? item.id.trim() : '';
            const name = typeof item.name === 'string' ? item.name.trim() : '';
            if (!id || !name || seenIds.has(id)) return;

            const fallback = builtInMap.get(id);
            const rawColor = typeof item.color === 'string' ? item.color.trim() : '';
            const color = rawColor || fallback?.color || '#3498db';
            const rawIcon = typeof item.icon === 'string' ? item.icon.trim() : '';
            const icon = rawIcon || fallback?.icon;
            const sort = typeof item.sort === 'number' && Number.isFinite(item.sort)
                ? item.sort
                : index * 10;

            normalized.push({
                id,
                name,
                color,
                icon,
                isFixed: id === 'doing' || id === 'completed' || id === 'abandoned' ? true : item.isFixed === true,
                sort
            });
            seenIds.add(id);
        });

        // doing/completed/abandoned 是系统关键状态，必须存在
        ['doing', 'completed', 'abandoned'].forEach(requiredId => {
            if (seenIds.has(requiredId)) return;
            const fallback = builtInMap.get(requiredId);
            if (fallback) {
                normalized.push({ ...fallback });
                seenIds.add(requiredId);
            }
        });

        if (normalized.length === 0) return null;

        normalized.sort((a, b) => (a.sort || 0) - (b.sort || 0));
        normalized.forEach((status, index) => {
            status.sort = index * 10;
            if (status.id === 'doing' || status.id === 'completed' || status.id === 'abandoned') {
                status.isFixed = true;
            }
        });

        return normalized;
    }

    public getDefaultKanbanStatuses(): KanbanStatus[] {
        try {
            const globalStatuses = this.normalizeGlobalKanbanStatuses(
                this.plugin?.settings?.globalKanbanStatuses
            );
            if (globalStatuses && globalStatuses.length > 0) {
                return globalStatuses;
            }
        } catch (error) {
            console.warn("Failed to read global kanban status configuration; using built-in defaults:", error);
        }

        return this.getBuiltInDefaultKanbanStatuses();
    }

    /**
     * 基于已加载的 projectData 同步解析单个项目的看板状态配置，避免列表刷新时逐项目重复异步读取。
     */
    public getProjectKanbanStatusesFromData(
        projectData: any,
        projectId: string,
        defaultStatuses?: KanbanStatus[]
    ): KanbanStatus[] {
        const defaults = defaultStatuses || this.getDefaultKanbanStatuses();
        const project = projectData?.[projectId];
        const customStatuses = project?.kanbanStatuses;

        // 如果有自定义配置，合并默认固定状态和自定义状态
        if (customStatuses && Array.isArray(customStatuses) && customStatuses.length > 0) {
            // 分离已保存的固定状态配置和非固定状态
            const savedFixedConfigs = customStatuses.filter(s => s.isFixed === true);
            const customNonFixed = customStatuses.filter(s => s.isFixed === false).map(status => {
                // 如果名称是默认名称，自动更换为 i18n 文本
                if (this.isDefaultStatusName(status.id, status.name)) {
                    const defaultStatus = defaults.find(d => d.id === status.id);
                    if (defaultStatus) {
                        return { ...status, name: defaultStatus.name };
                    }
                }
                return status;
            });

            // 合并固定状态：使用默认配置，但应用保存的自定义配置
            const fixedStatuses = defaults.filter(s => s.isFixed).map(defaultStatus => {
                const savedConfig = savedFixedConfigs.find(s => s.id === defaultStatus.id);
                if (savedConfig) {
                    // 如果保存的名称是默认名称，则使用当前语言的 i18n 文本
                    const name = this.isDefaultStatusName(defaultStatus.id, savedConfig.name)
                        ? defaultStatus.name
                        : savedConfig.name;

                    // 使用保存的图标、颜色和排序
                    return {
                        ...defaultStatus,
                        name: name,
                        icon: savedConfig.icon,
                        color: savedConfig.color,
                        sort: savedConfig.sort
                    };
                }
                return defaultStatus;
            });

            return [...fixedStatuses, ...customNonFixed].sort((a, b) => a.sort - b.sort);
        }

        // 返回默认配置
        return defaults;
    }

    /**
     * 获取项目的看板状态配置
     * 如果没有自定义配置，返回默认配置
     */
    public async getProjectKanbanStatuses(projectId: string): Promise<KanbanStatus[]> {
        try {
            const projectData = await this.plugin.loadProjectData() || {};
            return this.getProjectKanbanStatusesFromData(projectData, projectId);
        } catch (error) {
            console.error("Failed to get project kanban statuses:", error);
            return this.getDefaultKanbanStatuses();
        }
    }

    public getProjectKanbanStatusMapFromData(
        projectData: any,
        projectId: string,
        defaultStatuses?: KanbanStatus[]
    ): Map<string, KanbanStatus> {
        const statuses = this.getProjectKanbanStatusesFromData(projectData, projectId, defaultStatuses);
        const statusMap = new Map<string, KanbanStatus>();

        statuses.forEach((status) => {
            const statusId = typeof status?.id === 'string' ? status.id.trim() : '';
            if (!statusId) return;
            statusMap.set(statusId, {
                ...status,
                id: statusId
            });
        });

        return statusMap;
    }

    /**
     * 获取项目看板状态映射，便于按状态 ID 快速读取名称、颜色和图标。
     */
    public async getProjectKanbanStatusMap(projectId: string): Promise<Map<string, KanbanStatus>> {
        const projectData = await this.plugin.loadProjectData() || {};
        return this.getProjectKanbanStatusMapFromData(projectData, projectId);
    }

    /**
     * 设置项目的看板状态配置
     * 保存所有状态的图标和颜色修改，但固定状态不能删除
     */
    public async setProjectKanbanStatuses(projectId: string, statuses: KanbanStatus[]): Promise<void> {
        try {
            const projectData = await this.plugin.loadProjectData() || {};
            if (projectData[projectId]) {
                // 获取默认配置用于对比
                const defaults = this.getDefaultKanbanStatuses();

                // 构建要保存的状态列表 - 只保存非固定状态
                // 固定状态的修改会在保存时特殊处理，但只保存非固定状态到数据库
                const statusesToSave: KanbanStatus[] = [];

                for (const status of statuses) {
                    if (status.isFixed) {
                        // 固定状态：只保存修改的配置（图标、颜色、排序），不保存完整默认配置
                        // 这样加载时可以从数据库读取固定状态的自定义配置
                        statusesToSave.push({
                            id: status.id,
                            name: status.name,
                            color: status.color,
                            icon: status.icon,
                            isFixed: true,
                            sort: status.sort
                        });
                    } else {
                        // 非固定状态完整保存
                        statusesToSave.push({
                            ...status,
                            isFixed: false
                        });
                    }
                }

                projectData[projectId].kanbanStatuses = statusesToSave;
                await this.plugin.saveProjectData(projectData);
            }
        } catch (error) {
            console.error("Failed to set project kanban statuses:", error);
            throw error;
        }
    }

    /**
     * 生成自定义看板状态ID
     */
    public generateKanbanStatusId(): string {
        return `status_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    }

    private initialized = false;

    /**
     * MCP kernel compat: check project existence
     */
    public async projectExists(id: string): Promise<boolean> {
        await this.initialize();
        return this.projects.some(p => p.id === id);
    }

    /**
     * MCP kernel compat: save projects to storage helper
     */
    private async saveProjects(): Promise<void> {
        const projectData = await this.plugin.loadProjectData() || {};
        const currentIds = new Set(this.projects.map(p => p.id));
        Object.keys(projectData).forEach(id => {
            if (!id.startsWith('_') && !currentIds.has(id)) {
                delete projectData[id];
            }
        });
        this.projects.forEach(project => {
            const storageProject: any = { ...project };
            if (storageProject.name !== undefined) {
                storageProject.title = storageProject.name;
                delete storageProject.name;
            }
            projectData[project.id] = storageProject;
        });
        await this.plugin.saveProjectData(projectData);
        if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('projectUpdated'));
        }
    }

    /**
     * 复制项目属性和配置，保留块绑定及日期，不读取或改写任务，也不复制里程碑。
     */
    public async duplicateEmptyProject(projectId: string): Promise<Project | undefined> {
        const projectData = await this.plugin.loadProjectData() || {};
        const source = projectData[projectId];
        if (!source || typeof source !== 'object') return undefined;

        let id: string;
        do {
            id = `quick_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
        } while (projectData[id]);

        const entries = this.getProjectEntries(projectData);
        const baseTitle = i18n('projectCopyTitle', { title: source.title || source.name || i18n('unnamedProject') });
        const titles = new Set(entries.map(([, project]) => project.title || project.name));
        let title = baseTitle;
        for (let index = 2; titles.has(title); index++) title = `${baseTitle} ${index}`;

        // 使用配置白名单，避免把订阅、任务关联或以后新增的运行数据带入空副本。
        const settingKeys = [
            'status', 'archived', 'priority', 'color', 'categoryId', 'folderId',
            'blockId', 'startDate', 'endDate', 'note',
            'kanbanMode', 'kanbanStatuses', 'sortRule', 'sortOrder', 'sortCriteria',
            'doneSort', 'doneSortOrder', 'showCompletedSubtasks', 'showTaskCategories',
            'clipTitleToOneLine', 'hideEmptyStatusBars', 'hideNoDoingGroups', 'hideNoTodayGroups',
            'customGroupTabsMode', 'groupTabCountMode', 'customGroupStatusDisplayMode', 'statusTabsMode'
        ];
        const settings: Record<string, any> = {};
        for (const key of settingKeys) {
            if (source[key] !== undefined) settings[key] = source[key];
        }
        // JSON 深拷贝确保副本的数组和对象不会与原项目共享引用。
        const copy = JSON.parse(JSON.stringify(settings));
        const now = new Date().toISOString();
        Object.assign(copy, {
            id, title, createdTime: now, updatedTime: now,
            sort: entries.reduce((max, [, project]) => {
                return (project.folderId || '') === (source.folderId || '') && typeof project.sort === 'number'
                    ? Math.max(max, project.sort) : max;
            }, 0) + 10,
            customGroups: (source.customGroups || []).map((group: ProjectGroup, index: number) => ({
                id: `${id}_group_${index}`,
                name: group.name,
                color: group.color,
                icon: group.icon,
                sort: group.sort,
                archived: group.archived,
                visibleStatusIds: group.visibleStatusIds ? [...group.visibleStatusIds] : undefined
            })),
            tags: (source.tags || []).map((tag: any, index: number) => typeof tag === 'string'
                ? tag
                : { id: `${id}_tag_${index}`, name: tag.name, color: tag.color })
        });

        await this.plugin.saveProjectData({ ...projectData, [id]: copy });
        // 保存成功后将副本追加到原块的项目绑定列表，保留原项目关联。
        if (copy.blockId) {
            try {
                await addBlockProjectId(copy.blockId, id);
            } catch (error) {
                console.warn('Failed to add copied project to bound block:', error);
            }
        }
        const project = { ...copy, name: title } as Project;
        this.projects.push(project);
        if (copy.color) this.projectColors[id] = copy.color;
        if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('projectUpdated', { detail: { projectId: id, project: copy } }));
        }
        return project;
    }

    /**
     * MCP kernel compat: create project
     */
    public async createProject(input: {
        name: string;
        status?: string;
        color?: string;
        priority?: "high" | "medium" | "low" | "none";
        folderId?: string;
        categoryId?: string;
        startDate?: string;
        blockId?: string;
    }): Promise<Project> {
        await this.initialize();
        const id = `project_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
        const now = new Date().toISOString();

        const project: Project = {
            id,
            name: input.name,
            status: input.status ?? "active",
            color: input.color ?? "#4f46e5",
            priority: input.priority ?? "none",
            createdTime: now,
            updatedTime: now,
            sort: 0,
        };

        if (input.folderId) project.folderId = input.folderId;
        if (input.categoryId) project.categoryId = input.categoryId;
        if (input.startDate) project.startDate = input.startDate;
        if (input.blockId) project.blockId = input.blockId;

        this.projects.push(project);
        await this.saveProjects();
        return project;
    }

    /**
     * MCP kernel compat: update project
     */
    public async updateProject(id: string, input: {
        name?: string;
        status?: string;
        color?: string;
        priority?: "high" | "medium" | "low" | "none";
        folderId?: string;
        categoryId?: string;
        startDate?: string;
        blockId?: string;
    }): Promise<Project | undefined> {
        await this.initialize();
        const index = this.projects.findIndex(p => p.id === id);
        if (index === -1) return undefined;

        const updated = { ...this.projects[index] };
        if (input.name !== undefined) updated.name = input.name;
        if (input.status !== undefined) updated.status = input.status;
        if (input.color !== undefined) updated.color = input.color;
        if (input.priority !== undefined) updated.priority = input.priority;
        if (input.folderId !== undefined) updated.folderId = input.folderId;
        if (input.categoryId !== undefined) updated.categoryId = input.categoryId;
        if (input.startDate !== undefined) updated.startDate = input.startDate;
        if (input.blockId !== undefined) updated.blockId = input.blockId;

        updated.updatedTime = new Date().toISOString();
        this.projects[index] = updated;
        await this.saveProjects();
        return updated;
    }

    /**
     * MCP kernel compat: delete project
     */
    public async deleteProject(id: string): Promise<boolean> {
        await this.initialize();
        const index = this.projects.findIndex(p => p.id === id);
        if (index === -1) return false;
        this.projects.splice(index, 1);
        await this.saveProjects();
        return true;
    }

    /**
     * MCP kernel compat: update projects folder ID
     */
    public async updateProjectsFolder(folderId: string, newFolderId: string = ""): Promise<void> {
        await this.initialize();
        let changed = false;
        this.projects.forEach((project) => {
            if (project.folderId === folderId) {
                project.folderId = newFolderId;
                project.updatedTime = new Date().toISOString();
                changed = true;
            }
        });
        if (changed) {
            await this.saveProjects();
        }
    }
}
