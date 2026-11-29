import { showMessage } from 'siyuan';
import { ReminderPanel } from '../panel/ReminderPanel';
import { i18n } from '../../pluginInstance';
import { getLogicalDateString, getRelativeDateString } from '../../utils/dateUtils';
import { getEnvironmentSafeAllReminders } from '../../utils/reminderLoadUtils';
import { ReminderTaskLogic } from '../../utils/reminderTaskLogic';
import { getTodayHabitBuckets, hasHabitPomodoroGoal, isHabitActiveOnDate, isHabitCompletedOnDate, shouldCheckInOnDate, type Habit } from '../../utils/habitUtils';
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
},
    onSelected: (habit: Habit) => Promise<void>): { destroy(): void } {
    const toolbar = document.createElement('div');
    toolbar.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;margin:12px 12px 0;flex-shrink:0';
    const filter = document.createElement('select');
    filter.className = 'b3-select';
    filter.setAttribute('aria-label', i18n('filter'));
    const filters = {
        all: 'filterAll',
        today: 'filterTodayPending',
        todayCompleted: 'filterTodayCompleted',
        yesterdayCompleted: 'filterYesterdayCompleted',
        tomorrow: 'filterTomorrow',
        noFixedFrequency: 'filterNoFixedFrequencyHabits',
    } as const;
    for (const [value, label] of Object.entries(filters)) {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = i18n(label);
        filter.append(option);
    }
    filter.value = 'all';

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
    let filterRequest = 0;
    let isFiltering = false;
    let disposed = false;
    let selecting = false;
    const isMounted = () => !disposed && container.isConnected;
    const isSelectable = (habit: Habit | undefined, date: string): habit is Habit =>
        !!habit?.id && !habit.abandoned && isHabitActiveOnDate(habit, date);
    const labelFor = (habit: Habit) => habit.title || habit.id;

    const renderHabits = () => {
        if (isFiltering) return;
        const terms = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
        const visible = filteredHabits.filter(habit => terms.every(term => labelFor(habit).toLowerCase().includes(term)));
        status.hidden = visible.length > 0;
        const emptyList = filter.value === 'all' && filteredHabits.length === 0;
        status.textContent = i18n(emptyList ? 'noHabits' : 'noMatchResult');
        results.replaceChildren(...visible.map(habit => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'b3-button b3-button--text';
            button.style.cssText = 'display:block;width:100%;text-align:start;white-space:normal;overflow-wrap:anywhere;padding:8px';
            button.textContent = `${habit.icon || '🌱'} ${labelFor(habit)}`;
            button.addEventListener('click', () => { void selectHabit(habit.id, button); });
            return button;
        }));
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
        const statusFilter = filter.value;
        const today = getLogicalDateString();
        const eligible = habits.filter(habit => isSelectable(habit, today));
        isFiltering = false;
        search.disabled = false;

        if (statusFilter === 'all') {
            filteredHabits = eligible;
        } else if (statusFilter === 'noFixedFrequency') {
            filteredHabits = eligible.filter(habit => habit.frequency?.type === 'none');
        } else if (statusFilter === 'tomorrow') {
            const tomorrow = getRelativeDateString(1);
            filteredHabits = eligible.filter(habit => isHabitActiveOnDate(habit, tomorrow) && shouldCheckInOnDate(habit, tomorrow));
        } else {
            const date = statusFilter === 'yesterdayCompleted' ? getRelativeDateString(-1) : today;
            const options: Parameters<typeof getTodayHabitBuckets>[2] = {};
            if (eligible.some(hasHabitPomodoroGoal)) {
                isFiltering = true;
                search.disabled = true;
                status.hidden = false;
                status.textContent = i18n('loading');
                results.replaceChildren();
                try {
                    const manager = PomodoroRecordManager.getInstance(plugin);
                    const [reminders] = await Promise.all([plugin.loadReminderData(), manager.initialize()]);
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
            if (statusFilter === 'yesterdayCompleted') {
                filteredHabits = eligible.filter(habit => isHabitCompletedOnDate(habit, date, options));
            } else {
                const { pendingHabits, completedHabits } = getTodayHabitBuckets(eligible, date, options);
                filteredHabits = (statusFilter === 'today' ? pendingHabits : completedHabits) as Habit[];
            }
        }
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
            if (!isSelectable(current, getLogicalDateString())) {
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
