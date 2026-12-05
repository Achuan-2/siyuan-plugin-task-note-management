import { Dialog } from 'siyuan';
import { i18n } from '../../pluginInstance';
import type { HabitGroup } from '../dataManager/habitGroupManager';

export const HABIT_GROUP_COLLAPSE_STORAGE_KEY = 'habit-panel-collapse-states';

export function loadHabitGroupCollapseStates(): Set<string> {
    try {
        const saved = localStorage.getItem(HABIT_GROUP_COLLAPSE_STORAGE_KEY);
        const groups = saved ? JSON.parse(saved) : [];
        if (Array.isArray(groups)) return new Set(groups.filter(id => typeof id === 'string'));
    } catch (error) {
        console.warn('Failed to load collapsed habit groups:', error);
    }
    return new Set();
}

export function createHabitGroupFilterButton(): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'b3-button b3-button--outline';
    button.setAttribute('aria-haspopup', 'dialog');
    button.style.cssText = 'display:inline-block;max-width:min(200px,50%);box-sizing:border-box;padding:0 8px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left';
    button.textContent = i18n('groupFilter');
    return button;
}

export function updateHabitGroupFilterButtonText(button: HTMLButtonElement, selectedGroups: string[], groups: HabitGroup[]): void {
    button.textContent = selectedGroups.length === 0 || selectedGroups.includes('all')
        ? i18n('groupFilter')
        : selectedGroups.map(id => id === 'none' ? i18n('noneGroupName') : groups.find(group => group.id === id)?.name || id).join(', ');
    button.title = button.textContent;
}

export function openHabitGroupFilterDialog(
    groups: HabitGroup[],
    selectedGroups: string[],
    onSave: (groupIds: string[]) => void,
    onClose?: () => void
): Dialog | undefined {
    const dialog = new Dialog({
        title: i18n('selectGroup'),
        content: '<div class="habit-group-filter-dialog"></div>',
        width: 'min(400px, 90vw)',
        height: 'min(500px, 75vh)',
        destroyCallback: onClose,
    });
    const container = dialog.element.querySelector<HTMLElement>('.habit-group-filter-dialog');
    if (!container) {
        dialog.destroy();
        return;
    }
    container.style.cssText = 'display:flex;flex-direction:column;height:100%;box-sizing:border-box;padding:16px';
    const list = document.createElement('div');
    list.style.cssText = 'flex:1;min-height:0;overflow:auto';
    const draft = new Set(selectedGroups.includes('all') ? [] : selectedGroups);
    const inputs = new Map<string, HTMLInputElement>();
    const updateChecks = () => {
        for (const [id, input] of inputs) {
            input.checked = id === 'all' ? draft.size === 0 : draft.has(id);
        }
    };

    const addOption = (id: string, name: string) => {
        const label = document.createElement('label');
        label.style.cssText = 'display:flex;align-items:center;gap:8px;padding:8px;cursor:pointer';
        const input = document.createElement('input');
        input.type = 'checkbox';
        inputs.set(id, input);
        input.addEventListener('change', () => {
            if (id === 'all') draft.clear();
            else if (input.checked) draft.add(id);
            else draft.delete(id);
            updateChecks();
        });
        const text = document.createElement('span');
        text.textContent = name;
        label.append(input, text);
        list.append(label);
    };
    addOption('all', i18n('allGroups'));
    addOption('none', i18n('noneGroupName'));
    groups.forEach(group => addOption(group.id, group.name));
    updateChecks();

    const confirm = document.createElement('button');
    confirm.type = 'button';
    confirm.className = 'b3-button b3-button--primary';
    confirm.textContent = i18n('save');
    confirm.style.cssText = 'margin-top:16px;width:100%';
    confirm.addEventListener('click', () => {
        onSave([...draft]);
        dialog.destroy();
    });
    container.append(list, confirm);
    return dialog;
}
