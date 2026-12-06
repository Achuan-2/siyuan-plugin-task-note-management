import { Dialog, showMessage, confirm, openEmoji, getFrontend } from "siyuan";
import { getDragHandleIcon } from "../../utils/dragHandleIcon";
import { CategoryManager, Category } from "../dataManager/categoryManager";
import { i18n } from "../../pluginInstance";
export class CategoryManageDialog {
    private dialog: Dialog;
    private categoryManager: CategoryManager;
    private onUpdated?: () => void;
    private draggedElement: HTMLElement | null = null;
    private draggedCategory: Category | null = null;
    private plugin?: any;

    constructor(plugin?: any, onUpdated?: () => void) {
        this.plugin = plugin;
        this.categoryManager = CategoryManager.getInstance(this.plugin);
        this.onUpdated = onUpdated;
    }

    private isMobileClient(): boolean {
        return getFrontend().endsWith("mobile") || Boolean(this.plugin?.isInMobileApp);
    }

    public show() {
        const isMobile = this.isMobileClient();
        this.dialog = new Dialog({
            title: i18n("categoryManagement"),
            content: this.createDialogContent(),
            width: isMobile ? "min(500px, 92vw)" : "500px",
            height: isMobile ? "min(85vh, 720px)" : "min(600px, calc(100vh - 48px))"
        });
        this.dialog.element.classList.add("category-manage-dialog-host");
        if (isMobile) {
            this.dialog.element.classList.add("category-manage-dialog-host--mobile");
        }

        this.bindEvents();
        this.renderCategories();
    }

