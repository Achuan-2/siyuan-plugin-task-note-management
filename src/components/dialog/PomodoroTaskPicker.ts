import { showMessage } from 'siyuan';
import { ReminderPanel } from '../panel/ReminderPanel';
import { i18n } from '../../pluginInstance';
import { getLogicalDateString, getRelativeDateString } from '../../utils/dateUtils';
import { getEnvironmentSafeAllReminders } from '../../utils/reminderLoadUtils';
import { ReminderTaskLogic } from '../../utils/reminderTaskLogic';
import {
    DEFAULT_HABIT_FILTER,
    HABIT_FILTER_OPTIONS,
    filterHabits,
    getCompletedHabitsForTodayPending,
    hasHabitPomodoroGoal,
    type Habit,
    type HabitFilter,
} from '../../utils/habitUtils';
import { buildLinkedHabitPomodoroData, getLinkedTaskPomodoroStatsByDate } from '../../utils/linkedHabitPomodoro';
import { PomodoroRecordManager } from '../dataManager/pomodoroRecord';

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
    settings?: { habitPanelShowCompletedInTodayPending?: boolean };
},
    onSelected: (habit: Habit) => Promise<void>): { destroy(): void } {
    const toolbar = document.createElement('div');
    toolbar.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;margin:12px 12px 0;flex-shrink:0';
    const filter = document.createElement('select');
    filter.className = 'b3-select';
    filter.setAttribute('aria-label', i18n('filter'));
    for (const [value, label] of HABIT_FILTER_OPTIONS) {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = i18n(label);
        filter.append(option);
    }
    filter.value = DEFAULT_HABIT_FILTER;

    const search = document.createElement('input');
    search.type = 'search';
    search.className = 'b3-text-field';
    search.placeholder = i18n('searchHabits');
    search.setAttribute('aria-label', search.placeholder);
    search.style.cssText = 'flex:1 1 130px;min-width:0';
    toolbar.append(filter, search);

    const list = document.createElement('div');
    list.style.cssText = 'flex:1;min-height:0;overflow:auto;padding:8px 12px 12px';
    const status = document.createElement('div');
    status.className = 'ft__secondary';
    status.setAttribute('role', 'status');
    status.style.padding = '8px';
    const results = document.createElement('div');
    list.append(status, results);
    container.replaceChildren(toolbar, list);

    let habits: Habit[] = [];
    let filteredHabits: Habit[] = [];
    let completedHabits: Habit[] = [];
    let filterRequest = 0;
    let isFiltering = false;
    let disposed = false;
    let selecting = false;
    const isMounted = () => !disposed && container.isConnected;
    const labelFor = (habit: Habit) => habit.title || habit.id;

    const renderHabits = () => {
        if (isFiltering) return;
        const terms = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
        const matches = (habit: Habit) => terms.every(term => labelFor(habit).toLowerCase().includes(term));
        const visible = filteredHabits.filter(matches);
        const visibleCompleted = completedHabits.filter(matches);
        status.hidden = visible.length > 0 || visibleCompleted.length > 0;
        const emptyList = filteredHabits.length === 0 && completedHabits.length === 0;
        status.textContent = i18n(emptyList ? 'noHabits' : 'noMatchResult');
        const createRow = (habit: Habit) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'b3-button b3-button--text';
            button.style.cssText = 'display:block;width:100%;text-align:start;white-space:normal;overflow-wrap:anywhere;padding:8px';
            button.textContent = `${habit.icon || '🌱'} ${labelFor(habit)}`;
            button.addEventListener('click', () => { void selectHabit(habit.id, button); });
            return button;
        };
        results.replaceChildren(...visible.map(createRow));
        if (visibleCompleted.length > 0) {
            const heading = document.createElement('div');
            heading.className = 'ft__secondary';
            heading.style.padding = '8px';
            heading.textContent = i18n('todayCheckedSection');
            results.append(heading, ...visibleCompleted.map(createRow));
        }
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
        const options: Parameters<typeof filterHabits>[3] = {};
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
        habits.sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || labelFor(a).localeCompare(labelFor(b)));
        return applyFilter();
    };

    const refreshHabits = async () => {
        filter.disabled = true;
        search.disabled = true;
        status.hidden = false;
        status.textContent = i18n('loading');
        results.replaceChildren();
        try {
            const data = await plugin.loadHabitData();
            if (!isMounted()) return;
            filter.disabled = false;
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
    void refreshHabits();
    return { destroy() {
        disposed = true;
        container.replaceChildren();
    } };
}
