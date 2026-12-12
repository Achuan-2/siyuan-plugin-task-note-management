<script lang="ts">
    import { onMount } from 'svelte';
    import { Constants, Dialog, confirm, getFrontend } from 'siyuan';
    import Form from '@/libs/components/Form';
    import { i18n } from './pluginInstance';
    import { EMAIL_PROVIDERS, EMAIL_TRANSPORTS, SMTP_SECURITY_MODES } from './services/emailNotification';
    import {
        DEFAULT_SETTINGS,
        SETTINGS_FILE,
        PROJECT_DATA_FILE,
        CATEGORIES_DATA_FILE,
        REMINDER_DATA_FILE,
        HABIT_DATA_FILE,
        NOTIFY_DATA_FILE,
        POMODORO_RECORD_DATA_FILE,
        HABIT_GROUP_DATA_FILE,
        STATUSES_DATA_FILE,
    } from './index';
    import type { AudioFileItem } from './index';
    import {
        lsNotebooks,
        pushErrMsg,
        pushMsg,
        removeFile,
        resetDoingAndAbandonedTaskListMarkers,
        restoreTaskListMarkers,
    } from './api';
    import { exportIcsFile, uploadIcsToCloud } from './utils/icsExport';
    import { getIcsReminderVisibility } from './utils/icsReminderVisibility';
    import { importIcsFile } from './utils/icsImport';
    import { syncHolidays } from './utils/icsSubscription';
    import { PomodoroManager } from './components/dataManager/pomodoroManager';
    import { resolveAudioPath, storeAudioFile } from './utils/audioUtils';
    import { getGlobalReminderSkipWeekendMode } from './utils/reminderSkipDate';
    import {
        getGlobalTimedTaskAdvanceReminders,
        normalizeTimedTaskAdvanceReminders,
    } from './utils/timedTaskAdvanceReminder';
    import VipPanel from './components/vip/VipPanel.svelte';
    import SubscriptionPanel from './components/settings/icsSubscriptionPanel.svelte';
    import HelpPanel from './components/settings/HelpPanel.svelte';
    import SettingSubGroup from './components/settings/SettingSubGroup.svelte';
    import { ProjectManager } from './components/dataManager/projectManager';
    import { ProjectSelectorPopup } from './components/dialog/ProjectSelectorPopup';

    export let plugin;
    export let initialGroup: string = '';

    const isMobile = getFrontend().endsWith('mobile');

    // 使用从 index.ts 导入的默认设置
    let settings = { ...DEFAULT_SETTINGS };

    // 笔记本列表
    let notebooks: Array<{ id: string; name: string }> = [];

    // 项目列表
    let projectsList: Array<{ id: string; name: string }> = [];

    // 项目选择器相关变量和函数
    let activeDropdownKey: string | null = null;
    let activePopup: ProjectSelectorPopup | null = null;

    function getProjectNameById(id: string): string {
        if (!id) return i18n('noUnassignedTasksProject') || '无';
        const projectManager = ProjectManager.getInstance(plugin);
        const project = projectManager.getProjectById(id);
        return project ? project.name : i18n('noUnassignedTasksProject') || '无';
    }

    function toggleDropdown(event: MouseEvent, key: string) {
        event.stopPropagation();
        if (activeDropdownKey === key) {
            closeDropdown();
        } else {
            activeDropdownKey = key;
        }
    }

    function closeDropdown() {
        activeDropdownKey = null;
        activePopup = null;
    }

    function mountPopup(node: HTMLElement) {
        const popup = new ProjectSelectorPopup({
            plugin,
            container: node,
            isMultiSelect: false,
            excludeArchived: true,
            includeNoProject: true,
            selectedId: settings.unassignedTasksProjectId,
            onSelect: (projectId: string) => {
                settings.unassignedTasksProjectId = projectId;
                settings = settings;
                closeDropdown();

                // Fire-and-forget: save in background without blocking DOM update
                onChanged({
                    detail: {
                        group: '🗂️' + i18n('projectSettings'),
                        key: 'unassignedTasksProjectId',
                        value: projectId,
                    },
                } as any);
            },
        });
        popup.initialize().then(() => {
            activePopup = popup;
        });

        const clickOutside = (e: MouseEvent) => {
            if (
                !node.contains(e.target as Node) &&
                !(e.target as HTMLElement).closest('.custom-select')
            ) {
                closeDropdown();
            }
        };

        document.addEventListener('click', clickOutside);

        return {
            destroy() {
                document.removeEventListener('click', clickOutside);
            },
        };
    }

    // 音频文件管理（每个声音设置项各自独立维护文件列表）
    let isUploadingAudio = false;
    let isDownloadingAudio = false;
    let audioPreviewEl: HTMLAudioElement | null = null;
    let playingPath: string | null = null; // 当前播放中的音频路径
    let isAudioPlaying = false; // 当前是否处于播放状态

    /** 获取指定 key 的音频文件列表（合并内置声音并过滤已删除项） */
    function getAudioFilesForKey(key: string): { name: string; path: string }[] {
        const userList: AudioFileItem[] = (settings.audioFileLists ?? {})[key] ?? [];
        const defaultList: AudioFileItem[] = (DEFAULT_SETTINGS.audioFileLists ?? {})[key] ?? [];

        const result: AudioFileItem[] = [];
        const processedPath = new Set<string>();

        // 1. 遍历默认列表，保持顺序
        for (const defItem of defaultList) {
            const userEntry = userList.find(i => i.path === defItem.path);
            if (userEntry) {
                result.push(userEntry);
                processedPath.add(defItem.path);
                // 查找替换项（下载到本地的版本）
                const replacement = userList.find(i => i.replaces === defItem.path);
                if (replacement) {
                    result.push(replacement);
                    processedPath.add(replacement.path);
                }
            } else {
                result.push({ ...defItem });
            }
        }

        // 2. 追加完全自定义项
        for (const userItem of userList) {
            if (!processedPath.has(userItem.path)) {
                result.push(userItem);
            }
        }

        return result
            .filter(i => !i.removed)
            .map(item => ({
                name: item.path.split('/').pop()?.split('?')[0] ?? item.path,
                path: item.path,
            }));
    }

    async function uploadAudioFile(file: File) {
        const path = await storeAudioFile(file);
        if (playingPath === path && audioPreviewEl) {
            audioPreviewEl.pause();
            audioPreviewEl = null;
            playingPath = null;
            isAudioPlaying = false;
        }
        await pushMsg(i18n('audioUploadSuccess').replace('${name}', file.name));
        return path;
    }

    async function deleteAudioFileForKey(url: string, key: string) {
        if (!settings.audioFileLists) settings.audioFileLists = {};
        const currentList: AudioFileItem[] = [...(settings.audioFileLists[key] ?? [])];

        // 查找是否已在列表中（含已删除的）
        const index = currentList.findIndex(i => i.path === url);
        if (index > -1) {
            currentList[index].removed = true;
        } else {
            // 如果不在用户列表（说明是默认项），加入并设为 removed
            currentList.push({ path: url, removed: true });
        }

        settings.audioFileLists[key] = currentList;

        // 如果被删除的音频正在试听，停止播放
        if (playingPath === url && audioPreviewEl) {
            audioPreviewEl.pause();
            audioPreviewEl = null;
            playingPath = null;
            isAudioPlaying = false;
        }

        // 如果被删除的音频正是当前选中的，自动切换到列表中第一个可用项（或清空）
        if (settings.audioSelected && settings.audioSelected[key] === url) {
            const remaining = currentList.filter(i => !i.removed);
            if (!settings.audioSelected) settings.audioSelected = {};
            settings.audioSelected[key] = remaining.length > 0 ? remaining[0].path : '';
        }

        settings = settings;
        updateGroupItems();
        await saveSettings();
    }

    async function downloadOnlineAudio(url: string, key: string) {
        if (isDownloadingAudio) return null;
        try {
            isDownloadingAudio = true;
            const fileName = url.split('/').pop()?.split('?')[0] || 'online_audio.mp3';

            await pushMsg(i18n('audioDownloading'));
            const response = await fetch(url);
            if (!response.ok) throw new Error('Download failed');
            const blob = await response.blob();
            const file = new File([blob], fileName, { type: blob.type });

            const localUrl = await storeAudioFile(file);

            // 核心改进：引入 replaces 字段，并确保本地版紧跟在在线版之后以保持排序
            if (!settings.audioFileLists) settings.audioFileLists = {};
            const list: AudioFileItem[] = [...(settings.audioFileLists[key] || [])];

            const onlineIdx = list.findIndex(i => i.path === url);
            if (onlineIdx > -1) {
                list[onlineIdx].removed = true;
                // 在线版之后插入本地版，保持相对顺序
                const localItemIdx = list.findIndex(i => i.path === localUrl);
                if (localItemIdx > -1) {
                    list[localItemIdx].removed = false;
                    list[localItemIdx].replaces = url;
                } else {
                    list.splice(onlineIdx + 1, 0, {
                        path: localUrl,
                        removed: false,
                        replaces: url,
                    });
                }
            } else {
                // 如果是第一次操作此项，插入并标记替换
                list.push({ path: url, removed: true });
                list.push({ path: localUrl, removed: false, replaces: url });
            }
            settings.audioFileLists[key] = list;

            // 3. 更新单选状态（如果当前正选着这个在线版）
            if (settings.audioSelected && settings.audioSelected[key] === url) {
                settings.audioSelected[key] = localUrl;
            }

            await pushMsg(i18n('audioDownloadSuccess'));
            return localUrl;
        } catch (e) {
            console.error("Failed to download audio:", e);
            await pushErrMsg(i18n('audioDownloadFailed'));
            return null;
        } finally {
            isDownloadingAudio = false;
        }
    }

    async function toggleSettingValue(key: string, value: any) {
        if (!settings.audioFileLists) settings.audioFileLists = {};
        if (!settings.audioFileLists[key]) settings.audioFileLists[key] = [];

        // 检查是否是在线链接，如果是则点击时自动下载
        if (typeof value === 'string' && value.startsWith('http')) {
            const localUrl = await downloadOnlineAudio(value, key);
            if (!localUrl) return; // 下载失败则跳过后续操作

            if (!settings.audioSelected) settings.audioSelected = {};
            settings.audioSelected[key] = localUrl;

            settings = settings;
            updateGroupItems();
            saveSettings();
            return; // downloadOnlineAudio 已处理列表状态，此处直接返回
        }

        // 单选模式
        if (!settings.audioSelected) settings.audioSelected = {};
        if (settings.audioSelected[key] === value) {
            settings.audioSelected[key] = ''; // 取消选中
        } else {
            settings.audioSelected[key] = value; // 选中
        }
        settings = settings;
        updateGroupItems();
        saveSettings();
    }

    async function toggleAudio(path: string, volume: number = 1) {
        // 同一音频：切换暂停 / 继续
        if (audioPreviewEl && playingPath === path) {
            if (isAudioPlaying) {
                audioPreviewEl.pause();
                isAudioPlaying = false;
            } else {
                try {
                    await audioPreviewEl.play();
                    isAudioPlaying = true;
                } catch (error) {
                    console.warn('[AudioUtils] Failed to resume audio:', path, error);
                    isAudioPlaying = false;
                    await pushErrMsg(i18n('audioLoadFailed'));
                }
            }
            return;
        }
        // 不同音频：停止当前，播放新的
        if (audioPreviewEl) {
            audioPreviewEl.pause();
            audioPreviewEl = null;
        }

        playingPath = null;
        isAudioPlaying = false;
        try {
            const resolvedUrl = await resolveAudioPath(path);
            const audio = new Audio(resolvedUrl);
            audio.volume = Math.max(0, Math.min(1, volume));
            await audio.play();
            audio.addEventListener('ended', () => {
                isAudioPlaying = false;
                playingPath = null;
            });
            audioPreviewEl = audio;
            playingPath = path;
            isAudioPlaying = true;
        } catch (error) {
            console.warn('[AudioUtils] Failed to preview audio:', path, error);
            await pushErrMsg(i18n('audioLoadFailed'));
        }
    }

    function handleAudioUploadInput(event: Event, settingKey: string) {
        const input = event.target as HTMLInputElement;
        const files = Array.from(input.files || []);
        if (files.length === 0) return;
        isUploadingAudio = true;
        Promise.all(
            files.map(async f => {
                try {
                    return await uploadAudioFile(f);
                } catch (e) {
                    console.error("Failed to upload audio:", f.name, e);
                    await pushErrMsg(i18n("audioFileUploadFailed", { name: String(f.name) }));
                    return null;
                }
            })
        )
            .then(urls => {
                const validUrls = urls.filter(Boolean) as string[];
                if (!settings.audioFileLists) settings.audioFileLists = {};
                const list: AudioFileItem[] = settings.audioFileLists[settingKey] || [];
                for (const url of validUrls) {
                    const existing = list.find(i => i.path === url);
                    if (existing) {
                        existing.removed = false;
                    } else {
                        list.push({ path: url, removed: false });
                    }
                }
                // 自动选中第一个上传的文件
                if (validUrls.length > 0) {
                    const firstUrl = validUrls[0];
                    if (!settings.audioSelected) settings.audioSelected = {};
                    settings.audioSelected[settingKey] = firstUrl;
                }
                settings.audioFileLists[settingKey] = list;
                settings = settings;
                updateGroupItems();
                saveSettings();
            })
            .catch(() => {})
            .finally(() => {
                isUploadingAudio = false;
            });
        input.value = '';
    }

    /** 声音key → 音量设置key 映射表 */
    const SOUND_VOLUME_MAP: Record<string, keyof typeof settings> = {
        pomodoroWorkSound: 'workVolume',
        pomodoroBreakSound: 'breakVolume',
        pomodoroLongBreakSound: 'longBreakVolume',
        pomodoroWorkEndSound: 'workEndVolume',
        pomodoroBreakEndSound: 'breakEndVolume',
        randomRestSounds: 'randomRestVolume',
        randomRestEndSound: 'randomRestEndVolume',
        taskCompleteSound: 'taskCompleteVolume',
    };

    /** 获取音频条目对应的试听音量 */
    function getItemVolume(soundKey: string): number {
        const volKey = SOUND_VOLUME_MAP[soundKey];
        if (!volKey) return 1;
        return (settings[volKey] as number) ?? 1;
    }

    interface ISettingSubGroup {
        name: string;
        items: ISettingItem[];
    }

    interface ISettingGroup {
        name: string;
        icon: string;
        items?: ISettingItem[];
        subGroups?: ISettingSubGroup[];
    }

    export const useShell = async (cmd: 'showItemInFolder' | 'openPath', filePath: string) => {
        try {
            const { ipcRenderer } = window.require('electron');
            ipcRenderer.send(Constants.SIYUAN_CMD, {
                cmd,
                filePath: filePath,
            });
        } catch (error) {
            await pushErrMsg(i18n('openFolderNotSupported'));
        }
    };

    // 定义设置分组
    let groups: ISettingGroup[] = [
        {
            name: '👑VIP',
            icon: 'iconTNVip',
            items: [], // 使用 VipPanel 组件渲染
        },
        {
            name: i18n('sidebarAndTopbarSettings'),
            icon: 'iconTNComponents',
            subGroups: [
                {
                    name: i18n('subGroupSidebar'),
                    items: [
                        {
                            key: 'enableReminderDock',
                            value: settings.enableReminderDock,
                            type: 'checkbox',
                            title: i18n('enableReminderDock'),
                            description: i18n('enableReminderDockDesc'),
                        },
                        {
                            key: 'enableProjectDock',
                            value: settings.enableProjectDock,
                            type: 'checkbox',
                            title: i18n('enableProjectDock'),
                            description: i18n('enableProjectDockDesc'),
                        },
                        {
                            key: 'enableHabitDock',
                            value: settings.enableHabitDock,
                            type: 'checkbox',
                            title: i18n('enableHabitDock'),
                            description: i18n('enableHabitDockDesc'),
                        },
                        {
                            key: 'enableCalendarDock',
                            value: settings.enableCalendarDock,
                            type: 'checkbox',
                            title: i18n('enableCalendarDock'),
                            description: i18n('enableCalendarDockDesc'),
                        },
                    ],
                },
                {
                    name: i18n('subGroupSidebarBadge'),
                    items: [
                        {
                            key: 'enableDockBadge',
                            value: settings.enableDockBadge,
                            type: 'checkbox',
                            title: i18n('enableDockBadge'),
                            description: i18n('enableDockBadgeDesc'),
                        },
                        {
                            key: 'enableReminderDockBadge',
                            value: settings.enableReminderDockBadge,
                            type: 'checkbox',
                            title: i18n('enableReminderDockBadge'),
                            description: i18n('enableReminderDockBadgeDesc'),
                        },
                        {
                            key: 'enableProjectDockBadge',
                            value: settings.enableProjectDockBadge,
                            type: 'checkbox',
                            title: i18n('enableProjectDockBadge'),
                            description: i18n('enableProjectDockBadgeDesc'),
                        },
                        {
                            key: 'enableHabitDockBadge',
                            value: settings.enableHabitDockBadge,
                            type: 'checkbox',
                            title: i18n('enableHabitDockBadge'),
                            description: i18n('enableHabitDockBadgeDesc'),
                        },
                    ],
                },
                {
                    name: i18n('subGroupTopbar'),
                    items: [
                        {
                            key: 'enableCalendarTopBar',
                            value: settings.enableCalendarTopBar,
                            type: 'checkbox',
                            title: i18n('enableCalendarTopBar'),
                            description: i18n('enableCalendarTopBarDesc'),
                        },
                        {
                            key: 'enablePomodoroTopBar',
                            value: settings.enablePomodoroTopBar,
                            type: 'checkbox',
                            title: i18n('enablePomodoroTopBar'),
                            description: i18n('enablePomodoroTopBarDesc'),
                        },
                    ],
                },
            ],
        },
        {
            name: i18n('mobileSettings'),
            icon: 'iconTNMobile',
            subGroups: [
                {
                    name: i18n('subGroupMobile'),
                    items: [
                        {
                            key: 'enableMobileTaskShortcut',
                            value: settings.enableMobileTaskShortcut,
                            type: 'checkbox',
                            title: i18n('enableMobileTaskShortcut'),
                            description: i18n('enableMobileTaskShortcutDesc'),
                        },
                        {
                            key: 'mobileTaskShortcutBadgeMode',
                            value: settings.mobileTaskShortcutBadgeMode || 'separate',
                            type: 'select',
                            title: i18n('mobileTaskShortcutBadgeMode') || '快捷按钮计数显示方式',
                            description: i18n('mobileTaskShortcutBadgeModeDesc') || '设置手机端快捷按钮如何显示今日待办任务数与待打卡习惯数',
                            options: {
                                merged: i18n('mobileTaskShortcutBadgeMerged') || '合并显示（任务数 + 习惯数）',
                                separate: i18n('mobileTaskShortcutBadgeSeparate') || '单独显示（任务与习惯两个徽标）',
                            },
                        },
                        {
                            key: 'mobileTaskShortcutPosition',
                            value: settings.mobileTaskShortcutPosition || 'right',
                            type: 'select',
                            title: i18n('mobileTaskShortcutPosition') || '快捷按钮默认位置',
                            description: i18n('mobileTaskShortcutPositionDesc') || '设置手机端任务快捷按钮的默认停靠位置（靠右或靠左贴边半显）',
                            options: {
                                right: i18n('mobileTaskShortcutPosRight') || '右侧（靠边半显）',
                                left: i18n('mobileTaskShortcutPosLeft') || '左侧（靠边半显）',
                            },
                        },
                    ],
                },
            ],
        },
        {
            name: i18n('taskSettings') || '📋任务设置',
            icon: 'iconTNTodoList',
            subGroups: [
                {
                    name: i18n('subGroupTaskDateDetection'),
                    items: [
                        {
                            key: 'autoDetectDateTime',
                            value: settings.autoDetectDateTime,
                            type: 'checkbox',
                            title: i18n('autoDetectDateTime'),
                            description: i18n('autoDetectDateTimeDesc'),
                        },
                        {
                            key: 'removeDateAfterDetection',
                            value: settings.removeDateAfterDetection || 'all',
                            type: 'select',
                            title: i18n('removeDateAfterDetection'),
                            description: i18n('removeDateAfterDetectionDesc'),
                            options: {
                                none: i18n('removeNone') || '不去除',
                                date: i18n('removeDateOnly') || '仅去除日期',
                                all: i18n('removeDateAndTime') || '去除日期和时间',
                            },
                        },
                        {
                            key: 'singleDateDefaultRole',
                            value: settings.singleDateDefaultRole || 'deadline',
                            type: 'select',
                            title: i18n('singleDateDefaultRole') || '单日期默认识别为',
                            description:
                                i18n('singleDateDefaultRoleDesc') ||
                                '标题只有一个日期且没有开始/截止关键词时，选择默认填入开始日期还是截止日期。',
                            options: {
                                deadline: i18n('singleDateDefaultRoleDeadline') || '截止日期',
                                start: i18n('singleDateDefaultRoleStart') || '开始日期',
                            },
                        },
                        {
                            key: 'quickReminderTitlePasteAutoDetect',
                            value: settings.quickReminderTitlePasteAutoDetect !== false,
                            type: 'checkbox',
                            title:
                                i18n('quickReminderTitlePasteAutoDetect') || '任务编辑弹窗标题粘贴自动识别',
                            description:
                                i18n('quickReminderTitlePasteAutoDetectDesc') ||
                                '开启后，在任务编辑弹窗标题中粘贴文本时自动识别日期时间；仍可在弹窗内临时关闭',
                        },
                    ],
                },
                {
                    name: i18n('subGroupTaskOverdue'),
                    items: [
                        {
                            key: 'treatStartDateOnlyAsOverdue',
                            value: settings.treatStartDateOnlyAsOverdue,
                            type: 'checkbox',
                            title: i18n('treatStartDateOnlyAsOverdue') || '只有开始日期任务默认视为过期',
                            description:
                                i18n('treatStartDateOnlyAsOverdueDesc') ||
                                '开启后，只有开始日期且无截止日期的未完成任务，在当前日期超过开始日期时显示为过期；关闭后显示为已开始天数。',
                        },
                    ],
                },
                {
                    name: i18n('subGroupTaskCardStyle'),
                    items: [
                        {
                            key: 'taskPriorityDisplayStyle',
                            value: settings.taskPriorityDisplayStyle || 'background',
                            type: 'select',
                            title: i18n('taskPriorityDisplayStyle') || '任务卡片优先级显示样式',
                            description:
                                i18n('taskPriorityDisplayStyleDesc') ||
                                '选择优先级颜色显示在任务卡片背景上，或仅显示在任务复选框边框上。',
                            options: {
                                background: i18n('taskPriorityDisplayStyleBackground') || '背景色显示',
                                checkboxBorder:
                                    i18n('taskPriorityDisplayStyleCheckboxBorder') || '复选框边框颜色显示',
                            },
                        },
                        {
                            key: 'showTaskCardDocumentTitle',
                            value: settings.showTaskCardDocumentTitle !== false,
                            type: 'checkbox',
                            title: i18n('showTaskCardDocumentTitle') || '任务卡片显示文档标题',
                            description:
                                i18n('showTaskCardDocumentTitleDesc') ||
                                '开启后，绑定到非文档块的任务卡片会显示该块所属文档标题。',
                        },
                        {
                            key: 'checkboxActionForSpanningAndDessert',
                            value: settings.checkboxActionForSpanningAndDessert || 'global',
                            type: 'select',
                            title:
                                i18n('checkboxActionForSpanningAndDessert') ||
                                '跨天/每日可做任务复选框行为',
                            description:
                                i18n('checkboxActionForSpanningAndDessertDesc') ||
                                '点击复选框时，跨天任务和每日可做任务标记为今日已完成还是整体完成，默认整体完成。',
                            options: {
                                global: i18n('checkboxActionGlobal') || '整体完成',
                                today: i18n('checkboxActionToday') || '今日已完成',
                            },
                        },
                    ],
                },
                {
                    name: i18n('subGroupTaskReminderRules'),
                    items: [
                        {
                            key: 'reminderSkipWeekendMode',
                            value: getGlobalReminderSkipWeekendMode(settings),
                            type: 'select',
                            title: i18n('reminderSkipWeekends') || '任务提醒跳过周末',
                            description:
                                i18n('reminderSkipWeekendsDesc') ||
                                '可选择跳过周六周日、仅周六、仅周日或不跳过；单个任务可在任务编辑弹窗单独覆盖。',
                            options: {
                                saturdaySunday:
                                    i18n('reminderSkipWeekendSaturdaySunday') || '跳过周六和周日',
                                saturday: i18n('reminderSkipWeekendSaturday') || '仅跳过周六',
                                sunday: i18n('reminderSkipWeekendSunday') || '仅跳过周日',
                                none: i18n('reminderSkipWeekendNone') || '不跳过',
                            },
                        },
                        {
                            key: 'reminderSkipHolidays',
                            value: String(settings.reminderSkipHolidays === true),
                            type: 'select',
                            title: i18n('reminderSkipHolidays') || '任务提醒跳过节假日',
                            description:
                                i18n('reminderSkipHolidaysDesc') ||
                                '仅对重复任务，以及同时横跨节假日和非节假日的跨天任务生效；单个任务可在任务编辑弹窗单独覆盖。',
                            options: {
                                true: i18n('reminderSkipHolidaysYes') || '跳过节假日',
                                false: i18n('reminderSkipWeekendNone') || '不跳过',
                            },
                        },
                        {
                            key: 'timedTaskAdvanceReminders',
                            value: getGlobalTimedTaskAdvanceReminders(settings),
                            type: 'multiselect',
                            direction: 'row',
                            title: i18n('timedTaskAdvanceReminders'),
                            description: i18n('timedTaskAdvanceRemindersDesc'),
                            options: {
                                '5m': i18n('advanceReminder5m'),
                                '15m': i18n('advanceReminder15m'),
                                '30m': i18n('advanceReminder30m'),
                                '1h': i18n('advanceReminder1h'),
                                '2h': i18n('advanceReminder2h'),
                                '1d': i18n('advanceReminder1d'),
                                '2d': i18n('advanceReminder2d'),
                                '3d': i18n('advanceReminder3d'),
                                '1w': i18n('advanceReminder1w'),
                            },
                        },
                    ],
                },
                {
                    name: i18n('subGroupTaskAudio') || '任务与习惯完成音效',
                    items: [
                        {
                            key: 'taskCompleteSoundEnabled',
                            value: settings.taskCompleteSoundEnabled !== false,
                            type: 'checkbox',
                            title: i18n('taskCompleteSoundEnabled') || '开启任务与习惯完成音效',
                            description: i18n('taskCompleteSoundEnabledDesc') || '勾选完成任务或完成习惯打卡时播放音效提示',
                        },
                        {
                            key: 'taskCompleteVolume',
                            value: settings.taskCompleteVolume ?? 1,
                            type: 'slider',
                            title: i18n('taskCompleteVolume') || '完成音效音量',
                            description: i18n('taskCompleteVolumeDesc') || '单独设置任务与习惯打卡完成提示音的音量大小，范围0-1',
                            slider: { min: 0, max: 1, step: 0.1 },
                        },
                        {
                            key: 'taskCompleteSound',
                            value: settings.audioSelected?.taskCompleteSound || '',
                            type: 'custom-audio',
                            title: i18n('taskCompleteSound') || '完成音效',
                            description: i18n('taskCompleteSoundDesc') || '选择或上传完成任务或习惯打卡时播放的音效文件',
                        },
                    ],
                },
            ],
        },
        {
            name: i18n('habitCheckinSettings') || '✅习惯打卡设置',
            icon: 'iconTNHabit',
            subGroups: [
                {
                    name: i18n('subGroupHabitSync'),
                    items: [
                        {
                            key: 'habitMemoSyncTemplate',
                            value: settings.habitMemoSyncTemplate,
                            type: 'textarea',
                            title: i18n('habitMemoSyncTemplate') || '同步块模板',
                            description:
                                i18n('habitMemoSyncTemplateDesc') ||
                                '用于习惯打卡同步到块的 Markdown 模板。支持变量：${date}、${time}、${dateTime}、${habitName}、${habitCheckinEmoji}、${habitCheckinMeaning}、${habitMemo}。清空后使用默认模板。',
                            placeholder: DEFAULT_SETTINGS.habitMemoSyncTemplate,
                            direction: 'row',
                        },
                    ],
                },
            ],
        },
        {
            name: i18n('notificationReminder'),
            icon: 'iconTNNotification',
            subGroups: [
                {
                    name: i18n('subGroupDailySummary'),
                    items: [
                        {
                            key: 'dailyNotificationTime',
                            value: settings.dailyNotificationTime,
                            type: 'textinput',
                            placeholder: '09:00',
                            title: i18n('dailyNotificationTime'),
                            description: i18n('dailyNotificationTimeDesc'),
                        },
                        {
                            key: 'dailyNotificationEnabled',
                            value: settings.dailyNotificationEnabled,
                            type: 'checkbox',
                            title: i18n('dailyNotificationEnabled'),
                            description: i18n('dailyNotificationEnabledDesc'),
                        },
                    ],
                },
                {
                    name: i18n('subGroupNotificationSound'),
                    items: [
                        {
                            key: 'notificationSound',
                            value: settings.audioSelected?.notificationSound || '',
                            type: 'custom-audio',
                            title: i18n('notificationSoundSetting'),
                            description: i18n('notificationSoundDesc'),
                        },
                    ],
                },
                {
                    name: i18n('subGroupNotificationMethod'),
                    items: [
                        {
                            key: 'reminderSystemNotification',
                            value: settings.reminderSystemNotification,
                            type: 'checkbox',
                            title: i18n('reminderSystemNotification'),
                            description: i18n('reminderSystemNotificationDesc'),
                        },
                        {
                            key: 'showInternalNotification',
                            value: settings.showInternalNotification,
                            type: 'checkbox',
                            title: i18n('showInternalNotification'),
                            description: i18n('showInternalNotificationDesc'),
                        },
                    ],
                },
                {
                    name: i18n('subGroupWebhookNotification'),
                    items: [
                        {
                            key: 'reminderWebhookEnabled',
                            value: settings.reminderWebhookEnabled,
                            type: 'checkbox',
                            title: i18n('reminderWebhookEnabled') || '启用 Webhook 通知',
                            description:
                                i18n('reminderWebhookEnabledDesc') ||
                                '由思源内核后台发送任务、习惯和每日汇总 Webhook，无需打开页面。思源服务需保持运行。',
                        },
                        {
                            key: 'reminderWebhookJsonType',
                            value: settings.reminderWebhookJsonType,
                            type: 'select',
                            title: i18n('reminderWebhookJsonType') || 'Webhook JSON 类型',
                            description:
                                i18n('reminderWebhookJsonTypeDesc') ||
                                '选择预设 JSON 格式；选择自定义时可手动编辑 JSON 请求体。',
                            options: {
                                feishu: i18n('webhookJsonTypeFeishu') || '飞书',
                                wecom: i18n('webhookJsonTypeWecom') || '企业微信',
                                custom: i18n('webhookJsonTypeCustom') || '自定义',
                            },
                        },
                        {
                            key: 'reminderWebhookJsonTemplate',
                            value: settings.reminderWebhookJsonTemplate,
                            type: 'textarea',
                            title: i18n('reminderWebhookJsonTemplate') || 'Webhook JSON 格式',
                            description:
                                i18n('reminderWebhookJsonTemplateDesc') ||
                                '选择自定义时生效。变量: ${title} 和 ${message}；清空后使用默认飞书 text 消息格式。',
                            direction: 'row',
                        },
                        {
                            key: 'reminderWebhookUrl',
                            value: settings.reminderWebhookUrl,
                            type: 'textinput',
                            placeholder: 'https://example.com/webhook',
                            title: i18n('reminderWebhookUrl') || 'Webhook 地址',
                            description:
                                i18n('reminderWebhookUrlDesc') || '开启 Webhook 通知后对指定URL进行通知。',
                        },
                        {
                            key: 'testWebhook',
                            value: '',
                            type: 'button',
                            title: i18n('testWebhook') || '测试 Webhook',
                            description: i18n('testWebhookDesc') || '发送一条测试 Webhook 消息以验证配置。',
                            button: {
                                label: i18n('test') || '测试',
                                callback: async () => {
                                    if (!settings.reminderWebhookUrl) {
                                        await pushErrMsg(
                                            i18n('webhookUrlRequired') || '请先填写 Webhook 地址'
                                        );
                                        return;
                                    }
                                    await pushMsg(i18n('webhookTesting') || '正在发送测试 Webhook...');
                                    try {
                                        const success = await plugin.sendTestWebhook(
                                            settings.reminderWebhookUrl,
                                            settings.reminderWebhookJsonTemplate,
                                            settings.reminderWebhookJsonType
                                        );
                                        if (success) {
                                            await pushMsg(
                                                i18n('webhookTestSuccess') || 'Webhook 测试成功！'
                                            );
                                        } else {
                                            await pushErrMsg(
                                                i18n('webhookTestFailed') || 'Webhook 测试失败'
                                            );
                                        }
                                    } catch (error: any) {
                                        console.error("Webhook test exception:", error);
                                        await pushErrMsg(
                                            (i18n('webhookTestFailed') || 'Webhook 测试失败') +
                                                ': ' +
                                                (error.message || String(error))
                                        );
                                    }
                                },
                            },
                        },
                    ],
                },
                {
                    name: i18n('subGroupEmailNotification'),
                    items: [
                        {
                            key: 'reminderEmailEnabled',
                            value: settings.reminderEmailEnabled,
                            type: 'checkbox',
                            title: i18n('reminderEmailEnabled'),
                            description: i18n('reminderEmailEnabledDesc'),
                        },
                        {
                            key: 'reminderEmailTransport',
                            value: settings.reminderEmailTransport,
                            type: 'select',
                            title: i18n('reminderEmailTransport'),
                            description: i18n('reminderEmailTransportDesc'),
                            options: { smtp: i18n('emailTransportSmtp'), api: i18n('emailTransportApi') },
                        },
                        {
                            key: 'reminderEmailSmtpHost',
                            value: settings.reminderEmailSmtpHost,
                            type: 'textinput',
                            title: i18n('reminderEmailSmtpHost'),
                            description: i18n('reminderEmailSmtpHostDesc'),
                            placeholder: 'smtp.qq.com',
                        },
                        {
                            key: 'reminderEmailSmtpPort',
                            value: settings.reminderEmailSmtpPort,
                            type: 'number',
                            title: i18n('reminderEmailSmtpPort'),
                            description: i18n('reminderEmailSmtpPortDesc'),
                        },
                        {
                            key: 'reminderEmailSmtpSecurity',
                            value: settings.reminderEmailSmtpSecurity,
                            type: 'select',
                            title: i18n('reminderEmailSmtpSecurity'),
                            description: i18n('reminderEmailSmtpSecurityDesc'),
                            options: { tls: 'SSL/TLS', starttls: 'STARTTLS' },
                        },
                        {
                            key: 'reminderEmailSmtpUser',
                            value: settings.reminderEmailSmtpUser,
                            type: 'textinput',
                            title: i18n('reminderEmailSmtpUser'),
                            description: i18n('reminderEmailSmtpUserDesc'),
                        },
                        {
                            key: 'reminderEmailSmtpPassword',
                            value: settings.reminderEmailSmtpPassword,
                            type: 'password',
                            title: i18n('reminderEmailSmtpPassword'),
                            description: i18n('reminderEmailSmtpPasswordDesc'),
                        },
                        {
                            key: 'reminderEmailProvider',
                            value: settings.reminderEmailProvider,
                            type: 'select',
                            title: i18n('reminderEmailProvider'),
                            description: i18n('reminderEmailProviderDesc'),
                            options: {
                                smtp2go: 'SMTP2GO',
                                resend: 'Resend',
                                custom: i18n('emailProviderCustom'),
                            },
                        },
                        {
                            key: 'reminderEmailApiUrl',
                            value: settings.reminderEmailApiUrl,
                            type: 'textinput',
                            title: i18n('reminderEmailApiUrl'),
                            description: i18n('reminderEmailApiUrlDesc'),
                            placeholder: 'https://example.com/emails',
                        },
                        {
                            key: 'reminderEmailApiKey',
                            value: settings.reminderEmailApiKey,
                            type: 'password',
                            title: i18n('reminderEmailApiKey'),
                            description: i18n('reminderEmailApiKeyDesc'),
                        },
                        {
                            key: 'reminderEmailFrom',
                            value: settings.reminderEmailFrom,
                            type: 'textinput',
                            title: i18n('reminderEmailFrom'),
                            description: i18n('reminderEmailFromDesc'),
                            placeholder: 'sender@example.com',
                        },
                        {
                            key: 'reminderEmailTo',
                            value: settings.reminderEmailTo,
                            type: 'textinput',
                            title: i18n('reminderEmailTo'),
                            description: i18n('reminderEmailToDesc'),
                            placeholder: 'recipient@example.com',
                        },
                        {
                            key: 'testEmail',
                            value: '',
                            type: 'button',
                            title: i18n('testEmail'),
                            description: i18n('testEmailDesc'),
                            button: {
                                label: i18n('test'),
                                callback: async () => {
                                    await pushMsg(i18n('emailTesting'));
                                    try {
                                        await plugin.sendTestEmail(settings);
                                        await pushMsg(i18n('emailTestSuccess'));
                                    } catch (error: any) {
                                        const code = error?.message || 'emailDeliveryFailed';
                                        const detail = code.startsWith('email') ? i18n(code) : code;
                                        await pushErrMsg(`${i18n('emailTestFailed')}: ${detail}`);
                                    }
                                },
                            },
                        },
                    ],
                },
            ],
        },
        {
            name: i18n('calendarSettings'),
            icon: 'iconTNCalendar',
            subGroups: [
                {
                    name: i18n('subGroupCalendarDisplay'),
                    items: [
                        {
                            key: 'weekStartDay',
                            // For select UI, use string values so they match option keys in the DOM
                            value: String(settings.weekStartDay),
                            type: 'select',
                            title: i18n('weekStartDay'),
                            description: i18n('weekStartDayDesc'),
                            options: {
                                0: i18n('sunday'),
                                1: i18n('monday'),
                                2: i18n('tuesday'),
                                3: i18n('wednesday'),
                                4: i18n('thursday'),
                                5: i18n('friday'),
                                6: i18n('saturday'),
                            },
                        },
                        {
                            key: 'calendarMultiDaysCount',
                            value: settings.calendarMultiDaysCount ?? 3,
                            type: 'number',
                            title: i18n('calendarMultiDaysCount') || '多天视图天数',
                            description:
                                i18n('calendarMultiDaysCountDesc') || '设置多天视图显示的天数，默认为3天',
                        },
                        {
                            key: 'calendarShowLunar',
                            value: settings.calendarShowLunar, // Default true
                            type: 'checkbox',
                            title: i18n('calendarShowLunar'),
                            description: i18n('calendarShowLunarDesc'),
                        },
                        {
                            key: 'calendarShowHoliday',
                            value: settings.calendarShowHoliday,
                            type: 'checkbox',
                            title: i18n('calendarShowHoliday'),
                            description: i18n('calendarShowHolidayDesc'),
                        },
                        {
                            key: 'calendarShowCategoryAndProject',
                            value: settings.calendarShowCategoryAndProject,
                            type: 'checkbox',
                            title: i18n('calendarShowCategoryAndProject'),
                            description: i18n('calendarShowCategoryAndProjectDesc'),
                        },
                    ],
                },
                {
                    name: i18n('subGroupCalendarHoliday'),
                    items: [
                        {
                            key: 'calendarHolidayIcsUrl',
                            value: settings.calendarHolidayIcsUrl,
                            type: 'textinput',
                            title: i18n('calendarHolidayIcsUrl'),
                            description: i18n('calendarHolidayIcsUrlDesc'),
                        },
                        {
                            key: 'updateHoliday',
                            value: '',
                            type: 'button',
                            title: i18n('updateHoliday'),
                            description: i18n('updateHolidayDesc'),
                            button: {
                                label: i18n('updateHoliday'),
                                callback: async () => {
                                    await pushMsg(i18n('updatingHoliday'));
                                    const success = await syncHolidays(
                                        plugin,
                                        settings.calendarHolidayIcsUrl
                                    );
                                    if (success) {
                                        await pushMsg(i18n('holidayUpdateSuccess'));
                                        window.dispatchEvent(new CustomEvent('reminderUpdated'));
                                    } else {
                                        await pushErrMsg(i18n('holidayUpdateFailed'));
                                    }
                                },
                            },
                        },
                    ],
                },
                {
                    name: i18n('subGroupCalendarTimeRange'),
                    items: [
                        {
                            key: 'dayStartTime',
                            value: settings.dayStartTime,
                            type: 'textinput',
                            title: i18n('dayStartTime'),
                            description: i18n('dayStartTimeDesc'),
                            placeholder: '08:00',
                        },
                        {
                            key: 'todayStartTime',
                            value: settings.todayStartTime,
                            type: 'textinput',
                            title: i18n('todayStart'),
                            description: i18n('todayStartDesc'),
                            placeholder: '03:00',
                        },
                        {
                            key: 'calendarCollapseTimeRange',
                            value: settings.calendarCollapseTimeRange,
                            type: 'checkbox',
                            title: i18n('calendarCollapseTimeRange') || '折叠非工作时间段',
                            description: i18n('calendarCollapseTimeRangeDesc') || '折叠日历视图中的睡眠/非工作时段以节省空间（仅在周视图和日视图生效）',
                        },
                        {
                            key: 'calendarCollapseStartTime',
                            value: settings.calendarCollapseStartTime,
                            type: 'textinput',
                            title: i18n('calendarCollapseStartTime') || '折叠开始时间',
                            description: i18n('calendarCollapseStartTimeDesc') || '折叠时段开始时间，例如 03:00',
                            placeholder: '03:00',
                        },
                        {
                            key: 'calendarCollapseEndTime',
                            value: settings.calendarCollapseEndTime,
                            type: 'textinput',
                            title: i18n('calendarCollapseEndTime') || '折叠结束时间',
                            description: i18n('calendarCollapseEndTimeDesc') || '折叠时段结束时间，例如 08:00',
                            placeholder: '08:00',
                        },
                    ],
                },
            ],
        },
        {
            name: '🗂️' + (i18n('projectSettings') || '项目设置'),
            icon: 'iconTNProject',
            subGroups: [
                {
                    name: i18n('subGroupProjectKanban'),
                    items: [
                        {
                            key: 'projectKanbanShowCompletedSubtasks',
                            value: settings.projectKanbanShowCompletedSubtasks,
                            type: 'checkbox',
                            title: i18n('showCompletedSubtasks') || '显示已完成子任务',
                            description:
                                i18n('projectKanbanShowCompletedSubtasksDesc') ||
                                '作为所有项目看板的默认值；修改后会同步 to 现有项目，新建项目也会沿用。单个项目可在看板显示设置中覆盖。',
                        },
                        {
                            key: 'projectKanbanShowTaskCategories',
                            value: settings.projectKanbanShowTaskCategories,
                            type: 'checkbox',
                            title: i18n('showTaskCategories') || '显示任务分类',
                            description:
                                i18n('projectKanbanShowTaskCategoriesDesc') ||
                                '作为所有项目看板的默认值；修改后会同步 to 现有项目，新建项目也会沿用。单个项目可在看板显示设置中覆盖。',
                        },
                        {
                            key: 'projectKanbanClipTitleToOneLine',
                            value: settings.projectKanbanClipTitleToOneLine,
                            type: 'checkbox',
                            title: i18n('clipTitleToOneLine') || '标题限制一行显示',
                            description:
                                i18n('projectKanbanClipTitleToOneLineDesc') ||
                                '作为所有项目看板的默认值；修改后会同步 to 现有项目，新建项目也会沿用。单个项目可在看板显示设置中覆盖。',
                        },
                    ],
                },
                {
                    name: i18n('subGroupProjectList'),
                    items: [
                        {
                            key: 'unassignedTasksProjectId',
                            value: settings.unassignedTasksProjectId,
                            type: 'project-selector',
                            title: i18n('unassignedTasksProjectId') || '无项目的任务归属项目',
                            description:
                                i18n('unassignedTasksProjectIdDesc') ||
                                '没有指定项目的任务将默认归属于此项目',
                            options: {},
                        },
                        {
                            key: 'openGlobalProjectStatusDialog',
                            value: '',
                            type: 'button',
                            title: i18n('globalKanbanStatuses') || '全局项目默认状态',
                            description:
                                i18n('globalKanbanStatusesDesc') ||
                                '用于配置新建项目默认看板状态。支持自定义名称、图标、颜色与排序。',
                            button: {
                                label: i18n('edit') || '编辑',
                                callback: async () => {
                                    try {
                                        const { GlobalProjectStatusDialog } = await import(
                                            './components/dialog/GlobalProjectStatusDialog'
                                        );
                                        const dialog = new GlobalProjectStatusDialog(plugin, async () => {
                                            const loadedSettings = await plugin.loadSettings(true);
                                            settings = { ...loadedSettings };
                                            updateGroupItems();
                                        });
                                        await dialog.show();
                                    } catch (error) {
                                        console.error("Failed to open global project status configuration:", error);
                                        await pushErrMsg(
                                            i18n('openModifyDialogFailed') || '打开配置对话框失败'
                                        );
                                    }
                                },
                            },
                        },
                    ],
                },
            ],
        },
        {
            name: i18n('summarySettings') || '📋任务摘要设置',
            icon: 'iconTNTaskSummary',
            subGroups: [
                {
                    name: i18n('subGroupSummaryContent'),
                    items: [
                        {
                            key: 'showPomodoroInSummary',
                            value: settings.showPomodoroInSummary,
                            type: 'checkbox',
                            title: i18n('showPomodoroInSummary'),
                            description: i18n('showPomodoroInSummaryDesc'),
                        },
                        {
                            key: 'showHabitInSummary',
                            value: settings.showHabitInSummary,
                            type: 'checkbox',
                            title: i18n('showHabitInSummary'),
                            description: i18n('showHabitInSummaryDesc'),
                        },
                        {
                            key: 'showTaskNotesInSummary',
                            value: settings.showTaskNotesInSummary,
                            type: 'checkbox',
                            title: i18n('showTaskNotesInSummary'),
                            description: i18n('showTaskNotesInSummaryDesc'),
                        },
                        {
                            key: 'showHabitNotesInSummary',
                            value: settings.showHabitNotesInSummary,
                            type: 'checkbox',
                            title: i18n('showHabitNotesInSummary'),
                            description: i18n('showHabitNotesInSummaryDesc'),
                        },
                    ],
                },
            ],
        },
        {
            name: '✅' + i18n('taskNoteSettings'),
            icon: 'iconTNTaskNote',
            subGroups: [
                {
                    name: i18n('subGroupTaskNoteDoc'),
                    items: [
                        {
                            key: 'newDocNotebook',
                            value: settings.newDocNotebook,
                            type: 'select',
                            title: i18n('newDocNotebook'),
                            description: i18n('newDocNotebookDesc'),
                            options: notebooks.reduce(
                                (acc, notebook) => {
                                    acc[notebook.id] = notebook.name;
                                    return acc;
                                },
                                {} as { [key: string]: string }
                            ),
                        },
                        {
                            key: 'newDocPath',
                            value: settings.newDocPath,
                            type: 'textinput',
                            title: i18n('newDocPath'),
                            description: i18n('newDocPathDesc'),
                        },
                    ],
                },
                {
                    name: i18n('subGroupTaskNoteHeading'),
                    items: [
                        {
                            key: 'groupDefaultHeadingLevel',
                            value: settings.groupDefaultHeadingLevel,
                            type: 'select',
                            title: i18n('groupDefaultHeadingLevel'),
                            description: i18n('groupDefaultHeadingLevelDesc'),
                            options: {
                                1: '1',
                                2: '2',
                                3: '3',
                                4: '4',
                                5: '5',
                                6: '6',
                            },
                        },
                        {
                            key: 'milestoneDefaultHeadingLevel',
                            value: settings.milestoneDefaultHeadingLevel,
                            type: 'select',
                            title: i18n('milestoneDefaultHeadingLevel'),
                            description: i18n('milestoneDefaultHeadingLevelDesc'),
                            options: {
                                1: '1',
                                2: '2',
                                3: '3',
                                4: '4',
                                5: '5',
                                6: '6',
                            },
                        },
                        {
                            key: 'defaultHeadingLevel',
                            value: settings.defaultHeadingLevel,
                            type: 'select',
                            title: i18n('defaultHeadingLevel'),
                            description: i18n('defaultHeadingLevelDesc'),
                            options: {
                                1: '1',
                                2: '2',
                                3: '3',
                                4: '4',
                                5: '5',
                                6: '6',
                            },
                        },
                        {
                            key: 'defaultHeadingPosition',
                            value: settings.defaultHeadingPosition,
                            type: 'select',
                            title: i18n('defaultHeadingPosition'),
                            description: i18n('defaultHeadingPositionDesc'),
                            options: {
                                prepend: i18n('prepend'),
                                append: i18n('append'),
                            },
                        },
                    ],
                },
                {
                    name: i18n('subGroupTaskNoteSync'),
                    items: [
                        {
                            key: 'enableOutlinePrefix',
                            value: settings.enableOutlinePrefix,
                            type: 'checkbox',
                            title: i18n('enableOutlinePrefix'),
                            description: i18n('enableOutlinePrefixDesc'),
                        },
                        {
                            key: 'enableTaskListStatusSync',
                            value: settings.enableTaskListStatusSync,
                            type: 'checkbox',
                            title: i18n('enableTaskListStatusSync'),
                            description: i18n('enableTaskListStatusSyncDesc'),
                        },
                        {
                            key: 'autoCompleteTaskListChildren',
                            value: settings.autoCompleteTaskListChildren,
                            type: 'checkbox',
                            title: i18n('autoCompleteTaskListChildren'),
                            description: i18n('autoCompleteTaskListChildrenDesc'),
                        },
                    ],
                },
                {
                    name: i18n('taskListSort'),
                    items: [
                        {
                            key: 'enableTaskListSort',
                            value: settings.enableTaskListSort,
                            type: 'checkbox',
                            title: i18n('enableTaskListSort'),
                            description: i18n('enableTaskListSortDesc'),
                        },
                        {
                            key: 'enableGlobalTaskListAutoSort',
                            value: settings.enableGlobalTaskListAutoSort,
                            type: 'checkbox',
                            title: i18n('enableGlobalTaskListAutoSort'),
                            description: i18n('enableGlobalTaskListAutoSortDesc'),
                        },
                        {
                            key: 'showTaskListAutoSortMenu',
                            value: settings.showTaskListAutoSortMenu,
                            type: 'checkbox',
                            title: i18n('showTaskListAutoSortMenu'),
                            description: i18n('showTaskListAutoSortMenuDesc'),
                        },
                        {
                            key: 'taskListSortMenuMode',
                            value: settings.taskListSortMenuMode,
                            type: 'select',
                            title: i18n('taskListSortMenuMode'),
                            description: i18n('taskListSortMenuModeDesc'),
                            options: {
                                bottom: i18n('completedTasksToBottom'),
                                top: i18n('completedTasksToTop'),
                            },
                        },
                    ],
                },
            ],
        },
        {
            name: i18n('pomodoroSettings'),
            icon: 'iconTNPomodoro',
            subGroups: [
                {
                    name: i18n('subGroupPomodoroBasic'),
                    items: [
                        {
                            key: 'pomodoroHint',
                            value: '',
                            type: 'hint',
                            title: i18n('pomodoroHintTitle'),
                            description: i18n('pomodoroHintDesc'),
                        },
                        {
                            key: 'pomodoroWorkDuration',
                            value: settings.pomodoroWorkDuration,
                            type: 'number',
                            title: i18n('pomodoroWorkDuration'),
                            description: i18n('pomodoroWorkDurationDesc'),
                        },
                        {
                            key: 'pomodoroBreakDuration',
                            value: settings.pomodoroBreakDuration,
                            type: 'number',
                            title: i18n('pomodoroBreakDuration'),
                            description: i18n('pomodoroBreakDurationDesc'),
                        },
                        {
                            key: 'pomodoroLongBreakDuration',
                            value: settings.pomodoroLongBreakDuration,
                            type: 'number',
                            title: i18n('pomodoroLongBreakDuration'),
                            description: i18n('pomodoroLongBreakDurationDesc'),
                        },
                        {
                            key: 'pomodoroLongBreakInterval',
                            value: settings.pomodoroLongBreakInterval,
                            type: 'number',
                            title: i18n('pomodoroLongBreakInterval'),
                            description: i18n('pomodoroLongBreakIntervalDesc'),
                        },
                        {
                            key: 'pomodoroAutoMode',
                            value: settings.pomodoroAutoMode,
                            type: 'checkbox',
                            title: i18n('pomodoroAutoMode'),
                            description: i18n('pomodoroAutoModeDesc'),
                        },
                        {
                            key: 'dailyFocusGoal',
                            value: settings.dailyFocusGoal,
                            type: 'number',
                            title: i18n('dailyFocusGoal'),
                            description: i18n('dailyFocusGoalDesc'),
                        },
                    ],
                },
                {
                    name: i18n('subGroupPomodoroInteraction'),
                    items: [
                        {
                            key: 'pomodoroSystemNotification',
                            value: settings.pomodoroSystemNotification,
                            type: 'checkbox',
                            title: i18n('pomodoroSystemNotification'),
                            description: i18n('pomodoroSystemNotificationDesc'),
                        },
                        {
                            key: 'pomodoroEndPopupWindow',
                            value: settings.pomodoroEndPopupWindow,
                            type: 'checkbox',
                            title: i18n('pomodoroEndPopupWindow'),
                            description: i18n('pomodoroEndPopupWindowDesc'),
                        },
                        {
                            key: 'pomodoroShortBreakPopupWindow',
                            value: settings.pomodoroShortBreakPopupWindow,
                            type: 'checkbox',
                            title: i18n('pomodoroShortBreakPopupWindow'),
                        },
                        {
                            key: 'pomodoroLongBreakPopupWindow',
                            value: settings.pomodoroLongBreakPopupWindow,
                            type: 'checkbox',
                            title: i18n('pomodoroLongBreakPopupWindow'),
                        },
                        {
                            key: 'pomodoroCompletionNotePopup',
                            value: settings.pomodoroCompletionNotePopup,
                            type: 'checkbox',
                            title: i18n('pomodoroCompletionNotePopup') || '番茄钟完成后记录备注',
                            description:
                                i18n('pomodoroCompletionNotePopupDesc') ||
                                '专注完成并保存记录后弹出备注窗口',
                        },
                        {
                            key: 'pomodoroDirectStart',
                            value: settings.pomodoroDirectStart,
                            type: 'checkbox',
                            title: i18n('pomodoroDirectStart') || '直接开始番茄钟',
                            description:
                                i18n('pomodoroDirectStartDesc') ||
                                '启用后点击开始番茄钟会直接使用默认时长开始，不再弹出预设子菜单选择',
                        },
                    ],
                },
                {
                    name: i18n('subGroupPomodoroStyle'),
                    items: [
                        {
                            key: 'pomodoroDefaultWindowMode',
                            value: settings.pomodoroDefaultWindowMode || 'full',
                            type: 'select',
                            title: i18n('pomodoroDefaultWindowMode'),
                            description: i18n('pomodoroDefaultWindowModeDesc'),
                            options: {
                                full: i18n('pomodoroWindowModeFull'),
                                mini: i18n('pomodoroWindowModeMini'),
                                docked: i18n('dockMode'),
                            },
                        },
                        {
                            key: 'pomodoroDockPosition',
                            value: settings.pomodoroDockPosition,
                            type: 'select',
                            title: i18n('pomodoroDockPosition'),
                            description: i18n('pomodoroDockPositionDesc'),
                            options: {
                                right: i18n('right'),
                                left: i18n('left'),
                                top: i18n('top'),
                                bottom: i18n('bottom'),
                            },
                        },
                        {
                            key: 'pomodoroDockRestoreEvent',
                            value: settings.pomodoroDockRestoreEvent || 'click',
                            type: 'select',
                            title: i18n('pomodoroDockRestoreEvent'),
                            options: {
                                click: i18n('pomodoroDockSingleClick'),
                                dblclick: i18n('pomodoroDockDoubleClick'),
                            },
                        },
                        {
                            key: 'pomodoroMiniWindowStyle',
                            value: settings.pomodoroMiniWindowStyle || 'ring',
                            type: 'select',
                            title: i18n('pomodoroMiniWindowStyle') || 'Mini窗口样式',
                            description:
                                i18n('pomodoroMiniWindowStyleDesc') ||
                                '设置番茄钟 mini 窗口的样式：圆环、横向进度条或极简进度条',
                            options: {
                                ring: i18n('pomodoroMiniWindowStyleRing') || '圆环',
                                horizontal: i18n('pomodoroMiniWindowStyleHorizontal') || '横向进度条',
                                minimal: i18n('pomodoroMiniWindowStyleMinimal') || '极简进度条',
                            },
                        },
                        {
                            key: 'pomodoroGlobalWindow',
                            value: settings.pomodoroGlobalWindow,
                            type: 'checkbox',
                            title: i18n('pomodoroGlobalWindow'),
                            description: i18n('pomodoroGlobalWindowDesc'),
                        },
                    ],
                },
                {
                    name: i18n('subGroupPomodoroAudio'),
                    items: [
                        {
                            key: 'workVolume',
                            value: settings.workVolume ?? 0.5,
                            type: 'slider',
                            title: i18n('workVolume'),
                            description: i18n('workVolumeDesc'),
                            slider: {
                                min: 0,
                                max: 1,
                                step: 0.1,
                            },
                        },
                        {
                            key: 'pomodoroWorkSound',
                            value: settings.audioSelected?.pomodoroWorkSound || '',
                            type: 'custom-audio',
                            title: i18n('pomodoroWorkSound'),
                            description: i18n('pomodoroWorkSoundDesc') || '',
                        },
                        {
                            key: 'breakVolume',
                            value: settings.breakVolume ?? 0.5,
                            type: 'slider',
                            title: i18n('breakVolume'),
                            description: i18n('breakVolumeDesc'),
                            slider: {
                                min: 0,
                                max: 1,
                                step: 0.1,
                            },
                        },
                        {
                            key: 'pomodoroBreakSound',
                            value: settings.audioSelected?.pomodoroBreakSound || '',
                            type: 'custom-audio',
                            title: i18n('pomodoroBreakSound'),
                            description: i18n('pomodoroBreakSoundDesc') || '',
                        },
                        {
                            key: 'longBreakVolume',
                            value: settings.longBreakVolume ?? 0.5,
                            type: 'slider',
                            title: i18n('longBreakVolume'),
                            description: i18n('longBreakVolumeDesc'),
                            slider: {
                                min: 0,
                                max: 1,
                                step: 0.1,
                            },
                        },
                        {
                            key: 'pomodoroLongBreakSound',
                            value: settings.audioSelected?.pomodoroLongBreakSound || '',
                            type: 'custom-audio',
                            title: i18n('pomodoroLongBreakSound'),
                            description: i18n('pomodoroLongBreakSoundDesc') || '',
                        },
                        {
                            key: 'pomodoroEndSoundLoop',
                            value: settings.pomodoroEndSoundLoop === true,
                            type: 'checkbox',
                            title: i18n('pomodoroEndSoundLoop'),
                            description: i18n('pomodoroEndSoundLoopDesc'),
                        },
                        {
                            key: 'workEndVolume',
                            value: settings.workEndVolume ?? 1,
                            type: 'slider',
                            title: i18n('workEndVolume'),
                            description: i18n('workEndVolumeDesc'),
                            slider: { min: 0, max: 1, step: 0.1 },
                        },
                        {
                            key: 'pomodoroWorkEndSound',
                            value: settings.audioSelected?.pomodoroWorkEndSound || '',
                            type: 'custom-audio',
                            title: i18n('pomodoroWorkEndSound'),
                            description: i18n('pomodoroWorkEndSoundDesc') || '',
                        },
                        {
                            key: 'breakEndVolume',
                            value: settings.breakEndVolume ?? 1,
                            type: 'slider',
                            title: i18n('breakEndVolume'),
                            description: i18n('breakEndVolumeDesc'),
                            slider: { min: 0, max: 1, step: 0.1 },
                        },
                        {
                            key: 'pomodoroBreakEndSound',
                            value: settings.audioSelected?.pomodoroBreakEndSound || '',
                            type: 'custom-audio',
                            title: i18n('pomodoroBreakEndSound'),
                            description: i18n('pomodoroBreakEndSoundDesc') || '',
                        },
                    ],
                },
            ],
        },
        {
            name: i18n('randomRestSettings'),
            icon: 'iconTNRandomRest',
            subGroups: [
                {
                    name: i18n('subGroupRandomRestBasic'),
                    items: [
                        {
                            key: 'randomRestEnabled',
                            value: settings.randomRestEnabled,
                            type: 'checkbox',
                            title: i18n('randomRestEnabled'),
                            description: i18n('randomRestEnabledDesc'),
                        },
                        {
                            key: 'randomRestSystemNotification',
                            value: settings.randomRestSystemNotification,
                            type: 'checkbox',
                            title: i18n('randomRestSystemNotification'),
                            description: i18n('randomRestSystemNotificationDesc'),
                        },
                        {
                            key: 'randomRestPopupWindow',
                            value: settings.randomRestPopupWindow,
                            type: 'checkbox',
                            title: i18n('randomRestPopupWindow'),
                            description: i18n('randomRestPopupWindowDesc'),
                        },
                        {
                            key: 'randomRestShowCloseButton',
                            value: settings.randomRestShowCloseButton,
                            type: 'checkbox',
                            title: i18n('randomRestShowCloseButton'),
                        },
                        {
                            key: 'randomRestMinInterval',
                            value: settings.randomRestMinInterval,
                            type: 'number',
                            title: i18n('randomRestMinInterval'),
                            description: i18n('randomRestMinIntervalDesc'),
                        },
                        {
                            key: 'randomRestMaxInterval',
                            value: settings.randomRestMaxInterval,
                            type: 'number',
                            title: i18n('randomRestMaxInterval'),
                            description: i18n('randomRestMaxIntervalDesc'),
                        },
                        {
                            key: 'randomRestBreakDuration',
                            value: settings.randomRestBreakDuration,
                            type: 'number',
                            title: i18n('randomRestBreakDuration'),
                            description: i18n('randomRestBreakDurationDesc'),
                        },
                    ],
                },
                {
                    name: i18n('subGroupRandomRestAudio'),
                    items: [
                        {
                            key: 'randomRestVolume',
                            value: settings.randomRestVolume ?? 1,
                            type: 'slider',
                            title: i18n('randomRestVolume'),
                            description: i18n('randomRestVolumeDesc'),
                            slider: { min: 0, max: 1, step: 0.1 },
                        },
                        {
                            key: 'randomRestSounds',
                            value: settings.audioFileLists?.randomRestSounds || [],
                            type: 'custom-audio',
                            title: i18n('randomRestSounds'),
                            description: i18n('randomRestSoundsDesc') || '',
                        },
                        {
                            key: 'randomRestEndVolume',
                            value: settings.randomRestEndVolume ?? 1,
                            type: 'slider',
                            title: i18n('randomRestEndVolume'),
                            description: i18n('randomRestEndVolumeDesc'),
                            slider: { min: 0, max: 1, step: 0.1 },
                        },
                        {
                            key: 'randomRestEndSound',
                            value: settings.audioSelected?.randomRestEndSound || '',
                            type: 'custom-audio',
                            title: i18n('randomRestEndSound'),
                            description: i18n('randomRestEndSoundDesc') || '',
                        },
                    ],
                },
            ],
        },
        {
            name: '📅' + i18n('icsSubscription'),
            icon: 'iconTNCalendarSubscription',
            items: [], // 使用 SubscriptionPanel 组件渲染
        },
        {
            name: '☁️' + i18n('calendarUpload'),
            icon: 'iconTNCalendarUpload',
            subGroups: [
                {
                    name: i18n('subGroupIcsHelpDocs'),
                    items: [
                        {
                            key: 'calendarSubscribeHint',
                            value: '',
                            type: 'hint',
                            title: '❓' + i18n('helpDocument'),
                            description: i18n('calendarSubscribeHintDesc'),
                        },
                        {
                            key: 'icsSyncHint',
                            value: '',
                            type: 'hint',
                            title: i18n('icsSyncTitle'),
                            description: i18n('icsSyncDesc'),
                        },
                    ],
                },
                {
                    name: i18n('subGroupIcsFilter'),
                    items: [
                        {
                            key: 'icsTaskFilter',
                            value: settings.icsTaskFilter || 'all',
                            type: 'select',
                            title: i18n('icsTaskFilter'),
                            description: i18n('icsTaskFilterDesc'),
                            options: {
                                all: i18n('allTasks'),
                                completed: i18n('completedTasks'),
                                uncompleted: i18n('uncompletedTasks'),
                            },
                        },
                        {
                            key: 'icsReminderVisibility',
                            value: getIcsReminderVisibility(settings),
                            type: 'select',
                            title: i18n('icsReminderVisibility'),
                            description: i18n('icsReminderVisibilityDesc'),
                            options: {
                                all: i18n('icsReminderVisibilityAll'),
                                hideCompleted: i18n('icsReminderVisibilityHideCompleted'),
                                none: i18n('icsReminderVisibilityNone'),
                            },
                        },
                        {
                            key: 'icsDateFilter',
                            value: settings.icsDateFilter || 'thisYear',
                            type: 'select',
                            title: i18n('icsDateFilter'),
                            description: i18n('icsDateFilterDesc'),
                            options: {
                                thisYear: i18n('icsDateFilterThisYear'),
                                lastWeek: i18n('icsDateFilterLastWeek'),
                                lastMonth: i18n('icsDateFilterLastMonth'),
                                lastHalfYear: i18n('icsDateFilterLastHalfYear'),
                                all: i18n('icsDateFilterAll'),
                            },
                        },
                    ],
                },
                {
                    name: i18n('subGroupIcsGenerateUpload'),
                    items: [
                        {
                            key: 'icsFileName',
                            value: settings.icsFileName,
                            type: 'textinput',
                            title: i18n('icsFileName'),
                            description: i18n('icsFileNameDesc'),
                            placeholder: 'reminder-' + (window.Lute?.NewNodeID?.() || 'auto'),
                        },
                        {
                            key: 'icsSyncMethod',
                            value: settings.icsSyncMethod,
                            type: 'select',
                            title: i18n('icsSyncMethod'),
                            description: i18n('icsSyncMethodDesc'),
                            options: {
                                siyuan: i18n('siyuanServer'),
                                s3: i18n('s3Storage'),
                                webdav: i18n('webdavServer'),
                            },
                        },
                        {
                            key: 'icsSyncEnabled',
                            value: settings.icsSyncEnabled,
                            type: 'checkbox',
                            title: i18n('icsSyncEnabled'),
                            description: i18n('icsSyncEnabledDesc'),
                        },
                        {
                            key: 'icsSyncInterval',
                            value: settings.icsSyncInterval,
                            type: 'select',
                            title: i18n('icsSyncInterval'),
                            description: i18n('icsSyncIntervalDesc'),
                            options: {
                                manual: i18n('manual'),
                                '15min': i18n('every15Minutes'),
                                hourly: i18n('everyHour'),
                                '4hour': i18n('every4Hours'),
                                '12hour': i18n('every12Hours'),
                                daily: i18n('everyDay'),
                                dailyAt: i18n('dailyAt') || '每天指定时间',
                            },
                        },
                        {
                            key: 'icsDailySyncTime',
                            value: settings.icsDailySyncTime || '08:00',
                            type: 'textinput',
                            title: i18n('icsDailySyncTime') || '每天同步时间',
                            description:
                                i18n('icsDailySyncTimeDesc') || '设置每天几点同步，格式 HH:MM（如 08:00）',
                            placeholder: '08:00',
                        },
                        {
                            key: 'icsSilentUpload',
                            value: settings.icsSilentUpload,
                            type: 'checkbox',
                            title: i18n('icsSilentUpload'),
                            description: i18n('icsSilentUploadDesc'),
                        },
                        {
                            key: 'icsShowUploadInTaskMenu',
                            value: settings.icsShowUploadInTaskMenu === true,
                            type: 'checkbox',
                            title: i18n('icsShowUploadInTaskMenu'),
                            description: '',
                        },
                        {
                            key: 'uploadIcsToCloud',
                            value: '',
                            type: 'button',
                            title: i18n('uploadIcsToCloud'),
                            description: i18n('uploadIcsToCloudDesc'),
                            button: {
                                label: i18n('generateAndUpload'),
                                callback: async () => {
                                    await pushMsg(i18n('icsUploading'));
                                    await uploadIcsToCloud(plugin, settings);
                                    settings = settings;
                                    updateGroupItems();
                                },
                            },
                        },
                        {
                            key: 'icsCloudUrl',
                            value: settings.icsCloudUrl,
                            type: 'textinput',
                            title: i18n('icsCloudUrl'),
                            description: i18n('icsCloudUrlDesc'),
                            disabled: false,
                        },
                        {
                            key: 'icsLastSyncAt',
                            value: settings.icsLastSyncAt
                                ? new Date(settings.icsLastSyncAt).toLocaleString()
                                : '',
                            type: 'textinput',
                            title: i18n('icsLastSyncAt'),
                            description: i18n('icsLastSyncAtDesc'),
                            disabled: true,
                        },
                        {
                            key: 's3UseSiyuanConfig',
                            value: settings.s3UseSiyuanConfig,
                            type: 'checkbox',
                            title: i18n('s3UseSiyuanConfig'),
                            description: i18n('s3UseSiyuanConfigDesc'),
                        },
                        {
                            key: 's3Bucket',
                            value: settings.s3Bucket,
                            type: 'textinput',
                            title: 'S3 Bucket',
                            description: i18n('s3BucketDesc'),
                            placeholder: 'my-bucket',
                        },
                        {
                            key: 's3Endpoint',
                            value: settings.s3Endpoint,
                            type: 'textinput',
                            title: 'S3 Endpoint',
                            description: i18n('s3EndpointDesc'),
                            placeholder: 'oss-cn-shanghai.aliyuncs.com',
                        },
                        {
                            key: 's3Region',
                            value: settings.s3Region,
                            type: 'textinput',
                            title: 'S3 Region',
                            description: i18n('s3RegionDesc'),
                            placeholder: 'auto',
                        },
                        {
                            key: 's3AccessKeyId',
                            value: settings.s3AccessKeyId,
                            type: 'textinput',
                            title: 'S3 Access Key ID',
                            description: i18n('s3AccessKeyIdDesc'),
                        },
                        {
                            key: 's3AccessKeySecret',
                            value: settings.s3AccessKeySecret,
                            type: 'textinput',
                            title: 'S3 Access Key Secret',
                            description: i18n('s3AccessKeySecretDesc'),
                        },
                        {
                            key: 's3StoragePath',
                            value: settings.s3StoragePath,
                            type: 'textinput',
                            title: i18n('s3StoragePath'),
                            description: i18n('s3StoragePathDesc'),
                            placeholder: '/calendar/',
                        },
                        {
                            key: 's3ForcePathStyle',
                            value: settings.s3ForcePathStyle,
                            type: 'select',
                            title: i18n('s3ForcePathStyle'),
                            description: i18n('s3ForcePathStyleDesc'),
                            options: {
                                true: 'Path-style',
                                false: 'Virtual hosted style',
                            },
                        },
                        {
                            key: 's3TlsVerify',
                            value: settings.s3TlsVerify,
                            type: 'select',
                            title: i18n('s3TlsVerify'),
                            description: i18n('s3TlsVerifyDesc'),
                            options: {
                                true: i18n('enableVerification'),
                                false: i18n('disableVerification'),
                            },
                        },
                        {
                            key: 's3CustomDomain',
                            value: settings.s3CustomDomain,
                            type: 'textinput',
                            title: i18n('s3CustomDomain'),
                            description: i18n('s3CustomDomainDesc'),
                            placeholder: 'cdn.example.com',
                        },
                        {
                            key: 'webdavUrl',
                            value: settings.webdavUrl,
                            type: 'textinput',
                            title: i18n('webdavUrl'),
                            description: i18n('webdavUrlDesc'),
                            placeholder: '',
                        },
                        {
                            key: 'webdavUsername',
                            value: settings.webdavUsername,
                            type: 'textinput',
                            title: i18n('webdavUsername'),
                            description: i18n('webdavUsernameDesc'),
                        },
                        {
                            key: 'webdavPassword',
                            value: settings.webdavPassword,
                            type: 'password',
                            title: i18n('webdavPassword'),
                            description: i18n('webdavPasswordDesc'),
                        },
                    ],
                },
            ],
        },
        {
            name: '📁' + i18n('dataStorageLocation'),
            icon: 'iconTNDataStorage',
            subGroups: [
                {
                    name: i18n('subGroupDataInfo'),
                    items: [
                        {
                            key: 'dataStorageInfo',
                            value: 'data/storage/petal/siyuan-plugin-task-note-management',
                            type: 'hint',
                            title: i18n('dataStorageLocationTitle'),
                            description: i18n('dataStorageLocationDesc'),
                        },
                        {
                            key: 'openDataFolder',
                            value: '',
                            type: 'button',
                            title: i18n('openDataFolder'),
                            description: i18n('openDataFolderDesc'),
                            button: {
                                label: i18n('openFolder'),
                                callback: async () => {
                                    const path =
                                        window.siyuan.config.system.dataDir +
                                        '/storage/petal/siyuan-plugin-task-note-management';
                                    await useShell('openPath', path);
                                },
                            },
                        },
                        {
                            key: 'restoreDefaultSettings',
                            value: '',
                            type: 'button',
                            title: i18n('restoreDefaultSettings') || '恢复默认设置',
                            description:
                                i18n('restoreDefaultSettingsDesc') ||
                                '将插件设置恢复为默认值，不会删除任务、项目、习惯等数据。',
                            button: {
                                label: i18n('restoreDefaultValue') || '恢复默认值',
                                callback: restoreDefaultSettings,
                            },
                        },
                        {
                            key: 'deletePluginData',
                            value: '',
                            type: 'button',
                            title: i18n('deletePluginData'),
                            description: i18n('deletePluginDataDesc'),
                            button: {
                                label: i18n('deleteData'),
                                callback: async () => {
                                    await confirm(
                                        i18n('deletePluginData') || '删除插件数据',
                                        i18n('confirmDeletePluginData') ||
                                            '确定要删除所有插件数据吗？此操作不可逆！',
                                        async () => {
                                            const dataDir =
                                                '/data/storage/petal/siyuan-plugin-task-note-management/';
                                            const files = [
                                                SETTINGS_FILE,
                                                PROJECT_DATA_FILE,
                                                CATEGORIES_DATA_FILE,
                                                REMINDER_DATA_FILE,
                                                HABIT_DATA_FILE,
                                                NOTIFY_DATA_FILE,
                                                POMODORO_RECORD_DATA_FILE,
                                                HABIT_GROUP_DATA_FILE,
                                                STATUSES_DATA_FILE,
                                            ];
                                            let successCount = 0;
                                            for (const file of files) {
                                                try {
                                                    await removeFile(dataDir + file);
                                                    successCount++;
                                                } catch (e) {
                                                    console.error("Failed to delete file:", file, e);
                                                }
                                            }
                                            pushErrMsg(
                                                i18n('dataDeletedCount').replace(
                                                    '${count}',
                                                    String(successCount)
                                                )
                                            );
                                            window.dispatchEvent(new CustomEvent('reminderUpdated'));
                                        },
                                        async () => {}
                                    );
                                },
                            },
                        },
                    ],
                },
            ],
        },
        {
            name: '⬆️' + i18n('exportSettings'),
            icon: 'iconTNExport',
            subGroups: [
                {
                    name: i18n('subGroupExportIcs'),
                    items: [
                        {
                            key: 'exportIcs',
                            value: '',
                            type: 'button',
                            title: i18n('exportIcs'),
                            description: i18n('exportIcsDesc'),
                            button: {
                                label: i18n('generateIcs'),
                                callback: async () => {
                                    await exportIcsFile(plugin, true, false, settings.icsTaskFilter as any);
                                },
                            },
                        },
                    ],
                },
            ],
        },
        {
            name: '⬇️' + i18n('importSettings'),
            icon: 'iconTNImport',
            subGroups: [
                {
                    name: i18n('subGroupImportIcs'),
                    items: [
                        {
                            key: 'importIcs',
                            value: '',
                            type: 'button',
                            title: i18n('importIcs'),
                            description: i18n('importIcsDesc'),
                            button: {
                                label: i18n('selectFileToImport'),
                                callback: async () => {
                                    // 创建文件输入元素
                                    const input = document.createElement('input');
                                    input.type = 'file';
                                    input.accept = '.ics';
                                    input.onchange = async (e: Event) => {
                                        const target = e.target as HTMLInputElement;
                                        const file = target.files?.[0];
                                        if (!file) return;

                                        try {
                                            const content = await file.text();

                                            // 显示批量设置对话框
                                            showImportDialog(content);
                                        } catch (error) {
                                            console.error("Failed to read file:", error);
                                            await pushErrMsg(i18n('readFileFailed'));
                                        }
                                    };
                                    input.click();
                                },
                            },
                        },
                    ],
                },
            ],
        },
        {
            name: '❓' + i18n('helpDocument'),
            icon: 'iconTNHelp',
            items: [],
        },
        {
            name: '❤️' + i18n('donate'),
            icon: 'iconTNDonate',
            subGroups: [
                {
                    name: i18n('subGroupDonateInfo'),
                    items: [
                        {
                            key: 'donateInfo',
                            value: '',
                            type: 'hint',
                            title: i18n('donateTitle'),
                            description: `
                                <div style="margin-top:12px;">
                                    <img src="plugins/siyuan-plugin-task-note-management/assets/donate.png" alt="donate" style="width:260px; height:auto; border:1px solid var(--b3-border-color);"/>

                                    <p style="margin-top:12px;">Non-Chinese users can <a href="https://pancake.waffo.ai/store/achuan-2-fdbho4ye/product/PROD_3F7Aa7c2NQlz9KmxcgxjQ7?type=onetime&amp;currency=USD" target="_blank" rel="noopener noreferrer">donate here</a>.</p>
                                </div>
                            `,
                        },
                    ],
                },
            ],
        },
    ];

    let focusGroup = groups.find(group => group.name === initialGroup)?.name || groups[0].name;
    let settingSearchKeyword = '';

    // 保留原分组名称用于导航匹配，显示时用专属 SVG 图标替代 emoji 前缀。
    function getSettingGroupLabel(name: string): string {
        return name.replace(/^[\p{Extended_Pictographic}\uFE0F\u200D\s]+/u, '');
    }

    interface ChangeEvent {
        group: string;
        key: string;
        value: any;
    }

    const PROJECT_KANBAN_DISPLAY_SETTING_MAP: Record<string, string> = {
        projectKanbanShowCompletedSubtasks: 'showCompletedSubtasks',
        projectKanbanShowTaskCategories: 'showTaskCategories',
        projectKanbanClipTitleToOneLine: 'clipTitleToOneLine',
    };

    function isProjectKanbanDisplaySettingKey(key: string): boolean {
        return Object.prototype.hasOwnProperty.call(PROJECT_KANBAN_DISPLAY_SETTING_MAP, key);
    }

    async function applyProjectKanbanDisplaySettingsToAllProjects() {
        try {
            const projectData = await plugin.loadProjectData();
            if (!projectData || typeof projectData !== 'object') return;

            let changed = false;
            Object.entries(projectData).forEach(([projectId, project]: [string, any]) => {
                if (projectId.startsWith('_') || !project || typeof project !== 'object') return;

                Object.entries(PROJECT_KANBAN_DISPLAY_SETTING_MAP).forEach(
                    ([settingKey, projectKey]) => {
                        const value = settings[settingKey] ?? (DEFAULT_SETTINGS as any)[settingKey];
                        if (project[projectKey] !== value) {
                            project[projectKey] = value;
                            changed = true;
                        }
                    }
                );
            });

            if (!changed) return;

            await plugin.saveProjectData(projectData);
            window.dispatchEvent(
                new CustomEvent('projectUpdated', {
                    detail: { projectKanbanDisplaySettingsUpdated: true },
                })
            );
        } catch (error) {
            console.error("Failed to sync project kanban display settings:", error);
            await pushErrMsg(
                i18n('applyProjectKanbanDisplaySettingsFailed') || '同步项目看板显示设置失败'
            );
        }
    }

    function toSearchableText(value: unknown): string {
        if (value === null || value === undefined) return '';
        return String(value).toLowerCase();
    }

    function isSettingItemMatched(item: any, keyword: string): boolean {
        if (!keyword) return true;
        const candidates: string[] = [item.key, item.title, item.description]
            .filter(Boolean)
            .map(v => toSearchableText(v));

        if (item.options && typeof item.options === 'object') {
            candidates.push(
                ...Object.values(item.options)
                    .filter(Boolean)
                    .map(v => toSearchableText(v))
            );
        }

        return candidates.some(text => text.includes(keyword));
    }

    function cloneDefaultSettings() {
        return JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
    }

    async function restoreDefaultSettings() {
        await confirm(
            i18n('restoreDefaultSettings') || '恢复默认设置',
            i18n('confirmRestoreDefaultSettings') ||
                '确定要将插件设置恢复为默认值吗？任务、项目、习惯等数据不会删除。',
            async () => {
                const currentDatatransfer = settings.datatransfer || {};
                const defaultSettings = cloneDefaultSettings();
                settings = {
                    ...defaultSettings,
                    datatransfer: {
                        ...defaultSettings.datatransfer,
                        ...currentDatatransfer,
                    },
                };
                updateGroupItems();

                await saveSettings();

                try {
                    const { setDayStartTime, setSingleDateDefaultRole } = await import(
                        './utils/dateUtils'
                    );
                    setDayStartTime(settings.todayStartTime);
                    setSingleDateDefaultRole(settings.singleDateDefaultRole);
                } catch (error) {
                    console.error("Failed to apply default date settings:", error);
                }

                await applyProjectKanbanDisplaySettingsToAllProjects();
                await pushMsg(i18n('defaultSettingsRestored') || '设置已恢复默认值');
            },
            async () => {}
        );
    }

    const onChanged = async ({ detail }: CustomEvent<ChangeEvent>) => {
        const { key, value } = detail;
        console.log(`Setting change: ${key} = ${value}`);

        // 统一处理特殊类型的转换
        let newValue = value;
        if (key === 'icsReminderVisibility') {
            newValue = getIcsReminderVisibility({ icsReminderVisibility: value });
        } else if (key === 'timedTaskAdvanceReminders') {
            newValue = normalizeTimedTaskAdvanceReminders(value);
        } else if (key === 'weekStartDay' && typeof value === 'string') {
            const parsed = parseInt(value, 10);
            newValue = isNaN(parsed) ? DEFAULT_SETTINGS.weekStartDay : parsed;
        } else if (key === 'calendarMultiDaysCount') {
            // 确保多天视图天数是数字，且范围在 1-14 之间
            const parsed = parseInt(value, 10);
            newValue = isNaN(parsed) ? 3 : Math.max(1, Math.min(14, parsed));
        } else if (
            (key === 's3ForcePathStyle' || key === 's3TlsVerify' || key === 'reminderSkipHolidays') &&
            typeof value === 'string'
        ) {
            newValue = value === 'true';
        } else if (key === 'dailyNotificationTime' || key === 'todayStartTime') {
            // 格式化时间 HH:MM
            if (typeof value === 'number') {
                const h = Math.max(0, Math.min(23, Math.floor(value)));
                newValue = (h < 10 ? '0' : '') + h.toString() + ':00';
            } else if (typeof value === 'string') {
                const m = value.match(/^(\d{1,2})(?::(\d{1,2}))?$/);
                if (m) {
                    const h = Math.max(0, Math.min(23, parseInt(m[1], 10) || 0));
                    const min = Math.max(0, Math.min(59, parseInt(m[2] || '0', 10) || 0));
                    newValue =
                        (h < 10 ? '0' : '') +
                        h.toString() +
                        ':' +
                        (min < 10 ? '0' : '') +
                        min.toString();
                } else {
                    newValue = DEFAULT_SETTINGS[key];
                }
            }
        } else if (key === 'calendarCollapseStartTime' || key === 'calendarCollapseEndTime') {
            // 格式化时间 HH:MM
            if (typeof value === 'string') {
                const m = value.match(/^(\d{1,2})(?::(\d{1,2}))?$/);
                if (m) {
                    const h = Math.max(0, Math.min(24, parseInt(m[1], 10) || 0));
                    const min = Math.max(0, Math.min(59, parseInt(m[2] || '0', 10) || 0));
                    newValue =
                        (h < 10 ? '0' : '') +
                        h.toString() +
                        ':' +
                        (min < 10 ? '0' : '') +
                        min.toString();
                } else {
                    newValue = DEFAULT_SETTINGS[key];
                }
            } else {
                newValue = DEFAULT_SETTINGS[key];
            }
        } else if (key === 'reminderWebhookUrl' && typeof value === 'string') {
            newValue = value.trim();
        } else if (key === 'reminderEmailProvider') {
            newValue = EMAIL_PROVIDERS.includes(value) ? value : DEFAULT_SETTINGS.reminderEmailProvider;
        } else if (key === 'reminderEmailTransport') {
            newValue = EMAIL_TRANSPORTS.includes(value) ? value : DEFAULT_SETTINGS.reminderEmailTransport;
        } else if (key === 'reminderEmailSmtpSecurity') {
            newValue = SMTP_SECURITY_MODES.includes(value) ? value : DEFAULT_SETTINGS.reminderEmailSmtpSecurity;
        } else if (key === 'reminderEmailSmtpPort') {
            newValue = Number(value);
        } else if (key === 'reminderEmailSmtpUser' || key === 'reminderEmailSmtpHost') {
            newValue = typeof value === 'string' ? value.trim() : '';
        } else if (['reminderEmailApiUrl', 'reminderEmailApiKey', 'reminderEmailFrom', 'reminderEmailTo'].includes(key)) {
            newValue = typeof value === 'string' ? value.trim() : '';
        } else if (key === 'reminderWebhookJsonType') {
            newValue = ['feishu', 'wecom', 'custom'].includes(value)
                ? value
                : DEFAULT_SETTINGS.reminderWebhookJsonType;
            if (newValue === 'custom' && !settings.reminderWebhookJsonTemplate) {
                settings.reminderWebhookJsonTemplate = DEFAULT_SETTINGS.reminderWebhookJsonTemplate;
            }
        } else if (key === 'reminderWebhookJsonTemplate' && typeof value !== 'string') {
            newValue = '';
        } else if (key === 'habitMemoSyncTemplate' && typeof value !== 'string') {
            newValue = DEFAULT_SETTINGS.habitMemoSyncTemplate;
        }

        // 更新设置并保存
        const oldValue = settings[key];
        if (key === 'vipKey') {
            // VIP 逻辑现在由 VipPanel 处理
            return;
        }

        settings[key] = newValue;
        if (oldValue !== newValue && ['icsTaskFilter', 'icsDateFilter', 'icsReminderVisibility'].includes(key)) {
            settings.icsReminderFilterChangedAt = Date.now();
        }
        settings = settings; // 触发布尔响应式（如果需要）
        updateGroupItems(); // 同步更新 UI 数据，避免异步保存期间 UI 反弹/闪烁

        // 特殊逻辑：一天起始时间变更
        if (key === 'todayStartTime' && oldValue !== newValue) {
            (async () => {
                try {
                    const { setDayStartTime } = await import('./utils/dateUtils');
                    setDayStartTime(newValue as string);
                    const { PomodoroRecordManager } = await import('./components/dataManager/pomodoroRecord');
                    const recordManager = PomodoroRecordManager.getInstance(plugin);
                    await recordManager.regenerateRecordsByDate();
                } catch (error) {
                    console.error("Failed to rebuild pomodoro statistics:", error);
                }
            })();
        }

        if (key === 'singleDateDefaultRole' && oldValue !== newValue) {
            (async () => {
                try {
                    const { setSingleDateDefaultRole } = await import('./utils/dateUtils');
                    setSingleDateDefaultRole(newValue as string);
                } catch (error) {
                    console.error("Failed to update single-date recognition default:", error);
                }
            })();
        }

        // 特殊逻辑：番茄钟设置变更
        if (key.startsWith('randomRest') || key === 'pomodoroShortBreakPopupWindow' || key === 'pomodoroLongBreakPopupWindow') {
            (async () => {
                try {
                    const pomodoroSettings = await plugin.getPomodoroSettings(settings);
                    PomodoroManager.getInstance().applyRestSettings(pomodoroSettings, {
                        syncEnabled: key === 'randomRestEnabled',
                    });
                } catch (error) {
                    console.error("Failed to apply rest settings:", error);
                }
            })();
        } else if (
            key.startsWith('pomodoro') ||
            key === 'workVolume' ||
            key === 'breakVolume' ||
            key === 'longBreakVolume' ||
            key === 'workEndVolume' ||
            key === 'breakEndVolume' ||
            key === 'dailyFocusGoal'
        ) {
            (async () => {
                try {
                    // Must transform raw settings into simplified structure first
                    const pomodoroSettings = await plugin.getPomodoroSettings(settings);
                    await PomodoroManager.getInstance().updateSettings(pomodoroSettings);
                } catch (error) {
                    console.error("Failed to update pomodoro timer settings:", error);
                }
            })();
        }

        // 任务列表状态联动开关变更时，同步更新已有任务列表状态
        if (key === 'enableTaskListStatusSync') {
            (async () => {
                try {
                    let count: number;
                    if (newValue) {
                        count = await restoreTaskListMarkers();
                        if (count > 0) {
                            pushMsg(
                                i18n('taskListStatusRestoreDone') ||
                                    `已恢复 ${count} 个任务列表状态`
                            );
                        }
                    } else {
                        count = await resetDoingAndAbandonedTaskListMarkers();
                        if (count > 0) {
                            pushMsg(
                                i18n('taskListStatusResetDone') || `已重置 ${count} 个任务列表状态`
                            );
                        }
                    }
                } catch (error) {
                    console.error("Failed to sync task list state:", error);
                }
            })();
        }

        await saveSettings();
        if (isProjectKanbanDisplaySettingKey(key)) {
            await applyProjectKanbanDisplaySettingsToAllProjects();
        }
    };

    async function saveSettings(emitEvent = true) {
        await (plugin as any).saveSettings(settings);
        // 更新插件实例的设置缓存
        if (plugin) {
            plugin.settings = { ...settings };
        }
        if (!emitEvent) return;
        // 通知其他组件（如日历视图）设置项已更新
        // 携带 fromSettingPanel 标记，避免 settingsUpdateHandler 重复重载
        try {
            window.dispatchEvent(
                new CustomEvent('reminderSettingsUpdated', {
                    detail: { fromSettingPanel: true },
                })
            );
        } catch (err) {
            console.warn('Dispatch settings updated event failed:', err);
        }
    }

    onMount(() => {
        // 执行异步加载
        (async () => {
            loadProjectsList();
            await loadNotebooks();
            await runload();
            // 展开时如果 settings.audioFileLists 未存在（旧数据兼容），创建空对象
            if (!settings.audioFileLists) {
                settings.audioFileLists = {};
            }
        })();

        // 监听外部设置变更事件，重新加载设置并刷新 UI
        const settingsUpdateHandler = async (e: Event) => {
            // 忽略由本面板自身 saveSettings 发出的事件，避免重复重载
            if ((e as CustomEvent)?.detail?.fromSettingPanel) return;
            const loadedSettings = await plugin.loadSettings();
            settings = { ...loadedSettings };
            // 确保 weekStartDay 在加载后是数字（可能以字符串形式保存）
            if (typeof settings.weekStartDay === 'string') {
                const parsed = parseInt(settings.weekStartDay, 10);
                settings.weekStartDay = isNaN(parsed) ? DEFAULT_SETTINGS.weekStartDay : parsed;
            }
            await ensureDefaultNotebookSelected(true);
            loadProjectsList();
            updateGroupItems();
        };
        window.addEventListener('reminderSettingsUpdated', settingsUpdateHandler);

        const projectUpdateHandler = () => {
            loadProjectsList();
            updateGroupItems();
        };
        window.addEventListener('projectUpdated', projectUpdateHandler);

        // 在组件销毁时移除监听
        return () => {
            window.removeEventListener('reminderSettingsUpdated', settingsUpdateHandler);
            window.removeEventListener('projectUpdated', projectUpdateHandler);
            if (audioPreviewEl) {
                audioPreviewEl.pause();
                audioPreviewEl = null;
            }
        };
    });

    async function loadNotebooks() {
        try {
            const result = await lsNotebooks();
            notebooks = result.notebooks.map(notebook => ({
                id: notebook.id,
                name: notebook.name,
            }));
        } catch (error) {
            console.error("Failed to load notebook list:", error);
            notebooks = [];
        }
    }

    function loadProjectsList() {
        try {
            const projectManager = ProjectManager.getInstance(plugin);
            const projects = projectManager.getProjects();
            projectsList = projects.map((project: any) => ({
                id: project.id,
                name: project.name || project.id,
            }));
        } catch (error) {
            console.error("Failed to load project list:", error);
            projectsList = [];
        }
    }

    async function ensureDefaultNotebookSelected(persist = false) {
        const firstNotebookId = notebooks[0]?.id;
        if (!settings.newDocNotebook && firstNotebookId) {
            settings = { ...settings, newDocNotebook: firstNotebookId };
            if (persist) {
                await saveSettings(false);
            }
        }
    }

    async function runload() {
        const loadedSettings = await plugin.loadSettings(true);
        settings = { ...loadedSettings };
        // 确保 weekStartDay 在加载后是数字（可能以字符串形式保存）
        if (typeof settings.weekStartDay === 'string') {
            const parsed = parseInt(settings.weekStartDay, 10);
            settings.weekStartDay = isNaN(parsed) ? DEFAULT_SETTINGS.weekStartDay : parsed;
        }
        // 确保 audioFileLists 存在
        if (!settings.audioFileLists) settings.audioFileLists = {};
        await ensureDefaultNotebookSelected(true);
        loadProjectsList();
        updateGroupItems();
        console.debug("Configuration file loaded");
    }

    function updateGroupItems() {
        groups = groups.map(group => {
            const updateItem = (item) => {
                const updatedItem = {
                    ...item,
                    value: (() => {
                        if (item.key === 'icsReminderVisibility') return getIcsReminderVisibility(settings);
                        if (item.key === 'timedTaskAdvanceReminders') return getGlobalTimedTaskAdvanceReminders(settings);
                        const v = settings[item.key] ?? item.value;
                        // If this is a select input, use string representation for UI matching
                        if (item.type === 'select') {
                            return typeof v === 'string' ? v : String(v);
                        }
                        if (item.key === 'icsLastSyncAt') {
                            return v ? new Date(v).toLocaleString() : '';
                        }
                        return v;
                    })(),
                };

                // 为笔记本选择器更新选项
                if (item.key === 'newDocNotebook') {
                    updatedItem.options = notebooks.reduce(
                        (acc, notebook) => {
                            acc[notebook.id] = notebook.name;
                            return acc;
                        },
                        {} as { [key: string]: string }
                    );
                }

                // 为无项目的任务归属项目选择器更新选项
                if (item.key === 'unassignedTasksProjectId') {
                    const optionsObj: { [key: string]: string } = {
                        '': i18n('noUnassignedTasksProject') || '无',
                    };
                    projectsList.forEach(project => {
                        optionsObj[project.id] = project.name;
                    });
                    updatedItem.options = optionsObj;
                }

                return updatedItem;
            };

            const updatedGroup = { ...group };
            if (group.items) {
                updatedGroup.items = group.items.map(updateItem);
            }
            if (group.subGroups) {
                updatedGroup.subGroups = group.subGroups.map(sub => ({
                    ...sub,
                    items: sub.items.map(updateItem),
                }));
            }
            return updatedGroup;
        });
    }

    // 根据同步和通知开关、配置模式控制相关项的显示和隐藏
    $: filteredGroups = groups.map(group => {
        const filterItem = (item) => {
            const updated = { ...item } as any;

            // 通用同步设置，仅在同步启用时可用
            if (item.key === 'icsSyncInterval') {
                updated.disabled = !settings.icsSyncEnabled;
            }

            // 每天同步时间设置，仅在启用同步且选择 dailyAt 模式时显示
            if (item.key === 'icsDailySyncTime') {
                updated.hidden = !settings.icsSyncEnabled || settings.icsSyncInterval !== 'dailyAt';
            }

            // S3专用设置 - s3UseSiyuanConfig仅在启用同步且选择S3存储时显示
            if (item.key === 's3UseSiyuanConfig') {
                updated.hidden = settings.icsSyncMethod !== 's3';
            }

            // S3 bucket、存储路径和自定义域名 - 仅在启用同步且选择S3存储时显示（即使使用思源配置也允许覆盖）
            if (['s3Bucket', 's3StoragePath', 's3CustomDomain'].includes(item.key)) {
                updated.hidden = settings.icsSyncMethod !== 's3';
            }

            // S3详细配置 - 仅在启用同步、选择S3存储且未启用"使用思源S3设置"时显示
            if (
                [
                    's3Endpoint',
                    's3Region',
                    's3AccessKeyId',
                    's3AccessKeySecret',
                    's3ForcePathStyle',
                    's3TlsVerify',
                ].includes(item.key)
            ) {
                updated.hidden =
                    settings.icsSyncMethod !== 's3' || settings.s3UseSiyuanConfig === true;
            }

            // WebDAV 配置显示条件
            if (['webdavUrl', 'webdavUsername', 'webdavPassword'].includes(item.key)) {
                updated.hidden = settings.icsSyncMethod !== 'webdav';
            }

            // 预设飞书/企业微信格式不需要用户手动维护 JSON 请求体
            if (item.key === 'reminderWebhookJsonTemplate') {
                updated.hidden = settings.reminderWebhookJsonType !== 'custom';
            }
            if (item.key === 'reminderEmailApiUrl') {
                updated.hidden = settings.reminderEmailTransport !== 'api' || settings.reminderEmailProvider !== 'custom';
            }
            if (['reminderEmailProvider', 'reminderEmailApiKey'].includes(item.key)) {
                updated.hidden = settings.reminderEmailTransport !== 'api';
            }
            if (item.key.startsWith('reminderEmailSmtp')) {
                updated.hidden = settings.reminderEmailTransport !== 'smtp';
            }

            // 通知关闭时隐藏详细配置和测试按钮，保留启用开关。
            if (
                (item.key.startsWith('reminderWebhook') && item.key !== 'reminderWebhookEnabled') ||
                item.key === 'testWebhook'
            ) {
                updated.hidden = !settings.reminderWebhookEnabled || !!updated.hidden;
            }
            if (
                (item.key.startsWith('reminderEmail') && item.key !== 'reminderEmailEnabled') ||
                item.key === 'testEmail'
            ) {
                updated.hidden = !settings.reminderEmailEnabled || !!updated.hidden;
            }

            return updated;
        };

        const updatedGroup = { ...group } as any;
        if (group.items) {
            updatedGroup.items = group.items.map(filterItem);
        }
        if (group.subGroups) {
            updatedGroup.subGroups = group.subGroups
                .map(sub => ({
                    ...sub,
                    items: sub.items.map(filterItem),
                }))
                .filter(sub => sub.items.some(item => !item.hidden));
        }
        return updatedGroup;
    });

    $: normalizedSettingSearchKeyword = settingSearchKeyword.trim().toLowerCase();

    // 搜索设置项：仅保留匹配项及其所在分组（Tab）
    $: visibleGroups = filteredGroups
        .map(group => {
            if (!normalizedSettingSearchKeyword) return group;
            
            const updatedGroup = { ...group } as any;
            if (group.items) {
                updatedGroup.items = group.items.filter(
                    item =>
                        !item.hidden && isSettingItemMatched(item, normalizedSettingSearchKeyword)
                );
            }
            if (group.subGroups) {
                updatedGroup.subGroups = group.subGroups
                    .map(sub => ({
                        ...sub,
                        items: sub.items.filter(
                            item =>
                                !item.hidden && isSettingItemMatched(item, normalizedSettingSearchKeyword)
                        ),
                    }))
                    .filter(sub => sub.items.length > 0);
            }
            return updatedGroup;
        })
        .filter(group => {
            if (!normalizedSettingSearchKeyword) return true;
            const hasItems = group.items ? group.items.length > 0 : false;
            const hasSubGroupItems = group.subGroups ? group.subGroups.length > 0 : false;
            return hasItems || hasSubGroupItems;
        });

    // 搜索结果变化时，保证焦点 Tab 始终有效
    $: if (visibleGroups.length > 0 && !visibleGroups.some(group => group.name === focusGroup)) {
        focusGroup = visibleGroups[0].name;
    }

    $: currentGroup = visibleGroups.find(group => group.name === focusGroup) || visibleGroups[0];

    // ICS导入对话框
    async function showImportDialog(icsContent: string) {
        // 加载项目和标签数据
        const { ProjectManager } = await import('./components/dataManager/projectManager');
        const projectManager = ProjectManager.getInstance(plugin);
        await projectManager.initialize();
        const groupedProjects = projectManager.getProjectsGroupedByStatus();

        const dialog = new Dialog({
            title: i18n("importIcs"),
            content: `
                <div class="b3-dialog__content" style="padding: 16px;">
                    <div class="fn__flex-column" style="gap: 16px;">
                        <div class="b3-label">
                            <div class="b3-label__text">${i18n("icsImportProjectOptional")}</div>
                            <div class="fn__hr"></div>
                            <div style="display: flex; gap: 8px;">
                                <select class="b3-select fn__flex-1" id="import-project-select">
                                    <option value="">${i18n("doNotSet")}</option>
                                    ${Object.entries(groupedProjects)
                                        .map(([statusId, statusProjects]) => {
                                            if (statusProjects.length === 0) return '';
                                            const status = projectManager
                                                .getStatusManager()
                                                .getStatusById(statusId);
                                            const label = status
                                                ? `${status.icon || ''} ${status.name}`
                                                : statusId;
                                            return `
                                        <optgroup label="${label}">
                                            ${statusProjects
                                                .map(
                                                    p => `
                                                <option value="${p.id}">${p.name}</option>
                                            `
                                                )
                                                .join('')}
                                        </optgroup>
                                    `;
                                        })
                                        .join('')}
                                </select>
                                <button class="b3-button b3-button--outline" id="import-create-project" title="${i18n('newProject')}">
                                    <svg class="b3-button__icon"><use xlink:href="#iconAdd"></use></svg>
                                </button>
                            </div>
                        </div>
                        
                        <div class="b3-label">
                            <div class="b3-label__text">${i18n("icsImportCategoryOptional")}</div>
                            <div class="fn__hr"></div>
                            <div id="import-category-selector" class="category-selector" style="display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px;">
                                <!-- 分类选择器将在这里渲染 -->
                            </div>
                        </div>
                        
                        <div class="b3-label">
                            <div class="b3-label__text">${i18n("icsImportPriorityOptional")}</div>
                            <div class="fn__hr"></div>
                            <select class="b3-select fn__flex-1" id="import-priority">
                                <option value="">${i18n("doNotSet")}</option>
                                <option value="high">${i18n("high")}</option>
                                <option value="medium">${i18n("medium")}</option>
                                <option value="low">${i18n("low")}</option>
                                <option value="none">${i18n("noPriority")}</option>
                            </select>
                        </div>
                        
                        <div class="fn__hr"></div>
                        
                        <div class="fn__flex" style="justify-content: flex-end; gap: 8px;">
                            <button class="b3-button b3-button--cancel">${i18n("cancel")}</button>
                            <button class="b3-button b3-button--text" id="import-confirm">${i18n("importSettings")}</button>
                        </div>
                    </div>
                </div>
            `,
            width: '500px',
        });

        const projectSelect = dialog.element.querySelector(
            '#import-project-select'
        ) as HTMLSelectElement;
        const createProjectBtn = dialog.element.querySelector(
            '#import-create-project'
        ) as HTMLButtonElement;
        const categorySelector = dialog.element.querySelector(
            '#import-category-selector'
        ) as HTMLElement;
        const confirmBtn = dialog.element.querySelector('#import-confirm');
        const cancelBtn = dialog.element.querySelector('.b3-button--cancel');

        let selectedCategoryId: string = '';

        // 渲染分类选择器
        async function renderCategories() {
            if (!categorySelector) return;

            try {
                const { CategoryManager } = await import('./components/dataManager/categoryManager');
                const categoryManager = CategoryManager.getInstance(plugin);
                await categoryManager.initialize();
                const categories = categoryManager.getCategories();

                // 清空并重新构建
                categorySelector.innerHTML = '';

                // 添加无分类选项
                const noCategoryEl = document.createElement('div');
                noCategoryEl.className = 'category-option';
                noCategoryEl.setAttribute('data-category', '');
                noCategoryEl.textContent = i18n("noCategory");
                noCategoryEl.style.cssText = `
                    display: inline-flex;
                    align-items: center;
                    padding: 6px 12px;
                    font-size: 13px;
                    border-radius: 6px;
                    background: var(--b3-theme-background-light);
                    border: 1px solid var(--b3-border-color);
                    color: var(--b3-theme-on-surface);
                    cursor: pointer;
                    transition: all 0.2s ease;
                    user-select: none;
                `;
                noCategoryEl.classList.add('selected');
                categorySelector.appendChild(noCategoryEl);

                // 添加所有分类选项
                categories.forEach(category => {
                    const categoryEl = document.createElement('div');
                    categoryEl.className = 'category-option';
                    categoryEl.setAttribute('data-category', category.id);
                    categoryEl.textContent = `${category.icon ? category.icon + ' ' : ''}${category.name}`;
                    categoryEl.style.cssText = `
                        display: inline-flex;
                        align-items: center;
                        padding: 6px 12px;
                        font-size: 13px;
                        border-radius: 6px;
                        background: ${category.color}20;
                        border: 1px solid ${category.color};
                        color: var(--b3-theme-on-surface);
                        cursor: pointer;
                        transition: all 0.2s ease;
                        user-select: none;
                    `;
                    categorySelector.appendChild(categoryEl);
                });

                // 绑定点击事件
                categorySelector.querySelectorAll('.category-option').forEach(el => {
                    el.addEventListener('click', () => {
                        // 移除所有选中状态
                        categorySelector.querySelectorAll('.category-option').forEach(opt => {
                            opt.classList.remove('selected');
                            const catId = opt.getAttribute('data-category');
                            if (catId) {
                                const cat = categories.find(c => c.id === catId);
                                if (cat) {
                                    (opt as HTMLElement).style.background = cat.color + '20';
                                    (opt as HTMLElement).style.fontWeight = '500';
                                }
                            } else {
                                (opt as HTMLElement).style.background =
                                    'var(--b3-theme-background-light)';
                                (opt as HTMLElement).style.fontWeight = '500';
                            }
                        });

                        // 设置当前选中
                        el.classList.add('selected');
                        const catId = el.getAttribute('data-category');
                        selectedCategoryId = catId || '';

                        if (catId) {
                            const cat = categories.find(c => c.id === catId);
                            if (cat) {
                                (el as HTMLElement).style.background = cat.color;
                                (el as HTMLElement).style.color = '#fff';
                                (el as HTMLElement).style.fontWeight = '600';
                            }
                        } else {
                            (el as HTMLElement).style.background = 'var(--b3-theme-surface)';
                            (el as HTMLElement).style.fontWeight = '600';
                        }
                    });

                    // 悬停效果
                    el.addEventListener('mouseenter', () => {
                        (el as HTMLElement).style.opacity = '0.8';
                        (el as HTMLElement).style.transform = 'translateY(-1px)';
                    });

                    el.addEventListener('mouseleave', () => {
                        (el as HTMLElement).style.opacity = '1';
                        (el as HTMLElement).style.transform = 'translateY(0)';
                    });
                });
            } catch (error) {
                console.error("Failed to load categories:", error);
                categorySelector.innerHTML = `<div class="category-error">${i18n("loadCategoriesFailed")}</div>`;
            }
        }

        // 初始化时渲染分类选择器
        await renderCategories();

        // 新建项目按钮
        createProjectBtn.addEventListener('click', async () => {
            try {
                // 使用 ProjectDialog 创建项目
                const { ProjectDialog } = await import('./components/dialog/ProjectDialog');
                const projectDialog = new ProjectDialog(undefined, plugin);
                await projectDialog.show();

                // 监听项目创建成功事件
                const handleProjectCreated = async (event: CustomEvent) => {
                    // 重新加载项目列表
                    await projectManager.initialize();
                    const groupedProjects = projectManager.getProjectsGroupedByStatus();

                    // 清空并重新填充下拉列表
                    projectSelect.innerHTML = `<option value="">${i18n("doNotSet")}</option>`;
                    Object.entries(groupedProjects).forEach(([statusId, statusProjects]) => {
                        if (statusProjects.length === 0) return;
                        const status = projectManager.getStatusManager().getStatusById(statusId);
                        const optgroup = document.createElement('optgroup');
                        optgroup.label = status ? `${status.icon || ''} ${status.name}` : statusId;

                        statusProjects.forEach(p => {
                            const option = document.createElement('option');
                            option.value = p.id;
                            option.textContent = p.name;
                            optgroup.appendChild(option);
                        });
                        projectSelect.appendChild(optgroup);
                    });

                    // 选中新创建的项目
                    if (event.detail && event.detail.projectId) {
                        projectSelect.value = event.detail.projectId;
                    }

                    // 移除事件监听器
                    window.removeEventListener(
                        'projectUpdated',
                        handleProjectCreated as EventListener
                    );
                };

                window.addEventListener('projectUpdated', handleProjectCreated as EventListener);
            } catch (error) {
                console.error("Failed to create project:", error);
                await pushErrMsg(i18n("createProjectFailed"));
            }
        });

        // 确定按钮
        confirmBtn?.addEventListener('click', async () => {
            const projectId = projectSelect?.value.trim() || undefined;
            const priority =
                ((dialog.element.querySelector('#import-priority') as HTMLSelectElement)
                    ?.value as any) || undefined;

            try {
                await importIcsFile(plugin, icsContent, {
                    projectId,
                    categoryId: selectedCategoryId || undefined,
                    priority,
                });
                dialog.destroy();
            } catch (error) {
                console.error("Import failed:", error);
            }
        });

        // 取消按钮
        cancelBtn?.addEventListener('click', () => {
            dialog.destroy();
        });
    }