    private createDialogContent(): string {
        return `
            <div class="category-manage-dialog">
                <div class="b3-dialog__content">
                    <div class="category-toolbar">
                        <button class="b3-button b3-button--primary" id="addCategoryBtn">
                            <svg class="b3-button__icon"><use xlink:href="#iconAdd"></use></svg>
                            ${i18n("addCategory")}
                        </button>
                        <button class="b3-button b3-button--outline" id="resetCategoriesBtn">
                            <svg class="b3-button__icon"><use xlink:href="#iconRefresh"></use></svg>
                            ${i18n("resetToDefault")}
                        </button>
                    </div>
                    <div class="category-drag-hint">
                        <span>💡 ${i18n("dragHint")}</span>
                    </div>
                    <div class="categories-list" id="categoriesList">
                        <!-- 分类列表将在这里渲染 -->
                    </div>
                </div>
                <div class="b3-dialog__action">
                    <button class="b3-button b3-button--primary" id="closeBtn">${i18n("save")}</button>
                </div>
            </div>
            <style>
                .category-manage-dialog-host .b3-dialog__container {
                    display: flex;
                    flex-direction: column;
                    overflow: hidden;
                }

                .category-manage-dialog-host .b3-dialog__body {
                    display: flex;
                    flex-direction: column;
                    flex: 1 1 auto;
                    min-height: 0;
                    overflow: hidden;
                }

                .category-manage-dialog {
                    display: flex;
                    flex-direction: column;
                    flex: 1 1 auto;
                    height: 100%;
                    max-height: 100%;
                    min-height: 0;
                    width: 100%;
                    overflow: hidden;
                }

                .category-manage-dialog > .b3-dialog__content {
                    display: flex;
                    flex-direction: column;
                    flex: 1 1 auto;
                    min-height: 0;
                    max-height: none;
                    overflow: hidden;
                    padding: 16px;
                }

                .category-manage-dialog .category-toolbar {
                    flex-shrink: 0;
                }

                .category-drag-hint {
                    flex-shrink: 0;
                    padding: 8px 16px;
                    background: rgba(52, 152, 219, 0.1);
                    border-radius: 4px;
                    margin-bottom: 12px;
                    font-size: 12px;
                    color: #666;
                    text-align: center;
                }

                .category-manage-dialog .categories-list {
                    flex: 1 1 auto;
                    min-height: 0;
                    max-height: none;
                    overflow-y: auto;
                    overflow-x: hidden;
                    -webkit-overflow-scrolling: touch;
                    overscroll-behavior: contain;
                    touch-action: pan-y;
                    padding: 4px 2px 12px;
                }

                .category-manage-dialog > .b3-dialog__action {
                    flex-shrink: 0;
                }
                
                .category-item {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    padding: 12px 16px;
                    margin-bottom: 8px;
                    background: var(--b3-theme-surface);
                    border: 1px solid var(--b3-border-color);
                    border-radius: 6px;
                    cursor: grab;
                    transition: all 0.2s ease;
                    position: relative;
                    touch-action: pan-y;
                }
                
                .category-item:hover {
                    background: var(--b3-theme-surface-lighter);
                    transform: translateY(-1px);
                    box-shadow: 0 2px 8px rgba(0,0,0,0.1);
                }
                
                .category-item.dragging {
                    opacity: 0.6;
                    cursor: grabbing;
                    transform: rotate(2deg);
                    z-index: 1000;
                    box-shadow: 0 4px 12px rgba(0,0,0,0.2);
                }
                
                .category-item.drag-over-top {
                    border-top: 3px solid #3498db;
                    box-shadow: 0 -2px 0 rgba(52, 152, 219, 0.3);
                }
                
                .category-item.drag-over-bottom {
                    border-bottom: 3px solid #3498db;
                    box-shadow: 0 2px 0 rgba(52, 152, 219, 0.3);
                }
                
                .category-drag-handle {
                    cursor: grab;
                    padding: 4px;
                    color: #999;
                    display: flex;
                    align-items: center;
                    margin-right: 12px;
                    justify-content: center;
                    flex-shrink: 0;
                    transition: color 0.2s ease;
                }
                
                .category-drag-handle:hover {
                    color: #3498db;
                }
                
                .category-info {
                    display: flex;
                    align-items: center;
                    flex: 1;
                    min-width: 0;
                }

                .category-visual {
                    display: flex;
                    align-items: center;
                    margin-right: 12px;
                    flex-shrink: 0;
                }

                .category-name {
                    min-width: 0;
                    overflow: hidden;
                    text-overflow: ellipsis;
                    white-space: nowrap;
                }
                
                .category-icon {
                    font-size: 16px;
                    margin-right: 6px;
                }
                
                .category-color-preview {
                    width: 12px;
                    height: 12px;
                    border-radius: 50%;
                    margin-right: 8px;
                }
                
                .category-actions {
                    display: flex;
                    gap: 4px;
                    flex-shrink: 0;
                }

                .category-move-actions {
                    display: flex;
                    flex-direction: column;
                    gap: 2px;
                    margin-left: 8px;
                    flex-shrink: 0;
                }
                
                .category-move-actions .b3-button {
                    padding: 2px 6px;
                    min-height: 24px;
                    line-height: 1;
                }
                
                .category-move-actions .b3-button__icon {
                    width: 14px;
                    height: 14px;
                }
                
                .category-manage-dialog-host--mobile .category-drag-hint,
                .category-manage-dialog-host--mobile .category-drag-handle {
                    display: none;
                }

                .category-manage-dialog-host--mobile .category-item {
                    cursor: default;
                }

                /* 移动端适配 */
                @media (max-width: 768px) {
                    .category-manage-dialog > .b3-dialog__content {
                        padding: 12px;
                    }

                    .category-manage-dialog .category-toolbar {
                        margin-bottom: 10px;
                        padding-bottom: 10px;
                    }

                    .category-item {
                        padding: 8px 10px;
                    }

                    .category-drag-handle {
                        margin-right: 8px;
                    }

                    .category-visual {
                        margin-right: 8px;
                    }

                    .category-move-actions {
                        margin-left: 4px;
                    }

                    .category-move-actions .b3-button {
                        padding: 4px 8px;
                        min-height: 28px;
                    }
                }
                
                /* 触摸设备优化 */
                @media (pointer: coarse) {
                    .category-move-actions .b3-button {
                        min-width: 32px;
                        min-height: 32px;
                    }
                    
                    .category-move-actions .b3-button__icon {
                        width: 16px;
                        height: 16px;
                    }
                }
            </style>
        `;
    }

