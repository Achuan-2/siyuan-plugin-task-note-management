import { setTaskMetadataText } from "../render/taskMetadataIcons";
import { Dialog, showMessage, platformUtils, openEmoji } from "siyuan";
import { getBlockByID, getBlockDOM } from "../../api";
import { BlockBindingDialog } from "./BlockBindingDialog";
import type { Habit } from "../../utils/habitUtils";
import { getMonthlyWeekRules, type MonthlyWeekRule } from "../../utils/monthlyRepeat";
import { getLocalDateTimeString, getLogicalDateString } from "../../utils/dateUtils";
import { HabitGroupManager } from "../dataManager/habitGroupManager";
import { i18n } from "../../pluginInstance";
import { HabitCheckInEmojiDialog } from "./HabitCheckInEmojiDialog";
import { PomodoroRecordManager } from "../dataManager/pomodoroRecord";
import { PomodoroSessionsDialog } from "./PomodoroSessionsDialog";
import { generateRandomColor } from "../../utils/uiUtils";
import {
    getHabitGoalType,
    getHabitSkipHolidays,
    getHabitSkipWeekendMode,
    getHabitSkippedDateAction,
    isHabitReminderTimeCrossDay,
    normalizeReminderSkipWeekendMode,
    type HabitMemoSyncMode,
    type HabitSkippedDateAction
} from "../../utils/habitUtils";
import type { ReminderSkipWeekendMode } from "../../utils/reminderSkipDate";

export class HabitEditDialog {
    private dialog: Dialog;
    private habit: Habit | null;
    private onSave: (habit: Habit) => Promise<void>;
    private plugin?: any;
    private pomodoroRecordManager?: PomodoroRecordManager;

    constructor(habit: Habit | null, onSave: (habit: Habit) => Promise<void>, plugin?: any) {
        this.habit = habit;
        this.onSave = onSave;
        this.plugin = plugin;
        if (this.plugin) {
            this.pomodoroRecordManager = PomodoroRecordManager.getInstance(this.plugin);
        }
    }

    async show(onSwitchFocusTarget?: (onSelected: () => void) => Promise<void>) {
        const isNew = !this.habit;
        const title = isNew ? i18n("newHabitTitle") : i18n("editHabitTitle");

        this.dialog = new Dialog({
            title,
            content: '<div id="habitEditContainer"></div>',
            width: "600px",
            height: "700px"
        });

        const container = this.dialog.element.querySelector('#habitEditContainer') as HTMLElement;
        if (!container) return;

        // Ensure the container has two children: content and action areas.
        // contentDiv will hold the scrollable form content, actionDiv will hold the action buttons.
        let contentDiv = container.querySelector('.b3-dialog__content') as HTMLElement;
        let actionDiv = container.querySelector('.b3-dialog__action') as HTMLElement;
        if (!contentDiv) {
            contentDiv = document.createElement('div');
            contentDiv.className = 'b3-dialog__content';
            container.appendChild(contentDiv);
        }
        if (!actionDiv) {
            actionDiv = document.createElement('div');
            actionDiv.className = 'b3-dialog__action';
            container.appendChild(actionDiv);
        }

        // delegate the rendering of the form inside the contentDiv and the action area
        await this.renderForm(contentDiv, isNew, actionDiv, onSwitchFocusTarget);
    }

    private async renderForm(container: HTMLElement, isNew: boolean, actionContainer: HTMLElement,
        onSwitchFocusTarget?: (onSelected: () => void) => Promise<void>) {
        // the container here is the content area
        container.style.cssText = 'padding: 20px; overflow-y: auto; height: calc(100% - 56px);';
        // 设置class
        container.className = 'b3-dialog__content';
        const form = document.createElement('form');
        form.style.cssText = 'display: flex; flex-direction: column; gap: 16px;';
        let draftCheckInEmojis = JSON.parse(JSON.stringify(this.habit?.checkInEmojis || this.getDefaultCheckInEmojis()));
        let draftHideCheckedToday = !!this.habit?.hideCheckedToday;
        const initialHabitMemoSyncMode = this.getInitialHabitMemoSyncMode();
        const initialHabitMemoBlockId = this.getInitialHabitMemoBlockId();

        // 习惯标题 + 图标
        const titleGroup = this.createFormGroup(i18n("habitTitleLabel"), 'text', 'title', this.habit?.title || '');
        const titleInput = titleGroup.querySelector('input[name="title"]') as HTMLInputElement | null;
        if (titleInput) {
            const titleRow = document.createElement('div');
            titleRow.style.cssText = 'display:flex; align-items:center; gap:8px;';

            const iconBtn = document.createElement('button');
            iconBtn.type = 'button';
            iconBtn.className = 'b3-button b3-button--outline';
            iconBtn.style.cssText = `
                width: 40px;
                min-width: 40px;
                height: 40px;
                padding: 0;
                border-radius: 50%;
                font-size: 20px;
                line-height: 1;
                display: flex;
                align-items: center;
                justify-content: center;
                text-align: center;
                overflow: hidden;
            `;
            iconBtn.textContent = this.habit?.icon || '🌱';
            iconBtn.classList.add('ariaLabel'); iconBtn.setAttribute('aria-label', i18n("chooseHabitIcon"));
            iconBtn.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                this.openBuiltInEmojiPicker(iconBtn);
            });

            const iconInput = document.createElement('input');
            iconInput.type = 'hidden';
            iconInput.name = 'icon';
            iconInput.value = iconBtn.textContent || '🌱';

            titleInput.style.flex = '1';
            titleInput.style.minWidth = '0';

