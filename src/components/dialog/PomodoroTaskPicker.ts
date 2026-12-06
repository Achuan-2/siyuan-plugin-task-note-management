import { showMessage } from 'siyuan';
import { ReminderPanel } from '../panel/ReminderPanel';
import { i18n } from '../../pluginInstance';
import { getLogicalDateString, getRelativeDateString } from '../../utils/dateUtils';
import { getEnvironmentSafeAllReminders } from '../../utils/reminderLoadUtils';
import { ReminderTaskLogic } from '../../utils/reminderTaskLogic';
import type { HolidayData } from '../../utils/reminderSkipDate';
import {
    DEFAULT_HABIT_FILTER,
    HABIT_FILTER_OPTIONS,
    TODAY_COMPLETED_HABIT_GROUP_ID,
    filterHabits,
    filterHabitsByGroup,
    getCompletedHabitsForTodayPending,
    groupHabitsInOrder,
    hasHabitPomodoroGoal,
    searchHabits,
    sortHabitsInGroup,
    type Habit,
    type HabitFilter,
} from '../../utils/habitUtils';
import { buildLinkedHabitPomodoroData, getLinkedTaskPomodoroStatsByDate } from '../../utils/linkedHabitPomodoro';
import { PomodoroRecordManager } from '../dataManager/pomodoroRecord';
import { HabitGroupManager } from '../dataManager/habitGroupManager';
import {
    createHabitGroupFilterButton,
    loadHabitGroupCollapseStates,
    openHabitGroupFilterDialog,
    updateHabitGroupFilterButtonText,
} from './HabitGroupFilterDialog';

/** 直接使用任务管理侧栏，复用内置/自定义过滤器、分类、搜索、排序及任务卡片。 */
export async function mountPomodoroTaskPicker(container: HTMLElement, plugin: any,
    onSelected: (task: any) => Promise<void>): Promise<{ destroy(): void }> {
    container.replaceChildren();
    return new ReminderPanel(container, plugin, undefined, {
        onSelectTask: async task => {
            const [data, settings, holidays] = await Promise.all([
                getEnvironmentSafeAllReminders(plugin), plugin.loadSettings?.(), plugin.loadHolidayData?.()
            ]);
            if (!container.isConnected) return;
            const current = data[task.id] || ReminderTaskLogic.generateAllRemindersWithInstances(
                data, getLogicalDateString(), settings, holidays).find(item => item.id === task.id);
            if (!current) {
                showMessage(i18n('pomodoroTaskUnavailable'), 3000, 'error');
                return;
            }
            await onSelected(current);
        }
    });
}