    private bindEvents() {
        const addCategoryBtn = this.dialog.element.querySelector('#addCategoryBtn') as HTMLButtonElement;
        const resetCategoriesBtn = this.dialog.element.querySelector('#resetCategoriesBtn') as HTMLButtonElement;
        const closeBtn = this.dialog.element.querySelector('#closeBtn') as HTMLButtonElement;

        addCategoryBtn?.addEventListener('click', () => {
            this.showAddCategoryDialog();
        });

        resetCategoriesBtn?.addEventListener('click', () => {
            this.resetCategories();
        });

        closeBtn?.addEventListener('click', () => {
            if (this.onUpdated) {
                this.onUpdated();
            }
            this.dialog.destroy();
        });
    }

    private async renderCategories() {
        const categoriesList = this.dialog.element.querySelector('#categoriesList') as HTMLElement;
        if (!categoriesList) return;
        const prevScrollTop = categoriesList.scrollTop;

        try {
            const categories = await this.categoryManager.loadCategories();
            categoriesList.innerHTML = '';

            categories.forEach(category => {
                const categoryEl = this.createCategoryElement(category);
                categoriesList.appendChild(categoryEl);
            });
            categoriesList.scrollTop = prevScrollTop;
        } catch (error) {
            console.error("Failed to load categories. Please try again.", error);
            categoriesList.innerHTML = `<div class="category-error">${i18n("loadCategoriesFailed")}</div>`;
        }
    }

    private createCategoryElement(category: Category): HTMLElement {
        const isMobile = this.isMobileClient();
        const categoryEl = document.createElement('div');
        categoryEl.className = 'category-item';
        categoryEl.draggable = !isMobile;
        categoryEl.dataset.categoryId = category.id;
        categoryEl.innerHTML = `
            <div class="category-drag-handle ariaLabel" aria-label="${i18n("dragToSort")}">${getDragHandleIcon()}</div>
            <div class="category-info">
                <div class="category-visual">
                    <div class="category-icon" style="background-color: ${category.color};">
                        ${category.icon || '🏷'}
                    </div>
                    <div class="category-color-preview" style="background-color: ${category.color};"></div>
                </div>
                <div class="category-name">${category.name}</div>
            </div>
            <div class="category-actions">
                <button class="b3-button b3-button--outline category-edit-btn ariaLabel" data-action="edit" data-id="${category.id}" aria-label="${i18n("editCategory")}">
                    <svg class="b3-button__icon"><use xlink:href="#iconEdit"></use></svg>
                </button>
                <button class="b3-button b3-button--outline category-delete-btn ariaLabel" data-action="delete" data-id="${category.id}" aria-label="${i18n("deleteCategory")}">
                    <svg class="b3-button__icon"><use xlink:href="#iconTrashcan"></use></svg>
                </button>
            </div>
            <div class="category-move-actions">
                <button class="b3-button b3-button--text category-move-up-btn ariaLabel" data-action="moveUp" data-id="${category.id}" aria-label="${i18n("moveUp")}">
                    <svg class="b3-button__icon"><use xlink:href="#iconUp"></use></svg>
                </button>
                <button class="b3-button b3-button--text category-move-down-btn ariaLabel" data-action="moveDown" data-id="${category.id}" aria-label="${i18n("moveDown")}">
                    <svg class="b3-button__icon"><use xlink:href="#iconDown"></use></svg>
                </button>
            </div>
        `;

        // 桌面端绑定 HTML5 拖拽事件；移动端禁用原生 draggable 避免干扰列表滑动（使用上下箭头按钮排序）
        if (!isMobile) {
            this.bindDragEvents(categoryEl, category);
        }

        // 绑定操作事件
        const editBtn = categoryEl.querySelector('[data-action="edit"]') as HTMLButtonElement;
        const deleteBtn = categoryEl.querySelector('[data-action="delete"]') as HTMLButtonElement;
        const moveUpBtn = categoryEl.querySelector('[data-action="moveUp"]') as HTMLButtonElement;
        const moveDownBtn = categoryEl.querySelector('[data-action="moveDown"]') as HTMLButtonElement;

        editBtn?.addEventListener('click', (e) => {
            e.stopPropagation();
            this.showEditCategoryDialog(category);
        });

        deleteBtn?.addEventListener('click', (e) => {
            e.stopPropagation();
            this.deleteCategory(category);
        });

        moveUpBtn?.addEventListener('click', (e) => {
            e.stopPropagation();
            this.moveCategoryUp(category);
        });

        moveDownBtn?.addEventListener('click', (e) => {
            e.stopPropagation();
            this.moveCategoryDown(category);
        });

        return categoryEl;
    }