            titleRow.appendChild(iconBtn);
            titleRow.appendChild(titleInput);
            titleGroup.appendChild(iconInput);
            titleGroup.appendChild(titleRow);
        }
        form.appendChild(titleGroup);

        // 习惯颜色
        const colorGroup = document.createElement('div');
        colorGroup.style.cssText = 'display:flex; flex-direction:column; gap:6px;';
        const colorLabel = document.createElement('label');
        colorLabel.textContent = i18n("habitColorLabel") || '习惯颜色';
        colorLabel.style.cssText = 'font-weight: bold; font-size: 14px;';
        const colorRow = document.createElement('div');
        colorRow.style.cssText = 'display:flex; align-items:center; gap:8px;';

        const defaultColor = '#69bf77';
        const initialColor = this.habit?.color || defaultColor;
        const colorInput = document.createElement('input');
        colorInput.type = 'color';
        colorInput.name = 'color';
        colorInput.value = initialColor;
        colorInput.className = 'b3-text-field';
        colorInput.style.cssText = 'width: 64px; height: 36px; padding: 2px 4px;';

        const randomColorBtn = document.createElement('button');
        randomColorBtn.type = 'button';
        randomColorBtn.className = 'b3-button b3-button--outline';
        randomColorBtn.textContent = i18n("randomColor") || '随机颜色';
        randomColorBtn.addEventListener('click', () => {
            colorInput.value = generateRandomColor();
        });

        colorRow.appendChild(colorInput);
        colorRow.appendChild(randomColorBtn);
        colorGroup.appendChild(colorLabel);
        colorGroup.appendChild(colorRow);
        form.appendChild(colorGroup);

        // 打卡目标设置（次数、番茄时长或任一达标）
        const goalGroup = document.createElement('div');
        goalGroup.style.cssText = 'display: flex; flex-direction: column; gap: 8px;';

        const goalLabel = document.createElement('label');
        goalLabel.textContent = i18n("habitTargetLabel");
        goalLabel.style.cssText = 'font-weight: bold; font-size: 14px;';
        goalGroup.appendChild(goalLabel);

        const goalTypeSelect = document.createElement('select');
        goalTypeSelect.name = 'goalType';
        goalTypeSelect.className = 'b3-select';
        goalTypeSelect.innerHTML = `
            <option value="count">${i18n("habitGoalCount")}</option>
            <option value="pomodoro">${i18n("habitGoalPomodoro")}</option>
            <option value="either">${i18n("habitGoalEither")}</option>
        `;
        const initialGoalType = getHabitGoalType(this.habit);
        goalTypeSelect.value = initialGoalType;
        goalGroup.appendChild(goalTypeSelect);

        const countTargetWrap = document.createElement('div');
        countTargetWrap.style.cssText = 'display: flex; align-items: center; gap: 8px;';
        const countTargetInput = document.createElement('input');
        countTargetInput.type = 'number';
        countTargetInput.min = '1';
        countTargetInput.name = 'target';
        countTargetInput.className = 'b3-text-field';
        countTargetInput.style.cssText = 'width: 120px;';
        countTargetInput.value = String(initialGoalType === 'pomodoro' ? 1 : Math.max(1, this.habit?.target || 1));
        const countTargetSuffix = document.createElement('span');
        countTargetSuffix.textContent = i18n("times");
        countTargetWrap.appendChild(countTargetInput);
        countTargetWrap.appendChild(countTargetSuffix);
        goalGroup.appendChild(countTargetWrap);

        const pomodoroWrap = document.createElement('div');
        pomodoroWrap.style.cssText = 'display: flex; flex-direction: column; gap: 8px;';

        const pomodoroDurationRow = document.createElement('div');
        pomodoroDurationRow.style.cssText = 'display: flex; align-items: center; gap: 8px; flex-wrap: wrap;';
        
        // 获取默认番茄钟时长：编辑时取原值，新建时取全局设置
        let defaultPomodoroTargetMinutes: number;
        if (this.habit?.goalType === 'pomodoro') {
            defaultPomodoroTargetMinutes = Math.max(1, this.habit?.target || 30);
        } else if (isNew && this.plugin?.getPomodoroSettings) {
            try {
                const pomodoroSettings = await this.plugin.getPomodoroSettings();
                defaultPomodoroTargetMinutes = pomodoroSettings?.workDuration || 30;
            } catch (e) {
                defaultPomodoroTargetMinutes = 30;
            }
        } else {
            defaultPomodoroTargetMinutes = 30;
        }
        const defaultPomodoroHours = Math.floor(defaultPomodoroTargetMinutes / 60);
        const defaultPomodoroMinutes = defaultPomodoroTargetMinutes % 60;

        const pomodoroHoursInput = document.createElement('input');
        pomodoroHoursInput.type = 'number';
        pomodoroHoursInput.min = '0';
        pomodoroHoursInput.name = 'pomodoroTargetHours';
        pomodoroHoursInput.className = 'b3-text-field';
        pomodoroHoursInput.style.cssText = 'width: 96px;';
        pomodoroHoursInput.value = String(Math.max(0, this.habit?.pomodoroTargetHours ?? defaultPomodoroHours));

        const pomodoroHoursLabel = document.createElement('span');
        pomodoroHoursLabel.textContent = 'h';

        const pomodoroMinutesInput = document.createElement('input');
        pomodoroMinutesInput.type = 'number';
        pomodoroMinutesInput.min = '0';
        pomodoroMinutesInput.max = '59';
        pomodoroMinutesInput.name = 'pomodoroTargetMinutes';
        pomodoroMinutesInput.className = 'b3-text-field';
        pomodoroMinutesInput.style.cssText = 'width: 96px;';
        pomodoroMinutesInput.value = String(Math.max(0, this.habit?.pomodoroTargetMinutes ?? defaultPomodoroMinutes));

        const pomodoroMinutesLabel = document.createElement('span');
        pomodoroMinutesLabel.textContent = 'm';

        pomodoroDurationRow.appendChild(pomodoroHoursInput);
        pomodoroDurationRow.appendChild(pomodoroHoursLabel);
        pomodoroDurationRow.appendChild(pomodoroMinutesInput);
        pomodoroDurationRow.appendChild(pomodoroMinutesLabel);
        pomodoroWrap.appendChild(pomodoroDurationRow);

        const autoCheckInRow = document.createElement('div');
        autoCheckInRow.style.cssText = 'display: flex; align-items: center; gap: 8px; flex-wrap: wrap;';

        const autoCheckInLabel = document.createElement('label');
        autoCheckInLabel.style.cssText = 'display:flex; align-items:center; gap:6px; cursor:pointer;';
        const autoCheckInCheckbox = document.createElement('input');
        autoCheckInCheckbox.type = 'checkbox';
        autoCheckInCheckbox.name = 'autoCheckInAfterPomodoro';
        // 新建习惯时，如果目标类型是番茄钟，默认勾选自动打卡
        autoCheckInCheckbox.checked = this.habit ? !!this.habit.autoCheckInAfterPomodoro : initialGoalType === 'pomodoro';
        const autoCheckInText = document.createElement('span');
        autoCheckInText.textContent = i18n("autoCheckInAfterPomodoro");
        autoCheckInLabel.appendChild(autoCheckInCheckbox);
        autoCheckInLabel.appendChild(autoCheckInText);

        const autoCheckInEmojiSelect = document.createElement('select');
        autoCheckInEmojiSelect.name = 'autoCheckInEmoji';
        autoCheckInEmojiSelect.className = 'b3-select';
        autoCheckInEmojiSelect.style.cssText = 'min-width: 180px;';

        const refreshAutoCheckInEmojiOptions = () => {
            const previousValue = autoCheckInEmojiSelect.value || this.habit?.autoCheckInEmoji || '';
            autoCheckInEmojiSelect.innerHTML = '';
            const emojiList = draftCheckInEmojis && draftCheckInEmojis.length > 0
                ? draftCheckInEmojis
                : this.getDefaultCheckInEmojis();

            emojiList.forEach((emojiItem: any, index: number) => {
                const option = document.createElement('option');
                option.value = emojiItem.emoji;
                option.textContent = `${emojiItem.emoji} ${emojiItem.meaning || ''}`.trim();
                if ((previousValue && previousValue === emojiItem.emoji) || (!previousValue && index === 0)) {
                    option.selected = true;
                }
                autoCheckInEmojiSelect.appendChild(option);
            });
        };
        refreshAutoCheckInEmojiOptions();

        autoCheckInRow.appendChild(autoCheckInLabel);
        autoCheckInRow.appendChild(autoCheckInEmojiSelect);
        pomodoroWrap.appendChild(autoCheckInRow);

        // 打卡按钮类型选择（番茄钟/正计时）
        const checkInButtonTypeRow = document.createElement('div');
        checkInButtonTypeRow.style.cssText = 'display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 8px;';

        const checkInButtonTypeLabel = document.createElement('span');
        checkInButtonTypeLabel.textContent = i18n("habitCheckInButtonLabel");

        const checkInButtonTypeSelect = document.createElement('select');
        checkInButtonTypeSelect.name = 'checkInButtonType';
        checkInButtonTypeSelect.className = 'b3-select';
        checkInButtonTypeSelect.style.cssText = 'min-width: 120px;';
        checkInButtonTypeSelect.innerHTML = `
            <option value="pomodoro">${i18n("pomodoroTimerLabel")}</option>
            <option value="countup">${i18n("pomodoroCountUpBadge").replace(/^⏱️?\s*/, '')}</option>
        `;
        const initialButtonType = this.habit?.checkInButtonType || 'pomodoro';
        checkInButtonTypeSelect.value = initialButtonType;

        checkInButtonTypeRow.appendChild(checkInButtonTypeLabel);
        checkInButtonTypeRow.appendChild(checkInButtonTypeSelect);
        pomodoroWrap.appendChild(checkInButtonTypeRow);

        goalGroup.appendChild(pomodoroWrap);
        const eitherGoalHint = document.createElement('div');
        eitherGoalHint.textContent = i18n("habitGoalEitherHint");
        eitherGoalHint.style.cssText = 'font-size:12px; color:var(--b3-theme-on-surface-light);';
        goalGroup.appendChild(eitherGoalHint);
        form.appendChild(goalGroup);

        const updateGoalTypeUI = () => {
            countTargetWrap.style.display = goalTypeSelect.value === 'pomodoro' ? 'none' : 'flex';
            pomodoroWrap.style.display = goalTypeSelect.value !== 'count' ? 'flex' : 'none';
            eitherGoalHint.style.display = goalTypeSelect.value === 'either' ? 'block' : 'none';
        };
        updateGoalTypeUI();
        goalTypeSelect.addEventListener('change', updateGoalTypeUI);

        // 频率选择
        const frequencyGroup = this.createFrequencyGroup();
        form.appendChild(frequencyGroup);

        // 跳过周末/节假日及顺延规则
        const skipOptionsGroup = this.createSkipOptionsGroup();
        form.appendChild(skipOptionsGroup);

        // 开始日期
        const today = new Date().toISOString().split('T')[0]; // YYYY-MM-DD format
        const startDateGroup = this.createFormGroup(i18n("habitStartDateLabel"), 'date', 'startDate', this.habit?.startDate || today);
        form.appendChild(startDateGroup);

        // 结束日期
        const endDateGroup = this.createFormGroup(i18n("habitEndDateLabel"), 'date', 'endDate', this.habit?.endDate || '');
        form.appendChild(endDateGroup);

        // 放弃习惯 checkbox
        const abandonedGroup = document.createElement('div');
        abandonedGroup.style.cssText = 'display: flex; align-items: center; gap: 8px; padding: 8px 0;';
        const abandonedLabel = document.createElement('label');
        abandonedLabel.style.cssText = 'display: flex; align-items: center; gap: 6px; cursor: pointer;';
        const abandonedCheckbox = document.createElement('input');
        abandonedCheckbox.type = 'checkbox';
        abandonedCheckbox.name = 'abandoned';
        abandonedCheckbox.checked = !!this.habit?.abandoned;
        const abandonedText = document.createElement('span');
        abandonedText.textContent = i18n("habitAbandoned") || '已放弃习惯（放弃后不在侧栏和统计视图中显示）';
        abandonedText.style.cssText = 'font-size: 14px; color: var(--b3-theme-on-surface-light);';
        abandonedLabel.appendChild(abandonedCheckbox);
        abandonedLabel.appendChild(abandonedText);
        abandonedGroup.appendChild(abandonedLabel);
        form.appendChild(abandonedGroup);

        // 提醒时间（支持多个）
        const reminderGroup = document.createElement('div');
        reminderGroup.style.cssText = 'display:flex; flex-direction: column; gap:4px;';
        const reminderLabel = document.createElement('label');
        reminderLabel.textContent = i18n("habitReminderLabel");
        reminderLabel.style.cssText = 'font-weight: bold; font-size: 14px;';
        reminderGroup.appendChild(reminderLabel);

        // container for dynamic time inputs
        const reminderTimesContainer = document.createElement('div');
        reminderTimesContainer.id = 'habitReminderTimesContainer';
        reminderTimesContainer.style.cssText = 'display:flex; flex-direction: column; gap:8px;';

        const addTimeBtn = document.createElement('button');
        addTimeBtn.type = 'button';
        addTimeBtn.className = 'b3-button b3-button--outline';
        addTimeBtn.textContent = i18n("habitAddReminderTime");
        addTimeBtn.style.cssText = 'align-self:flex-start;';

        const addTimeInput = (timeVal: string | { time: string; endTime?: string; note?: string } = '') => {
            const row = document.createElement('div');
            row.style.cssText = 'display:flex; gap:8px; align-items:center; flex-wrap:wrap;';

            const timeStr = typeof timeVal === 'string' ? timeVal : timeVal.time;
            const endTimeStr = typeof timeVal === 'object' ? timeVal.endTime || '' : '';
            const noteStr = typeof timeVal === 'object' ? timeVal.note || '' : '';

            const timeRangeWrap = document.createElement('div');
            timeRangeWrap.style.cssText = 'display:flex; gap:6px; align-items:center; flex-wrap:nowrap;';

            const input = document.createElement('input');
            input.type = 'time';
            input.name = 'reminderTimeValue';
            input.className = 'b3-text-field';
            input.value = timeStr;
            input.style.cssText = 'width: 120px;';

            const rangeSeparator = document.createElement('span');
            rangeSeparator.textContent = '-';
            rangeSeparator.style.cssText = 'color: var(--b3-theme-on-surface-light);';

            const endInput = document.createElement('input');
            endInput.type = 'time';
            endInput.name = 'reminderEndTimeValue';
            endInput.className = 'b3-text-field';
            endInput.value = endTimeStr;
            endInput.style.cssText = 'width: 120px;';

            const crossDayBadge = document.createElement('span');
            crossDayBadge.className = 'habit-reminder-cross-day-badge';
            crossDayBadge.textContent = i18n("habitReminderNextDayPrefix") || '次日';
            crossDayBadge.style.cssText = 'font-size: 11px; padding: 1px 6px; border-radius: 4px; background: var(--b3-theme-primary-lightest); color: var(--b3-theme-primary); white-space: nowrap; display: none;';

            const updateCrossDayBadge = () => {
                const isCrossDay = isHabitReminderTimeCrossDay({
                    time: input.value?.trim() || '',
                    endTime: endInput.value?.trim() || ''
                });
                crossDayBadge.style.display = isCrossDay ? 'inline-flex' : 'none';
            };
            input.addEventListener('input', updateCrossDayBadge);
            input.addEventListener('change', updateCrossDayBadge);
            endInput.addEventListener('input', updateCrossDayBadge);
            endInput.addEventListener('change', updateCrossDayBadge);
            updateCrossDayBadge();

            timeRangeWrap.appendChild(input);
            timeRangeWrap.appendChild(rangeSeparator);
            timeRangeWrap.appendChild(endInput);
            timeRangeWrap.appendChild(crossDayBadge);

            const noteInput = document.createElement('input');
            noteInput.type = 'text';
            noteInput.name = 'reminderTimeNote';
            noteInput.className = 'b3-text-field';
            noteInput.placeholder = i18n("reminderNoteHint");
            noteInput.value = noteStr;
            noteInput.style.cssText = 'flex: 1; min-width: 180px;';
            noteInput.spellcheck = false;

            const removeBtn = document.createElement('button');
            removeBtn.type = 'button';
            removeBtn.className = 'b3-button b3-button--outline';
            removeBtn.textContent = i18n("removeReminderTime");
            removeBtn.addEventListener('click', () => {
                row.remove();
            });

            row.appendChild(timeRangeWrap);
            row.appendChild(noteInput);
            row.appendChild(removeBtn);
            reminderTimesContainer.appendChild(row);
        };

        // initialize existing times
        if (this.habit?.reminderTimes && Array.isArray(this.habit.reminderTimes) && this.habit.reminderTimes.length > 0) {
            this.habit.reminderTimes.forEach((t) => addTimeInput(t));
        } else if (this.habit?.reminderTime) {
            addTimeInput(this.habit.reminderTime);
        }

        addTimeBtn.addEventListener('click', (e) => {
            e.preventDefault();
            addTimeInput('');
        });

        reminderGroup.appendChild(reminderTimesContainer);
        reminderGroup.appendChild(addTimeBtn);
        form.appendChild(reminderGroup);
        const frequencySelect = frequencyGroup.querySelector('select') as HTMLSelectElement;
        const updateReminderVisibility = () => {
            const isNone = frequencySelect.value === 'none';
            reminderGroup.style.display = isNone ? 'none' : 'flex';
            skipOptionsGroup.style.display = isNone ? 'none' : 'flex';
        };
        frequencySelect.addEventListener('change', updateReminderVisibility);
        updateReminderVisibility();

        // 分组选择
        const groupSelect = this.createGroupSelect();
        form.appendChild(groupSelect);

        // 绑定块输入（可选）
        const blockGroup = document.createElement('div');
        blockGroup.style.cssText = 'display:flex; flex-direction: column; gap:4px;';

        const blockLabel = document.createElement('label');
        blockLabel.textContent = i18n("habitBlockLabel");
        blockLabel.style.cssText = 'font-weight: bold; font-size: 14px;';

        const blockInputRow = document.createElement('div');
        blockInputRow.style.cssText = 'display:flex; gap:8px; align-items:center;';

        const blockInput = document.createElement('input');
        blockInput.type = 'text';
        blockInput.name = 'blockId';
        blockInput.id = 'habitBlockInput';
        blockInput.className = 'b3-text-field';
        blockInput.placeholder = i18n("habitBoundBlockPlaceholder");
        blockInput.value = this.habit?.blockId || '';
        blockInput.style.cssText = 'flex: 1; min-width: 0;';
        blockInput.spellcheck = false;

        const bindBlockBtn = document.createElement('button');
        bindBlockBtn.type = 'button';
        bindBlockBtn.className = 'b3-button b3-button--outline ariaLabel';
        bindBlockBtn.setAttribute('aria-label', [i18n("newDocument"), i18n("newHeading"), i18n("bindBlock")].join(' / '));
        bindBlockBtn.innerHTML = '<svg class="b3-button__icon"><use xlink:href="#iconAdd"></use></svg>';

        const copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className = 'b3-button b3-button--outline';
        copyBtn.classList.add('ariaLabel'); copyBtn.setAttribute('aria-label', i18n("copyBlockRef"));
        copyBtn.innerHTML = '<svg class="b3-button__icon"><use xlink:href="#iconCopy"></use></svg>';

        const clearBtn = document.createElement('button');
        clearBtn.type = 'button';
        clearBtn.className = 'b3-button b3-button--outline';
        clearBtn.classList.add('ariaLabel'); clearBtn.setAttribute('aria-label', i18n("clearBlock"));
        clearBtn.textContent = i18n("clearBlock");

        blockInputRow.appendChild(blockInput);
        blockInputRow.appendChild(bindBlockBtn);
        blockInputRow.appendChild(copyBtn);
        blockInputRow.appendChild(clearBtn);

        const blockPreview = document.createElement('div');
        blockPreview.id = 'habitBlockPreview';
        blockPreview.style.cssText = 'font-size:12px; color:var(--b3-theme-on-surface-light); padding-top:6px;';

        blockGroup.appendChild(blockLabel);
        blockGroup.appendChild(blockInputRow);
        blockGroup.appendChild(blockPreview);
        form.appendChild(blockGroup);

        // 习惯打卡记录同步到块
        const habitMemoSyncGroup = document.createElement('div');
        habitMemoSyncGroup.style.cssText = 'display:flex; flex-direction:column; gap:8px;';

        const habitMemoSyncLabel = document.createElement('label');
        habitMemoSyncLabel.textContent = i18n("habitMemoSyncModeLabel") || "打卡记录同步到块";
        habitMemoSyncLabel.style.cssText = 'font-weight: bold; font-size: 14px;';

        const habitMemoSyncModeSelect = document.createElement('select');
        habitMemoSyncModeSelect.name = 'habitMemoSyncMode';
        habitMemoSyncModeSelect.className = 'b3-select';
        const addHabitMemoSyncModeOption = (value: HabitMemoSyncMode, text: string) => {
            const option = document.createElement('option');
            option.value = value;
            option.textContent = text;
            habitMemoSyncModeSelect.appendChild(option);
        };
        addHabitMemoSyncModeOption('none', i18n("habitMemoSyncModeNone") || "不启用");
        addHabitMemoSyncModeOption('checkin', i18n("habitMemoSyncModeCheckIn") || "添加打卡和备注时同步");
        addHabitMemoSyncModeOption('note', i18n("habitMemoSyncModeNote") || "仅添加备注时才同步");
        habitMemoSyncModeSelect.value = initialHabitMemoSyncMode;

        const habitMemoBlockWrap = document.createElement('div');
        habitMemoBlockWrap.style.cssText = 'display:flex; flex-direction:column; gap:6px;';

        const habitMemoBlockLabel = document.createElement('div');
        habitMemoBlockLabel.textContent = i18n("habitMemoUnifiedBlockLabel") || "同步目标块";
        habitMemoBlockLabel.style.cssText = 'font-size:12px; color:var(--b3-theme-on-surface-light);';

        const habitMemoBlockInputRow = document.createElement('div');
        habitMemoBlockInputRow.style.cssText = 'display:flex; gap:8px; align-items:center;';

        const habitMemoBlockInput = document.createElement('input');
        habitMemoBlockInput.type = 'text';
        habitMemoBlockInput.name = 'habitMemoBlockId';
        habitMemoBlockInput.className = 'b3-text-field';
        habitMemoBlockInput.placeholder = i18n("habitMemoUnifiedBlockPlaceholder") || "输入默认同步块 ID，或粘贴块引用";
        habitMemoBlockInput.value = initialHabitMemoBlockId;
        habitMemoBlockInput.style.cssText = 'flex:1;';
        habitMemoBlockInput.spellcheck = false;

        const habitMemoClearBtn = document.createElement('button');
        habitMemoClearBtn.type = 'button';
        habitMemoClearBtn.className = 'b3-button b3-button--outline';
        habitMemoClearBtn.classList.add('ariaLabel');
        habitMemoClearBtn.setAttribute('aria-label', i18n("clearBlock") || "清空块");
        habitMemoClearBtn.textContent = i18n("clearBlock") || "清空";

        const habitMemoBlockPreview = document.createElement('div');
        habitMemoBlockPreview.style.cssText = 'font-size:12px; color:var(--b3-theme-on-surface-light); padding-top:4px;';

        habitMemoBlockInputRow.appendChild(habitMemoBlockInput);
        habitMemoBlockInputRow.appendChild(habitMemoClearBtn);
        habitMemoBlockWrap.appendChild(habitMemoBlockLabel);
        habitMemoBlockWrap.appendChild(habitMemoBlockInputRow);
        habitMemoBlockWrap.appendChild(habitMemoBlockPreview);

        habitMemoSyncGroup.appendChild(habitMemoSyncLabel);
        habitMemoSyncGroup.appendChild(habitMemoSyncModeSelect);
        habitMemoSyncGroup.appendChild(habitMemoBlockWrap);

        // 网页链接（可选）
        const urlGroup = document.createElement('div');
        urlGroup.style.cssText = 'display:flex; flex-direction: column; gap:4px;';

        const urlLabel = document.createElement('label');
        urlLabel.textContent = i18n("bindUrl") || '绑定网页链接';
        urlLabel.style.cssText = 'font-weight: bold; font-size: 14px;';

        const urlRow = document.createElement('div');
        urlRow.style.cssText = 'display:flex; gap:8px; align-items:center;';

        const urlInput = document.createElement('input');
        urlInput.type = 'url';
        urlInput.name = 'url';
        urlInput.id = 'habitUrlInput';
        urlInput.className = 'b3-text-field';
        urlInput.placeholder = i18n("enterUrl") || '请输入网页链接 (http:// 或 https://)';
        urlInput.value = this.habit?.url || '';
        urlInput.style.cssText = 'flex: 1;';
        urlInput.spellcheck = false;

        const openUrlBtn = document.createElement('button');
        openUrlBtn.type = 'button';
        openUrlBtn.className = 'b3-button b3-button--outline';
        openUrlBtn.classList.add('ariaLabel'); openUrlBtn.setAttribute('aria-label', i18n("openUrl") || '打开链接');
        openUrlBtn.innerHTML = '<svg class="b3-button__icon"><use xlink:href="#iconOpenWindow"></use></svg>';

        urlRow.appendChild(urlInput);
        urlRow.appendChild(openUrlBtn);
        urlGroup.appendChild(urlLabel);
        urlGroup.appendChild(urlRow);
        form.appendChild(urlGroup);
        form.appendChild(habitMemoSyncGroup);

        // initial preview if editing and block exists
        if (blockInput.value) {
            this.updatePreviewForBlock(blockInput.value, blockPreview).catch(err => console.warn("Failed to initialize block preview", err));
        }
        if (habitMemoBlockInput.value) {
            this.updatePreviewForBlock(habitMemoBlockInput.value, habitMemoBlockPreview).catch(err => console.warn("Failed to initialize habit note sync block preview", err));
        }

        // 按钮
        // 创建按钮组，不再作为表单内部直接的子元素；它将被放在 actionContainer（dialog action）中
        const buttonGroup = document.createElement('div');
        buttonGroup.style.cssText = 'display: flex; gap: 8px; row-gap: 8px; align-items: center; justify-content: space-between; width: 100%; margin-top: 16px; flex-wrap: wrap;';

        const editCheckInBtn = document.createElement('button');
        editCheckInBtn.type = 'button';
        editCheckInBtn.className = 'b3-button b3-button--outline';
        editCheckInBtn.innerHTML = `<svg class="b3-button__icon"><use xlink:href="#iconSettings"></use></svg>${i18n("editCheckInOptions")}`;
        editCheckInBtn.addEventListener('click', () => {
            const titleInput = form.querySelector('input[name="title"]') as HTMLInputElement | null;
            const goalType = getHabitGoalType({ goalType: (form.querySelector('select[name="goalType"]') as HTMLSelectElement | null)?.value as Habit['goalType'] });
            const targetValue = parseInt((form.querySelector('input[name="target"]') as HTMLInputElement | null)?.value || '1') || 1;
            const pomodoroHours = Math.max(0, parseInt((form.querySelector('input[name="pomodoroTargetHours"]') as HTMLInputElement | null)?.value || '0') || 0);
            const pomodoroMinutes = Math.max(0, parseInt((form.querySelector('input[name="pomodoroTargetMinutes"]') as HTMLInputElement | null)?.value || '0') || 0);
            const pomodoroTargetTotal = Math.max(1, pomodoroHours * 60 + pomodoroMinutes);
            const memoSyncMode = this.normalizeHabitMemoSyncMode((form.querySelector('select[name="habitMemoSyncMode"]') as HTMLSelectElement | null)?.value);
            const rawMemoBlockValue = (form.querySelector('input[name="habitMemoBlockId"]') as HTMLInputElement | null)?.value?.trim() || '';
            const memoBlockId = rawMemoBlockValue ? (this.extractBlockId(rawMemoBlockValue) || rawMemoBlockValue) : undefined;
            const tempHabit: Habit = {
                id: this.habit?.id || `habit-temp-${Date.now()}`,
                icon: (form.querySelector('input[name="icon"]') as HTMLInputElement | null)?.value || this.habit?.icon || '🌱',
                color: (form.querySelector('input[name="color"]') as HTMLInputElement | null)?.value || this.habit?.color || generateRandomColor(),
                title: titleInput?.value?.trim() || this.habit?.title || i18n("newHabitTitle"),
                target: goalType === 'pomodoro' ? pomodoroTargetTotal : targetValue,
                goalType,
                pomodoroTargetHours: pomodoroHours,
                pomodoroTargetMinutes: pomodoroMinutes,
                autoCheckInAfterPomodoro: !!(form.querySelector('input[name="autoCheckInAfterPomodoro"]') as HTMLInputElement | null)?.checked,
                autoCheckInEmoji: (form.querySelector('select[name="autoCheckInEmoji"]') as HTMLSelectElement | null)?.value || undefined,
                checkInButtonType: (form.querySelector('select[name="checkInButtonType"]') as HTMLSelectElement | null)?.value as 'pomodoro' | 'countup' || 'pomodoro',
                frequency: this.habit?.frequency || { type: 'daily', interval: 1 },
                startDate: (form.querySelector('input[name="startDate"]') as HTMLInputElement | null)?.value || getLogicalDateString(),
                endDate: (form.querySelector('input[name="endDate"]') as HTMLInputElement | null)?.value || undefined,
                reminderTime: this.habit?.reminderTime,
                reminderTimes: this.habit?.reminderTimes || [],
                reminderSkipWeekendMode: normalizeReminderSkipWeekendMode(
                    (form.querySelector('select[name="reminderSkipWeekendMode"]') as HTMLSelectElement | null)?.value
                ) || this.habit?.reminderSkipWeekendMode,
                reminderSkipHolidays: (form.querySelector('select[name="reminderSkipHolidays"]') as HTMLSelectElement | null)
                    ? (form.querySelector('select[name="reminderSkipHolidays"]') as HTMLSelectElement).value === 'true'
                    : this.habit?.reminderSkipHolidays,
                skippedDateAction: ((form.querySelector('select[name="skippedDateAction"]') as HTMLSelectElement | null)?.value as HabitSkippedDateAction)
                    || this.habit?.skippedDateAction,
                groupId: this.habit?.groupId,
                sort: this.habit?.sort,
                priority: this.habit?.priority || 'none',
                checkInEmojis: JSON.parse(JSON.stringify(draftCheckInEmojis)),
                checkIns: this.habit?.checkIns || {},
                totalCheckIns: this.habit?.totalCheckIns || 0,
                createdAt: this.habit?.createdAt || getLocalDateTimeString(new Date()),
                updatedAt: getLocalDateTimeString(new Date()),
                blockId: this.habit?.blockId,
                url: (form.querySelector('input[name="url"]') as HTMLInputElement | null)?.value?.trim() || this.habit?.url,
                habitMemoSyncMode: memoSyncMode,
                habitMemoBlockId: memoSyncMode !== 'none' ? memoBlockId : undefined,
                hideCheckedToday: draftHideCheckedToday
            };
            const dialog = new HabitCheckInEmojiDialog(tempHabit, async (emojis) => {
                draftCheckInEmojis = JSON.parse(JSON.stringify(emojis));
                draftHideCheckedToday = !!tempHabit.hideCheckedToday;
                refreshAutoCheckInEmojiOptions();
            });
            dialog.show();
        });

        const viewPomodorosBtn = document.createElement('button');
        viewPomodorosBtn.type = 'button';
        viewPomodorosBtn.className = 'b3-button b3-button--outline';
        viewPomodorosBtn.style.cssText = 'min-width: 0; max-width: 100%;';
        viewPomodorosBtn.innerHTML = `<span id="habitPomodorosCountText" style="display:inline-block; min-width:0; max-width:100%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${i18n("viewPomodoros")}</span>`;
        viewPomodorosBtn.addEventListener('click', async () => {
            if (!this.habit?.id || !this.plugin) {
                showMessage(i18n("saveBeforeViewPomodoros") || "请先保存习惯后再查看番茄钟", 3000, 'error');
                return;
            }

            const pomodorosDialog = new PomodoroSessionsDialog(this.habit.id, this.plugin, async () => {
                await this.updateHabitPomodorosDisplay();
            });
            await pomodorosDialog.show();
        });

        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'b3-button';
        cancelBtn.textContent = i18n("cancel");
        cancelBtn.addEventListener('click', () => this.dialog.destroy());

        const saveBtn = document.createElement('button');
        saveBtn.type = 'submit';
        saveBtn.className = 'b3-button b3-button--primary';
        saveBtn.textContent = i18n("save");

        const rightButtons = document.createElement('div');
        rightButtons.style.cssText = 'display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-left: auto;';
        rightButtons.appendChild(cancelBtn);
        rightButtons.appendChild(saveBtn);

        const leftButtons = document.createElement('div');
        leftButtons.style.cssText = 'display: flex; gap: 8px; align-items: center; flex-wrap: wrap; min-width: 0; flex: 1 1 260px;';
        leftButtons.appendChild(editCheckInBtn);
        leftButtons.appendChild(viewPomodorosBtn);
        if (onSwitchFocusTarget) {
            const switchTargetBtn = document.createElement('button');
            switchTargetBtn.type = 'button';
            switchTargetBtn.className = 'b3-button b3-button--outline';
            switchTargetBtn.textContent = i18n('pomodoroSwitchFocusTarget');
            switchTargetBtn.addEventListener('click', () => {
                void onSwitchFocusTarget(() => this.dialog.destroy());
            });
            leftButtons.appendChild(switchTargetBtn);
        }

        buttonGroup.appendChild(leftButtons);
        buttonGroup.appendChild(rightButtons);

        // Don't append buttonGroup to the form. It'll be appended to the actionContainer (sibling)

        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            await this.handleSubmit(form, isNew, draftCheckInEmojis, draftHideCheckedToday);
        });

        // 绑定块按钮事件
        bindBlockBtn.addEventListener('click', () => {
            const dialog = new BlockBindingDialog(this.plugin, (blockId) => {
                blockInput.value = blockId;
                blockInput.dispatchEvent(new Event('input'));
            }, {
                defaultTab: 'document',
                defaultTitle: titleInput?.value.trim() || ''
            });
            dialog.show();
        });

        copyBtn.addEventListener('click', async () => {
            try {
                const raw = blockInput.value?.trim();
                const blockId = raw ? (this.extractBlockId(raw) || raw) : '';
                if (!blockId) {
                    showMessage(i18n("noBlockToCopy"), 3000, 'error');
                    return;
                }
                let copiedText = `((${blockId}))`;
                try {
                    const block = await getBlockByID(blockId);
                    const blockTitle = ((block?.content || block?.fcontent || '') as string).replace(/\s+/g, ' ').trim();
                    if (blockTitle) {
                        copiedText = `((${blockId} '${blockTitle.replace(/'/g, "\\'")}'))`;
                    }
                } catch (innerError) {
                    console.warn("Failed to build block reference text; using plain block reference format", innerError);
                }
                await platformUtils.writeText(copiedText);
                showMessage(i18n("copiedBlockRef") || i18n("copySuccess"));
            } catch (error) {
                console.error("Failed to copy block reference:", error);
                showMessage(i18n("copyFailed"), 3000, 'error');
            }
        });


        // 清除绑定
        clearBtn.addEventListener('click', () => {
            blockInput.value = '';
            blockPreview.textContent = '';
        });

        const updateHabitMemoBlockVisibility = () => {
            const enabled = this.normalizeHabitMemoSyncMode(habitMemoSyncModeSelect.value) !== 'none';
            habitMemoBlockWrap.style.display = enabled ? 'flex' : 'none';
            if (!enabled) {
                habitMemoBlockPreview.textContent = '';
            } else if (habitMemoBlockInput.value.trim()) {
                const id = this.extractBlockId(habitMemoBlockInput.value.trim()) || habitMemoBlockInput.value.trim();
                this.updatePreviewForBlock(id, habitMemoBlockPreview).catch(err => console.warn("Failed to update habit note sync block preview", err));
            }
        };

        let isAutoSettingHabitMemoInput = false;
        habitMemoSyncModeSelect.addEventListener('change', updateHabitMemoBlockVisibility);
        habitMemoClearBtn.addEventListener('click', () => {
            habitMemoBlockInput.value = '';
            habitMemoBlockPreview.textContent = '';
        });
        habitMemoBlockInput.addEventListener('input', async () => {
            const raw = habitMemoBlockInput.value?.trim();
            if (!raw) {
                habitMemoBlockPreview.textContent = '';
                return;
            }
            const id = this.extractBlockId(raw);
            if (!id) {
                habitMemoBlockPreview.textContent = '';
                return;
            }
            if (!isAutoSettingHabitMemoInput && raw !== id && (raw.includes("((") || raw.includes('siyuan://blocks/') || raw.includes(']('))) {
                try {
                    isAutoSettingHabitMemoInput = true;
                    habitMemoBlockInput.value = id;
                } finally {
                    setTimeout(() => { isAutoSettingHabitMemoInput = false; }, 0);
                }
            }
            await this.updatePreviewForBlock(id, habitMemoBlockPreview);
        });
        updateHabitMemoBlockVisibility();

        openUrlBtn.addEventListener('click', () => {
            const rawUrl = urlInput.value?.trim();
            if (!rawUrl) {
                showMessage(i18n("pleaseEnterUrl") || i18n("enterUrl"));
                return;
            }
            const normalizedUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : `http://${rawUrl}`;
            window.open(normalizedUrl, '_blank');
        });

        // 输入更改时更新预览（简单实现）并尝试自动将引用格式规范化为纯 id
        let isAutoSettingInput = false;
        blockInput.addEventListener('input', async () => {
            const raw = blockInput.value?.trim();
            if (!raw) {
                blockPreview.textContent = '';
                return;
            }
            const id = this.extractBlockId(raw);
            if (!id) {
                blockPreview.textContent = '';
                return;
            }
            // 如果文本是引用或链接格式，则规范化为纯 id，以便保存时不会保存冗余内容
            if (!isAutoSettingInput && raw !== id && (raw.includes("((") || raw.includes('siyuan://blocks/') || raw.includes(']('))) {
                try {
                    isAutoSettingInput = true;
                    blockInput.value = id;
                } finally {
                    // 使用 setTimeout 以避免阻塞和循环触发
                    setTimeout(() => { isAutoSettingInput = false; }, 0);
                }
            }
            await this.updatePreviewForBlock(id, blockPreview);
        });

        container.appendChild(form);

        // insert the action container area and fill with buttons
        if (actionContainer) {
            // ensure actionContainer has proper padding/separation
            actionContainer.style.cssText = 'display:flex; justify-content: flex-end; align-items: center; flex-wrap: wrap; padding: 12px 20px; border-top: 1px solid rgba(0,0,0,0.04);';
            // append buttons to actionContainer and keep buttonGroup as wrapper
            actionContainer.appendChild(buttonGroup);
        }

        // If save is outside the form, trigger submit programmatically
        saveBtn.addEventListener('click', () => {
            // prefer modern API requestSubmit
            if ((form as any).requestSubmit) {
                (form as any).requestSubmit();
            } else {
                // fallback
                form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
            }
        });

        this.updateHabitPomodorosDisplay();

        // 自动聚焦到标题输入框
        setTimeout(() => {
            const titleInput = container.querySelector('input[name="title"]') as HTMLInputElement | null;
            if (titleInput) {
                titleInput.focus();
            }
        }, 0);
    }

    private normalizeHabitMemoSyncMode(value?: string | null): HabitMemoSyncMode {
        return value === 'checkin' || value === 'note' ? value : 'none';
    }

    private getInitialHabitMemoSyncMode(): HabitMemoSyncMode {
        const savedMode = this.normalizeHabitMemoSyncMode(this.habit?.habitMemoSyncMode);
        if (savedMode !== 'none') return savedMode;
        const hasLegacySync = (this.habit?.checkInEmojis || []).some((emoji: any) => emoji?.syncMemoToBlock === true);
        return hasLegacySync ? 'note' : 'none';
    }

    private getInitialHabitMemoBlockId(): string {
        const savedBlockId = (this.habit?.habitMemoBlockId || '').trim();
        if (savedBlockId) return savedBlockId;
        const legacyEmoji = (this.habit?.checkInEmojis || []).find((emoji: any) => emoji?.syncMemoToBlock && typeof emoji?.memoBlockId === 'string' && emoji.memoBlockId.trim());
        return legacyEmoji?.memoBlockId?.trim() || '';
    }

    private async updateHabitPomodorosDisplay() {
        const textEl = this.dialog?.element?.querySelector('#habitPomodorosCountText') as HTMLElement | null;
        if (!textEl) return;

        if (!this.habit?.id || !this.plugin || !this.pomodoroRecordManager) {
            textEl.textContent = i18n("viewPomodoros");
            return;
        }

        try {
            await this.pomodoroRecordManager.initialize();

            const count = this.pomodoroRecordManager.getEventTotalPomodoroCount(this.habit.id) || 0;
            const totalMinutes = this.pomodoroRecordManager.getEventTotalFocusTime(this.habit.id) || 0;
            const timeStr = totalMinutes > 0 ? ` (${Math.floor(totalMinutes / 60)}h${totalMinutes % 60}m)` : '';

            if (count > 0 || totalMinutes > 0) {
                setTaskMetadataText(textEl, `${i18n("viewPomodoros")} ${count}🍅${timeStr}`);
            } else {
                textEl.textContent = i18n("viewPomodoros");
            }
        } catch (error) {
            console.warn("Failed to update habit pomodoro statistics:", error);
            textEl.textContent = i18n("viewPomodoros");
        }
    }

    private createFormGroup(label: string, type: string, name: string, value: string): HTMLElement {
        const group = document.createElement('div');
        group.style.cssText = 'display: flex; flex-direction: column; gap: 4px;';

        const labelEl = document.createElement('label');
        labelEl.textContent = label;
        labelEl.style.cssText = 'font-weight: bold; font-size: 14px;';

        const input = document.createElement('input');
        input.type = type;
        input.name = name;
        input.value = value;
        input.className = 'b3-text-field';
        if (type === 'text') {
            input.spellcheck = false;
        }
        if (type === 'number') {
            input.min = '1';
        }

        group.appendChild(labelEl);
        group.appendChild(input);

        return group;
    }

    private createFrequencyGroup(): HTMLElement {
        const group = document.createElement('div');
        group.style.cssText = 'display: flex; flex-direction: column; gap: 8px;';

        const label = document.createElement('label');
        label.textContent = i18n("frequencyTypeLabel");
        label.style.cssText = 'font-weight: bold; font-size: 14px;';

        const select = document.createElement('select');
        select.name = 'frequencyType';
        select.className = 'b3-select';
        select.innerHTML = `
            <option value="daily">${i18n("freqDaily")}</option>
            <option value="weekly">${i18n("freqWeekly")}</option>
            <option value="monthly">${i18n("freqMonthly")}</option>
            <option value="yearly">${i18n("freqYearly")}</option>
            <option value="ebbinghaus">${i18n("ebbinghaus")}</option>
            <option value="none">${i18n("freqNone")}</option>
        `;

        if (this.habit?.frequency) {
            select.value = this.habit.frequency.type;
        }

        // 辅助容器：显示间隔输入、周/日选择
        const helperContainer = document.createElement('div');
        helperContainer.style.cssText = 'display:flex; flex-direction: column; gap: 8px;';

        // 间隔输入（例如每x天、每x周、每x月）
        const intervalContainer = document.createElement('div');
        intervalContainer.style.cssText = 'display:flex; align-items:center; gap:8px;';

        const intervalLabel = document.createElement('label');
        intervalLabel.textContent = i18n("intervalLabel");
        intervalLabel.style.cssText = 'min-width: 48px;';

        const intervalInput = document.createElement('input');
        intervalInput.type = 'number';
        intervalInput.min = '1';
        intervalInput.name = 'interval';
        intervalInput.value = this.habit?.frequency?.interval ? String(this.habit.frequency.interval) : '1';
        intervalInput.className = 'b3-text-field';
        intervalInput.style.cssText = 'width: 80px;';

        const intervalSuffix = document.createElement('span');
        intervalSuffix.textContent = i18n("intervalSuffixDay");

        intervalContainer.appendChild(intervalLabel);
        intervalContainer.appendChild(intervalInput);
        intervalContainer.appendChild(intervalSuffix);

        // 星期选择器（周一到周六在前，周日排在周六后；value 保持 Date.getDay() 语义：0=周日, 1=周一...6=周六）
        const weekdaysContainer = document.createElement('div');
        weekdaysContainer.style.cssText = 'display:flex; gap:8px; flex-wrap:wrap;';
        weekdaysContainer.style.display = 'none';
        const weekdayNamesArr = i18n("weekdayNames").split(',');
        const weekdayOrder = [1, 2, 3, 4, 5, 6, 0];
        for (const day of weekdayOrder) {
            const cbLabel = document.createElement('label');
            cbLabel.style.cssText = 'display:flex; align-items:center; gap:4px;';
            const cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.name = 'weekday';
            cb.value = String(day);
            cb.checked = this.habit?.frequency?.weekdays ? this.habit.frequency.weekdays.includes(day) : false;
            cbLabel.appendChild(cb);
            const span = document.createElement('span');
            span.textContent = `${i18n("week")}${weekdayNamesArr[day]}`;
            cbLabel.appendChild(span);
            weekdaysContainer.appendChild(cbLabel);
        }

        // 月日期选择器 1..31
        const monthDaysContainer = document.createElement('div');
        monthDaysContainer.style.cssText = 'display:flex; gap:6px; flex-wrap:wrap;';
        monthDaysContainer.style.display = 'none';
        for (let d = 1; d <= 31; d++) {
            const cbLabel = document.createElement('label');
            cbLabel.style.cssText = 'display:flex; align-items:center; gap:4px;';
            const cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.name = 'monthDay';
            cb.value = String(d);
            cb.checked = this.habit?.frequency?.monthDays ? this.habit.frequency.monthDays.includes(d) : false;
            cbLabel.appendChild(cb);
            const span = document.createElement('span');
            span.textContent = `${d}${i18n("habitDays")}`;
            cbLabel.appendChild(span);
            monthDaysContainer.appendChild(cbLabel);
        }

        // 每月可按日期或按第几个星期几重复，切换时保留未保存的选项。
        const monthlyModeSelect = document.createElement('select');
        monthlyModeSelect.name = 'monthlyRepeatMode';
        monthlyModeSelect.className = 'b3-select';
        monthlyModeSelect.setAttribute('aria-label', i18n('frequencyTypeLabel'));
        monthlyModeSelect.innerHTML = `
            <option value="date">${i18n('repeatMonthlyModeDate')}</option>
            <option value="weekday">${i18n('repeatMonthlyModeWeekday')}</option>
        `;
        monthlyModeSelect.value = this.habit?.frequency?.monthlyRepeatMode || 'date';
        const monthlyWeekRulesContainer = this.createMonthlyWeekRuleSelector();

        // 每年日期选择器（月-日格式）
        const yearlyDateContainer = document.createElement('div');
        yearlyDateContainer.style.cssText = 'display:flex; align-items:center; gap:8px;';
        yearlyDateContainer.style.display = 'none';

        const yearlyDateLabel = document.createElement('label');
        yearlyDateLabel.textContent = i18n("yearlyDateLabel");
        yearlyDateLabel.style.cssText = 'min-width: 48px;';

        const yearlyDateInput = document.createElement('input');
        yearlyDateInput.type = 'text';
        yearlyDateInput.name = 'yearlyDate';
        yearlyDateInput.className = 'b3-text-field';
        yearlyDateInput.placeholder = i18n("habitYearlyDatePlaceholder");
        yearlyDateInput.style.cssText = 'width: 120px;';

        // 恢复已有的每年日期
        if (this.habit?.frequency?.type === 'yearly' && this.habit.frequency.months && this.habit.frequency.monthDays) {
            const month = this.habit.frequency.months[0];
            const day = this.habit.frequency.monthDays[0];
            yearlyDateInput.value = `${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        }

        const yearlyDateHint = document.createElement('span');
        yearlyDateHint.textContent = i18n("yearlyDateHint");
        yearlyDateHint.style.cssText = 'font-size: 12px; color: var(--b3-theme-on-surface-light);';

        yearlyDateContainer.appendChild(yearlyDateLabel);
        yearlyDateContainer.appendChild(yearlyDateInput);
        yearlyDateContainer.appendChild(yearlyDateHint);

        helperContainer.appendChild(intervalContainer);
        helperContainer.appendChild(weekdaysContainer);
        helperContainer.appendChild(monthlyModeSelect);
        helperContainer.appendChild(monthDaysContainer);
        helperContainer.appendChild(monthlyWeekRulesContainer);
        helperContainer.appendChild(yearlyDateContainer);

        const noFrequencyHint = document.createElement('div');
        noFrequencyHint.className = 'b3-label__text';
        noFrequencyHint.textContent = i18n('freqNoneHint');
        helperContainer.appendChild(noFrequencyHint);

        group.appendChild(label);
        group.appendChild(select);
        group.appendChild(helperContainer);

        // 事件：根据频率类型显示不同的选择项
        const updateHelperUI = () => {
            const type = select.value;
            noFrequencyHint.style.display = type === 'none' ? 'block' : 'none';
            monthlyModeSelect.style.display = type === 'monthly' ? '' : 'none';
            monthlyWeekRulesContainer.style.display = type === 'monthly' && monthlyModeSelect.value === 'weekday' ? 'flex' : 'none';
            if (type === 'daily') {
                intervalContainer.style.display = 'flex';
                intervalSuffix.textContent = i18n("intervalSuffixDay");
                weekdaysContainer.style.display = 'none';
                monthDaysContainer.style.display = 'none';
                yearlyDateContainer.style.display = 'none';
            } else if (type === 'weekly') {
                intervalContainer.style.display = 'flex';
                intervalSuffix.textContent = i18n("intervalSuffixWeek");
                weekdaysContainer.style.display = 'flex';
                monthDaysContainer.style.display = 'none';
                yearlyDateContainer.style.display = 'none';
            } else if (type === 'monthly') {
                intervalContainer.style.display = 'flex';
                intervalSuffix.textContent = i18n("intervalSuffixMonth");
                weekdaysContainer.style.display = 'none';
                monthDaysContainer.style.display = monthlyModeSelect.value === 'date' ? 'flex' : 'none';
                yearlyDateContainer.style.display = 'none';
            } else if (type === 'yearly') {
                intervalContainer.style.display = 'flex';
                intervalSuffix.textContent = i18n("intervalSuffixYear");
                weekdaysContainer.style.display = 'none';
                monthDaysContainer.style.display = 'none';
                yearlyDateContainer.style.display = 'flex';
            } else if (type === 'ebbinghaus' || type === 'none') {
                intervalContainer.style.display = 'none';
                weekdaysContainer.style.display = 'none';
                monthDaysContainer.style.display = 'none';
                yearlyDateContainer.style.display = 'none';
            }
        };

        // 初始化显示
        updateHelperUI();

        // 恢复已有习惯的 interval
        if (this.habit?.frequency?.interval) {
            intervalInput.value = String(this.habit.frequency.interval);
        }

        select.addEventListener('change', () => updateHelperUI());
        monthlyModeSelect.addEventListener('change', updateHelperUI);

        return group;
    }

    private createMonthlyWeekRuleSelector(): HTMLElement {
        const container = document.createElement('div');
        container.style.cssText = 'display:flex; flex-direction:column; gap:8px;';
        const list = document.createElement('div');
        list.style.cssText = 'display:flex; flex-direction:column; gap:8px;';
        container.appendChild(list);

        const orderOptions = [
            { value: 1, key: 'monthlyWeekOrderFirst' },
            { value: 2, key: 'monthlyWeekOrderSecond' },
            { value: 3, key: 'monthlyWeekOrderThird' },
            { value: 4, key: 'monthlyWeekOrderFourth' },
            { value: 5, key: 'monthlyWeekOrderFifth' },
            { value: -1, key: 'monthlyWeekOrderLast' }
        ];
        const weekdayKeys = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
        const updateRemoveButtons = () => {
            list.querySelectorAll<HTMLButtonElement>('.habit-monthly-week-rule-remove').forEach(button => {
                button.disabled = list.children.length <= 1;
                button.style.visibility = button.disabled ? 'hidden' : 'visible';
            });
        };
        const addRow = (rule: MonthlyWeekRule) => {
            const row = document.createElement('div');
            row.className = 'habit-monthly-week-rule';
            row.style.cssText = 'display:flex; align-items:center; gap:8px;';
            const order = document.createElement('select');
            order.name = 'monthlyWeekOrder';
            order.className = 'b3-select';
            order.style.cssText = 'flex:1; min-width:0;';
            order.innerHTML = orderOptions.map(option => `<option value="${option.value}">${i18n(option.key)}</option>`).join('');
            order.value = String(rule.order);
            const weekday = document.createElement('select');
            weekday.name = 'monthlyWeekday';
            weekday.className = 'b3-select';
            weekday.style.cssText = 'flex:1; min-width:0;';
            weekday.innerHTML = weekdayKeys.map((key, index) => `<option value="${index}">${i18n(key)}</option>`).join('');
            weekday.value = String(rule.weekday);
            const remove = document.createElement('button');
            remove.type = 'button';
            remove.className = 'b3-button b3-button--outline habit-monthly-week-rule-remove';
            remove.textContent = '×';
            remove.setAttribute('aria-label', i18n('remove'));
            remove.addEventListener('click', () => {
                row.remove();
                updateRemoveButtons();
            });
            row.appendChild(order);
            row.appendChild(weekday);
            row.appendChild(remove);
            list.appendChild(row);
            updateRemoveButtons();
        };

        const rules = getMonthlyWeekRules(this.habit?.frequency);
        const startDate = new Date(`${this.habit?.startDate || getLogicalDateString()}T00:00:00`);
        if (rules.length > 0) {
            rules.forEach(addRow);
        } else {
            addRow({ order: Math.ceil(startDate.getDate() / 7) as MonthlyWeekRule['order'], weekday: startDate.getDay() });
        }
        const add = document.createElement('button');
        add.type = 'button';
        add.className = 'b3-button b3-button--outline';
        add.textContent = i18n('addCheckIn');
        add.addEventListener('click', () => addRow({ order: 1, weekday: 1 }));
        container.appendChild(add);
        return container;
    }

    private createSkipOptionsGroup(): HTMLElement {
        const group = document.createElement('div');
        group.style.cssText = 'display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; border: 1px solid var(--b3-border-color); border-radius: 6px; background: var(--b3-theme-surface-lighter);';

        const title = document.createElement('label');
        title.textContent = i18n("reminderSkipDateOptions") || '提醒跳过';
        title.style.cssText = 'font-weight: bold; font-size: 14px;';
        group.appendChild(title);

        const list = document.createElement('div');
        list.style.cssText = 'display: flex; flex-direction: column; gap: 8px;';

        const createRow = (labelText: string, selectEl: HTMLSelectElement) => {
            const row = document.createElement('label');
            row.style.cssText = 'display: flex; align-items: center; justify-content: space-between; gap: 12px; font-size: 13px;';
            const span = document.createElement('span');
            span.textContent = labelText;
            selectEl.className = 'b3-select';
            selectEl.style.cssText = 'min-width: 170px;';
            row.appendChild(span);
            row.appendChild(selectEl);
            return row;
        };

        const weekendSelect = document.createElement('select');
        weekendSelect.name = 'reminderSkipWeekendMode';
        const weekendOptions: Array<{ value: ReminderSkipWeekendMode; label: string }> = [
            { value: 'none', label: i18n('reminderSkipWeekendNone') || '不跳过' },
            { value: 'saturdaySunday', label: i18n('reminderSkipWeekendSaturdaySunday') || '跳过周六和周日' },
            { value: 'saturday', label: i18n('reminderSkipWeekendSaturday') || '仅跳过周六' },
            { value: 'sunday', label: i18n('reminderSkipWeekendSunday') || '仅跳过周日' }
        ];
        weekendSelect.innerHTML = weekendOptions
            .map(opt => `<option value="${opt.value}">${opt.label}</option>`)
            .join('');
        weekendSelect.value = getHabitSkipWeekendMode(this.habit);

        const holidaysSelect = document.createElement('select');
        holidaysSelect.name = 'reminderSkipHolidays';
        holidaysSelect.innerHTML = `
            <option value="false">${i18n('reminderSkipWeekendNone') || '不跳过'}</option>
            <option value="true">${i18n('reminderSkipHolidaysYes') || '跳过节假日'}</option>
        `;
        holidaysSelect.value = getHabitSkipHolidays(this.habit) ? 'true' : 'false';

        const actionSelect = document.createElement('select');
        actionSelect.name = 'skippedDateAction';
        actionSelect.innerHTML = `
            <option value="skip">${i18n('repeatSkipCurrentCycle') || '跳过本周期'}</option>
            <option value="postpone">${i18n('repeatPostponeToNextAvailableDate') || '顺延到下一个可用日'}</option>
        `;
        actionSelect.value = getHabitSkippedDateAction(this.habit);

        const weekendRow = createRow(i18n('habitSkipWeekends') || '习惯跳过周末', weekendSelect);
        const holidaysRow = createRow(i18n('habitSkipHolidays') || '习惯跳过节假日', holidaysSelect);
        const actionRow = createRow(i18n('repeatSkippedDateAction') || '遇到跳过日期', actionSelect);

        const updateActionVisibility = () => {
            const hasSkip = weekendSelect.value !== 'none' || holidaysSelect.value === 'true';
            actionRow.style.display = hasSkip ? 'flex' : 'none';
        };
        weekendSelect.addEventListener('change', updateActionVisibility);
        holidaysSelect.addEventListener('change', updateActionVisibility);
        updateActionVisibility();

        list.appendChild(weekendRow);
        list.appendChild(holidaysRow);
        list.appendChild(actionRow);
        group.appendChild(list);

        return group;
    }

    private createGroupSelect(): HTMLElement {
        const group = document.createElement('div');
        group.style.cssText = 'display: flex; flex-direction: column; gap: 4px;';

        const label = document.createElement('label');
        label.textContent = i18n("habitGroupLabel");
        label.style.cssText = 'font-weight: bold; font-size: 14px;';

        const select = document.createElement('select');
        select.name = 'groupId';
        select.className = 'b3-select';

        // Add "No Group" option
        const noGroupOption = document.createElement('option');
        noGroupOption.value = 'none';
        noGroupOption.textContent = i18n("noGroupOption");
        select.appendChild(noGroupOption);

        // Add existing groups
        const groups = HabitGroupManager.getInstance().getAllGroups();
        groups.forEach(g => {
            const option = document.createElement('option');
            option.value = g.id;
            option.textContent = g.name;
            select.appendChild(option);
        });

        if (this.habit?.groupId) {
            select.value = this.habit.groupId;
        }

        group.appendChild(label);
        group.appendChild(select);

        return group;
    }

    private async handleSubmit(form: HTMLFormElement, isNew: boolean, draftCheckInEmojis: any[], draftHideCheckedToday: boolean) {
        const formData = new FormData(form);

        const title = formData.get('title') as string;
        if (!title || title.trim() === '') {
            showMessage(i18n("habitInputRequired"), 3000, 'error');
            return;
        }
        const icon = ((formData.get('icon') as string) || this.habit?.icon || '🌱').trim() || '🌱';
        const colorRaw = ((formData.get('color') as string) || this.habit?.color || '').trim();
        const color = /^#[0-9a-fA-F]{6}$/.test(colorRaw) ? colorRaw : generateRandomColor();

        const startDate = formData.get('startDate') as string;
        if (!startDate) {
            showMessage(i18n("startDateRequired"), 3000, 'error');
            return;
        }

        const now = getLocalDateTimeString(new Date());

        const frequencyType = (formData.get('frequencyType') as Habit['frequency']['type']) || 'daily';
        const intervalStr = formData.get('interval') as string;
        const interval = intervalStr ? parseInt(intervalStr) : undefined;

        // collect weekdays/monthDays from form
        const weekdays: number[] = [];
        const monthDays: number[] = [];
        const weekdayChecks = form.querySelectorAll('input[name="weekday"]') as NodeListOf<HTMLInputElement>;
        weekdayChecks.forEach(cb => { if (cb.checked) weekdays.push(parseInt(cb.value)); });
        const monthDayChecks = form.querySelectorAll('input[name="monthDay"]') as NodeListOf<HTMLInputElement>;
        monthDayChecks.forEach(cb => { if (cb.checked) monthDays.push(parseInt(cb.value)); });

        const rawBlockVal = (formData.get('blockId') as string) || undefined;
        const parsedBlockId = rawBlockVal ? (this.extractBlockId(rawBlockVal) || rawBlockVal) : undefined;
        const habitMemoSyncMode = this.normalizeHabitMemoSyncMode((formData.get('habitMemoSyncMode') as string) || 'none');
        const rawHabitMemoBlockVal = ((formData.get('habitMemoBlockId') as string) || '').trim();
        const parsedHabitMemoBlockId = rawHabitMemoBlockVal ? (this.extractBlockId(rawHabitMemoBlockVal) || rawHabitMemoBlockVal) : undefined;
        if (habitMemoSyncMode !== 'none' && !parsedHabitMemoBlockId) {
            showMessage(i18n("habitMemoUnifiedBlockRequired") || "启用同步后必须设置同步目标块", 3000, 'error');
            return;
        }
        const normalizedCheckInEmojis = JSON.parse(JSON.stringify(draftCheckInEmojis && draftCheckInEmojis.length > 0 ? draftCheckInEmojis : this.getDefaultCheckInEmojis()));
        normalizedCheckInEmojis.forEach((emoji: any) => {
            delete emoji.syncMemoToBlock;
            if (habitMemoSyncMode === 'none') {
                delete emoji.memoBlockId;
                return;
            }
            if (typeof emoji.memoBlockId === 'string') {
                emoji.memoBlockId = emoji.memoBlockId.trim();
                if (!emoji.memoBlockId) delete emoji.memoBlockId;
            } else {
                delete emoji.memoBlockId;
            }
        });
        const rawUrlVal = ((formData.get('url') as string) || '').trim();
        const url = rawUrlVal || undefined;
        const goalType = getHabitGoalType({ goalType: formData.get('goalType') as Habit['goalType'] });
        const hasPomodoroGoal = goalType !== 'count';
        const targetCount = Math.max(1, parseInt(formData.get('target') as string) || 1);
        const pomodoroTargetHours = Math.max(0, parseInt((formData.get('pomodoroTargetHours') as string) || '0') || 0);
        const pomodoroTargetMinutesRaw = Math.max(0, parseInt((formData.get('pomodoroTargetMinutes') as string) || '0') || 0);
        const pomodoroCarryHours = Math.floor(pomodoroTargetMinutesRaw / 60);
        const pomodoroTargetMinutes = pomodoroTargetMinutesRaw % 60;
        const normalizedPomodoroHours = pomodoroTargetHours + pomodoroCarryHours;
        const pomodoroTotalMinutes = normalizedPomodoroHours * 60 + pomodoroTargetMinutes;

        if (hasPomodoroGoal && pomodoroTotalMinutes <= 0) {
            showMessage(i18n("habitPomodoroDurationPositive"), 3000, 'error');
            return;
        }

        const skipWeekendModeRaw = frequencyType === 'none'
            ? 'none'
            : (normalizeReminderSkipWeekendMode(formData.get('reminderSkipWeekendMode')) || 'none');
        const skipHolidaysEnabled = frequencyType !== 'none' && formData.get('reminderSkipHolidays') === 'true';
        const hasAnySkip = skipWeekendModeRaw !== 'none' || skipHolidaysEnabled;
        const skippedDateActionRaw: HabitSkippedDateAction | undefined = hasAnySkip && formData.get('skippedDateAction') === 'postpone'
            ? 'postpone'
            : undefined;

        const habit: Habit = {
            id: this.habit?.id || `habit-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
            icon,
            color,
            title: title.trim(),
            // note: (formData.get('note') as string)?.trim() || undefined, // 移除全局备注
            target: goalType === 'pomodoro' ? Math.max(1, pomodoroTotalMinutes) : targetCount,
            goalType,
            pomodoroTargetHours: hasPomodoroGoal ? normalizedPomodoroHours : undefined,
            pomodoroTargetMinutes: hasPomodoroGoal ? pomodoroTargetMinutes : undefined,
            autoCheckInAfterPomodoro: hasPomodoroGoal ? formData.get('autoCheckInAfterPomodoro') === 'on' : false,
            autoCheckInEmoji: hasPomodoroGoal ? ((formData.get('autoCheckInEmoji') as string) || undefined) : undefined,
            checkInButtonType: hasPomodoroGoal ? ((formData.get('checkInButtonType') as 'pomodoro' | 'countup') || 'pomodoro') : undefined,
            frequency: {
                type: frequencyType
            },
            startDate,
            endDate: formData.get('endDate') as string || undefined,
            reminderTime: undefined, // deprecated: will keep first value for compatibility below
            reminderTimes: [],
            reminderTimeModifications: this.habit?.reminderTimeModifications
                ? JSON.parse(JSON.stringify(this.habit.reminderTimeModifications))
                : undefined,
            reminderSkipWeekendMode: skipWeekendModeRaw !== 'none' ? skipWeekendModeRaw : undefined,
            reminderSkipHolidays: skipHolidaysEnabled ? true : undefined,
            skippedDateAction: skippedDateActionRaw,
            blockId: parsedBlockId || undefined,
            url,
            habitMemoSyncMode,
            habitMemoBlockId: habitMemoSyncMode !== 'none' ? parsedHabitMemoBlockId : undefined,
            sort: this.habit?.sort,
            // 保留兼容字段，不再在编辑界面展示优先级
            priority: this.habit?.priority || 'none',
            groupId: formData.get('groupId') as string === 'none' ? undefined : formData.get('groupId') as string,
            checkInEmojis: normalizedCheckInEmojis,
            checkIns: this.habit?.checkIns || {},
            totalCheckIns: this.habit?.totalCheckIns || 0,
            createdAt: this.habit?.createdAt || now,
            updatedAt: now,
            hideCheckedToday: draftHideCheckedToday || false,
            abandoned: formData.get('abandoned') === 'on'
        };
        // 保留已有的 hasNotify 值（编辑时），避免覆盖已有记录
        if (this.habit && this.habit.hasNotify) {
            // 复制一份，避免引用同一对象
            habit.hasNotify = { ...this.habit.hasNotify };
        }

        // 从表单中收集 reminderTimes
        const timeInputs = form.querySelectorAll('input[name="reminderTimeValue"]') as NodeListOf<HTMLInputElement>;
        const endTimeInputs = form.querySelectorAll('input[name="reminderEndTimeValue"]') as NodeListOf<HTMLInputElement>;
        const noteInputs = form.querySelectorAll('input[name="reminderTimeNote"]') as NodeListOf<HTMLInputElement>;

        const reminderTimesArr: (string | { time: string; endTime?: string; note?: string })[] = [];

        timeInputs.forEach((input, index) => {
            const time = input.value?.trim();
            if (time) {
                const endTime = endTimeInputs[index]?.value?.trim();
                const note = noteInputs[index]?.value?.trim();
                if (note || endTime) {
                    reminderTimesArr.push({
                        time,
                        endTime: endTime || undefined,
                        note: note || undefined
                    });
                } else {
                    reminderTimesArr.push(time);
                }
            }
        });

        if (reminderTimesArr.length > 0) {
            habit.reminderTimes = reminderTimesArr;
            // 兼容旧字段，取第一个时间
            const first = reminderTimesArr[0];
            habit.reminderTime = typeof first === 'string' ? first : first.time;
        } else {
            habit.reminderTimes = [];
            habit.reminderTime = undefined;
        }

        // 如果是修改已有习惯，并且提醒时间被修改为新的值（或多个提醒时间发生变化），且新的提醒时间晚于当前时间，则重置当天 hasNotify 以便再次提醒
        if (this.habit) {
            // 比较旧旧/new times
            const oldTimes = (this.habit.reminderTimes && Array.isArray(this.habit.reminderTimes) ? this.habit.reminderTimes : (this.habit.reminderTime ? [this.habit.reminderTime] : [])).map(t => typeof t === 'string' ? t : t.time);
            const newTimes = (habit.reminderTimes && Array.isArray(habit.reminderTimes) ? habit.reminderTimes : (habit.reminderTime ? [habit.reminderTime] : [])).map(t => typeof t === 'string' ? t : t.time);
            const timesChanged = JSON.stringify(oldTimes.sort()) !== JSON.stringify(newTimes.sort());
            if (timesChanged && newTimes.length > 0) {
                try {
                    const now = new Date();
                    const todayStr = getLogicalDateString();
                    // 如果新的某个提醒时间在今日，且晚于当前时间，则清理当天的 hasNotify 中该时间/条目，或者清空当天记录
                    const laterThanNow = newTimes.some(t => {
                        try {
                            const parts = (t || '').split(':');
                            if (parts.length >= 2) {
                                const hour = parseInt(parts[0], 10);
                                const minute = parseInt(parts[1], 10);
                                if (!isNaN(hour) && !isNaN(minute)) {
                                    const dt = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute);
                                    return dt.getTime() > now.getTime();
                                }
                            }
                        } catch (err) {
                            return false;
                        }
                        return false;
                    });
                    if (laterThanNow && habit.hasNotify && habit.hasNotify[todayStr]) {
                        try {
                            // 目标：只重置/移除与「将来提醒时间」对应的标记，保留今天已发生的过去提醒记录。
                            const entry = habit.hasNotify[todayStr];
                            // 计算今天的旧提醒时间数组（从旧习惯数据中推导）
                            const oldTimes = (this.habit?.reminderTimes && Array.isArray(this.habit.reminderTimes) ? this.habit.reminderTimes : (this.habit?.reminderTime ? [this.habit.reminderTime] : [])).map((t: any) => typeof t === 'string' ? t : t.time);

                            // 确定哪些 newTimes 是今天且晚于当前时间
                            const now = new Date();
                            const futureTimes = newTimes.filter((t: string) => {
                                try {
                                    const parts = (t || '').split(':');
                                    if (parts.length >= 2) {
                                        const hour = parseInt(parts[0], 10);
                                        const minute = parseInt(parts[1], 10);
                                        if (!isNaN(hour) && !isNaN(minute)) {
                                            const dt = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute);
                                            return dt.getTime() > now.getTime();
                                        }
                                    }
                                } catch (err) {
                                    return false;
                                }
                                return false;
                            });

                            if (typeof entry === 'object') {
                                // 对象形式：逐个删除未来时间的标记（使其未被标记过，能够再次提醒）
                                futureTimes.forEach((ft: string) => {
                                    if ((entry as any)[ft]) {
                                        delete (entry as any)[ft];
                                    }
                                });
                                // 如果对象变为空，则删除当天的 entry
                                if (Object.keys(entry as any).length === 0) {
                                    delete habit.hasNotify[todayStr];
                                }
                            } else if (entry === true) {
                                // 旧的 boolean 表示当天已被全量标记。我们尽量保留已发生的过去提醒并允许将来的提醒重新触发。
                                // 将其转换为按时间的对象：把已知的旧提醒时间中发生在现在之前的标记为 true，未来时间保持未标记。
                                const obj: any = {};
                                const nowDate = new Date();
                                oldTimes.forEach((ot: string) => {
                                    try {
                                        const parts = (ot || '').split(':');
                                        if (parts.length >= 2) {
                                            const hour = parseInt(parts[0], 10);
                                            const minute = parseInt(parts[1], 10);
                                            if (!isNaN(hour) && !isNaN(minute)) {
                                                const dt = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate(), hour, minute);
                                                if (dt.getTime() <= nowDate.getTime()) {
                                                    obj[ot] = true; // 保留过去已提醒标记
                                                }
                                            }
                                        }
                                    } catch (err) {
                                        // ignore parse error
                                    }
                                });
                                // 如果 obj 为空（没有过去时间可标记），则不设置当天 entry；否则写回对象形式
                                if (Object.keys(obj).length > 0) {
                                    habit.hasNotify[todayStr] = obj;
                                } else {
                                    // 没有可保留的过去标记，删除当天条目以允许未来提醒
                                    delete habit.hasNotify[todayStr];
                                }
                            }
                        } catch (err) {
                            console.warn("Failed to adjust today's hasNotify:", err);
                        }
                    }
                } catch (err) {
                    console.warn("Failed to determine whether reminder time is in the future", err);
                }
            }
        }

        // set frequency details
        if (frequencyType === 'daily') {
            if (interval && interval > 1) habit.frequency.interval = interval;
        }

        if (frequencyType === 'weekly') {
            if (weekdays && weekdays.length > 0) {
                habit.frequency.weekdays = weekdays.sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
            } else if (interval && interval > 1) {
                habit.frequency.interval = interval;
            }
        }

        if (frequencyType === 'monthly') {
            if (formData.get('monthlyRepeatMode') === 'weekday') {
                const rows = form.querySelectorAll<HTMLElement>('.habit-monthly-week-rule');
                const rules = getMonthlyWeekRules({
                    monthlyRepeatMode: 'weekday',
                    monthlyWeekRules: Array.from(rows).map(row => ({
                        order: Number((row.querySelector('[name="monthlyWeekOrder"]') as HTMLSelectElement)?.value) as MonthlyWeekRule['order'],
                        weekday: Number((row.querySelector('[name="monthlyWeekday"]') as HTMLSelectElement)?.value)
                    }))
                });
                if (rules.length === 0) {
                    showMessage(i18n('pleaseSelectMonthlyWeekday'), 3000, 'error');
                    return;
                }
                habit.frequency.monthlyRepeatMode = 'weekday';
                habit.frequency.monthlyWeekRules = rules;
            } else if (monthDays && monthDays.length > 0) {
                habit.frequency.monthDays = monthDays.sort((a, b) => a - b);
            }
            if (interval && interval > 1) {
                habit.frequency.interval = interval;
            }
        }

        if (frequencyType === 'yearly') {
            // 从日期输入框解析月份和日期
            const yearlyDateStr = formData.get('yearlyDate') as string;
            if (yearlyDateStr && yearlyDateStr.trim()) {
                const match = yearlyDateStr.trim().match(/^(\d{1,2})-(\d{1,2})$/);
                if (match) {
                    const month = parseInt(match[1]);
                    const day = parseInt(match[2]);
                    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
                        habit.frequency.months = [month];
                        habit.frequency.monthDays = [day];
                    } else {
                        showMessage(i18n("invalidYearlyDateRange"), 3000, 'error');
                        return;
                    }
                } else {
                    showMessage(i18n("invalidYearlyDateFormat"), 3000, 'error');
                    return;
                }
            }
            if (interval && interval > 1) {
                habit.frequency.interval = interval;
            }
        }

        try {
            await this.onSave(habit);
            showMessage(isNew ? i18n("habitCreateSuccess") : i18n("habitSaveSuccess"));
            this.dialog.destroy();
        } catch (error) {
            console.error("Failed to save habit:", error);
            showMessage(i18n("habitSaveFailed"), 3000, 'error');
        }
    }

    private openBuiltInEmojiPicker(target: HTMLElement) {
        const rect = target.getBoundingClientRect();
        openEmoji({
            hideDynamicIcon: true,
            hideCustomIcon: true,
            position: {
                x: rect.left,
                y: rect.bottom
            },
            selectedCB: (emojiCode: string) => {
                if (!emojiCode) {
                    target.textContent = "🌱";
                    const form = target.closest('form');
                    const iconInput = form?.querySelector('input[name="icon"]') as HTMLInputElement | null;
                    if (iconInput) {
                        iconInput.value = "🌱";
                    }
                    return;
                }
                const codePoints = emojiCode.split(/[-\s]+/).map(cp => parseInt(cp, 16));
                const selectedEmoji = String.fromCodePoint(...codePoints);
                target.textContent = selectedEmoji;
                const form = target.closest('form');
                const iconInput = form?.querySelector('input[name="icon"]') as HTMLInputElement | null;
                if (iconInput) {
                    iconInput.value = selectedEmoji;
                }
            }
        });
    }

    private async updatePreviewForBlock(blockId: string, previewEl: HTMLElement) {
        try {
            const cleanBlockId = this.extractBlockId(blockId) || blockId.trim();
            const block = await getBlockByID(cleanBlockId);
            if (!block) {
                previewEl.textContent = i18n("blockNotFound");
                return;
            }

            let snippet = '';
            if (block.type === 'd') {
                snippet = block.content || '';
            } else {
                try {
                    const domString = await getBlockDOM(cleanBlockId);
                    const parser = new DOMParser();
                    const dom = parser.parseFromString(domString.dom, 'text/html');
                    const element = dom.querySelector('div[data-type="NodeParagraph"]');
                    if (element) {
                        const attrElement = element.querySelector('div.protyle-attr');
                        if (attrElement) attrElement.remove();
                    }
                    snippet = (element ? (element.textContent || '') : (block.fcontent || block.content || '')) || '';
                } catch (e) {
                    snippet = block.fcontent || block.content || '';
                }
            }

            const displayText = snippet ? snippet.trim().slice(0, 200) : '';
            previewEl.innerHTML = '';
            if (!displayText) return;

            const refEl = document.createElement('span');
            refEl.textContent = displayText;
            refEl.setAttribute('data-type', 'a');
            refEl.setAttribute('data-href', `siyuan://blocks/${cleanBlockId}`);
            refEl.style.cssText = 'cursor:pointer; color:var(--b3-protyle-inline-blockref-color); border-bottom:1px dashed var(--b3-protyle-inline-blockref-color); word-break:break-word;';
            previewEl.appendChild(refEl);
        } catch (err) {
            console.error("Failed to get block preview:", err);
            previewEl.textContent = i18n("blockPreviewFailed");
        }
    }

    private extractBlockId(raw: string): string | null {
        if (!raw) return null;
        const blockRefRegex = /\(\(([\w\-]+)(?:\s+'[^']*')?\)\)/;
        const blockLinkRegex = /\[(.*)\]\(siyuan:\/\/blocks\/([\w\-]+)\)/;
        const match1 = raw.match(blockRefRegex);
        if (match1) return match1[1];
        const match2 = raw.match(blockLinkRegex);
        if (match2) return match2[2];
        const urlRegex = /siyuan:\/\/blocks\/([\w\-]+)/;
        const match3 = raw.match(urlRegex);
        if (match3) return match3[1];
        const idRegex = /^([a-zA-Z0-9\-]{5,})$/;
        if (idRegex.test(raw)) return raw;
        return null;
    }

    private getDefaultCheckInEmojis() {
        return [
            { emoji: '✅', meaning: i18n("checkInSuccess") || '完成', promptNote: false, countsAsSuccess:true },
            { emoji: '❌', meaning: i18n("checkInFailed") || '未完成', promptNote: false, countsAsSuccess:false },
            { emoji: '⭕️', meaning: i18n("partialCompleted") || '部分完成', promptNote: false, countsAsSuccess:false }
        ];
    }


}
