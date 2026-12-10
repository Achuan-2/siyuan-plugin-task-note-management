import { Dialog } from 'siyuan';
import { i18n } from '../../pluginInstance';

export type DidaTransferDirection = 'toDida' | 'fromDida';
export type DidaTransferMode = 'convert' | 'sync';

export function showDidaTaskTransferDialog(
    direction: DidaTransferDirection,
    canConvert: boolean,
    canSync: boolean,
): Promise<DidaTransferMode | undefined> {
    const toDida = direction === 'toDida';
    return new Promise(resolve => {
        const dialog = new Dialog({
            title: i18n('didaTransferTitle'),
            content: `
                <div class="b3-dialog__content" style="display: grid; gap: 14px;">
                    <label style="display: flex; gap: 8px; align-items: flex-start;">
                        <input type="radio" name="dida-transfer-mode" value="convert" ${canConvert ? 'checked' : 'disabled'}>
                        <span>${i18n(toDida ? 'didaTransferConvertToDida' : 'didaTransferConvertToLocal')}<br>
                        <small>${i18n(toDida ? 'didaTransferConvertToDidaDescription' : 'didaTransferConvertToLocalDescription')}</small></span>
                    </label>
                    <label style="display: flex; gap: 8px; align-items: flex-start;">
                        <input type="radio" name="dida-transfer-mode" value="sync" ${canSync ? (canConvert ? '' : 'checked') : 'disabled'}>
                        <span>${i18n('didaTransferKeepSync')}<br><small>${i18n('didaTransferKeepSyncDescription')}</small></span>
                    </label>
                </div>
                <div class="b3-dialog__action">
                    <button class="b3-button b3-button--cancel" data-action="cancel">${i18n('cancel')}</button>
                    <button class="b3-button b3-button--primary" data-action="confirm">${i18n('confirm')}</button>
                </div>`,
            width: 'min(440px, 92vw)',
            destroyCallback: () => resolve(undefined),
        });
        dialog.element.querySelector('[data-action="cancel"]')?.addEventListener('click', () => dialog.destroy());
        const confirm = dialog.element.querySelector<HTMLButtonElement>('[data-action="confirm"]');
        confirm?.addEventListener('click', () => {
            const value = dialog.element.querySelector<HTMLInputElement>('input[name="dida-transfer-mode"]:checked')?.value;
            if ((value === 'convert' && canConvert) || (value === 'sync' && canSync)) {
                resolve(value);
                dialog.destroy();
            }
        });
        confirm?.focus();
    });
}