    private bindDragEvents(element: HTMLElement, category: Category) {
        element.addEventListener('dragstart', (e) => {
            this.draggedElement = element;
            this.draggedCategory = category;
            element.classList.add('dragging');

            if (e.dataTransfer) {
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/html', element.outerHTML);
            }
        });

        element.addEventListener('dragend', () => {
            element.classList.remove('dragging');
            this.draggedElement = null;
            this.draggedCategory = null;

            // 清除所有拖拽状态
            const allItems = this.dialog.element.querySelectorAll('.category-item');
            allItems.forEach(item => {
                item.classList.remove('drag-over-top', 'drag-over-bottom');
            });
        });

        element.addEventListener('dragover', (e) => {
            e.preventDefault();
            if (e.dataTransfer) {
                e.dataTransfer.dropEffect = 'move';
            }

            if (this.draggedElement && this.draggedElement !== element) {
                // 清除之前的拖拽状态
                element.classList.remove('drag-over-top', 'drag-over-bottom');

                // 获取鼠标相对于元素的位置
                const rect = element.getBoundingClientRect();
                const midPoint = rect.top + rect.height / 2;
                const mouseY = e.clientY;

                // 根据鼠标位置决定是在上方还是下方插入
                if (mouseY < midPoint) {
                    element.classList.add('drag-over-top');
                } else {
                    element.classList.add('drag-over-bottom');
                }
            }
        });

        element.addEventListener('dragleave', (e) => {
            // 只有当鼠标真正离开元素时才清除样式
            const rect = element.getBoundingClientRect();
            const x = e.clientX;
            const y = e.clientY;

            if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) {
                element.classList.remove('drag-over-top', 'drag-over-bottom');
            }
        });