</script>

<div class="fn__flex-1 fn__flex config__panel" class:config__panel--mobile={isMobile}>
    <div class="config__tab-sidebar">
        <div class="config__search-wrap">
            <input
                class="b3-text-field config__search-input"
                type="search"
                placeholder={i18n('searchSettingsPlaceholder')}
                bind:value={settingSearchKeyword}
            />
        </div>
        <ul class="b3-tab-bar b3-list b3-list--background">
            {#each visibleGroups as group}
                <li
                    data-name="editor"
                    class:b3-list-item--focus={group.name === focusGroup}
                    class="b3-list-item"
                    title={getSettingGroupLabel(group.name)}
                    on:click={() => {
                        focusGroup = group.name;
                    }}
                    on:keydown={() => {}}
                >
                    <svg class="tab-item__icon" aria-hidden="true"><use href={`#${group.icon}`} /></svg>
                    <span class="tab-item__text">{getSettingGroupLabel(group.name)}</span>
                </li>
            {/each}
        </ul>
    </div>
    <div class="config__tab-wrap">
        {#if visibleGroups.length === 0}
            <div class="config__search-empty">{i18n('noMatchingSettings')}</div>
        {:else}
            <!-- 手动按项目顺序渲染，保证 custom-audio 项在正确位置 -->
            <div class="config__tab-container" data-name={currentGroup?.name || ''}>
                {#if currentGroup?.name === '👑VIP'}
                    <VipPanel {plugin} />
                {/if}
                {#if currentGroup?.name === '📅' + i18n('icsSubscription')}
                    <SubscriptionPanel {plugin} />
                {/if}
                {#if currentGroup?.name === '❓' + i18n('helpDocument')}
                    <HelpPanel />
                {/if}
                {#if currentGroup?.subGroups}
                    {#each currentGroup.subGroups as sub}
                        <SettingSubGroup title={sub.name}>
                            {#each sub.items as item (item.key)}
                                {#if !item.hidden}
                                    {#if item.type === 'custom-audio'}
                                        <!-- 自定义音频选择器 -->
                                        <div class="item-wrap b3-label config__item audio-picker-wrap">
                                            <!-- 顶部：标题 + 上传按钮 -->
                                            <div class="fn__flex-1">
                                                <span class="title">{item.title}</span>
                                                {#if item.description}
                                                    <div class="b3-label__text">{item.description}</div>
                                                {/if}
                                            </div>
                                            <!-- 当前选中的音频显示 + 文件列表 -->
                                            <div class="audio-inline-list" style="width:100%;margin-top:4px">
                                                {#each [getAudioFilesForKey(item.key)] as audioFilesForKey}
                                                    <!-- 文件列表 -->
                                                    {#if audioFilesForKey.length > 0}
                                                        {#each audioFilesForKey.filter(a => a.path) as audio}
                                                            {@const isSelected =
                                                                settings.audioSelected?.[item.key] ===
                                                                audio.path}
                                                            <div
                                                                class="audio-row {isSelected
                                                                    ? 'audio-row--selected'
                                                                    : ''}"
                                                                role="button"
                                                                tabindex="0"
                                                                on:click={() =>
                                                                    toggleSettingValue(item.key, audio.path)}
                                                                on:keydown={e => {
                                                                    if (e.key === 'Enter' || e.key === ' ') {
                                                                        e.preventDefault();
                                                                        toggleSettingValue(
                                                                            item.key,
                                                                            audio.path
                                                                        );
                                                                    }
                                                                }}
                                                            >
                                                                <div class="audio-row__name" title={audio.name}>
                                                                    <svg
                                                                        viewBox="0 0 24 24"
                                                                        fill="none"
                                                                        stroke="currentColor"
                                                                        stroke-width="2"
                                                                        width="12"
                                                                        height="12"
                                                                        style="flex-shrink:0;opacity:0.5"
                                                                    >
                                                                        <path d="M9 18V5l12-2v13" />
                                                                        <circle cx="6" cy="18" r="3" />
                                                                        <circle cx="18" cy="16" r="3" />
                                                                    </svg>
                                                                    <span>{audio.name}</span>
                                                                    {#if isSelected}
                                                                        <span class="audio-row__badge">
                                                                            {i18n('currentAudio')}
                                                                        </span>
                                                                    {/if}
                                                                </div>
                                                                <div class="audio-row__btns">
                                                                    <button
                                                                        class="audio-btn audio-btn--play"
                                                                        title={playingPath === audio.path &&
                                                                        isAudioPlaying
                                                                            ? i18n('audioPause')
                                                                            : i18n('audioPreview')}
                                                                        on:click|stopPropagation={() =>
                                                                            toggleAudio(
                                                                                audio.path,
                                                                                getItemVolume(item.key)
                                                                            )}
                                                                    >
                                                                        {#if playingPath === audio.path && isAudioPlaying}
                                                                            <svg
                                                                                viewBox="0 0 24 24"
                                                                                fill="currentColor"
                                                                                stroke="none"
                                                                                width="11"
                                                                                height="11"
                                                                            >
                                                                                <rect
                                                                                    x="5"
                                                                                    y="3"
                                                                                    width="4"
                                                                                    height="18"
                                                                                    rx="1"
                                                                                />
                                                                                <rect
                                                                                    x="15"
                                                                                    y="3"
                                                                                    width="4"
                                                                                    height="18"
                                                                                    rx="1"
                                                                                />
                                                                            </svg>
                                                                        {:else}
                                                                            <svg
                                                                                viewBox="0 0 24 24"
                                                                                fill="currentColor"
                                                                                stroke="none"
                                                                                width="11"
                                                                                height="11"
                                                                            >
                                                                                <polygon
                                                                                    points="5 3 19 12 5 21 5 3"
                                                                                />
                                                                            </svg>
                                                                        {/if}
                                                                    </button>
                                                                    <!-- 从列表移除 -->
                                                                    <button
                                                                        class="audio-btn audio-btn--delete"
                                                                        title={i18n('removeFromList')}
                                                                        on:click|stopPropagation={() =>
                                                                            deleteAudioFileForKey(
                                                                                audio.path,
                                                                                item.key
                                                                            )}
                                                                    >
                                                                        <svg
                                                                            viewBox="0 0 24 24"
                                                                            fill="none"
                                                                            stroke="currentColor"
                                                                            stroke-width="2"
                                                                            width="11"
                                                                            height="11"
                                                                        >
                                                                            <polyline points="3 6 5 6 21 6" />
                                                                            <path
                                                                                d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"
                                                                            />
                                                                            <path d="M10 11v6M14 11v6" />
                                                                        </svg>
                                                                    </button>
                                                                </div>
                                                            </div>
                                                        {/each}
                                                    {/if}
                                                    <!-- 上传按钮（始终在列表底部） -->
                                                    <label
                                                        class="audio-upload-btn audio-upload-btn--bottom {isUploadingAudio
                                                            ? 'audio-upload-btn--loading'
                                                            : ''}"
                                                        title={i18n('uploadAudioFile')}
                                                    >
                                                        {#if isUploadingAudio}
                                                            <svg
                                                                class="fn__rotate"
                                                                viewBox="0 0 24 24"
                                                                fill="none"
                                                                stroke="currentColor"
                                                                stroke-width="2"
                                                                width="12"
                                                                height="12"
                                                            >
                                                                <path d="M21 12a9 9 0 11-6.219-8.56" />
                                                            </svg>
                                                        {:else}
                                                            <svg
                                                                viewBox="0 0 24 24"
                                                                fill="none"
                                                                stroke="currentColor"
                                                                stroke-width="2"
                                                                width="12"
                                                                height="12"
                                                            >
                                                                <path
                                                                    d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"
                                                                />
                                                                <polyline points="17 8 12 3 7 8" />
                                                                <line x1="12" y1="3" x2="12" y2="15" />
                                                            </svg>
                                                        {/if}
                                                        {i18n('uploadAudio')}
                                                        <input
                                                            type="file"
                                                            accept="audio/*,.mp3,.wav,.ogg,.aac,.flac,.m4a"
                                                            multiple
                                                            style="display:none"
                                                            disabled={isUploadingAudio}
                                                            on:change={e => handleAudioUploadInput(e, item.key)}
                                                        />
                                                    </label>
                                                {/each}
                                            </div>
                                        </div>
                                    {:else}
                                        <!-- 普通设置项 -->
                                        <Form.Wrap
                                            title={item.title}
                                            description={item.description}
                                            direction={item?.direction}
                                        >
                                            {#if item.type === 'project-selector'}
                                                <div
                                                    class="custom-select"
                                                    style="position: relative; width: 300px;"
                                                >
                                                    <div style="position: relative;">
                                                        <input
                                                            type="text"
                                                            class="b3-text-field"
                                                            style="cursor: pointer; width: 100%; box-sizing: border-box; padding-right: 28px;"
                                                            readonly
                                                            value={getProjectNameById(
                                                                settings.unassignedTasksProjectId
                                                            )}
                                                            placeholder={i18n('pleaseSelectProject') ||
                                                                '请选择项目'}
                                                            on:click={e => toggleDropdown(e, item.key)}
                                                        />
                                                        <svg
                                                            style="position: absolute; right: 8px; top: 50%; transform: translateY(-50%); width: 12px; height: 12px; pointer-events: none; opacity: 0.5;"
                                                        >
                                                            <use xlink:href="#iconDown"></use>
                                                        </svg>
                                                    </div>
                                                    {#if activeDropdownKey === item.key}
                                                        <div
                                                            use:mountPopup
                                                            class="b3-menu"
                                                            style="position: absolute; width: 100%; min-width: 300px; z-index: 100; margin-top: 4px; box-shadow: var(--b3-menu-shadow); background: var(--b3-menu-background); border: 1px solid var(--b3-border-color); border-radius: var(--b3-border-radius);"
                                                        >
                                                            <!-- ProjectSelectorPopup will mount its structure here -->
                                                        </div>
                                                    {/if}
                                                </div>
                                            {:else}
                                                <Form.Input
                                                    type={item.type}
                                                    key={item.key}
                                                    value={item.value}
                                                    placeholder={item?.placeholder}
                                                    options={item?.options}
                                                    slider={item?.slider}
                                                    button={item?.button}
                                                    disabled={item?.disabled}
                                                    on:changed={onChanged}
                                                />
                                            {/if}
                                        </Form.Wrap>
                                        {#if item.key === 'icsCloudUrl' && settings.icsSyncMethod === 's3'}
                                            <div class="ics-cloud-url-warning">
                                                {i18n('icsCloudUrlQiniuWarning')}
                                            </div>
                                        {/if}
                                    {/if}
                                {/if}
                            {/each}
                        </SettingSubGroup>
                    {/each}
                {:else if currentGroup?.items}
                    {#each currentGroup.items as item (item.key)}
                        {#if !item.hidden}
                            {#if item.type === 'custom-audio'}
                                <!-- 自定义音频选择器 -->
                                <div class="item-wrap b3-label config__item audio-picker-wrap">
                                    <!-- 顶部：标题 + 上传按钮 -->
                                    <div class="fn__flex-1">
                                        <span class="title">{item.title}</span>
                                        {#if item.description}
                                            <div class="b3-label__text">{item.description}</div>
                                        {/if}
                                    </div>
                                    <!-- 当前选中的音频显示 + 文件列表 -->
                                    <div class="audio-inline-list" style="width:100%;margin-top:4px">
                                        {#each [getAudioFilesForKey(item.key)] as audioFilesForKey}
                                            <!-- 文件列表 -->
                                            {#if audioFilesForKey.length > 0}
                                                {#each audioFilesForKey.filter(a => a.path) as audio}
                                                    {@const isSelected =
                                                        settings.audioSelected?.[item.key] ===
                                                        audio.path}
                                                    <div
                                                        class="audio-row {isSelected
                                                            ? 'audio-row--selected'
                                                            : ''}"
                                                        role="button"
                                                        tabindex="0"
                                                        on:click={() =>
                                                            toggleSettingValue(item.key, audio.path)}
                                                        on:keydown={e => {
                                                            if (e.key === 'Enter' || e.key === ' ') {
                                                                e.preventDefault();
                                                                toggleSettingValue(
                                                                    item.key,
                                                                    audio.path
                                                                );
                                                            }
                                                        }}
                                                    >
                                                        <div class="audio-row__name" title={audio.name}>
                                                            <svg
                                                                viewBox="0 0 24 24"
                                                                fill="none"
                                                                stroke="currentColor"
                                                                stroke-width="2"
                                                                width="12"
                                                                height="12"
                                                                style="flex-shrink:0;opacity:0.5"
                                                            >
                                                                <path d="M9 18V5l12-2v13" />
                                                                <circle cx="6" cy="18" r="3" />
                                                                <circle cx="18" cy="16" r="3" />
                                                            </svg>
                                                            <span>{audio.name}</span>
                                                            {#if isSelected}
                                                                <span class="audio-row__badge">
                                                                    {i18n('currentAudio')}
                                                                </span>
                                                            {/if}
                                                        </div>
                                                        <div class="audio-row__btns">
                                                            <button
                                                                class="audio-btn audio-btn--play"
                                                                title={playingPath === audio.path &&
                                                                isAudioPlaying
                                                                    ? i18n('audioPause')
                                                                    : i18n('audioPreview')}
                                                                on:click|stopPropagation={() =>
                                                                    toggleAudio(
                                                                        audio.path,
                                                                        getItemVolume(item.key)
                                                                    )}
                                                            >
                                                                {#if playingPath === audio.path && isAudioPlaying}
                                                                    <svg
                                                                        viewBox="0 0 24 24"
                                                                        fill="currentColor"
                                                                        stroke="none"
                                                                        width="11"
                                                                        height="11"
                                                                    >
                                                                        <rect
                                                                            x="5"
                                                                            y="3"
                                                                            width="4"
                                                                            height="18"
                                                                            rx="1"
                                                                        />
                                                                        <rect
                                                                            x="15"
                                                                            y="3"
                                                                            width="4"
                                                                            height="18"
                                                                            rx="1"
                                                                        />
                                                                    </svg>
                                                                {:else}
                                                                    <svg
                                                                        viewBox="0 0 24 24"
                                                                        fill="currentColor"
                                                                        stroke="none"
                                                                        width="11"
                                                                        height="11"
                                                                    >
                                                                        <polygon
                                                                            points="5 3 19 12 5 21 5 3"
                                                                        />
                                                                    </svg>
                                                                {/if}
                                                            </button>
                                                            <!-- 从列表移除 -->
                                                            <button
                                                                class="audio-btn audio-btn--delete"
                                                                title={i18n('removeFromList')}
                                                                on:click|stopPropagation={() =>
                                                                    deleteAudioFileForKey(
                                                                        audio.path,
                                                                        item.key
                                                                    )}
                                                            >
                                                                <svg
                                                                    viewBox="0 0 24 24"
                                                                    fill="none"
                                                                    stroke="currentColor"
                                                                    stroke-width="2"
                                                                    width="11"
                                                                    height="11"
                                                                >
                                                                    <polyline points="3 6 5 6 21 6" />
                                                                    <path
                                                                        d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"
                                                                    />
                                                                    <path d="M10 11v6M14 11v6" />
                                                                </svg>
                                                            </button>
                                                        </div>
                                                    </div>
                                                {/each}
                                            {/if}
                                            <!-- 上传按钮（始终在列表底部） -->
                                            <label
                                                class="audio-upload-btn audio-upload-btn--bottom {isUploadingAudio
                                                    ? 'audio-upload-btn--loading'
                                                    : ''}"
                                                title={i18n('uploadAudioFile')}
                                            >
                                                {#if isUploadingAudio}
                                                    <svg
                                                        class="fn__rotate"
                                                        viewBox="0 0 24 24"
                                                        fill="none"
                                                        stroke="currentColor"
                                                        stroke-width="2"
                                                        width="12"
                                                        height="12"
                                                    >
                                                        <path d="M21 12a9 9 0 11-6.219-8.56" />
                                                    </svg>
                                                {:else}
                                                    <svg
                                                        viewBox="0 0 24 24"
                                                        fill="none"
                                                        stroke="currentColor"
                                                        stroke-width="2"
                                                        width="12"
                                                        height="12"
                                                    >
                                                        <path
                                                            d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"
                                                        />
                                                        <polyline points="17 8 12 3 7 8" />
                                                        <line x1="12" y1="3" x2="12" y2="15" />
                                                    </svg>
                                                {/if}
                                                {i18n('uploadAudio')}
                                                <input
                                                    type="file"
                                                    accept="audio/*,.mp3,.wav,.ogg,.aac,.flac,.m4a"
                                                    multiple
                                                    style="display:none"
                                                    disabled={isUploadingAudio}
                                                    on:change={e => handleAudioUploadInput(e, item.key)}
                                                />
                                            </label>
                                        {/each}
                                    </div>
                                </div>
                            {:else}
                                <!-- 普通设置项 -->
                                <Form.Wrap
                                    title={item.title}
                                    description={item.description}
                                    direction={item?.direction}
                                >
                                    {#if item.type === 'project-selector'}
                                        <div
                                            class="custom-select"
                                            style="position: relative; width: 300px;"
                                        >
                                            <div style="position: relative;">
                                                <input
                                                    type="text"
                                                    class="b3-text-field"
                                                    style="cursor: pointer; width: 100%; box-sizing: border-box; padding-right: 28px;"
                                                    readonly
                                                    value={getProjectNameById(
                                                        settings.unassignedTasksProjectId
                                                    )}
                                                    placeholder={i18n('pleaseSelectProject') ||
                                                        '请选择项目'}
                                                    on:click={e => toggleDropdown(e, item.key)}
                                                />
                                                <svg
                                                    style="position: absolute; right: 8px; top: 50%; transform: translateY(-50%); width: 12px; height: 12px; pointer-events: none; opacity: 0.5;"
                                                >
                                                    <use xlink:href="#iconDown"></use>
                                                </svg>
                                            </div>
                                            {#if activeDropdownKey === item.key}
                                                <div
                                                    use:mountPopup
                                                    class="b3-menu"
                                                    style="position: absolute; width: 100%; min-width: 300px; z-index: 100; margin-top: 4px; box-shadow: var(--b3-menu-shadow); background: var(--b3-menu-background); border: 1px solid var(--b3-border-color); border-radius: var(--b3-border-radius);"
                                                >
                                                    <!-- ProjectSelectorPopup will mount its structure here -->
                                                </div>
                                            {/if}
                                        </div>
                                    {:else}
                                        <Form.Input
                                            type={item.type}
                                            key={item.key}
                                            value={item.value}
                                            placeholder={item?.placeholder}
                                            options={item?.options}
                                            slider={item?.slider}
                                            button={item?.button}
                                            disabled={item?.disabled}
                                            on:changed={onChanged}
                                        />
                                    {/if}
                                </Form.Wrap>
                            {/if}
                        {/if}
                    {/each}
                {/if}
            </div>
        {/if}
    </div>
</div>

<style lang="scss">
    .ics-cloud-url-warning {
        margin-top: -8px;
        margin-bottom: 16px;
        color: var(--b3-theme-error, #d23f31);
        font-size: 12px;
        line-height: 1.6;
    }

    .config__panel {
        height: 100%;
        display: flex;
        flex-direction: row;
        overflow: hidden;
    }
    .config__tab-sidebar {
        width: min(30%, 200px);
        display: flex;
        flex-direction: column;

        .b3-tab-bar {
            flex: 1;
            overflow: auto;
        }

        .config__search-wrap {
            padding: 6px;
            border-bottom: 1px solid var(--b3-border-color);
            background: var(--b3-theme-background);
        }

        .config__search-input {
            width: 100%;
            box-sizing: border-box;
        }

        .b3-list-item {
            display: flex;
            align-items: center;
            overflow: hidden;
            padding-top: 4px;
        }

        .tab-item__text {
            display: block;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            min-width: 0;
        }

        .tab-item__icon {
            width: 16px;
            height: 16px;
            flex-shrink: 0;
            margin-right: 8px;
            color: inherit;
            fill: currentColor;
        }
    }

    .config__tab-wrap {
        flex: 1;
        height: 100%;
        overflow: auto;
        padding: 2px;
        background-color: var(--b3-theme-background);
    }

    .config__panel--mobile .config__tab-wrap > .config__tab-container {
        // 覆盖宿主设置页的内边距，为手机端内容保留更多空间。
        padding: 8px;
        scroll-padding-block: 8px;
    }

    .config__search-empty {
        color: var(--b3-theme-on-surface-light);
        font-size: 13px;
        padding: 24px 16px;
    }

    /* audio picker 内联于普通设置项同一行 */
    .audio-picker-wrap {
        flex-direction: row;
        align-items: flex-start;
        flex-wrap: wrap;
        gap: 6px 0;

        /* 和普通 form-wrap 一致：左侧标题占主要空间，右侧是操作区 */
        .title {
            font-weight: bold;
            color: var(--b3-theme-primary);
        }

        /* 音频列表占满整行宽度 */
        .audio-inline-list {
            width: 100%;
            margin-top: 4px;
        }
    }

    /* 音频文件列表（内联，每个音频设置项内独立展示） */
    .audio-inline-list {
        display: flex;
        flex-direction: column;
        gap: 2px;
        border-radius: 6px;
        border: 1px solid var(--b3-border-color);
        padding: 3px;
        background: var(--b3-theme-background);
    }

    .audio-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 4px 7px;
        border-radius: 4px;
        border: 1px solid transparent;
        background: transparent;
        transition: all 0.12s;
        gap: 6px;
        cursor: pointer;

        &:hover {
            background: var(--b3-theme-background-light);
        }

        &--selected {
            background: color-mix(in srgb, var(--b3-theme-primary) 8%, var(--b3-theme-background));
            border-color: color-mix(in srgb, var(--b3-theme-primary) 30%, transparent);
        }

        &__name {
            display: flex;
            align-items: center;
            gap: 5px;
            flex: 1;
            min-width: 0;
            font-size: 12px;
            color: var(--b3-theme-on-surface);

            span {
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
            }
        }

        &__badge {
            font-size: 10px;
            padding: 1px 4px;
            border-radius: 3px;
            background: var(--b3-theme-primary);
            color: #fff;
            flex-shrink: 0;
            line-height: 1.4;
        }

        &__btns {
            display: flex;
            gap: 3px;
            flex-shrink: 0;
        }
    }

    /* 上传按钮 */
    .audio-upload-btn {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 3px 8px;
        font-size: 12px;
        border-radius: 4px;
        background: var(--b3-theme-primary);
        color: #fff;
        cursor: pointer;
        border: none;
        transition: opacity 0.15s;
        user-select: none;
        line-height: 1.6;

        &:hover {
            opacity: 0.85;
        }
        &--loading {
            opacity: 0.6;
            cursor: default;
        }

        /* 列表底部全宽上传区域 */
        &--bottom {
            display: flex;
            width: 100%;
            justify-content: center;
            background: transparent;
            color: var(--b3-theme-on-surface-light);
            border: 1px dashed var(--b3-border-color);
            border-radius: 4px;
            margin-top: 2px;
            padding: 5px 8px;
            font-size: 12px;
            opacity: 0.75;

            &:hover {
                opacity: 1;
                border-color: var(--b3-theme-primary);
                color: var(--b3-theme-primary);
                background: color-mix(in srgb, var(--b3-theme-primary) 6%, transparent);
            }
        }
    }

    /* 小按钮 (play/select/delete) */
    .audio-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 22px;
        height: 22px;
        border-radius: 3px;
        border: 1px solid var(--b3-border-color);
        background: transparent;
        cursor: pointer;
        transition: all 0.12s;
        color: var(--b3-theme-on-surface);
        padding: 0;

        &:hover {
            background: var(--b3-theme-background-light);
        }

        &--play {
            color: var(--b3-theme-primary);
            &:hover {
                background: color-mix(in srgb, var(--b3-theme-primary) 12%, transparent);
                border-color: var(--b3-theme-primary);
            }
        }
        &--delete {
            color: var(--b3-theme-error, #ef4444);
            &:hover {
                background: color-mix(in srgb, var(--b3-theme-error, #ef4444) 12%, transparent);
                border-color: var(--b3-theme-error, #ef4444);
            }
        }
    }
</style>