export function mountPomodoroHabitPicker(container: HTMLElement, plugin: {
    loadHabitData(): Promise<Record<string, Habit>>;
    loadReminderData(): Promise<Record<string, any>>;
    loadHolidayData?(): Promise<HolidayData>;
    settings?: {
        habitPanelShowCompletedInTodayPending?: boolean;
        habitPanelShowNoFixedFrequencyInTodayPending?: boolean;
        habitPanelSelectedGroups?: string[];
    };
},
    onSelected: (habit: Habit) => Promise<void>): { destroy(): void } {
    const toolbar = document.createElement('div');
    toolbar.style.cssText = 'display:flex;flex-direction:column;gap:8px;margin:12px 12px 0;flex-shrink:0';
    const controls = document.createElement('div');
    controls.style.cssText = 'display:flex;gap:8px;min-width:0';
    const filter = document.createElement('select');
    filter.className = 'b3-select';
    filter.style.cssText = 'flex:1;min-width:0';
    filter.setAttribute('aria-label', i18n('filter'));
    for (const [value, label] of HABIT_FILTER_OPTIONS) {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = i18n(label);
        filter.append(option);
    }
    filter.value = DEFAULT_HABIT_FILTER;
    const groupFilter = createHabitGroupFilterButton();
    controls.append(filter, groupFilter);

    const search = document.createElement('input');
    search.type = 'search';
    search.className = 'b3-text-field';
    search.placeholder = i18n('searchHabits');
    search.setAttribute('aria-label', search.placeholder);
    search.style.cssText = 'box-sizing:border-box;width:100%;min-width:0;max-width:100%';
    toolbar.append(controls, search);

    const list = document.createElement('div');
    list.style.cssText = 'flex:1;min-height:0;overflow:auto;padding:8px 12px 12px';
    const status = document.createElement('div');
    status.className = 'ft__secondary';
    status.setAttribute('role', 'status');
    status.style.padding = '8px';
    const results = document.createElement('div');
    results.className = 'pomodoro-habit-picker__groups';
    list.append(status, results);
    container.replaceChildren(toolbar, list);

    let habits: Habit[] = [];
    let holidayData: HolidayData = {};
    let filteredHabits: Habit[] = [];
    let completedHabits: Habit[] = [];
    let filterRequest = 0;
    let isFiltering = false;
    let disposed = false;
    let selecting = false;
    let selectedGroups = Array.isArray(plugin.settings?.habitPanelSelectedGroups) ? [...plugin.settings.habitPanelSelectedGroups] : [];
    let groupDialog: ReturnType<typeof openHabitGroupFilterDialog>;
    const groupManager = HabitGroupManager.getInstance();
    const collapsedGroups = loadHabitGroupCollapseStates();
    const isMounted = () => !disposed && container.isConnected;
    const labelFor = (habit: Habit) => habit.title || habit.id;

    const renderHabits = () => {
        if (isFiltering) return;
        const getGroupName = (id?: string) => id ? groupManager.getGroupById(id)?.name || '' : i18n('noneGroupName');
        const groupedHabits = filterHabitsByGroup(filteredHabits, selectedGroups);
        const groupedCompleted = filterHabitsByGroup(completedHabits, selectedGroups);
        const visible = searchHabits(groupedHabits, search.value, getGroupName);
        const visibleCompleted = searchHabits(groupedCompleted, search.value, getGroupName);
        status.hidden = visible.length > 0 || visibleCompleted.length > 0;
        const emptyList = groupedHabits.length === 0 && groupedCompleted.length === 0;
        status.textContent = i18n(emptyList ? 'noHabits' : 'noMatchResult');
        const createRow = (habit: Habit) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'b3-button b3-button--text pomodoro-habit-picker__habit';
            const icon = document.createElement('span');
            icon.className = 'pomodoro-habit-picker__habit-icon';
            icon.setAttribute('aria-hidden', 'true');
            icon.textContent = habit.icon || '🌱';
            const title = document.createElement('span');
            title.className = 'pomodoro-habit-picker__habit-title';
            title.textContent = labelFor(habit);
            button.append(icon, title);
            button.addEventListener('click', () => { void selectHabit(habit.id, button); });
            return button;
        };
        const createGroup = (id: string, name: string, members: Habit[]) => {
            const section = document.createElement('section');
            section.className = 'pomodoro-habit-picker__group';
            section.dataset.groupId = id;
            const heading = document.createElement('button');
            heading.type = 'button';
            heading.className = 'b3-button b3-button--text pomodoro-habit-picker__group-heading';
            const title = document.createElement('span');
            title.className = 'pomodoro-habit-picker__group-title';
            title.textContent = name;
            const count = document.createElement('span');
            count.className = 'pomodoro-habit-picker__group-count';
            count.textContent = String(members.length);
            const arrow = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            arrow.setAttribute('aria-hidden', 'true');
            arrow.setAttribute('class', 'pomodoro-habit-picker__group-arrow');
            arrow.innerHTML = '<use xlink:href="#iconDown"></use>';
            heading.append(title, count, arrow);
            const content = document.createElement('div');
            content.className = 'pomodoro-habit-picker__group-content';
            content.append(...sortHabitsInGroup(members).map(createRow));
            const updateCollapse = () => {
                const collapsed = collapsedGroups.has(id);
                heading.setAttribute('aria-expanded', String(!collapsed));
                content.hidden = collapsed;
            };
            heading.addEventListener('click', () => {
                if (!collapsedGroups.delete(id)) collapsedGroups.add(id);
                updateCollapse();
            });
            updateCollapse();
            section.append(heading, content);
            return section;
        };
        const groupIds = groupManager.getAllGroups().map(group => group.id);
        const groups = Array.from(groupHabitsInOrder(visible, groupIds), ([id, members]) =>
            createGroup(id, getGroupName(id) || i18n('noneGroupName'), members));
        if (visibleCompleted.length > 0) {
            groups.push(createGroup(TODAY_COMPLETED_HABIT_GROUP_ID, i18n('todayCheckedSection'), visibleCompleted));
        }
        results.replaceChildren(...groups);
    };

    const showRetry = (retryAction: () => Promise<void>) => {
        status.hidden = false;
        status.textContent = i18n('loadingFailed');
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.className = 'b3-button b3-button--outline';
        retry.textContent = i18n('pomodoroPickerRetry');
        retry.addEventListener('click', () => { void retryAction(); });
        results.replaceChildren(retry);
    };

    const applyFilter = async () => {
        const request = ++filterRequest;
        const statusFilter = filter.value as HabitFilter;
        const now = new Date();
        const dates = {
            today: getLogicalDateString(now),
            tomorrow: getRelativeDateString(1, now),
            yesterday: getRelativeDateString(-1, now),
        };
        const options: Parameters<typeof filterHabits>[3] = {
            includeNoFixedFrequency: plugin.settings?.habitPanelShowNoFixedFrequencyInTodayPending === true,
            holidayData,
        };
        const needsCompletion = statusFilter === 'today' || statusFilter === 'todayCompleted' || statusFilter === 'yesterdayCompleted';

        if (needsCompletion && habits.some(hasHabitPomodoroGoal)) {
            const date = statusFilter === 'yesterdayCompleted' ? dates.yesterday : dates.today;
            isFiltering = true;
            search.disabled = true;
            status.hidden = false;
            status.textContent = i18n('loading');
            results.replaceChildren();
            try {
                const manager = PomodoroRecordManager.getInstance(plugin);
                const [reminders] = await Promise.all([plugin.loadReminderData(), manager.refreshData()]);
                if (!isMounted() || request !== filterRequest) return;
                const summary = manager.getDailySummaries()?.[date];
                const { statsByHabit } = buildLinkedHabitPomodoroData(reminders, summary ? { [date]: summary } : {});
                options.getPomodoroFocusMinutes = (id, day) => (manager.getEventFocusTime(id, day) || 0)
                    + getLinkedTaskPomodoroStatsByDate(statsByHabit, id, day).focusMinutes;
            } catch (error) {
                if (!isMounted() || request !== filterRequest) return;
                console.error('Failed to load habit focus progress for the pomodoro picker:', error);
                showRetry(applyFilter);
                return;
            }
        }

        filteredHabits = filterHabits(habits, statusFilter, dates, options);
        completedHabits = statusFilter === 'today' && plugin.settings?.habitPanelShowCompletedInTodayPending !== false
            ? getCompletedHabitsForTodayPending(habits, dates.today, options) : [];
        isFiltering = false;
        search.disabled = false;
        renderHabits();
    };

    const updateHabits = (data: Record<string, Habit> | undefined) => {
        habits = Object.values(data || {}).filter(habit => !!habit?.id);
        return applyFilter();
    };

    const refreshHabits = async () => {
        filter.disabled = true;
        groupFilter.disabled = true;
        search.disabled = true;
        status.hidden = false;
        status.textContent = i18n('loading');
        results.replaceChildren();
        try {
            const [data, loadedHolidays] = await Promise.all([
                plugin.loadHabitData(),
                plugin.loadHolidayData ? plugin.loadHolidayData() : Promise.resolve({}),
                groupManager.initialize()
            ]);
            if (!isMounted()) return;
            holidayData = loadedHolidays || {};
            filter.disabled = false;
            groupFilter.disabled = false;
            updateHabitGroupFilterButtonText(groupFilter, selectedGroups, groupManager.getAllGroups());
            await updateHabits(data);
        } catch (error) {
            if (!isMounted()) return;
            console.error('Failed to load habits for the pomodoro picker:', error);
            showRetry(refreshHabits);
        }
    };

    const selectHabit = async (id: string, button: HTMLButtonElement) => {
        if (selecting || !isMounted()) return;
        selecting = true;
        button.setAttribute('aria-busy', 'true');
        try {
            const data = await plugin.loadHabitData();
            if (!isMounted()) return;
            const current = data?.[id];
            if (!current?.id) {
                showMessage(i18n('pomodoroHabitUnavailable'), 3000, 'error');
                await updateHabits(data);
                return;
            }
            await onSelected(current);
        } catch (error) {
            if (!isMounted()) return;
            console.error('Failed to select a habit for the pomodoro timer:', error);
            showMessage(i18n('operationFailed'), 3000, 'error');
        } finally {
            selecting = false;
            button.removeAttribute('aria-busy');
        }
    };

    search.addEventListener('input', renderHabits);
    filter.addEventListener('change', () => { void applyFilter(); });
    groupFilter.addEventListener('click', () => {
        if (!isMounted() || groupDialog) return;
        const groups = groupManager.getAllGroups();
        groupDialog = openHabitGroupFilterDialog(groups, selectedGroups, groupIds => {
            if (!isMounted()) return;
            selectedGroups = groupIds;
            updateHabitGroupFilterButtonText(groupFilter, selectedGroups, groups);
            renderHabits();
        }, () => { groupDialog = undefined; });
    });
    void refreshHabits();
    return { destroy() {
        disposed = true;
        groupDialog?.destroy();
        container.replaceChildren();
    } };
}