        element.addEventListener('drop', async (e) => {
            e.preventDefault();
            element.classList.remove('drag-over-top', 'drag-over-bottom');

            if (this.draggedElement && this.draggedCategory && this.draggedElement !== element) {
                // 判断是在上方还是下方插入
                const rect = element.getBoundingClientRect();
                const midPoint = rect.top + rect.height / 2;
                const mouseY = e.clientY;
                const insertBefore = mouseY < midPoint;

                await this.handleCategoryReorder(this.draggedCategory, category, insertBefore);
            }
        });
    }

    private async moveCategoryUp(category: Category) {
        try {
            const categories = await this.categoryManager.loadCategories();
            const index = categories.findIndex(c => c.id === category.id);
            
            if (index <= 0) return; // 已经是第一个，无法再上移
            
            // 与前一个分类交换位置
            const reorderedCategories = [...categories];
            [reorderedCategories[index - 1], reorderedCategories[index]] = [reorderedCategories[index], reorderedCategories[index - 1]];
            
            await this.categoryManager.reorderCategories(reorderedCategories);
            this.renderCategories();
            showMessage(i18n("categoryMovedUp") || "分类已上移");
        } catch (error) {
            console.error("Failed to move category up:", error);
            showMessage(i18n("moveCategoryFailed") || "移动分类失败");
        }
    }

    private async moveCategoryDown(category: Category) {
        try {
            const categories = await this.categoryManager.loadCategories();
            const index = categories.findIndex(c => c.id === category.id);
            
            if (index === -1 || index >= categories.length - 1) return; // 已经是最后一个，无法再下移
            
            // 与后一个分类交换位置
            const reorderedCategories = [...categories];
            [reorderedCategories[index], reorderedCategories[index + 1]] = [reorderedCategories[index + 1], reorderedCategories[index]];
            
            await this.categoryManager.reorderCategories(reorderedCategories);
            this.renderCategories();
            showMessage(i18n("categoryMovedDown") || "分类已下移");
        } catch (error) {
            console.error("Failed to move category down:", error);
            showMessage(i18n("moveCategoryFailed") || "移动分类失败");
        }
    }

    private async handleCategoryReorder(draggedCategory: Category, targetCategory: Category, insertBefore: boolean = false) {
        try {
            const categories = await this.categoryManager.loadCategories();

            // 找到拖拽项和目标项的索引
            const draggedIndex = categories.findIndex(c => c.id === draggedCategory.id);
            const targetIndex = categories.findIndex(c => c.id === targetCategory.id);

            if (draggedIndex === -1 || targetIndex === -1 || draggedIndex === targetIndex) {
                return;
            }

            // 重新排序数组
            const reorderedCategories = [...categories];
            const [removed] = reorderedCategories.splice(draggedIndex, 1);

            // 计算插入位置
            let insertIndex = targetIndex;
            if (draggedIndex < targetIndex) {
                insertIndex = targetIndex; // 由于已经移除了拖拽项，索引不需要调整
            }

            if (insertBefore) {
                reorderedCategories.splice(insertIndex, 0, removed);
            } else {
                reorderedCategories.splice(insertIndex + 1, 0, removed);
            }

            // 保存新的排序
            await this.categoryManager.reorderCategories(reorderedCategories);

            // 重新渲染
            this.renderCategories();

            showMessage(i18n("categorySortUpdated"));
        } catch (error) {
            console.error("Failed to reorder categories:", error);
            showMessage(i18n("sortUpdateFailedRetry"));
        }
    }

    private showAddCategoryDialog() {
        this.showCategoryEditDialog();
    }

    private showEditCategoryDialog(category: Category) {
        this.showCategoryEditDialog(category);
    }

    private showCategoryEditDialog(category?: Category) {
        const isEdit = !!category;
        const editDialog = new Dialog({
            title: isEdit ? i18n("editCategory") : i18n("addCategory"),
            content: `
                <div class="category-edit-dialog">
                    <div class="b3-dialog__content">
                        <div class="b3-form__group">
                            <label class="b3-form__label">${i18n("categoryNameLabel")}</label>
                            <input type="text" id="categoryName" class="b3-text-field" value="${category?.name || ''}" placeholder="${i18n("pleaseEnterCategoryName")}">
                        </div>
                        <div class="b3-form__group">
                            <label class="b3-form__label">${i18n("categoryColorLabel")}</label>
                            <input type="color" id="categoryColor" class="b3-text-field" value="${category?.color || '#3498db'}">
                        </div>
                        <div class="b3-form__group">
                            <label class="b3-form__label">${i18n("categoryIconLabel")}</label>
                            <div id="categoryIcon" class="category-icon-display">${category?.icon || '🏷'}</div>
                        </div>
                        <div class="b3-form__group">
                            <label class="b3-form__label">${i18n("preview")}</label>
                            <div class="category-preview">
                                <div class="category-dot" id="previewDot" style="background-color: ${category?.color || '#3498db'};"></div>
                                <span id="previewIcon">${category?.icon || '🏷'}</span>
                                <span id="previewName">${category?.name || i18n("newCategory")}</span>
                            </div>
                        </div>
                    </div>
                    <div class="b3-dialog__action">
                        <button class="b3-button b3-button--cancel" id="editCancelBtn">${i18n("cancel")}</button>
                        <button class="b3-button b3-button--primary" id="editConfirmBtn">${i18n("save")}</button>
                    </div>
                    <style>
                        .category-icon-display {
                            width: 40px;
                            height: 40px;
                            border-radius: 50%;
                            background: var(--b3-theme-surface-lighter);
                            border: 2px solid var(--b3-theme-primary-lighter);
                            display: flex;
                            align-items: center;
                            justify-content: center;
                            font-size: 20px;
                            cursor: pointer;
                            transition: all 0.2s;
                            user-select: none;
                        }
                        .category-icon-display:hover {
                            transform: scale(1.1);
                            box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
                        }
                    </style>
                </div>
            `,
            width: "400px",
            height: "350px"
        });

        // 绑定预览更新事件
        const nameInput = editDialog.element.querySelector('#categoryName') as HTMLInputElement;
        const colorInput = editDialog.element.querySelector('#categoryColor') as HTMLInputElement;
        const iconDisplay = editDialog.element.querySelector('#categoryIcon') as HTMLElement;
        const previewDot = editDialog.element.querySelector('#previewDot') as HTMLElement;
        const previewIcon = editDialog.element.querySelector('#previewIcon') as HTMLElement;
        const previewName = editDialog.element.querySelector('#previewName') as HTMLElement;

        // 设置初始图标
        if (category?.icon) {
            iconDisplay.textContent = category.icon;
        } else {
            iconDisplay.textContent = '🏷';
        }

        // 绑定图标点击事件
        iconDisplay?.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.openBuiltInEmojiPicker(iconDisplay, previewIcon);
        });

        const updatePreview = () => {
            const name = nameInput.value || i18n("newCategory");
            const color = colorInput.value;
            const icon = iconDisplay.textContent || '🏷';

            previewDot.style.backgroundColor = color;
            previewIcon.textContent = icon;
            previewName.textContent = name;
        };

        nameInput.addEventListener('input', updatePreview);
        colorInput.addEventListener('input', updatePreview);
        iconDisplay.addEventListener('input', updatePreview); // 虽然是div，但为了兼容

        // 绑定保存和取消事件
        const cancelBtn = editDialog.element.querySelector('#editCancelBtn') as HTMLButtonElement;
        const confirmBtn = editDialog.element.querySelector('#editConfirmBtn') as HTMLButtonElement;

        cancelBtn?.addEventListener('click', () => {
            editDialog.destroy();
        });

        confirmBtn?.addEventListener('click', async () => {
            const name = nameInput.value.trim();
            const color = colorInput.value;
            const icon = iconDisplay.textContent || '';

            if (!name) {
                showMessage(i18n("pleaseEnterCategoryName"));
                return;
            }

            try {
                if (isEdit && category) {
                    await this.categoryManager.updateCategory(category.id, { name, color, icon });
                    showMessage(i18n("categoryUpdated"));
                } else {
                    await this.categoryManager.addCategory({ name, color, icon });
                    showMessage(i18n("categoryAdded"));
                }

                editDialog.destroy();
                this.renderCategories();
            } catch (error) {
                console.error("Failed to save categories:", error);
                showMessage(i18n("saveCategoryFailedRetry"));
            }
        });
    }

    private async deleteCategory(category: Category) {
        await confirm(
            i18n("deleteCategory"),
            i18n("confirmDeleteCategory", { name: category.name }),
            async () => {
                try {
                    await this.categoryManager.deleteCategory(category.id);
                    showMessage(i18n("categoryDeleted"));
                    this.renderCategories();
                } catch (error) {
                    console.error("Failed to delete category. Please try again.", error);
                    showMessage(i18n("deleteCategoryFailed"));
                }
            }
        );
    }

    private async resetCategories() {
        await confirm(
            i18n("resetCategories"),
            i18n("confirmResetCategories"),
            async () => {
                try {
                    await this.categoryManager.resetToDefault();
                    showMessage(i18n("categoriesReset"));
                    this.renderCategories();
                } catch (error) {
                    console.error("Failed to reset categories. Please try again.", error);
                    showMessage(i18n("resetCategoriesFailed"));
                }
            }
        );
    }

    private openBuiltInEmojiPicker(target: HTMLElement, previewIcon: HTMLElement) {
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
                    target.textContent = "";
                    previewIcon.textContent = "";
                    return;
                }
                const codePoints = emojiCode.split(/[-\s]+/).map(cp => parseInt(cp, 16));
                const selectedEmoji = String.fromCodePoint(...codePoints);
                target.textContent = selectedEmoji;
                previewIcon.textContent = selectedEmoji;
            }
        });
    }
}
