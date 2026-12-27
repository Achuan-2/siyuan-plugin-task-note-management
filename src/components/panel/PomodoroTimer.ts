import { showMessage, confirm, getFrontend, getBackend, Dialog } from "siyuan";
import { PomodoroRecordManager, type PomodoroSession } from "../dataManager/pomodoroRecord";
import { getBlockByID, getBlockAttrs, setBlockAttrs, openBlock, sendNotification, cancelNotification } from "../../api";
import { i18n } from "../../pluginInstance";
import { resolveAudioPath } from "../../utils/audioUtils";
import { showStatsDialog } from "../stats/ShowStatsDialog";
import {
    POMODORO_ICON_SVGS, POMODORO_TOOLBAR_ICON_SVGS, createPomodoroIconRenderer,
    renderPomodoroIcons, setPomodoroIcon, renderPomodoroToolbarIcon, setPomodoroToolbarIcon,
    getNativePomodoroMenuIcon
} from "../render/pomodoroIcons";


const BLOCK_POMODORO_COUNT_ATTR = "custom-task-pomodoro-count";
const BLOCK_POMODORO_MINUTES_ATTR = "custom-task-pomodoro-minutes";

interface RestPopupOptions {
    kind: 'random' | 'scheduled';
    endsAt: number;
    showCloseButton: boolean;
}


export class PomodoroTimer {
    // 静态变量：跟踪全局的BrowserWindow实例
    private static browserWindowInstance: any = null;
    private static browserWindowTimer: PomodoroTimer | null = null;

    private reminder: any;
    private settings: any;
    private container: HTMLElement;
    private timeDisplay: HTMLElement;
    private statusDisplay: HTMLElement;

    private startPauseBtn: HTMLElement;
    private stopBtn: HTMLElement;
    private circularProgress: SVGCircleElement;
    private expandToggleBtn: HTMLElement;
    private statsContainer: HTMLElement;
    private todayFocusDisplay: HTMLElement;
    private weekFocusDisplay: HTMLElement;
    private modeToggleBtn: HTMLElement;
    private minimizeBtn: HTMLElement;
    private mainSwitchBtn: HTMLElement; // 新增：主切换按钮
    private moreMenuBtn: HTMLElement;
    private randomRestToggleBtn: HTMLElement;
    private switchMenuMode: 'status' | 'more' = 'status';
    private switchMenu: HTMLElement; // 新增：切换菜单
    private switchMenuAnchor: HTMLElement | null = null;
    private switchMenuHideTimer: number | null = null;
    private soundControlBtn: HTMLElement; // 新增：声音控制按钮
    private volumeSlider: HTMLInputElement; // 新增：音量滑块
    private volumeContainer: HTMLElement; // 新增：音量容器
    private minimizedView: HTMLElement;
    private minimizedIcon: HTMLElement;
    private minimizedBg: HTMLElement;
    private minimizedOverlay: HTMLElement;
    private restoreBtn: HTMLElement;
    private minimizedModeBtn: HTMLElement;
    private minimizedTimeDisplay: HTMLElement;
    private minimizedProgressFill: HTMLElement;
    private minimizedPlayPauseBtn: HTMLElement;
    private minimizedStopBtn: HTMLElement;
    private minimizedTitle: HTMLElement;
    private fullscreenBtn: HTMLElement; // 新增：全屏模式按钮
    private exitFullscreenBtn: HTMLElement; // 新增：退出全屏按钮
    private plugin: any; // 插件实例引用，用于调用插件方法

    private isOpeningEditDialog: boolean = false;
    private isBindingFocusTarget = false;
    private isRunning: boolean = false;
    private isPaused: boolean = false;
    private componentsReady: Promise<void>;
    private startOnShowPromise: Promise<void> | null = null;
    private isWorkPhase: boolean = true;
    private isLongBreak: boolean = false;
    private isCountUp: boolean = false;
    private isBackgroundAudioMuted: boolean = false; // 背景音静音状态
    private workVolume: number = 0.5; // 工作背景音音量
    private breakVolume: number = 0.5; // 短休息背景音音量
    private longBreakVolume: number = 0.5; // 长休息背景音音量
    private workEndVolume: number = 1; // 工作结束提示音音量
    private breakEndVolume: number = 1; // 休息结束提示音音量
    private randomRestVolume: number = 1; // 随机微休息队始提示音音量
    private randomRestEndVolume: number = 1; // 随机微休息结束提示音音量
    private timeLeft: number = 0; // 倒计时剩余时间
    private timeElapsed: number = 0; // 正计时已用时间
    private breakTimeLeft: number = 0; // 休息时间剩余
    private totalTime: number = 0;
    private completedPomodoros: number = 0; // 完成的番茄数量
    private timer: number = null;
    private isExpanded: boolean = true;
    private isMinimized: boolean = false;
    private startTime: number = 0; // 记录开始时间
    private phaseStartTime: number = 0; // 当前阶段真实开始时间（不随暂停恢复而重算）
    private activeWorkSessionId: string | null = null; // 开始专注时预创建的记录ID
    private activeWorkSessionStartTime: number = 0; // 当前专注记录的真实开始时间
    private activeWorkSessionStartPromise: Promise<string | null> | null = null;
    private pausedTime: number = 0; // 记录暂停时累计的时间


    // 新增：当前阶段的原始设定时长（用于统计）
    private currentPhaseOriginalDuration: number = 0; // 当前阶段的原始设定时长（分钟）
    // 新增：自动模式相关属性
    private autoMode: boolean = false; // 自动模式状态
    private longBreakInterval: number = 4; // 长休息间隔
    private autoTransitionTimer: number = null; // 自动切换定时器

    private workAudio: HTMLAudioElement = null;
    private breakAudio: HTMLAudioElement = null;
    private longBreakAudio: HTMLAudioElement = null;
    private workEndAudio: HTMLAudioElement = null; // 工作结束提示音
    private breakEndAudio: HTMLAudioElement = null; // 休息结束提示音
    private recordManager: PomodoroRecordManager;
    private audioInitialized: boolean = false;
    private audioInitPromise: Promise<void> | null = null;
    private audioUnlockHandler: ((event: Event) => void) | null = null;
    private audioInitFailTimestamp: number | null = null; // 上次初始化失败时间（ms）
    private readonly AUDIO_INIT_RETRY_BACKOFF: number = 10000; // 失败重试退避（ms）

    private audioCtx: AudioContext | null = null;
    private audioBuffers: Map<string, AudioBuffer> = new Map();
    private activeSources: Map<string, { source: AudioBufferSourceNode, gainNode: GainNode }> = new Map();
    private audioPlaybackGeneration = 0;
    // 独立窗口由所有计时器共享；使用时间戳兼容插件热重载后保留的窗口。
    private static bwAudioPlaybackGeneration = Date.now();

    private isWindowClosed: boolean = false; // 新增：窗口关闭状态标记
    private isRecreatingWindow: boolean = false; // 窗口重建中标记（吸附模式切换时防止 closed 事件杀死计时器和音频）
    private bwAudioDataUrlCache: Map<string, string> = new Map(); // BW 音频 data URL 缓存
    private bwAudioDataUrlRequests: Map<string, Promise<string>> = new Map();
    private pendingSettings: any = null; // pending settings when update skipped due to running

    // 随机微休息相关（改为定期检查机制，类似index.ts）
    private randomRestSounds: HTMLAudioElement[] = [];
    private randomRestEnabled: boolean = false;
    private randomRestEndSound: HTMLAudioElement = null;
    private randomRestEndSoundTimer: number = null; // 结束声音定时器
    private randomRestCount: number = 0; // 随机微休息完成计数
    private randomRestCheckTimer: number = null; // 定期检查定时器
    private randomRestNextTriggerTime: number = 0; // 下次触发时间
    private restPopup: { kind: RestPopupOptions['kind']; close: () => void } | null = null;
    private pomodoroEndWindow: any = null; // 新增：番茄钟结束弹窗
    private pomodoroEndWindowAudio: HTMLAudioElement | null = null;
    private nativeEndPopupDismissed = false;
    private pomodoroEndDialog: Dialog = null; // 新增：番茄钟结束思源Dialog

    private systemNotificationEnabled: boolean = true; // 新增：系统弹窗开关
    private randomRestSystemNotificationEnabled: boolean = true; // 新增：随机微休息系统通知开关
    private randomRestAutoClose: boolean = true // 新增：随机微休息系统通知自动关闭
    private randomRestAutoCloseDelay: number = 5; // 新增：随机微休息系统通知自动关闭延迟

    private isFullscreen: boolean = false; // 新增：全屏模式状态
    private escapeKeyHandler: ((e: KeyboardEvent) => void) | null = null; // 新增：ESC键监听器
    private lastPomodoroTriggerTime: number = -1; // 新增：防止重复触发番茄钟完成逻辑
    private isCompletingPhase: boolean = false; // 新增：防止 completePhase 系列函数重入
    private randomRestWindowCloseTime: number = 0; // 新增：记录随机微休息弹窗应关闭的时间点（用于轮询检查）
    private isTabMode: boolean = false; // 是否为Tab模式
    private currentCircumference: number = 2 * Math.PI * 36; // 当前圆周长度，用于进度计算
    private isMiniMode: boolean = false; // BrowserWindow 迷你模式状态
    private isDocked: boolean = false; // BrowserWindow 吸附模式状态
    private windowModeInitialized: boolean = false;
    private isAlwaysOnTopPinned: boolean = true; // BrowserWindow 是否置顶
    private normalWindowBounds: { x: number; y: number; width: number; height: number } | null = null; // 保存正常窗口位置和大小
    private miniWindowBounds: { x: number; y: number; width: number; height: number } | null = null; // 保存迷你窗口位置和大小
    private domNormalPosition: { left: number; top: number } | null = null; // 保存 DOM 正常窗口位置
    private domMiniPosition: { left: number; top: number } | null = null; // 保存 DOM 迷你窗口位置
    private inheritedWindowBounds: { x: number; y: number; width: number; height: number } | null = null; // 继承的窗口位置信息
    private scheduledNotificationIds: number[] = []; // 已调度的移动端通知ID列表
    private blockPomodoroMetricCache: { blockId: string; count: number; minutes: number } | null = null;
    private volumeSyncTimeout: number = null; // BrowserWindow 音量同步防抖定时器
    private volumeSaveTimeout: number = null; // 音量设置保存防抖定时器
    private domResizeListener: (() => void) | null = null; // DOM 悬浮窗口 resize 监听器

    private static async isWindowFromWorkspace(win: any, workspaceDir: string): Promise<boolean> {
        if (!workspaceDir) {
            return true;
        }

        try {
            const windowWorkspaceDir = await win.webContents.executeJavaScript(
                'window.pomodoroWorkspaceDir || window.localState?.workspaceDir || ""'
            ).catch(() => '');

            return windowWorkspaceDir === workspaceDir;
        } catch (error) {
            return false;
        }
    }

    constructor(reminder: any, settings: any, isCountUp: boolean = false, inheritState?: any, plugin?: any, container?: HTMLElement, orphanedWindow?: any) {
        this.reminder = reminder;
        this.settings = settings;
        this.isCountUp = isCountUp; // 设置计时模式
        this.plugin = plugin; // 保存插件实例引用
        this.isTabMode = !!container; // 如果提供了container参数，则为Tab模式
        this.timeLeft = settings.workDuration * 60;
        this.totalTime = this.timeLeft;
        this.recordManager = PomodoroRecordManager.getInstance();

        // 初始化当前阶段的原始时长（分钟）
        this.currentPhaseOriginalDuration = settings.workDuration;

        // 初始化声音设置
        this.isBackgroundAudioMuted = settings.backgroundAudioMuted || false;
        this.workVolume = Math.max(0, Math.min(1, settings.workVolume ?? 0.5));
        this.breakVolume = Math.max(0, Math.min(1, settings.breakVolume ?? 0.5));
        this.longBreakVolume = Math.max(0, Math.min(1, settings.longBreakVolume ?? 0.5));
        this.workEndVolume = Math.max(0, Math.min(1, settings.workEndVolume ?? 1));
        this.breakEndVolume = Math.max(0, Math.min(1, settings.breakEndVolume ?? 1));
        this.randomRestVolume = Math.max(0, Math.min(1, settings.randomRestVolume ?? 1));
        this.randomRestEndVolume = Math.max(0, Math.min(1, settings.randomRestEndVolume ?? 1));

        // 初始化系统弹窗设置
        this.systemNotificationEnabled = settings.systemNotification !== false;

        // 初始化随机微休息设置
        this.randomRestEnabled = settings.randomRestEnabled || false;
        this.randomRestSystemNotificationEnabled = settings.randomRestSystemNotification !== false; // 新增
        this.randomRestAutoClose = true;
        this.randomRestAutoCloseDelay = 5;

        // 初始化自动模式设置
        this.autoMode = settings.autoMode || false;
        this.longBreakInterval = Math.max(1, settings.longBreakInterval || 4);

        // 初始化系统弹窗功能
        this.initSystemNotification();



        // 在用户首次交互时解锁音频播放
        this.attachAudioUnlockListeners();



        // 如果有继承状态，应用继承的状态
        if (inheritState) {
            if (inheritState.isRunning) {
                // 无论是否同任务，只要是继承运行状态，就视为上一段专注结束，先记录
                // 注意：这会导致同任务继承时被拆分为两条记录，但能保证时间统计准确
                this.recordPartialWorkSession(inheritState.reminderId, inheritState.reminderTitle, inheritState);
                this.applyInheritedState(inheritState);
                // reminderUpdate事件触发更新
                window.dispatchEvent(new CustomEvent('reminderUpdated'));
            } else {
                // 如果没有运行，但有继承状态，依然继承窗口模式和位置
                this.applyInheritedWindowSettings(inheritState);
            }
        }

        if (orphanedWindow) {
            this.windowModeInitialized = true;
            PomodoroTimer.browserWindowInstance = orphanedWindow;
            this.container = orphanedWindow;
            PomodoroTimer.browserWindowTimer = this;
            this.registerIPCListeners(orphanedWindow);
            this.updateBrowserWindowDisplay(orphanedWindow);
            // CRITICAL: Restore the tick loop if it was running and we recovered state
            // (State recovery happens in recoverOrphanedWindow before constructor for properties,
            // but we need to start the loop if it was running)
            // Check inheritState or just local properties?
            // Since we passed dummyReminder which was populated with title/id,
            // but 'isRunning' etc. were NOT passed to constructor directly via inheritState in recoverOrphanedWindow.
            // We need to sync them in recoverOrphanedWindow or here.
            // Let's assume recoverOrphanedWindow updated the properties on the 'timer' instance AFTER creation?
            // NO, `new` returns the instance. 
            // We need to apply state in constructor if possible, OR allow recoverOrphanedWindow to update it.
            // But valid tick loop needs to start.

            // Let's defer "init components" which loads audio etc.
            this.componentsReady = this.initComponents(container, orphanedWindow);
        } else {
            this.findAndAttachOrphanedWindow();
            this.componentsReady = this.initComponents(container);
        }
    }

    /**
     * 应用继承的番茄钟状态
     */
    private applyInheritedState(inheritState: any) {

        // 继承基本状态
        this.isWorkPhase = inheritState.isWorkPhase;
        this.isLongBreak = inheritState.isLongBreak;

        // 判断是否是任务继承（任务ID不同）
        const isTaskInheritance = inheritState.reminderId && this.reminder.id && inheritState.reminderId !== this.reminder.id;

        // 仅在非任务切换或任务切换且保留进度时，才继承番茄数
        // 如果是新任务，重置番茄钟数量，避免显示错误的已完成数
        if (isTaskInheritance) {
            this.completedPomodoros = 0;
            console.log(`[PomodoroTimer] Task switched: reset pomodoro count, inherited time: ${inheritState.timeLeft}s`);
        } else {
            this.completedPomodoros = inheritState.completedPomodoros || 0;
        }

        // 根据计时模式应用不同的时间状态
        if (this.isCountUp) {
            // 正计时模式
            if (inheritState.isWorkPhase) {
                this.timeElapsed = inheritState.timeElapsed || 0;
                this.breakTimeLeft = 0;
            } else {
                // 休息阶段：继承剩余休息时间和已用工作时间
                this.timeElapsed = inheritState.timeElapsed || 0;
                this.breakTimeLeft = inheritState.breakTimeLeft || (this.isLongBreak ?
                    this.settings.longBreakDuration * 60 : this.settings.breakDuration * 60);
            }

            // 恢复模式：正计时保持原有逻辑
            this.pausedTime = this.timeElapsed;
            this.startTime = Date.now() - (this.timeElapsed * 1000);

        } else {
            // 倒计时模式
            // 强制将剩余时间视为新阶段的总时长，避免后续统计时错误地使用原始workDuration
            const remainingSecs = Math.max(0, inheritState.timeLeft || 0);
            this.timeLeft = remainingSecs;
            this.totalTime = remainingSecs;
            this.timeElapsed = 0;
            this.pausedTime = 0;

            // 设置当前阶段的原始时长（分钟），用于后续统计
            this.currentPhaseOriginalDuration = Math.round(remainingSecs / 60);

            // 由于视作新阶段，重置开始时间
            this.startTime = Date.now();
        }

        // 继承运行状态，但新番茄钟开始时不暂停
        this.isRunning = inheritState.isRunning && !inheritState.isPaused;
        this.isPaused = false;

        if (isTaskInheritance) {
            this.phaseStartTime = Date.now();
            this.activeWorkSessionId = null;
            this.activeWorkSessionStartTime = this.phaseStartTime;
        } else {
            this.phaseStartTime = inheritState.phaseStartTime || inheritState.startTime || this.startTime || 0;
            this.activeWorkSessionId = inheritState.activeWorkSessionId || null;
            this.activeWorkSessionStartTime = inheritState.activeWorkSessionStartTime || this.phaseStartTime || 0;
        }

        if (this.isRunning && this.isWorkPhase && !this.activeWorkSessionId) {
            void this.ensureActiveWorkSessionStarted(this.activeWorkSessionStartTime || this.phaseStartTime || Date.now());
        }

        // 继承窗口模式与设置
        this.applyInheritedWindowSettings(inheritState);
    }

    /**
     * 仅继承窗口模式及位置设置（用于未运行状态下切换任务）
     */
    private applyInheritedWindowSettings(inheritState: any) {
        if (inheritState.isDocked !== undefined || inheritState.isMiniMode !== undefined) {
            this.windowModeInitialized = true;
        }
        // 保存继承的窗口位置信息（稍后在窗口创建后应用）
        if (inheritState.windowBounds) {
            this.inheritedWindowBounds = inheritState.windowBounds;
            console.log("[PomodoroTimer] Saved inherited window position:", this.inheritedWindowBounds);
        }

        // 继承窗口模式状态（吸附模式和迷你模式）
        if (inheritState.isDocked !== undefined) {
            this.isDocked = inheritState.isDocked;
            console.log("[PomodoroTimer] Inherited docked mode state:", this.isDocked);
        }
        if (inheritState.isMiniMode !== undefined) {
            this.isMiniMode = inheritState.isMiniMode;
            console.log("[PomodoroTimer] Inherited mini mode state:", this.isMiniMode);
        }

        // 继承保存的正常窗口位置（用于从吸附模式恢复）
        if (inheritState.normalWindowBounds) {
            this.normalWindowBounds = inheritState.normalWindowBounds;
            console.log("[PomodoroTimer] Inherited saved normal window position:", this.normalWindowBounds);
        }
        if (inheritState.miniWindowBounds) {
            this.miniWindowBounds = inheritState.miniWindowBounds;
            console.log("[PomodoroTimer] Inherited saved mini window position:", this.miniWindowBounds);
        }
        if (inheritState.domNormalPosition) {
            this.domNormalPosition = inheritState.domNormalPosition;
        }
        if (inheritState.domMiniPosition) {
            this.domMiniPosition = inheritState.domMiniPosition;
        }
    }

    /**
     * 获取当前番茄钟状态，用于状态继承
     */
    /**
     * 获取当前番茄钟状态，用于状态继承
     */
    public getCurrentState() {
        // 如果正在运行，计算实时状态
        let currentTimeElapsed = this.timeElapsed;
        let currentTimeLeft = this.timeLeft;
        let currentBreakTimeLeft = this.breakTimeLeft;

        if (this.isRunning && !this.isPaused && this.startTime > 0) {
            const currentTime = Date.now();
            const realElapsedTime = Math.floor((currentTime - this.startTime) / 1000);

            if (this.isCountUp) {
                if (this.isWorkPhase) {
                    currentTimeElapsed = realElapsedTime;
                } else {
                    const totalBreakTime = this.isLongBreak ?
                        this.settings.longBreakDuration * 60 :
                        this.settings.breakDuration * 60;
                    currentBreakTimeLeft = totalBreakTime - realElapsedTime;
                }
            } else {
                currentTimeLeft = this.totalTime - realElapsedTime;
                currentTimeElapsed = realElapsedTime;
            }
        }

        // 获取BrowserWindow窗口位置信息（如果存在）
        let windowBounds: { x: number; y: number; width: number; height: number } | undefined;
        let isFullscreen = this.isFullscreen;
        try {
            if (PomodoroTimer.browserWindowInstance && !PomodoroTimer.browserWindowInstance.isDestroyed()) {
                const win = PomodoroTimer.browserWindowInstance;
                isFullscreen = win.isFullScreen?.() || false;
                // 继承任务状态时保留全屏前的窗口位置，避免把屏幕尺寸写入迷你窗口缓存。
                windowBounds = isFullscreen ? win.getNormalBounds() : win.getBounds();
            }
        } catch (e) {
            console.warn("[PomodoroTimer] Cannot get window position:", e);
        }

        return {
            isRunning: this.isRunning,
            isPaused: this.isPaused,
            isCompletingPhase: this.isCompletingPhase,
            isWorkPhase: this.isWorkPhase,
            isLongBreak: this.isLongBreak,
            isCountUp: this.isCountUp,
            timeElapsed: currentTimeElapsed,
            timeLeft: Math.max(0, currentTimeLeft),
            breakTimeLeft: Math.max(0, currentBreakTimeLeft),
            totalTime: this.totalTime,
            completedPomodoros: this.completedPomodoros,
            reminderTitle: this.reminder.title,
            reminderId: this.reminder.id,
            blockId: this.reminder.blockId,
            reminderUrl: this.reminder.url,
            isBlockPomodoro: this.reminder.isBlockPomodoro,
            currentPhaseOriginalDuration: this.currentPhaseOriginalDuration,
            startTime: this.startTime,
            phaseStartTime: this.phaseStartTime,
            activeWorkSessionId: this.activeWorkSessionId,
            activeWorkSessionStartTime: this.activeWorkSessionStartTime,
            lastPomodoroTriggerTime: this.lastPomodoroTriggerTime,
            randomRestCount: this.randomRestCount,
            randomRestEnabled: this.randomRestEnabled,
            todayFocusMinutes: this.recordManager.getTodayFocusTime(),
            weekFocusMinutes: this.recordManager.getWeekFocusTime(),
            windowBounds: windowBounds, // 窗口位置信息
            isDocked: this.isDocked, // 新增：吸附模式状态
            isMiniMode: this.isMiniMode, // 新增：迷你模式状态
            isFullscreen,
            isPinned: this.isAlwaysOnTopPinned, // 是否置顶
            normalWindowBounds: this.normalWindowBounds, // 新增：保存的正常窗口位置
            miniWindowBounds: this.miniWindowBounds, // 新增：保存的迷你窗口位置
            domNormalPosition: this.domNormalPosition, // 新增：DOM 正常窗口位置
            domMiniPosition: this.domMiniPosition, // 新增：DOM 迷你窗口位置
            randomRestNextTriggerTime: this.randomRestNextTriggerTime, // 新增：记录下次随机休息时间
            isBackgroundAudioMuted: this.isBackgroundAudioMuted,
            workVolume: this.workVolume,
            breakVolume: this.breakVolume,
            longBreakVolume: this.longBreakVolume
        };
    }

    private resetPhaseTracking() {
        this.closeRestPopup('scheduled');
        this.phaseStartTime = 0;
        this.activeWorkSessionId = null;
        this.activeWorkSessionStartTime = 0;
        this.activeWorkSessionStartPromise = null;
    }

    private getWorkSessionStartDate(): Date | undefined {
        const startTimestamp = this.activeWorkSessionStartTime || this.phaseStartTime || this.startTime;
        return startTimestamp > 0 ? new Date(startTimestamp) : undefined;
    }

    private async ensureActiveWorkSessionStarted(startTimestamp?: number) {
        if (!this.isWorkPhase || this.activeWorkSessionId) {
            return;
        }
        if (this.activeWorkSessionStartPromise) {
            await this.activeWorkSessionStartPromise;
            return;
        }

        const sessionStartTime = startTimestamp || this.phaseStartTime || Date.now();
        this.phaseStartTime = this.phaseStartTime || sessionStartTime;
        this.activeWorkSessionStartTime = sessionStartTime;

        const request = this.recordManager.startWorkSession(
            this.reminder.id,
            this.reminder.title || (i18n('pomodoroFocusDefault') || '番茄专注'),
            this.currentPhaseOriginalDuration || this.settings.workDuration || 25,
            this.isCountUp,
            new Date(sessionStartTime)
        ).catch(error => {
            console.error("[PomodoroTimer] Failed to create in-progress pomodoro record:", error);
            return null;
        });
        this.activeWorkSessionStartPromise = request;
        const sessionId = await request;
        // 保存可能跨越阶段切换；旧请求不能覆盖新阶段的记录 ID。
        if (this.activeWorkSessionStartPromise === request) {
            this.activeWorkSessionStartPromise = null;
            this.activeWorkSessionId = sessionId;
        }
    }

    private async finishActiveWorkSession(
        minutes: number,
        eventId: string,
        eventTitle: string,
        originalDuration: number,
        completed: boolean,
        isCountUp: boolean,
        endTime: Date = new Date()
    ): Promise<PomodoroSession | null> {
        const startTime = this.getWorkSessionStartDate();
        const startRequest = this.activeWorkSessionStartPromise;
        const existingSessionId = this.activeWorkSessionId;
        // 在首次等待前交出旧阶段的记录，避免后台保存完成后清掉新阶段记录。
        this.activeWorkSessionId = null;
        this.activeWorkSessionStartTime = 0;
        this.activeWorkSessionStartPromise = null;
        const activeSessionId = existingSessionId || (startRequest ? await startRequest : null);
        let session: PomodoroSession | null = null;

        if (activeSessionId) {
            session = await this.recordManager.finishWorkSession(
                activeSessionId,
                minutes,
                eventId,
                eventTitle,
                originalDuration,
                completed,
                isCountUp,
                {
                    startTime,
                    endTime
                }
            );
        } else {
            session = await this.recordManager.recordWorkSession(
                minutes,
                eventId,
                eventTitle,
                originalDuration,
                completed,
                isCountUp,
                {
                    startTime,
                    endTime
                }
            );
        }

        return session;
    }

    // 结束记录保留当前阶段的时间快照，存储与备注弹窗不阻塞下一阶段。
    private recordCompletedWorkPhase(minutes: number) {
        const completion = this.finishActiveWorkSession(
            minutes,
            this.reminder.id,
            this.reminder.title || (i18n('pomodoroFocusDefault') || '番茄专注'),
            minutes,
            true,
            false
        );
        this.phaseStartTime = 0;
        void completion.then(session => {
            if (this.isWindowClosed) return;
            this.updateStatsDisplay();
            this.openPomodoroCompletionNotePopup(session);
        }).catch(error => {
            console.error('[PomodoroTimer] Failed to save completed work phase:', error);
        });
    }

    private recordCompletedBreakPhase() {
        const completion = this.recordManager.recordBreakSession(
            this.currentPhaseOriginalDuration,
            this.reminder.id,
            this.reminder.title || (i18n('pomodoroFocusDefault') || '番茄专注'),
            this.currentPhaseOriginalDuration,
            this.isLongBreak,
            true,
            {
                startTime: this.phaseStartTime > 0 ? new Date(this.phaseStartTime) : undefined,
                endTime: new Date()
            }
        );
        this.phaseStartTime = 0;
        void completion.then(() => {
            if (!this.isWindowClosed) this.updateStatsDisplay();
        }).catch(error => {
            console.error('[PomodoroTimer] Failed to save completed break phase:', error);
        });
    }

    private playAudioWithoutBlocking(audio: HTMLAudioElement) {
        if (!audio) return;
        void this.safePlayAudio(audio).catch(error => {
            console.warn('[PomodoroTimer] Failed to play phase audio:', error);
        });
    }

    private async playPhaseBackgroundAudio(force: boolean = false) {
        const generation = this.audioPlaybackGeneration;
        try {
            if (force || !this.audioInitialized) await this.initializeAudioPlayback(force);
            if (this.isWindowClosed || generation !== this.audioPlaybackGeneration) return;
            const audio = this.isWorkPhase ? this.workAudio : (this.isLongBreak ? this.longBreakAudio : this.breakAudio);
            this.playAudioWithoutBlocking(audio);
        } catch (error) {
            console.warn('[PomodoroTimer] Failed to initialize phase audio:', error);
        }
    }

    /**
     * 获取CSS变量的值
     */
    private getCssVariable(variableName: string): string {
        try {
            if (typeof document === 'undefined' || typeof window === 'undefined') return '';
            const root = document.documentElement;
            const styles = window.getComputedStyle(root);
            return styles.getPropertyValue(variableName).trim();
        } catch {
            return '';
        }
    }

    /**
     * Emoji 跨平台回退字体链（尤其用于 Linux/银河麒麟）
     */
    private getEmojiFontFallbackList(): string {
        return `"Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol", "Noto Color Emoji", "EmojiOne Color", "Twemoji Mozilla", "Emojis Additional", "Emojis Reset", BlinkMacSystemFont, Helvetica, "PingFang SC", "Luxi Sans", "DejaVu Sans", Arial, "Microsoft Yahei", "Hiragino Sans GB", "Source Han Sans SC", sans-serif, emojis`;
    }

    /**
     * DOM 模式下使用的字体（仅使用思源字体变量）
     */
    private getPomodoroDomFontFamilyCss(): string {
        return `var(--b3-font-family)`;
    }

    /**
     * BrowserWindow 模式下的字体配置（将变量解析后注入到独立页面）
     */
    private getPomodoroBrowserWindowFontConfig(): { fontFamily: string; fontFaceCss: string } {
        const baseFont = this.getCssVariable('--b3-font-family');
        const fontFamily = baseFont
            ? `${baseFont}, ${this.getEmojiFontFallbackList()}`
            : this.getEmojiFontFallbackList();

        return {
            fontFamily,
            fontFaceCss: this.getPomodoroBrowserWindowFontFaceCss(baseFont)
        };
    }

    private normalizeFontFamilyName(fontFamily: string): string {
        return fontFamily.trim().replace(/^['"]|['"]$/g, '');
    }

    private extractFontFamilyNames(fontFamilyValue: string): string[] {
        if (!fontFamilyValue) return [];

        const genericFamilies = new Set([
            'serif',
            'sans-serif',
            'monospace',
            'cursive',
            'fantasy',
            'system-ui',
            'ui-serif',
            'ui-sans-serif',
            'ui-monospace',
            'ui-rounded',
            'emoji',
            'math',
            'fangsong',
            'inherit',
            'initial',
            'unset'
        ]);

        return fontFamilyValue
            .split(',')
            .map(item => this.normalizeFontFamilyName(item))
            .filter(item => item && !genericFamilies.has(item.toLowerCase()));
    }

    private convertCssUrlsToAbsolute(cssText: string, baseUrl?: string): string {
        if (!cssText) return '';
        const resolvedBaseUrl = baseUrl || window.location.href;

        return cssText.replace(/url\(([^)]+)\)/g, (_match, rawUrl) => {
            const originalUrl = String(rawUrl).trim();
            const unquotedUrl = originalUrl.replace(/^['"]|['"]$/g, '');

            if (!unquotedUrl || /^(data:|https?:|file:|blob:|app:|about:|chrome:|mailto:|#)/i.test(unquotedUrl)) {
                return `url(${originalUrl})`;
            }

            try {
                const absoluteUrl = new URL(unquotedUrl, resolvedBaseUrl).href;
                const quote = originalUrl.startsWith("'") ? "'" : (originalUrl.startsWith('"') ? '"' : '');
                return `url(${quote}${absoluteUrl}${quote})`;
            } catch {
                return `url(${originalUrl})`;
            }
        });
    }

    private collectMatchingFontFaceRules(cssRules: CSSRuleList | undefined, fontFamilyNames: Set<string>, output: Set<string>) {
        if (!cssRules || fontFamilyNames.size === 0) return;

        const fontFaceRuleType = typeof CSSRule !== 'undefined' ? CSSRule.FONT_FACE_RULE : 5;
        const importRuleType = typeof CSSRule !== 'undefined' ? CSSRule.IMPORT_RULE : 3;

        Array.from(cssRules).forEach((rule: any) => {
            if (!rule) return;

            if (rule.type === fontFaceRuleType) {
                const familyName = this.normalizeFontFamilyName(rule.style?.getPropertyValue?.('font-family') || '');
                if (familyName && fontFamilyNames.has(familyName)) {
                    const baseUrl = rule.parentStyleSheet?.href || window.location.href;
                    output.add(this.convertCssUrlsToAbsolute(rule.cssText, baseUrl));
                }
                return;
            }

            if (rule.type === importRuleType && rule.styleSheet?.cssRules) {
                this.collectMatchingFontFaceRules(rule.styleSheet.cssRules, fontFamilyNames, output);
                return;
            }

            if (rule.cssRules) {
                this.collectMatchingFontFaceRules(rule.cssRules, fontFamilyNames, output);
            }
        });
    }

    private getPomodoroBrowserWindowFontFaceCss(fontFamilyValue: string): string {
        try {
            if (typeof document === 'undefined' || typeof window === 'undefined') return '';

            const fontFamilyNames = new Set(this.extractFontFamilyNames(fontFamilyValue));
            if (fontFamilyNames.size === 0) return '';

            const fontFaceCssSet = new Set<string>();
            Array.from(document.styleSheets || []).forEach((styleSheet: StyleSheet) => {
                try {
                    this.collectMatchingFontFaceRules((styleSheet as CSSStyleSheet).cssRules, fontFamilyNames, fontFaceCssSet);
                } catch {
                    // 忽略无权限读取的样式表
                }
            });

            return Array.from(fontFaceCssSet).join('\n');
        } catch {
            return '';
        }
    }

    /**
     * 调整颜色亮度（简单实现）
     */
    private adjustColor(color: string, amount: number): string {
        // 简单实现：如果有透明度或复杂颜色，直接返回原色
        if (color.includes('rgba') || color.includes('hsl')) return color;
        // 对于十六进制颜色，简单调整
        if (color.startsWith('#')) {
            const num = parseInt(color.slice(1), 16);
            const r = Math.min(255, Math.max(0, (num >> 16) + amount));
            const g = Math.min(255, Math.max(0, ((num >> 8) & 0x00FF) + amount));
            const b = Math.min(255, Math.max(0, (num & 0x0000FF) + amount));
            return `#${(r << 16 | g << 8 | b).toString(16).padStart(6, '0')}`;
        }
        return color;
    }

    private escapeHtml(value: any): string {
        return String(value ?? "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    /**
     * 获取番茄钟配色方案
     */
    private getPomodoroColors() {
        return {
            background: this.getCssVariable('--b3-theme-background'),
            onBackground: this.getCssVariable('--b3-theme-on-background'),
            surface: this.getCssVariable('--b3-theme-surface'),
            backgroundLight: this.getCssVariable('--b3-theme-background-light'),
            successBackground: this.getCssVariable('--b3-card-success-background'),
            errorColor: this.getCssVariable('--b3-card-error-color')
        };
    }

    /**
     * 根据吸附位置获取对应的 emoji
     */
    private getDockPositionEmoji(position: string): string {
        const emojiMap: Record<string, string> = {
            'top': '⬆️',
            'bottom': '⬇️',
            'left': '⬅️',
            'right': '➡️'
        };
        // 使用传入值，如果没有则使用 settings 中的值，最后使用默认值 'top'
        const pos = position || this.settings?.pomodoroDockPosition || 'top';
        return emojiMap[pos] || '⬆️';
    }

    private supportsGlobalPomodoroWindow(): boolean {
        const frontend = getFrontend();
        const isBrowser = frontend.startsWith('browser');
        const hasElectron = typeof (window as any).require === 'function';
        return !this.isTabMode && !this.plugin?.isInMobileApp && !isBrowser && hasElectron;
    }

    private shouldUseGlobalPomodoroWindow(settings: any = this.settings): boolean {
        return this.supportsGlobalPomodoroWindow() && settings?.globalWindowEnabled === true;
    }

    private async initComponents(container?: HTMLElement, orphanedWindow?: any) {
        // 统计记录与音频互不依赖，并行准备，避免文件读取串行拖慢窗口创建。
        await Promise.all([this.recordManager.initialize(), this.initAudio()]);

        if (this.isWindowClosed) return;

        if (orphanedWindow) {
            // If recovering, we already have the window (orphanedWindow).
            // We just need to update stats and perhaps ensure listeners (which we did in constructor).
            // NO call to createWindow here.
        } else {
            await this.createWindow(container);
        }

        this.updateStatsDisplay();
    }

    private async initAudio() {
        const randomRestSoundsInitialization = this.randomRestEnabled && this.settings.randomRestSounds
            ? this.initRandomRestSounds() : Promise.resolve();
        const randomRestEndSoundInitialization = this.randomRestEnabled && this.settings.randomRestEndSound
            ? this.initRandomRestEndSound() : Promise.resolve();
        const [workAudio, breakAudio, longBreakAudio, workEndAudio, breakEndAudio] = await Promise.all([
            this.createPreloadedAudio(this.settings.workSound, this.isBackgroundAudioMuted ? 0 : this.workVolume, true, 'work background sound'),
            this.createPreloadedAudio(this.settings.breakSound, this.isBackgroundAudioMuted ? 0 : this.breakVolume, true, 'short break background sound'),
            this.createPreloadedAudio(this.settings.longBreakSound, this.isBackgroundAudioMuted ? 0 : this.longBreakVolume, true, 'long break background sound'),
            this.createPreloadedAudio(this.settings.workEndSound, this.workEndVolume, false, 'work end sound'),
            this.createPreloadedAudio(this.settings.breakEndSound, this.breakEndVolume, false, 'break end sound')
        ]);
        await Promise.all([randomRestSoundsInitialization, randomRestEndSoundInitialization]);
        this.workAudio = workAudio;
        this.breakAudio = breakAudio;
        this.longBreakAudio = longBreakAudio;
        this.workEndAudio = workEndAudio;
        this.breakEndAudio = breakEndAudio;

        // 独立窗口使用 data URL；背景音也提前转换，不能等到点击开始后再下载。
        if (typeof (window as any).require === 'function') {
            const audios = [workAudio, breakAudio, longBreakAudio];
            if (this.settings.pomodoroEndPopupWindow) audios.push(workEndAudio, breakEndAudio);
            for (const audio of audios) {
                if (audio) void this.getAudioDataUrlForBW(audio.src);
            }
        }

        // 额外预加载 AudioContext 音频 Buffer (同时支持桌面端与移动端)
        if (this.workAudio) void this.preloadAudioBuffer(this.workAudio.src);
        if (this.breakAudio) void this.preloadAudioBuffer(this.breakAudio.src);
        if (this.longBreakAudio) void this.preloadAudioBuffer(this.longBreakAudio.src);
        if (this.workEndAudio) void this.preloadAudioBuffer(this.workEndAudio.src);
        if (this.breakEndAudio) void this.preloadAudioBuffer(this.breakEndAudio.src);
        if (this.randomRestSounds && this.randomRestSounds.length > 0) {
            this.randomRestSounds.forEach(audio => {
                if (audio) void this.preloadAudioBuffer(audio.src);
            });
        }
        if (this.randomRestEndSound) void this.preloadAudioBuffer(this.randomRestEndSound.src);
    }

    private async createPreloadedAudio(path: string, volume: number, loop: boolean, label: string): Promise<HTMLAudioElement | null> {
        if (!path) return null;
        try {
            const audio = new Audio(await resolveAudioPath(path));
            audio.loop = loop;
            audio.volume = volume;
            audio.preload = 'auto';
            return audio;
        } catch (error) {
            console.warn(`Cannot load ${label}:`, error);
            return null;
        }
    }

    private attachAudioUnlockListeners() {
        if (this.audioInitialized || this.audioUnlockHandler) {
            return;
        }

        const handler = () => {
            this.detachAudioUnlockListeners();
            this.initializeAudioPlayback();
        };

        this.audioUnlockHandler = handler;

        ['pointerdown', 'keydown', 'touchstart'].forEach((eventName) => {
            document.addEventListener(eventName, handler, { capture: true });
        });
    }

    private detachAudioUnlockListeners() {
        if (!this.audioUnlockHandler) {
            return;
        }

        ['pointerdown', 'keydown', 'touchstart'].forEach((eventName) => {
            document.removeEventListener(eventName, this.audioUnlockHandler!);
        });

        this.audioUnlockHandler = null;
    }

    private async initRandomRestSounds() {
        try {
            const soundPath = this.settings.randomRestSounds || '';

            this.randomRestSounds = [];
            if (soundPath) {
                try {
                    const resolved = await resolveAudioPath(soundPath);
                    const audio = new Audio(resolved);
                    audio.volume = this.randomRestVolume; // 随机微休息个人设置音量
                    audio.preload = 'auto';

                    // 监听加载事件
                    audio.addEventListener('canplaythrough', () => {
                    });

                    audio.addEventListener('error', (e) => {
                        console.error(`Failed to load random microbreak: ${soundPath}`, e);
                    });

                    this.randomRestSounds.push(audio);
                } catch (error) {
                    console.warn(`Cannot create random microbreak: ${soundPath}`, error);
                }
            }

        } catch (error) {
            console.warn("Failed to initialize random microbreak:", error);
        }
    }

    private async initRandomRestEndSound() {
        try {
            const path = this.settings.randomRestEndSound || '';
            if (path) {
                const resolved = await resolveAudioPath(path);
                this.randomRestEndSound = new Audio(resolved);
                this.randomRestEndSound.volume = this.randomRestEndVolume; // 随机微休息结束提示音个人设置音量
                this.randomRestEndSound.preload = 'auto';


                // 监听加载事件
                this.randomRestEndSound.addEventListener('canplaythrough', () => {
                });


                this.randomRestEndSound.addEventListener('error', (e) => {
                    console.error("Failed to load random microbreak end sound:", e);
                });


            }
        } catch (error) {
            console.warn("Cannot create random microbreak end sound:", error);
        }
    }

    private async playRandomRestSound() {
        if (!this.randomRestEnabled) {
            console.warn("Random microbreak is disabled or no audio files are available");
            return;
        }

        try {
            if (!this.audioInitialized) {
                await this.initializeAudioPlayback();
            }
            // 仅使用第一个配置的提示音（若存在）。不再做随机选择。
            const selectedAudio = (this.randomRestSounds && this.randomRestSounds.length > 0) ? this.randomRestSounds[0] : null;

            if (selectedAudio) {
                // 等待音频加载完成
                if (selectedAudio.readyState < 3) {
                    await this.waitForAudioLoad(selectedAudio);
                }

                // 确保音量设置正确（不受背景音静音影响）
                selectedAudio.volume = this.getAudioVolume(selectedAudio);
            } else {
                // 未配置提示音时，仍然要打开弹窗提示并显示系统通知（见要求2）
                console.debug("[PomodoroTimer] No random microbreak sound configured; skipping audio, showing popup and system notification");
            }

            // 与全局提示音播放机制对齐：避免与 index.ts 中的提示音冲突
            const pluginAny = this.plugin as any;
            // 如果存在可播放的音频，则尝试播放；若全局已有提示音在播放，则只跳过音频播放，不跳过弹窗与系统通知。
            if (selectedAudio) {
                if (pluginAny && pluginAny.isPlayingNotificationSound) {
                    let retried = 0;
                    const maxRetries = 5;
                    while (pluginAny.isPlayingNotificationSound && retried < maxRetries) {
                        await new Promise(res => setTimeout(res, 200));
                        retried++;
                    }
                    if (pluginAny.isPlayingNotificationSound) {
                        console.warn("[PomodoroTimer] Global notification sound is already playing; skipping audio to avoid overlap");
                        // 继续走弹窗与系统通知流程
                    }
                }

                // 标记全局为正在播放（与 index.ts 的行为一致），并播放音频
                let clearGlobalFlagTimer: any = null;
                try {
                    if (pluginAny) {
                        try { pluginAny.isPlayingNotificationSound = true; } catch { }
                        clearGlobalFlagTimer = setTimeout(() => {
                            try { pluginAny.isPlayingNotificationSound = false; } catch { }
                        }, 10000);
                    }

                    const played = await this.safePlayAudio(selectedAudio);
                    if (!played) {
                        console.warn("Random microbreak playback failed or was blocked");
                        this.audioInitialized = false;
                        this.attachAudioUnlockListeners();
                    }
                } finally {
                    if (pluginAny) {
                        try { pluginAny.isPlayingNotificationSound = false; } catch { }
                    }
                    if (clearGlobalFlagTimer) {
                        clearTimeout(clearGlobalFlagTimer);
                    }
                }
            }

            // 音频等待期间若已关闭微休息，不再继续弹窗或排程结束提醒
            if (!this.randomRestEnabled) {
                return;
            }

            // 打开弹窗提示
            this.openRandomRestWindow();

            // 显示系统通知
            if (this.randomRestSystemNotificationEnabled) {
                this.showSystemNotification(
                    i18n('randomRestSettings'),
                    i18n('randomRest', { duration: this.settings.randomRestBreakDuration }),
                    this.randomRestAutoClose ? this.randomRestAutoCloseDelay : undefined,
                    undefined,
                    true
                );
            }

            // 清理之前的结束声音定时器（如果存在）
            if (this.randomRestEndSoundTimer) {
                clearTimeout(this.randomRestEndSoundTimer);
                this.randomRestEndSoundTimer = null;
            }

            // 使用设置中的微休息时间播放结束声音
            const breakDurationSeconds = Number(this.settings.randomRestBreakDuration) || 0;
            const breakDuration = Math.max(0, breakDurationSeconds * 1000);

            // 记录弹窗应关闭的目标时刻（用于轮询兜底，防止 setTimeout 被 Electron 后台节流而漏触发）
            this.randomRestWindowCloseTime = Date.now() + breakDuration + 500; // 加 500ms 容差

            this.randomRestEndSoundTimer = window.setTimeout(() => {
                // setTimeout 正常触发，清除轮询目标时刻
                this.randomRestWindowCloseTime = 0;
                if (!this.randomRestEnabled) {
                    this.randomRestEndSoundTimer = null;
                    return;
                }

                // 播放结束声音（fire-and-forget，不阻塞关闭和通知）
                if (this.randomRestEndSound) {
                    this.safePlayAudio(this.randomRestEndSound).then(played => {
                        if (!played) {
                            console.warn("Random microbreak end sound was blocked or failed to play");
                        }
                    }).catch(err => {
                        console.warn("Exception playing random microbreak end sound:", err);
                    });
                }

                // 立即关闭弹窗（不等待音频播放完成）
                this.closeRandomRestWindow();

                // 随机微休息结束，增加计数
                try {
                    this.randomRestCount++;
                    this.updateDisplay();
                } catch (err) {
                    console.warn("Failed to update random microbreak count:", err);
                }

                // 显示系统通知
                if (this.randomRestSystemNotificationEnabled) {
                    this.showSystemNotification(
                        i18n('randomRestSettings'),
                        i18n('randomRestComplete') || '微休息时间结束，可以继续专注工作了！',
                        this.randomRestAutoClose ? this.randomRestAutoCloseDelay : undefined,
                        undefined,
                        true
                    );
                }
                this.randomRestEndSoundTimer = null;
            }, breakDuration);

        } catch (error) {
            console.error("Failed to play random microbreak:", error);
        }
    }

    /**
     * 启动随机微休息的定期检查机制（类似index.ts的定时任务提醒）
     * 每30秒检查一次是否需要播放随机微休息，确保不会遗漏
     */
    private startRandomRestTimer(preserveExistingNextTime: boolean = false) {
        if (!this.randomRestEnabled || !this.isWorkPhase) {
            this.stopRandomRestTimer();
            return;
        }

        // 如果已经在运行，先停止
        this.stopRandomRestTimer();

        // 初始化下次触发时间
        if (!preserveExistingNextTime || !this.randomRestNextTriggerTime || this.randomRestNextTriggerTime <= Date.now()) {
            this.randomRestNextTriggerTime = this.calculateNextRandomRestTime();
        }

        // 启动定期检查定时器（每5秒检查一次，防止错过）
        this.randomRestCheckTimer = window.setInterval(() => {
            this.checkRandomRestTrigger();
        }, 5000);

        // 立即执行一次检查
        this.checkRandomRestTrigger();
    }

    /**
     * 计算下次随机微休息的触发时间
     */
    private calculateNextRandomRestTime(): number {
        const minInterval = (Number(this.settings.randomRestMinInterval) || 1) * 60 * 1000;
        const maxInterval = (Number(this.settings.randomRestMaxInterval) || 1) * 60 * 1000;
        const actualMaxInterval = Math.max(minInterval, maxInterval);

        // 在最小和最大间隔之间随机选择
        const randomInterval = minInterval + Math.random() * (actualMaxInterval - minInterval);
        const nextTime = Date.now() + randomInterval;

        // console.log(`[PomodoroTimer] Next random microbreak: ${new Date(nextTime).toLocaleTimeString()} (interval: ${Math.round(randomInterval / 1000 / 60)} minutes)`);

        // 提示音响起具体时间
        return nextTime;
    }

    /**
     * 检查是否需要触发随机微休息（定期检查机制）
     */
    private checkRandomRestTrigger() {
        const now = Date.now();

        // 检查弹窗是否需要自动关闭（不受 isWorkPhase 限制，确保 setTimeout 被节流时也能关闭）
        if (this.randomRestWindowCloseTime > 0 && now >= this.randomRestWindowCloseTime) {
            console.log("[PomodoroTimer] Polling detected random microbreak popup timeout; forcing close");
            this.randomRestWindowCloseTime = 0;
            // 仅当 randomRestEndSoundTimer 还未触发时才手动补充关闭逻辑
            if (this.randomRestEndSoundTimer) {
                clearTimeout(this.randomRestEndSoundTimer);
                this.randomRestEndSoundTimer = null;
                // 播放结束声音
                if (this.randomRestEndSound) {
                    this.safePlayAudio(this.randomRestEndSound).catch(err => {
                        console.warn("Exception playing random microbreak end sound during polling close:", err);
                    });
                }
                // 关闭弹窗
                this.closeRandomRestWindow();
                // 增加计数
                try {
                    this.randomRestCount++;
                    this.updateDisplay();
                } catch (err) {
                    console.warn("Failed to update random microbreak count:", err);
                }
                // 显示结束系统通知
                if (this.randomRestSystemNotificationEnabled) {
                    this.showSystemNotification(
                        i18n('randomRestSettings'),
                        i18n('randomRestComplete') || '微休息时间结束，可以继续专注工作了！',
                        this.randomRestAutoClose ? this.randomRestAutoCloseDelay : undefined,
                        undefined,
                        true
                    );
                }
            }
        }

        if (!this.randomRestEnabled || !this.isWorkPhase || !this.isRunning || this.isPaused) {
            return;
        }

        // 如果当前时间已达到或超过下次触发时间，则播放提示音
        if (now >= this.randomRestNextTriggerTime) {
            // 播放随机微休息
            this.playRandomRestSound().catch(error => {
                console.warn("Failed to play random microbreak:", error);
            });

            // 计算下次触发时间
            this.randomRestNextTriggerTime = this.calculateNextRandomRestTime();
        }

    }

    /**
     * 停止随机微休息的定期检查机制
     */
    private stopRandomRestTimer() {
        if (this.randomRestCheckTimer) {
            clearInterval(this.randomRestCheckTimer);
            this.randomRestCheckTimer = null;
        }
        // 清理结束声音定时器
        if (this.randomRestEndSoundTimer) {
            clearTimeout(this.randomRestEndSoundTimer);
            this.randomRestEndSoundTimer = null;
        }
        this.closeRandomRestWindow();
    }

    private ensureRandomRestAudioInitialized() {
        const tasks: Promise<void>[] = [];
        if (this.settings?.randomRestSounds && (!this.randomRestSounds || this.randomRestSounds.length === 0)) {
            tasks.push(this.initRandomRestSounds().then(() => {
                (this.randomRestSounds || []).forEach(audio => {
                    if (audio) void this.preloadAudioBuffer(audio.src);
                });
            }));
        }
        if (this.settings?.randomRestEndSound && !this.randomRestEndSound) {
            tasks.push(this.initRandomRestEndSound().then(() => {
                if (this.randomRestEndSound) void this.preloadAudioBuffer(this.randomRestEndSound.src);
            }));
        }
        if (tasks.length > 0) {
            void Promise.all(tasks).catch(error => {
                console.warn("[PomodoroTimer] Failed to initialize random microbreak audio:", error);
            });
        }
    }

    private persistRandomRestEnabled(enabled: boolean) {
        try {
            const pluginAny = this.plugin as any;
            if (!pluginAny?.saveSettings) return;
            const nextSettings = {
                ...(pluginAny.settings || {}),
                randomRestEnabled: enabled,
            };
            pluginAny.settings = nextSettings;
            void Promise.resolve(pluginAny.saveSettings(nextSettings)).then(() => {
                if (this.randomRestEnabled !== enabled) return;
                if (typeof window !== 'undefined' && typeof CustomEvent === 'function' && typeof window.dispatchEvent === 'function') {
                    window.dispatchEvent(new CustomEvent('reminderSettingsUpdated', {
                        detail: { fromPomodoroRandomRestToggle: true }
                    }));
                }
            }).catch((error: any) => {
                console.warn("[PomodoroTimer] Failed to save random microbreak setting:", error);
            });
        } catch (error) {
            console.warn("[PomodoroTimer] Failed to save random microbreak setting:", error);
        }
    }

    private toggleRandomRest() {
        this.randomRestEnabled = !this.randomRestEnabled;
        this.settings = {
            ...this.settings,
            randomRestEnabled: this.randomRestEnabled,
        };

        if (this.randomRestEnabled) {
            this.ensureRandomRestAudioInitialized();
            if (this.isRunning && !this.isPaused && this.isWorkPhase) {
                this.startRandomRestTimer();
            }
        } else {
            this.stopRandomRestTimer();
            this.randomRestNextTriggerTime = 0;
            this.randomRestWindowCloseTime = 0;
        }

        if (this.isRunning && !this.isPaused && this.isWorkPhase && this.plugin?.isInMobileApp) {
            void this.scheduleAllMobileNotifications();
        }

        this.persistRandomRestEnabled(this.randomRestEnabled);
        this.updateSwitchMenuContent();
        this.updateDisplay();

        showMessage(i18n(this.randomRestEnabled ? 'randomRestTurnedOn' : 'randomRestTurnedOff'), 1500);
    }

    /**
     * 同步休息设置，保留正在运行的计时和背景音。
     */
    public applyRestSettings(settings: any, options?: { syncEnabled?: boolean }) {
        if (!settings) return;

        const prevEnabled = this.randomRestEnabled;
        const prevMinInterval = this.settings?.randomRestMinInterval;
        const prevMaxInterval = this.settings?.randomRestMaxInterval;
        const prevSounds = this.settings?.randomRestSounds || '';
        const prevEndSound = this.settings?.randomRestEndSound || '';

        const syncEnabled = options?.syncEnabled !== false;
        const nextEnabled = syncEnabled ? (settings.randomRestEnabled === true) : this.randomRestEnabled;
        const nextSounds = settings.randomRestSounds || '';
        const nextEndSound = settings.randomRestEndSound || '';

        this.settings = {
            ...this.settings,
            randomRestEnabled: settings.randomRestEnabled === true,
            randomRestMinInterval: settings.randomRestMinInterval,
            randomRestMaxInterval: settings.randomRestMaxInterval,
            randomRestBreakDuration: settings.randomRestBreakDuration,
            randomRestSystemNotification: settings.randomRestSystemNotification,
            randomRestPopupWindow: settings.randomRestPopupWindow,
            randomRestShowCloseButton: settings.randomRestShowCloseButton,
            pomodoroShortBreakPopupWindow: settings.pomodoroShortBreakPopupWindow,
            pomodoroLongBreakPopupWindow: settings.pomodoroLongBreakPopupWindow,
            randomRestSounds: nextSounds,
            randomRestEndSound: nextEndSound,
            randomRestVolume: settings.randomRestVolume,
            randomRestEndVolume: settings.randomRestEndVolume,
        };

        if (!this.isBreakPopupEnabled(this.isLongBreak)) this.closeRestPopup('scheduled');

        this.randomRestEnabled = nextEnabled;
        this.randomRestSystemNotificationEnabled = settings.randomRestSystemNotification !== false;
        this.randomRestVolume = Math.max(0, Math.min(1, settings.randomRestVolume ?? 1));
        this.randomRestEndVolume = Math.max(0, Math.min(1, settings.randomRestEndVolume ?? 1));

        if (nextSounds !== prevSounds) {
            this.randomRestSounds = [];
        } else {
            (this.randomRestSounds || []).forEach(audio => {
                if (audio) audio.volume = this.randomRestVolume;
            });
        }
        if (nextEndSound !== prevEndSound) {
            this.randomRestEndSound = null;
        } else if (this.randomRestEndSound) {
            this.randomRestEndSound.volume = this.randomRestEndVolume;
        }

        const intervalChanged =
            String(prevMinInterval) !== String(settings.randomRestMinInterval) ||
            String(prevMaxInterval) !== String(settings.randomRestMaxInterval);

        if (this.randomRestEnabled) {
            this.ensureRandomRestAudioInitialized();
            if (this.isRunning && !this.isPaused && this.isWorkPhase) {
                if (!prevEnabled || intervalChanged || !this.randomRestCheckTimer) {
                    this.startRandomRestTimer();
                }
            }
        } else {
            this.stopRandomRestTimer();
            this.randomRestNextTriggerTime = 0;
            this.randomRestWindowCloseTime = 0;
        }

        if (
            this.isRunning &&
            !this.isPaused &&
            this.isWorkPhase &&
            this.plugin?.isInMobileApp &&
            (prevEnabled !== nextEnabled || intervalChanged)
        ) {
            void this.scheduleAllMobileNotifications();
        }

        this.updateSwitchMenuContent();
        this.updateDisplay();
    }



    private closeRandomRestWindow() {
        this.closeRestPopup('random');
    }

    private closeRestPopup(kind?: RestPopupOptions['kind']) {
        const popup = this.restPopup;
        if (!popup || (kind && popup.kind !== kind)) return;

        this.restPopup = null;
        try {
            popup.close();
        } catch (error) {
            console.warn('[PomodoroTimer] Failed to close rest popup:', error);
        }
    }

    private openPomodoroEndWindow(isWorkEnd: boolean = true) {
        if (!this.settings.pomodoroEndPopupWindow) return;

        const frontend = getFrontend();
        const isBrowser = frontend.startsWith('browser');
        const hasElectron = typeof (window as any).require === 'function';

        const title = isWorkEnd
            ? (i18n('pomodoroWorkEnd') || '工作结束')
            : (i18n('pomodoroBreakEnd') || '休息结束');
        const message = isWorkEnd
            ? (i18n('pomodoroWorkEndDesc') || '工作时间结束，起来走走喝喝水吧！')
            : (i18n('pomodoroBreakEndDesc') || '休息时间结束，准备开始下一个工作阶段吧！');
        const icon = isWorkEnd ? '🍅' : '🍵';

        // 非电脑客户端使用思源内部 Dialog
        if (this.plugin?.isInMobileApp || isBrowser || !hasElectron) {
            this.openSiyuanDialog(title, message, icon, { isPomodoroEnd: true });
            return;
        }

        this.openPomodoroEndWindowImpl(title, message, icon, isWorkEnd ? this.workEndAudio : this.breakEndAudio);
    }

    private closePomodoroEndWindow() {
        this.closeRestPopup('scheduled');
        if (this.pomodoroEndWindow) {
            const endWindow = this.pomodoroEndWindow;
            this.pomodoroEndWindow = null;
            this.pomodoroEndWindowAudio = null;
            this.nativeEndPopupDismissed = true;
            try {
                endWindow.destroy();
            } catch (e) {
                // ignore
            }
        }
        if (this.pomodoroEndDialog) {
            try {
                this.pomodoroEndDialog.destroy();
            } catch (e) {
                // ignore
            }
            this.pomodoroEndDialog = null;
        }
        // 关闭弹窗时停止所有提示音
        this.stopAllAudio();
    }

    private async savePomodoroSessionNote(sessionId: string, note: string, showToast: boolean = true) {
        try {
            const success = await this.recordManager.updateSessionNote(sessionId, note);
            if (success) {
                window.dispatchEvent(new CustomEvent('reminderUpdated'));
                if (showToast) {
                    showMessage(i18n('pomodoroNoteSaved') || '已保存番茄备注', 2000);
                }
            } else if (showToast) {
                showMessage(i18n('pomodoroNoteSaveFailed') || '番茄备注保存失败', 3000, 'error');
            }
        } catch (error) {
            console.error("[PomodoroTimer] Failed to save pomodoro note:", error);
            if (showToast) {
                showMessage(i18n('pomodoroNoteSaveFailed') || '番茄备注保存失败', 3000, 'error');
            }
        }
    }

    private openPomodoroCompletionNotePopup(session?: PomodoroSession | null) {
        if (!session || !session.id || !this.settings?.pomodoroCompletionNotePopup) {
            return;
        }

        if (this.openPomodoroCompletionNoteBrowserWindow(session)) {
            return;
        }

        this.openPomodoroCompletionNoteDialog(session);
    }

    private openPomodoroCompletionNoteDialog(session: PomodoroSession) {
        const title = i18n('pomodoroCompletionNoteTitle') || '记录番茄备注';
        const taskTitle = session.eventTitle || this.reminder?.title || (i18n('pomodoroFocusDefault') || '番茄专注');

        try {
            const dialog = new Dialog({
                title: renderPomodoroIcons(`🍅 ${title}`),
                content: `
                    <div class="pomodoro-note-dialog" style="padding: 16px;">
                        <div style="font-weight: 600; margin-bottom: 8px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${this.escapeHtml(taskTitle)}">
                            ${this.escapeHtml(taskTitle)}
                        </div>
                        <textarea id="pomodoroCompletionNote" class="b3-text-field" rows="6" style="width: 100%; resize: vertical;" placeholder="${i18n("pomodoroNotePlaceholder")}">${this.escapeHtml(session.note || '')}</textarea>
                        <div class="b3-dialog__action">
                            <button class="b3-button b3-button--cancel" id="skipPomodoroNote">${i18n('skip') || '跳过'}</button>
                            <button class="b3-button b3-button--primary" id="savePomodoroNote">${i18n('save') || '保存'}</button>
                        </div>
                    </div>
                `,
                width: "420px"
            });

            dialog.element.querySelector("#skipPomodoroNote")?.addEventListener("click", () => {
                dialog.destroy();
            });
            dialog.element.querySelector("#savePomodoroNote")?.addEventListener("click", async () => {
                const noteInput = dialog.element.querySelector("#pomodoroCompletionNote") as HTMLTextAreaElement;
                await this.savePomodoroSessionNote(session.id, noteInput?.value || "");
                dialog.destroy();
            });
        } catch (error) {
            console.error("[PomodoroTimer] Failed to open internal pomodoro note popup:", error);
        }
    }

    private openPomodoroCompletionNoteBrowserWindow(session: PomodoroSession): boolean {
        try {
            let electron: any;
            try {
                electron = (window as any).require?.('electron');
            } catch (error) {
                return false;
            }

            let remote = electron?.remote;
            if (!remote) {
                try {
                    remote = (window as any).require?.('@electron/remote');
                } catch (error) {
                    return false;
                }
            }

            const BrowserWindowConstructor = remote?.BrowserWindow;
            const ipcMain = remote?.ipcMain;
            const screen = remote?.screen || electron?.screen;
            if (!BrowserWindowConstructor || !ipcMain || !screen) {
                return false;
            }

            const primaryDisplay = screen.getPrimaryDisplay();
            const { width: screenWidth, height: screenHeight } = primaryDisplay.workAreaSize;
            const winWidth = 560;
            const winHeight = 420;
            const x = Math.floor((screenWidth - winWidth) / 2);
            const y = Math.floor((screenHeight - winHeight) / 2);

            const noteWindow = new BrowserWindowConstructor({
                width: winWidth,
                height: winHeight,
                x,
                y,
                frame: true,
                alwaysOnTop: true,
                resizable: true,
                movable: true,
                skipTaskbar: false,
                hasShadow: true,
                transparent: false,
                parent: null,
                fullscreenable: false,
                webPreferences: {
                    nodeIntegration: true,
                    contextIsolation: false,
                    webSecurity: false
                },
                title: i18n('pomodoroCompletionNoteTitle') || '记录番茄备注',
                show: false,
                backgroundColor: this.getCssVariable('--b3-theme-background')
            });

            noteWindow.setMenu(null);

            const channel = `pomodoro-completion-note-${session.id}-${Date.now()}`;
            const bgColor = this.getCssVariable('--b3-theme-background') || '#ffffff';
            const textColor = this.getCssVariable('--b3-theme-on-background') || '#222222';
            const surfaceColor = this.getCssVariable('--b3-theme-surface') || '#f6f6f6';
            const borderColor = this.getCssVariable('--b3-theme-border') || '#d0d0d0';
            const primaryColor = this.getCssVariable('--b3-theme-primary') || '#357edd';
            const { fontFamily, fontFaceCss } = this.getPomodoroBrowserWindowFontConfig();
            const title = i18n('pomodoroCompletionNoteTitle') || '记录番茄备注';
            const taskTitle = session.eventTitle || this.reminder?.title || (i18n('pomodoroFocusDefault') || '番茄专注');

            const htmlContent = `
                <!DOCTYPE html>
                <html>
                <head>
                    <meta charset="UTF-8">
                    <style>
                        ${fontFaceCss}
                        body {
                            margin: 0;
                            padding: 22px;
                            box-sizing: border-box;
                            background: ${bgColor};
                            color: ${textColor};
                            font-family: ${fontFamily};
                        }
                        .title {
                            font-size: 20px;
                            font-weight: 700;
                            margin-bottom: 10px;
                        }
                        .task {
                            font-size: 14px;
                            color: ${textColor};
                            opacity: 0.78;
                            margin-bottom: 14px;
                            white-space: nowrap;
                            overflow: hidden;
                            text-overflow: ellipsis;
                        }
                        textarea {
                            width: 100%;
                            height: 210px;
                            box-sizing: border-box;
                            resize: vertical;
                            border: 1px solid ${borderColor};
                            border-radius: 6px;
                            padding: 10px;
                            background: ${surfaceColor};
                            color: ${textColor};
                            font-family: ${fontFamily};
                            font-size: 14px;
                            line-height: 1.5;
                            outline: none;
                        }
                        .actions {
                            display: flex;
                            justify-content: flex-end;
                            gap: 10px;
                            margin-top: 16px;
                        }
                        button {
                            border: 0;
                            border-radius: 4px;
                            padding: 8px 18px;
                            font-family: ${fontFamily};
                            font-size: 14px;
                            cursor: pointer;
                        }
                        .skip {
                            background: ${surfaceColor};
                            color: ${textColor};
                            border: 1px solid ${borderColor};
                        }
                        .save {
                            background: ${primaryColor};
                            color: #fff;
                        }
                    </style>
                </head>
                <body>
                    <div class="title">${renderPomodoroIcons(`🍅 ${title}`)}</div>
                    <div class="task" title="${this.escapeHtml(taskTitle)}">${this.escapeHtml(taskTitle)}</div>
                    <textarea id="note" autofocus placeholder="${i18n("pomodoroNotePlaceholder")}">${this.escapeHtml(session.note || '')}</textarea>
                    <div class="actions">
                        <button class="skip" onclick="skipNote()">${i18n('skip') || '跳过'}</button>
                        <button class="save" onclick="saveNote()">${i18n('save') || '保存'}</button>
                    </div>
                    <script>
                        const { ipcRenderer } = require('electron');
                        const channel = ${JSON.stringify(channel)};
                        function saveNote() {
                            const note = document.getElementById('note').value || '';
                            ipcRenderer.send(channel, { note });
                        }
                        function skipNote() {
                            ipcRenderer.send(channel, { cancelled: true });
                        }
                        document.addEventListener('keydown', (event) => {
                            if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
                                saveNote();
                            }
                            if (event.key === 'Escape') {
                                skipNote();
                            }
                        });
                    </script>
                </body>
                </html>
            `;

            const handleResult = async (_event: any, payload: any) => {
                ipcMain.removeListener(channel, handleResult);
                try {
                    if (!payload?.cancelled) {
                        await this.savePomodoroSessionNote(session.id, payload?.note || "");
                    }
                } finally {
                    if (noteWindow && !noteWindow.isDestroyed()) {
                        noteWindow.destroy();
                    }
                }
            };

            ipcMain.on(channel, handleResult);
            noteWindow.on('closed', () => {
                ipcMain.removeListener(channel, handleResult);
            });
            noteWindow.once('ready-to-show', () => {
                noteWindow.show();
                noteWindow.focus();
                noteWindow.setAlwaysOnTop(true, "screen-saver");
            });
            noteWindow.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(htmlContent));
            return true;
        } catch (error) {
            console.error("[PomodoroTimer] Failed to open global pomodoro note popup:", error);
            return false;
        }
    }

    private openRandomRestWindow() {
        if (!this.settings.randomRestPopupWindow) return;

        const duration = Number(this.settings.randomRestBreakDuration) || 0;
        const title = i18n('randomRestTitle') || '随机微休息';
        const message = i18n('randomRest', { duration: String(duration) }) || 'Time for a quick break!';
        this.openRestPopup(title, message, '🎲', {
            kind: 'random',
            endsAt: Date.now() + duration * 1000,
            showCloseButton: this.settings.randomRestShowCloseButton !== false,
        });
    }

    private isBreakPopupEnabled(isLongBreak: boolean) {
        return (isLongBreak ? this.settings.pomodoroLongBreakPopupWindow : this.settings.pomodoroShortBreakPopupWindow) === true;
    }

    private openBreakPopup() {
        if (!this.isBreakPopupEnabled(this.isLongBreak)) return;

        const remaining = this.isCountUp ? this.breakTimeLeft : this.timeLeft;
        if (remaining <= 0) return;

        const title = this.isLongBreak ? i18n('pomodoroLongBreak') : i18n('pomodoroBreak');
        this.openRestPopup(title, '', this.isLongBreak ? '🧘' : '🍵', {
            kind: 'scheduled',
            endsAt: Date.now() + remaining * 1000,
            showCloseButton: true,
        });
    }

    private openRestPopup(title: string, message: string, icon: string, popup: RestPopupOptions) {
        this.closeRestPopup();
        const frontend = getFrontend();
        const hasElectron = typeof (window as any).require === 'function';

        if (this.plugin?.isInMobileApp || frontend.startsWith('browser') || !hasElectron) {
            this.openSiyuanDialog(title, message, icon, { popup });
            return;
        }

        this.openRestBrowserWindow(title, message, icon, popup);
    }

    private openSiyuanDialog(title: string, message: string, icon: string, options: { isPomodoroEnd?: boolean; popup?: RestPopupOptions }) {
        const { isPomodoroEnd, popup } = options;
        try {
            if (isPomodoroEnd) {
                // 如果是番茄钟结束弹窗，先关闭旧的
                if (this.pomodoroEndDialog) {
                    try {
                        this.pomodoroEndDialog.destroy();
                    } catch (e) { }
                    this.pomodoroEndDialog = null;
                }
            }

            let closeTimer: ReturnType<typeof setTimeout>;
            let countdownTimer: ReturnType<typeof setInterval>;
            const restPopup = popup && { kind: popup.kind, close: () => dialog.destroy() };
            const dialog = new Dialog({
                title: renderPomodoroIcons(`${icon} ${title}`),
                content: `<div style="padding: 20px; text-align: center; font-size: 16px;">${message}${popup?.kind === 'scheduled' ? '<span data-rest-countdown style="font-family: monospace; font-size: 32px;"></span>' : ''}</div>`,
                width: "360px",
                height: "auto",
                hideCloseIcon: popup?.showCloseButton === false,
                destroyCallback: () => {
                    clearTimeout(closeTimer);
                    clearInterval(countdownTimer);
                    if (restPopup && this.restPopup === restPopup) this.restPopup = null;
                    if (isPomodoroEnd && this.pomodoroEndDialog === dialog) {
                        this.pomodoroEndDialog = null;
                        this.stopAllAudio();
                    }
                }
            });

            if (isPomodoroEnd) {
                this.pomodoroEndDialog = dialog;
            }

            if (popup && restPopup) {
                this.restPopup = restPopup;
                dialog.element.querySelector('.b3-dialog__close')?.classList.toggle('fn__none', !popup.showCloseButton);
                closeTimer = setTimeout(() => {
                    if (this.restPopup === restPopup) this.closeRestPopup();
                }, Math.max(0, popup.endsAt - Date.now()));
                const countdown = dialog.element.querySelector('[data-rest-countdown]');
                if (countdown) {
                    const updateCountdown = () => {
                        const seconds = Math.max(0, Math.ceil((popup.endsAt - Date.now()) / 1000));
                        countdown.textContent = this.formatTime(seconds).trimEnd();
                    };
                    updateCountdown();
                    countdownTimer = setInterval(updateCountdown, 200);
                }
            }
        } catch (e) {
            console.error('[PomodoroTimer] Failed to open siyuan dialog:', e);
            // 降级使用 showMessage
            const delay = popup ? Math.max(0, popup.endsAt - Date.now()) : 3000;
            showMessage(`${icon} ${title}${message ? `: ${message}` : ''}`, delay);
        }
    }

    /**
     * 创建 BrowserWindow 确认弹窗
     * @param title 标题
     * @param message 消息内容
     * @param onConfirm 确认回调
     * @param onCancel 取消回调（可选）
     */
    private openConfirmWindow(title: string, message: string, onConfirm: () => void, onCancel?: () => void) {
        try {
            let electron: any;
            try {
                electron = (window as any).require('electron');
            } catch (e) {
                console.error("[PomodoroTimer] Failed to require electron", e);
                return;
            }

            let remote = electron.remote;
            if (!remote) {
                try {
                    remote = (window as any).require('@electron/remote');
                } catch (e) { }
            }

            if (!remote) {
                console.error("[PomodoroTimer] Failed to get electron remote");
                return;
            }

            const BrowserWindowConstructor = remote.BrowserWindow;
            if (!BrowserWindowConstructor) {
                console.error("[PomodoroTimer] Failed to get BrowserWindow constructor");
                return;
            }

            const screen = remote.screen || electron.screen;
            if (!screen) {
                console.error("[PomodoroTimer] Failed to get screen object");
                return;
            }

            const primaryDisplay = screen.getPrimaryDisplay();
            const { width: screenWidth, height: screenHeight } = primaryDisplay.workAreaSize;

            const winWidth = 480;
            const winHeight = 240;
            const x = Math.floor((screenWidth - winWidth) / 2);
            const y = Math.floor((screenHeight - winHeight) / 2);

            const confirmWindow = new BrowserWindowConstructor({
                width: winWidth,
                height: winHeight,
                x: x,
                y: y,
                frame: true,
                alwaysOnTop: true,
                resizable: false,
                movable: true,
                skipTaskbar: true,
                hasShadow: true,
                transparent: false,
                parent: null, // 确保独立窗口，不依赖主窗口
                fullscreenable: false,
                webPreferences: {
                    nodeIntegration: true,
                    contextIsolation: false,
                    webSecurity: false,
                    autoplayPolicy: 'no-user-gesture-required'
                },
                title: title,
                show: false,
                backgroundColor: this.getCssVariable('--b3-theme-background')
            });

            confirmWindow.setMenu(null);

            const colors = this.getPomodoroColors();
            const bgColor = colors.background || '#ffffff';
            const textColor = colors.onBackground || '#333333';
            const btnBgColor = colors.surface || '#f0f0f0';
            const btnHoverBgColor = colors.surface ? this.adjustColor(colors.surface, -10) : '#e0e0e0';
            const confirmBtnColor = '#4CAF50';
            const confirmBtnHoverColor = '#45a049';
            const { fontFamily, fontFaceCss } = this.getPomodoroBrowserWindowFontConfig();

            const htmlContent = `
                <!DOCTYPE html>
                <html>
                <head>
                    <meta charset="UTF-8">
                    <style>
                        ${fontFaceCss}
                        body {
                            background-color: ${bgColor};
                            color: ${textColor};
                            display: flex;
                            flex-direction: column;
                            align-items: center;
                            justify-content: center;
                            height: 100vh;
                            margin: 0;
                            font-family: ${fontFamily};
                            padding: 20px;
                            box-sizing: border-box;
                        }
                        .container {
                            display: flex;
                            flex-direction: column;
                            align-items: center;
                            width: 100%;
                        }
                        .title {
                            font-size: 20px;
                            font-weight: bold;
                            margin-bottom: 20px;
                            color: ${textColor};
                        }
                        .message {
                            font-size: 16px;
                            margin-bottom: 30px;
                            text-align: center;
                            line-height: 1.5;
                        }
                        .buttons {
                            display: flex;
                            gap: 12px;
                        }
                        button {
                            padding: 10px 24px;
                            font-size: 14px;
                            border: none;
                            border-radius: 4px;
                            cursor: pointer;
                            font-family: inherit;
                            transition: background-color 0.2s;
                        }
                        .btn-confirm {
                            background-color: ${confirmBtnColor};
                            color: white;
                        }
                        .btn-confirm:hover {
                            background-color: ${confirmBtnHoverColor};
                        }
                        .btn-cancel {
                            background-color: ${btnBgColor};
                            color: ${textColor};
                        }
                        .btn-cancel:hover {
                            background-color: ${btnHoverBgColor};
                        }
                    </style>
                </head>
                <body>
                    <div class="container">
                        <div class="title">${title}</div>
                        <div class="message">${message}</div>
                        <div class="buttons">
                            <button class="btn-confirm" onclick="handleConfirm()">${i18n("confirm")}</button>
                            <button class="btn-cancel" onclick="handleCancel()">${i18n("cancel")}</button>
                        </div>
                    </div>
                    <script>
                        const { ipcRenderer } = require('electron');
                        function handleConfirm() {
                            ipcRenderer.send('confirm-result', true);
                        }
                        function handleCancel() {
                            ipcRenderer.send('confirm-result', false);
                        }
                    </script>
                </body>
                </html>
            `;

            // 监听确认结果
            const { ipcMain } = remote;
            const handleConfirmResult = (_event: any, result: boolean) => {
                if (result) {
                    onConfirm();
                } else if (onCancel) {
                    onCancel();
                }
                ipcMain.removeListener('confirm-result', handleConfirmResult);
                if (confirmWindow && !confirmWindow.isDestroyed()) {
                    confirmWindow.destroy();
                }
            };
            ipcMain.on('confirm-result', handleConfirmResult);

            confirmWindow.once('ready-to-show', () => {
                confirmWindow.show();
                confirmWindow.focus();
                confirmWindow.setAlwaysOnTop(true, "screen-saver");
            });

            confirmWindow.on('closed', () => {
                ipcMain.removeListener('confirm-result', handleConfirmResult);
            });

            confirmWindow.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(htmlContent));

        } catch (e) {
            console.error("[PomodoroTimer] Failed to open confirm window", e);
        }
    }

    private openPomodoroEndWindowImpl(title: string, message: string, icon: string, audio: HTMLAudioElement | null = null) {
        try {
            // 关闭之前的番茄钟结束弹窗
            this.closePomodoroEndWindow();
            this.nativeEndPopupDismissed = false;

            let electron: any;
            try {
                electron = (window as any).require('electron');
            } catch (e) {
                console.error("[PomodoroTimer] Failed to require electron", e);
                this.openSiyuanDialog(title, message, icon, { isPomodoroEnd: true });
                return;
            }

            let remote = electron.remote;
            if (!remote) {
                try {
                    remote = (window as any).require('@electron/remote');
                } catch (e) { }
            }

            if (!remote) {
                console.error("[PomodoroTimer] Failed to get electron remote");
                this.openSiyuanDialog(title, message, icon, { isPomodoroEnd: true });
                return;
            }

            const BrowserWindowConstructor = remote.BrowserWindow;
            if (!BrowserWindowConstructor) {
                console.error("[PomodoroTimer] Failed to get BrowserWindow constructor");
                this.openSiyuanDialog(title, message, icon, { isPomodoroEnd: true });
                return;
            }

            const screen = remote.screen || electron.screen;
            if (!screen) {
                console.error("[PomodoroTimer] Failed to get screen object");
                this.openSiyuanDialog(title, message, icon, { isPomodoroEnd: true });
                return;
            }

            const primaryDisplay = screen.getPrimaryDisplay();
            const { width: screenWidth, height: screenHeight } = primaryDisplay.workAreaSize;

            const winWidth = screenWidth;
            const winHeight = screenHeight;

            this.pomodoroEndWindow = new BrowserWindowConstructor({
                width: winWidth,
                height: winHeight,
                frame: true,
                alwaysOnTop: false,
                center: true,
                resizable: true,
                movable: true,
                skipTaskbar: true,
                hasShadow: true,
                transparent: false,
                parent: null, // 确保独立窗口，不依赖主窗口
                fullscreenable: false,
                webPreferences: {
                    nodeIntegration: false,
                    contextIsolation: true,
                    webSecurity: false,
                    backgroundThrottling: false,
                    autoplayPolicy: 'no-user-gesture-required'
                },
                title: title,
                show: false,
                backgroundColor: this.getCssVariable('--b3-theme-background')
            });

            this.pomodoroEndWindow.setMenu(null);
            const endWindow = this.pomodoroEndWindow;
            this.pomodoroEndWindowAudio = audio;
            const cachedAudioSrc = audio && (audio.src.startsWith('data:') ? audio.src : this.bwAudioDataUrlCache.get(audio.src));
            const audioScript = audio && cachedAudioSrc ? this.createEndPopupAudioScript(cachedAudioSrc, this.getAudioVolume(audio)) : '';

            const bgColor = this.getCssVariable('--b3-theme-background');
            const textColor = this.getCssVariable('--b3-theme-on-background');
            const { fontFamily, fontFaceCss } = this.getPomodoroBrowserWindowFontConfig();

            const htmlContent = `
                <!DOCTYPE html>
                <html>
                <head>
                    <meta charset="UTF-8">
                    <meta http-equiv="Content-Security-Policy" content="default-src 'self' 'unsafe-inline' 'unsafe-eval' data:;">
                    <style>
                        ${fontFaceCss}
                        body {
                            background-color: ${bgColor};
                            color: ${textColor};
                            display: flex;
                            flex-direction: column;
                            align-items: center;
                            justify-content: center;
                            height: 100vh;
                            margin: 0;
                            font-family: ${fontFamily};
                            overflow: hidden;
                            user-select: none;
                            box-sizing: border-box;
                            padding: 20px;
                            text-align: center;
                        }
                        .container {
                            display: flex;
                            flex-direction: column;
                            align-items: center;
                            animation: fadeIn 0.5s ease;
                            width: 100%;
                        }
                        .icon { 
                            font-family: "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol", "Noto Color Emoji", "EmojiOne Color", "Twemoji Mozilla", ${fontFamily};
                            font-size: 80px; 
                            margin-bottom: 24px; 
                            animation: bounce 2s infinite;
                            line-height: 1;
                        }
                        .title { 
                            font-size: 32px; 
                            font-weight: bold; 
                            margin-bottom: 24px; 
                            color: ${textColor};
                        }
                        .message { 
                            font-size: 20px; 
                            font-weight: normal; 
                            opacity: 0.9; 
                            line-height: 1.6;
                            word-wrap: break-word;
                            max-width: 90%;
                        }
                        @keyframes bounce {
                            0%, 20%, 50%, 80%, 100% {transform: translateY(0);}
                            40% {transform: translateY(-20px);}
                            60% {transform: translateY(-10px);}
                        }
                        @keyframes fadeIn {
                            from { opacity: 0; transform: scale(0.9); }
                            to { opacity: 1; transform: scale(1); }
                        }
                    </style>
                </head>
                <body>
                    <div class="container">
                        <div class="icon">${renderPomodoroIcons(icon)}</div>
                        <div class="title">${title}</div>
                        <div class="message">${message}</div>
                    </div>
                    <script>${audioScript}</script>
                </body>
                </html>
            `;

            let showTimer: any = null;
            const forceShow = () => {
                if (showTimer) {
                    clearTimeout(showTimer);
                    showTimer = null;
                }
                if (this.pomodoroEndWindow === endWindow && !endWindow.isDestroyed()) {
                    try {
                        if (!this.pomodoroEndWindow.isVisible()) {
                            this.pomodoroEndWindow.show();
                            this.pomodoroEndWindow.focus();
                            this.pomodoroEndWindow.setAlwaysOnTop(true, "screen-saver");
                        }
                    } catch (e) {
                        console.warn("[PomodoroTimer] Failed to explicitly show pomodoro popup:", e);
                    }
                }
            };

            this.pomodoroEndWindow.once('ready-to-show', () => {
                forceShow();
                if (this.pomodoroEndWindow === endWindow && !endWindow.isDestroyed()) {
                    // 延迟将番茄钟BrowserWindow也置顶，确保在弹窗之上
                    setTimeout(() => {
                        if (PomodoroTimer.browserWindowInstance && !PomodoroTimer.browserWindowInstance.isDestroyed()) {
                            try {
                                PomodoroTimer.browserWindowInstance.moveTop();
                                PomodoroTimer.browserWindowInstance.showInactive();
                            } catch (e) {
                                console.warn("[PomodoroTimer] Cannot keep pomodoro window on top:", e);
                            }
                        }
                    }, 100);
                }
            });

            // 兜底：300ms 后强制显示窗口，防止 ready-to-show 未触发导致弹窗一直隐藏
            showTimer = setTimeout(() => {
                forceShow();
            }, 300);

            const handleWindowClose = () => {
                if (showTimer) {
                    clearTimeout(showTimer);
                    showTimer = null;
                }
                if (this.pomodoroEndWindow === endWindow) {
                    this.pomodoroEndWindow = null;
                    this.pomodoroEndWindowAudio = null;
                    this.nativeEndPopupDismissed = true;
                    this.stopAllAudio();
                }
            };

            endWindow.on('close', handleWindowClose);
            endWindow.on('closed', handleWindowClose);
            endWindow.on('destroyed', handleWindowClose);

            this.pomodoroEndWindow.webContents.on('will-navigate', (e: any) => {
                e.preventDefault();
            });

            const loaded = endWindow.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(htmlContent));
            if (audio && !cachedAudioSrc) {
                // 极短计时或更换音频时预加载可能尚未完成；不能向已关闭或被替换的窗口补播。
                void Promise.all([loaded, this.getAudioDataUrlForBW(audio.src)]).then(([, src]) => {
                    if (this.pomodoroEndWindow !== endWindow || endWindow.isDestroyed()) return;
                    return endWindow.webContents.executeJavaScript(this.createEndPopupAudioScript(src, this.getAudioVolume(audio)), true);
                }).catch(error => console.warn('[PomodoroTimer] End popup audio failed:', error));
            }


        } catch (e) {
            console.error("[PomodoroTimer] Failed to open pomodoro end window", e);
            this.openSiyuanDialog(title, message, icon, { isPomodoroEnd: true });
        }
    }

    private createEndPopupAudioScript(src: string, volume: number): string {
        // 音频属于结束弹窗自身，关闭窗口即销毁音源，不依赖宿主执行跨窗口 stop 请求。
        const source = JSON.stringify(src).replace(/</g, '\\u003c');
        const actualVolume = Number.isFinite(volume) ? Math.max(0, Math.min(1, volume)) : 1;
        return `(() => {
            const audio = document.createElement('audio');
            audio.id = 'pomodoro-end-audio';
            audio.preload = 'auto';
            audio.loop = ${this.settings.pomodoroEndSoundLoop === true};
            audio.volume = ${actualVolume};
            audio.src = ${source};
            document.body.appendChild(audio);
            const stop = () => { audio.pause(); audio.removeAttribute('src'); audio.load(); };
            window.addEventListener('pagehide', stop, { once: true });
            window.addEventListener('unload', stop, { once: true });
            audio.play().catch(error => console.warn('[PomodoroTimer] End popup audio failed:', error));
        })();`;
    }

    private openRestBrowserWindow(title: string, message: string, icon: string, popup: RestPopupOptions) {
        try {
            const electron = (window as any).require('electron');
            const remote = electron.remote || (window as any).require('@electron/remote');
            const screen = remote.screen || electron.screen;
            const { width, height } = screen.getPrimaryDisplay().workAreaSize;

            const restWindow = new remote.BrowserWindow({
                width,
                height,
                frame: popup.showCloseButton,
                alwaysOnTop: false,
                center: true,
                resizable: true,
                movable: true,
                skipTaskbar: true,
                hasShadow: true,
                transparent: false,
                parent: null, // 确保独立窗口，不依赖主窗口
                fullscreenable: false,
                webPreferences: {
                    nodeIntegration: false,
                    contextIsolation: true,
                    webSecurity: false, // 允许加载本地资源
                    autoplayPolicy: 'no-user-gesture-required',
                    backgroundThrottling: false // 让弹窗自己的倒计时在后台也不中断
                },
                title: title,
                show: false,
                backgroundColor: this.getCssVariable('--b3-theme-background')
            });

            const restPopup = {
                kind: popup.kind,
                close: () => {
                    if (!restWindow.isDestroyed()) restWindow.destroy();
                },
            };
            this.restPopup = restPopup;
            // 移除默认菜单
            restWindow.setMenu(null);

            const bgColor = this.getCssVariable('--b3-theme-background');
            const textColor = this.getCssVariable('--b3-theme-on-background');
            const { fontFamily, fontFaceCss } = this.getPomodoroBrowserWindowFontConfig();

            const htmlContent = `
                <!DOCTYPE html>
                <html>
                <head>
                    <meta charset="UTF-8">
                    <!-- 允许内联样式和脚本 -->
                    <meta http-equiv="Content-Security-Policy" content="default-src 'self' 'unsafe-inline' 'unsafe-eval' data:;">
                    <style>
                        ${fontFaceCss}
                        body {
                            background-color: ${bgColor};
                            color: ${textColor};
                            display: flex;
                            flex-direction: column;
                            align-items: center;
                            justify-content: center;
                            height: 100vh;
                            margin: 0;
                            font-family: ${fontFamily};
                            overflow: hidden;
                            user-select: none;
                            box-sizing: border-box;
                            padding: 20px;
                            text-align: center;
                        }
                        .container {
                            display: flex;
                            flex-direction: column;
                            align-items: center;
                            animation: fadeIn 0.5s ease;
                            width: 100%;
                        }
                        .icon { 
                            font-family: "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol", "Noto Color Emoji", "EmojiOne Color", "Twemoji Mozilla", ${fontFamily};
                            font-size: 80px; 
                            margin-bottom: 24px; 
                            animation: bounce 2s infinite;
                            line-height: 1;
                        }
                        .title { 
                            font-size: 32px; 
                            font-weight: bold; 
                            margin-bottom: 24px; 
                            color: ${textColor};
                        }
                        .message { 
                            font-size: 20px; 
                            font-weight: normal; 
                            opacity: 0.9; 
                            line-height: 1.6;
                            word-wrap: break-word;
                            max-width: 90%;
                        }
                        .countdown {
                            font-size: 48px;
                            font-weight: bold;
                            margin-top: 30px;
                            color: ${textColor};
                            font-family: monospace;
                        }
                        @keyframes bounce {
                            0%, 20%, 50%, 80%, 100% {transform: translateY(0);}
                            40% {transform: translateY(-20px);}
                            60% {transform: translateY(-10px);}
                        }
                        @keyframes fadeIn {
                            from { opacity: 0; transform: scale(0.9); }
                            to { opacity: 1; transform: scale(1); }
                        }
                    </style>
                </head>
                <body>
                    <div class="container">
                        <div class="icon">${renderPomodoroIcons(icon)}</div>
                        <div class="title">${title}</div>
                        ${message ? `<div class="message">${message}</div>` : ''}
                        <div id="countdown" class="countdown"></div>
                    </div>
                    <script>
                        const closeAt = ${popup.endsAt};
                        const formatAsMinutes = ${popup.kind === 'scheduled'};
                        const el = document.getElementById('countdown');
                        const updateCountdown = () => {
                            const seconds = Math.max(0, Math.ceil((closeAt - Date.now()) / 1000));
                            el.textContent = formatAsMinutes
                                ? String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0')
                                : String(seconds);
                            if (seconds === 0) {
                                clearInterval(interval);
                                window.close();
                            }
                        };
                        const interval = setInterval(updateCountdown, 200);
                        updateCountdown();
                    </script>
                </body>
                </html>
            `;

            let showTimer: any = null;
            const forceShow = () => {
                if (showTimer) {
                    clearTimeout(showTimer);
                    showTimer = null;
                }
                if (this.restPopup === restPopup && !restWindow.isDestroyed()) {
                    try {
                        if (!restWindow.isVisible()) {
                            restWindow.show();
                            restWindow.focus();
                            restWindow.setAlwaysOnTop(true, "screen-saver");
                        }
                    } catch (e) {
                        console.warn("[PomodoroTimer] Failed to show rest popup:", e);
                    }
                }
            };

            // 监听 ready-to-show 事件后再显示窗口，防止闪烁
            restWindow.once('ready-to-show', () => {
                forceShow();
                if (this.restPopup === restPopup && !restWindow.isDestroyed()) {
                    // 延迟将番茄钟BrowserWindow也置顶，确保在弹窗之上
                    setTimeout(() => {
                        if (this.restPopup !== restPopup) return;
                        if (PomodoroTimer.browserWindowInstance && !PomodoroTimer.browserWindowInstance.isDestroyed()) {
                            try {
                                PomodoroTimer.browserWindowInstance.setAlwaysOnTop(true, "screen-saver", 1);
                                PomodoroTimer.browserWindowInstance.moveTop();
                                PomodoroTimer.browserWindowInstance.showInactive();
                            } catch (e) {
                                console.warn("[PomodoroTimer] Cannot keep pomodoro window on top:", e);
                            }
                        }
                    }, 100);
                }
            });

            // 兜底：300ms 后强制显示窗口，防止 ready-to-show 未触发导致弹窗一直隐藏
            showTimer = setTimeout(() => {
                forceShow();
            }, 300);

            const handleWindowClose = () => {
                if (showTimer) {
                    clearTimeout(showTimer);
                    showTimer = null;
                }
                if (this.restPopup === restPopup) this.restPopup = null;
            };

            restWindow.on('close', handleWindowClose);
            restWindow.on('closed', handleWindowClose);
            restWindow.on('destroyed', handleWindowClose);

            // 防止窗口被意外导航
            restWindow.webContents.on('will-navigate', (e: any) => {
                e.preventDefault();
            });

            void restWindow.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(htmlContent)).catch((error: unknown) => {
                if (this.restPopup !== restPopup) return;
                console.warn('[PomodoroTimer] Failed to load rest popup:', error);
                this.closeRestPopup();
                this.openSiyuanDialog(title, message, icon, { popup });
            });
        } catch (error) {
            console.warn('[PomodoroTimer] Failed to open rest popup:', error);
            this.closeRestPopup();
            this.openSiyuanDialog(title, message, icon, { popup });
        }
    }






    private async initializeAudioPlayback(force: boolean = false) {
        if (this.audioInitialized && !force) {
            return;
        }

        // 在 BrowserWindow 模式下，音频会在 BrowserWindow 内播放（有 autoplayPolicy: 'no-user-gesture-required'）
        // 因此直接标记已初始化并注销监听
        const isBrowserWindow = !this.isTabMode && PomodoroTimer.browserWindowInstance;
        if (isBrowserWindow) {
            this.audioInitialized = true;
            this.detachAudioUnlockListeners();
            return;
        }

        // 无论移动端还是桌面端非 BW 模式，统一通过 resumeAudioContext 初始化 AudioContext
        await this.resumeAudioContext();
        if (this.audioCtx) {
            this.audioInitialized = true;
            this.detachAudioUnlockListeners();
        } else {
            this.audioInitialized = false;
        }
    }

    /**
     * 等待音频文件加载完成
     */
    private waitForAudioLoad(audio: HTMLAudioElement): Promise<void> {
        return new Promise((resolve, reject) => {
            if (audio.readyState >= 3) { // HAVE_FUTURE_DATA
                resolve();
                return;
            }

            const onLoad = () => {
                cleanup();
                resolve();
            };

            const onError = () => {
                cleanup();
                reject(new Error(i18n("audioLoadFailed")));
            };

            const onTimeout = () => {
                cleanup();
                console.warn("Audio loading timed out; continuing");
                resolve(); // 超时时也resolve，避免阻塞
            };

            const cleanup = () => {
                audio.removeEventListener('canplaythrough', onLoad);
                audio.removeEventListener('error', onError);
                clearTimeout(timeoutId);
            };

            audio.addEventListener('canplaythrough', onLoad);
            audio.addEventListener('error', onError);

            // 设置5秒超时
            const timeoutId = setTimeout(onTimeout, 5000);

            // 触发加载
            audio.load();
        });
    }


    private waitForPlaybackStart(audio: HTMLAudioElement): Promise<boolean> {
        return new Promise((resolve) => {
            if (!audio.paused && audio.currentTime > 0) {
                resolve(true);
                return;
            }

            const cleanup = () => {
                audio.removeEventListener('playing', onPlaying);
                audio.removeEventListener('timeupdate', onTimeUpdate);
                audio.removeEventListener('ended', onEnded);
                audio.removeEventListener('error', onError);
                clearTimeout(timeoutId);
            };

            const onPlaying = () => {
                cleanup();
                resolve(true);
            };

            const onTimeUpdate = () => {
                if (audio.currentTime > 0) {
                    cleanup();
                    resolve(true);
                }
            };

            const onEnded = () => {
                cleanup();
                resolve(audio.currentTime > 0);
            };

            const onError = () => {
                cleanup();
                resolve(false);
            };

            audio.addEventListener('playing', onPlaying);
            audio.addEventListener('timeupdate', onTimeUpdate);
            audio.addEventListener('ended', onEnded);
            audio.addEventListener('error', onError);

            const timeoutId = window.setTimeout(() => {
                cleanup();
                resolve(!audio.paused && audio.currentTime > 0);
            }, 1000);
        });
    }

    /**
     * 在 BrowserWindow 的渲染进程内播放音频（通过 webContents.executeJavaScript）
     * 返回是否成功播放
     */
    private async playSoundInBrowserWindow(src: string, opts?: { loop?: boolean; volume?: number }): Promise<boolean> {
        if (!src) return false;
        const generation = this.audioPlaybackGeneration;
        const bwGeneration = PomodoroTimer.bwAudioPlaybackGeneration;
        try {
            const win = PomodoroTimer.browserWindowInstance;
            if (!win || (win.isDestroyed && win.isDestroyed())) {
                console.warn("[PomodoroTimer] BrowserWindow is missing or destroyed");
                return false;
            }

            // 使用 resolveAudioPath 解析路径，支持 petal 文件夹中的文件
            let resolvedSrc = src;
            if (!src.startsWith('blob:') && !src.startsWith('file:') && !src.startsWith('data:')) {
                resolvedSrc = await resolveAudioPath(src);
            }

            if (!resolvedSrc) {
                console.warn("[PomodoroTimer] Cannot resolve audio path:", src);
                return false;
            }

            // 在主进程中获取音频并转为 data URL
            const bwAudioSrc = await this.getAudioDataUrlForBW(resolvedSrc);
            if (generation !== this.audioPlaybackGeneration ||
                bwGeneration !== PomodoroTimer.bwAudioPlaybackGeneration ||
                this.isWindowClosed || win !== PomodoroTimer.browserWindowInstance || win.isDestroyed()) {
                return false;
            }

            // 使用 JSON 字面量传入脚本，避免文件名中的引号、换行等字符破坏注入脚本。
            const idKeyJson = JSON.stringify(resolvedSrc);
            const audioSrcJson = JSON.stringify(bwAudioSrc);
            const loop = !!(opts && opts.loop);
            const requestedVolume = typeof (opts && opts.volume) === 'number' ? opts!.volume : 1;
            const volume = Number.isFinite(requestedVolume)
                ? Math.max(0, Math.min(1, requestedVolume))
                : 1;

            const script = `(async function(){
                try {
                    const generation = ${bwGeneration};
                    if ((window.pomodoroAudioGeneration || 0) > generation) return {ok:false, cancelled:true};
                    window.pomodoroAudioGeneration = generation;
                    const isCancelled = () => window.pomodoroAudioGeneration !== generation;
                    const sourceKey = ${idKeyJson};
                    const nextSrc = ${audioSrcJson};
                    const shouldLoop = ${loop};
                    const id = 'pomodoro-audio-' + encodeURIComponent(sourceKey).replace(/[^a-zA-Z0-9]/g, '_');
                    let a = document.getElementById(id);
                    if (!a) {
                        a = document.createElement('audio');
                        a.id = id;
                        a.preload = 'auto';
                        if (!document.body) {
                            return {ok:false, err:'document body is unavailable'};
                        }
                        document.body.appendChild(a);
                    }

                    const failure = function(error, fallbackMessage) {
                        const mediaError = a.error ? {
                            code: a.error.code,
                            message: a.error.message || ''
                        } : null;
                        return {
                            ok: false,
                            err: error
                                ? ((error.name ? error.name + ': ' : '') + (error.message || String(error)))
                                : fallbackMessage,
                            readyState: a.readyState,
                            networkState: a.networkState,
                            mediaError: mediaError
                        };
                    };

                    const sourceChanged = a._pomodoroSourceKey !== sourceKey || a.src !== nextSrc;
                    // readyState 为 0 时也可能正在预加载，重新 load 会丢掉预加载进度。
                    const needsLoad = sourceChanged || !!a.error || (a.readyState === 0 && a.networkState === 3);
                    if (needsLoad || !shouldLoop) {
                        a._userPaused = true;
                        a.pause();
                    }

                    a.loop = shouldLoop;
                    a.volume = ${volume};

                    // 为循环音频添加守护机制
                    if (!a._loopGuardAttached) {
                        a._loopGuardAttached = true;
                        a.addEventListener('ended', function() {
                            if (a.loop && !a._userPaused) {
                                try { a.currentTime = 0; a.play().catch(function(){}); } catch(e) {}
                            }
                        });
                        a.addEventListener('pause', function() {
                            if (a.loop && a.volume > 0 && !a._userPaused) {
                                setTimeout(function() {
                                    if (a.loop && a.paused && a.volume > 0 && !a._userPaused) {
                                        a.play().catch(function(){});
                                    }
                                }, 200);
                            }
                        });
                    }

                    if (!shouldLoop) {
                        // 非循环音频播放结束后重置位置，以便下次触发。
                        a.onended = function() {
                            try { a.currentTime = 0; } catch(e) {}
                        };
                    }

                    // 对于已经在播放且状态就绪的循环音频，直接返回成功
                    if (!needsLoad && shouldLoop && !a.paused && a.readyState >= 2) {
                        a._userPaused = false;
                        return {ok:true};
                    }

                    const waitForReady = function(loadSource) {
                        if (!loadSource && a.readyState >= 2) {
                            return Promise.resolve({ok:true});
                        }

                        return new Promise(function(resolve) {
                            let settled = false;
                            let timeoutId = null;
                            const cleanup = function() {
                                a.removeEventListener('loadeddata', onReady);
                                a.removeEventListener('canplay', onReady);
                                a.removeEventListener('error', onError);
                                if (timeoutId !== null) clearTimeout(timeoutId);
                            };
                            const finish = function(result) {
                                if (settled) return;
                                settled = true;
                                cleanup();
                                resolve(result);
                            };
                            const onReady = function() {
                                finish({ok:true});
                            };
                            const onError = function() {
                                finish(failure(null, 'audio load failed'));
                            };

                            a.addEventListener('loadeddata', onReady);
                            a.addEventListener('canplay', onReady);
                            a.addEventListener('error', onError);
                            timeoutId = setTimeout(function() {
                                finish(failure(null, 'audio load timed out'));
                            }, 8000);

                            if (loadSource) {
                                a._pomodoroSourceKey = sourceKey;
                                a.src = nextSrc;
                                a.load();
                            } else if (a.readyState >= 2) {
                                finish({ok:true});
                            }
                        });
                    };

                    const readyResult = await waitForReady(needsLoad);
                    if (isCancelled()) return {ok:false, cancelled:true};
                    if (!readyResult.ok) {
                        return readyResult;
                    }

                    if (!shouldLoop || a.paused) {
                        try { a.currentTime = 0; } catch(e) {}
                    }
                    a._userPaused = false;

                    try {
                        await a.play();
                        return {ok:true};
                    } catch(e) {
                        // load/pause 与 play 极短时间相撞时 Chromium 会抛 AbortError；
                        // 等待一次事件循环后仅重试一次，不引入重复播放。
                        if (e && e.name === 'AbortError') {
                            await new Promise(function(resolve) { setTimeout(resolve, 100); });
                            if (isCancelled()) return {ok:false, cancelled:true};
                            try {
                                a._userPaused = false;
                                await a.play();
                                return {ok:true};
                            } catch(retryError) {
                                return failure(retryError, 'audio retry failed');
                            }
                        }
                        return failure(e, 'audio play failed');
                    }
                } catch(e) {
                    return {
                        ok:false,
                        err: (e && e.name ? e.name + ': ' : '') + (e && e.message ? e.message : String(e))
                    };
                }
            })();`;

            const res = await win.webContents.executeJavaScript(script, true);
            if (res?.cancelled || generation !== this.audioPlaybackGeneration ||
                bwGeneration !== PomodoroTimer.bwAudioPlaybackGeneration) return false;
            if (res && res.ok) {
                return true;
            }

            console.warn("[PomodoroTimer] BrowserWindow audio playback failed:", {
                error: res?.err || 'unknown error',
                source: src.startsWith('data:') ? 'data URL' : src,
                readyState: res?.readyState,
                networkState: res?.networkState,
                mediaError: res?.mediaError
            });
            return false;
        } catch (error) {
            console.warn('[PomodoroTimer] playSoundInBrowserWindow error:', error);
            return false;
        }
    }

    /** 提前加载独立窗口的背景音，播放时复用媒体元素。 */
    private async preloadBrowserWindowBackgroundAudio(pomodoroWindow: any): Promise<void> {
        try {
            await Promise.all([this.workAudio, this.breakAudio, this.longBreakAudio].filter(Boolean).map(async audio => {
                const src = audio.src;
                const dataUrl = await this.getAudioDataUrlForBW(src);
                if (this.isWindowClosed || pomodoroWindow.isDestroyed() ||
                    PomodoroTimer.browserWindowInstance !== pomodoroWindow || PomodoroTimer.browserWindowTimer !== this) return;
                // 只加载，不播放；播放入口复用相同的元素和已解码数据。
                await pomodoroWindow.webContents.executeJavaScript(`(() => {
                    const sourceKey = ${JSON.stringify(src)};
                    const id = 'pomodoro-audio-' + encodeURIComponent(sourceKey).replace(/[^a-zA-Z0-9]/g, '_');
                    if (!document.body || document.getElementById(id)) return;
                    const audio = document.createElement('audio');
                    audio.id = id;
                    audio.preload = 'auto';
                    audio._pomodoroSourceKey = sourceKey;
                    audio._userPaused = true;
                    audio.src = ${JSON.stringify(dataUrl)};
                    document.body.appendChild(audio);
                    audio.load();
                })();`);
            }));
        } catch (error) {
            console.warn('[PomodoroTimer] Failed to preload BrowserWindow background audio:', error);
        }
    }

    /**
     * 在主窗口获取音频并转换为 data URL，避免独立窗口的跨源和鉴权限制。
     */
    private async getAudioDataUrlForBW(src: string): Promise<string> {
        if (!src) return src;
        if (src.startsWith('data:')) return src; // 已经是 data URL

        if (this.bwAudioDataUrlCache.has(src)) {
            return this.bwAudioDataUrlCache.get(src)!;
        }

        const pending = this.bwAudioDataUrlRequests.get(src);
        if (pending) return pending;
        const request = this.fetchAudioDataUrlForBW(src).finally(() => {
            this.bwAudioDataUrlRequests.delete(src);
        });
        this.bwAudioDataUrlRequests.set(src, request);
        return request;
    }

    private async fetchAudioDataUrlForBW(src: string): Promise<string> {
        try {
            const response = await fetch(src);
            if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`);
            const blob = await response.blob();
            const dataUrl = await new Promise<string>((resolve, reject) => {
                const reader = new FileReader();
                reader.onloadend = () => resolve(reader.result as string);
                reader.onerror = () => reject(new Error('FileReader failed'));
                reader.readAsDataURL(blob);
            });
            this.bwAudioDataUrlCache.set(src, dataUrl);
            return dataUrl;
        } catch (e) {
            console.warn("[PomodoroTimer] Failed to convert audio to data URL; using original URL (BrowserWindow playback may be unstable):", src, e);
            return src; // 回退到原始 URL
        }
    }

    private async stopAllAudioInBrowserWindow(): Promise<void> {
        const generation = PomodoroTimer.bwAudioPlaybackGeneration = Math.max(
            Date.now(), PomodoroTimer.bwAudioPlaybackGeneration + 1
        );
        try {
            const win = PomodoroTimer.browserWindowInstance;
            if (!win || (win.isDestroyed && win.isDestroyed())) return;
            const script = `(function(){
                try {
                    if ((window.pomodoroAudioGeneration || 0) > ${generation}) return;
                    window.pomodoroAudioGeneration = ${generation};
                    const nodes = Array.from(document.querySelectorAll('[id^="pomodoro-audio-"]'));
                    nodes.forEach(n => {
                        try {
                            n.loop = false;
                            n._userPaused = true;
                            n.pause();
                            n.currentTime = 0;
                        } catch(e) {}
                    });
                } catch(e) {}
            })()`;
            await win.webContents.executeJavaScript(script, true);
        } catch (e) {
            console.warn('[PomodoroTimer] stopAllAudioInBrowserWindow failed', e);
        }
    }

    private async setBrowserWindowAudioVolume(volume: number, playIfNeeded: boolean = false, activeSrc?: string): Promise<void> {
        try {
            const win = PomodoroTimer.browserWindowInstance;
            if (!win || (win.isDestroyed && win.isDestroyed())) return;

            let targetId = '';
            if (activeSrc) {
                let resolvedSrc = activeSrc;
                if (!activeSrc.startsWith('blob:') && !activeSrc.startsWith('file:') && !activeSrc.startsWith('data:')) {
                    resolvedSrc = await resolveAudioPath(activeSrc);
                }
                if (resolvedSrc) {
                    targetId = 'pomodoro-audio-' + encodeURIComponent(resolvedSrc).replace(/[^a-zA-Z0-9]/g, '_');
                }
            }

            const safeTargetId = targetId.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/`/g, '\\`');

            const script = `(function(){
                try {
                    const nodes = Array.from(document.querySelectorAll('[id^="pomodoro-audio-"]'));
                    nodes.forEach(n => {
                        if (!n.loop) {
                            return;
                        }
                        const isTarget = '${safeTargetId}' ? (n.id === '${safeTargetId}') : false;
                        if (isTarget) {
                            try { n.volume = ${volume}; } catch(e) {}
                            try {
                                if (${playIfNeeded}) {
                                    n._userPaused = false;
                                    n.play().catch(()=>{});
                                } else {
                                    if (${volume} === 0) {
                                        n._userPaused = true;
                                        n.pause();
                                    }
                                }
                            } catch(e) {}
                        } else {
                            try { n.volume = 0; } catch(e) {}
                            try {
                                n._userPaused = true;
                                n.pause();
                            } catch(e) {}
                        }
                    });
                } catch(e) {}
            })()`;
            await win.webContents.executeJavaScript(script, true);
        } catch (e) {
            console.warn('[PomodoroTimer] setBrowserWindowAudioVolume failed', e);
        }
    }

    // 复用同一播放请求，避免多个实例并发播放同一个声音产生回声。
    private static bwPlayingRequests: Map<string, Promise<boolean>> = new Map();

    private getAudioVolume(audio: HTMLAudioElement): number {
        if (!audio) return 0;
        if (audio === this.workAudio) return this.workVolume;
        if (audio === this.breakAudio) return this.breakVolume;
        if (audio === this.longBreakAudio) return this.longBreakVolume;
        if (audio === this.workEndAudio) return this.workEndVolume;
        if (audio === this.breakEndAudio) return this.breakEndVolume;
        if (audio === this.randomRestEndSound) return this.randomRestEndVolume;
        if (this.randomRestSounds && this.randomRestSounds.includes(audio)) return this.randomRestVolume;
        return typeof audio.volume === 'number' ? audio.volume : 1.0;
    }

    private async safePlayAudio(audio: HTMLAudioElement): Promise<boolean> {
        if (!audio || this.isWindowClosed) return false;
        const generation = this.audioPlaybackGeneration;

        const isBackgroundAudio = audio === this.workAudio || audio === this.breakAudio || audio === this.longBreakAudio;
        const isEndAudio = audio === this.workEndAudio || audio === this.breakEndAudio;
        let loop = audio.loop;
        if (isEndAudio) {
            if (this.pomodoroEndWindow && !this.pomodoroEndWindow.isDestroyed() && this.pomodoroEndWindowAudio) {
                // 弹窗 HTML 已自行播放；自动阶段切换完成后不能再在计时器窗口重复播放。
                return this.pomodoroEndWindowAudio === audio;
            }
            if (this.settings.pomodoroEndPopupWindow && this.nativeEndPopupDismissed && !this.pomodoroEndWindow && !this.pomodoroEndDialog) return false;
            loop = this.settings.pomodoroEndSoundLoop === true;
        } else if (!isBackgroundAudio) {
            loop = false;
        }

        // 如果在 BrowserWindow 模式，或者当前已开启了 float window，优先在 BW 内播放音频
        // 这样所有实例（Tab或Float）都统一由 BW 发声，避免双重播放，且利用 BW 的 autoplayPolicy 绕过限制。
        const bwInstance = PomodoroTimer.browserWindowInstance;
        if (bwInstance && !bwInstance.isDestroyed()) {
            try {
                const src = audio.src || '';
                const volume = isBackgroundAudio && this.isBackgroundAudioMuted ? 0 : this.getAudioVolume(audio);

                // 并发请求共享真实播放结果，不能在首个请求仍加载时直接假定成功。
                const lockKey = `${PomodoroTimer.bwAudioPlaybackGeneration}_${src}_${loop}`;
                const pendingRequest = PomodoroTimer.bwPlayingRequests.get(lockKey);
                if (pendingRequest) {
                    return await pendingRequest;
                }

                const playRequest = this.playSoundInBrowserWindow(src, { loop, volume });
                PomodoroTimer.bwPlayingRequests.set(lockKey, playRequest);

                let played = false;
                try {
                    played = await playRequest;
                } finally {
                    // 短时间内继续复用已完成的结果，防止同一事件被多个入口重复触发。
                    setTimeout(() => {
                        if (PomodoroTimer.bwPlayingRequests.get(lockKey) === playRequest) {
                            PomodoroTimer.bwPlayingRequests.delete(lockKey);
                        }
                    }, 500);
                }

                if (played) {
                    return true;
                }
                return false;
            } catch (e) {
                console.warn("Failed to play audio in BrowserWindow:", e);
                return false;
            }
        }

        // 无论移动端还是桌面端非 BW 模式下，全部统一使用 AudioContext 播放以达到完美的无缝循环与高稳定性
        if (!this.audioInitialized) {
            await this.initializeAudioPlayback();
            if (!this.audioInitialized || generation !== this.audioPlaybackGeneration) return false;
        }

        const volume = this.getAudioVolume(audio);
        const actualVolume = (isBackgroundAudio && this.isBackgroundAudioMuted) ? 0 : volume;

        try {
            const src = audio.src || '';
            if (!src) return false;
            const played = await this.playAudioBuffer(src, loop, actualVolume, generation);
            return played;
        } catch (e) {
            console.warn('[PomodoroTimer] AudioContext play failed:', e);
            return false;
        }
    }

    private async createWindow(targetContainer?: HTMLElement) {
        // 如果提供了 targetContainer，则创建 DOM 元素（Tab 模式）
        if (this.isTabMode && targetContainer) {
            this.createDOMWindow(targetContainer);
            return;
        }

        // 仅在电脑桌面端显式开启后使用全局独立窗口，其他情况保持思源内悬浮窗
        if (!this.shouldUseGlobalPomodoroWindow()) {
            // 创建一个悬浮的 DOM 窗口
            const container = document.createElement('div');
            document.body.appendChild(container);
            this.createDOMWindow(container);
            return;
        }

        // 桌面端创建 BrowserWindow（全局窗口模式）
        try {
            await this.createBrowserWindow();
        } catch (e) {
            const container = targetContainer ?? document.createElement('div');
            if (!targetContainer) {
                document.body.appendChild(container);
            }
            this.createDOMWindow(container);
        }
    }

    private createDOMWindow(targetContainer: HTMLElement) {
        // 创建番茄钟容器
        this.container = document.createElement('div');
        this.container.className = 'pomodoro-timer-window';
        const isMobile = this.plugin?.isInMobileApp || (typeof getFrontend === 'function' && getFrontend().endsWith('mobile'));
        if (isMobile) {
            this.container.classList.add('is-mobile');
        }

        // 根据模式应用不同样式
        if (this.isTabMode && targetContainer) {
            // Tab模式：创建占满容器的布局，不使用悬浮窗口样式
            this.container.style.cssText = `
                width: 100%;
                height: 100%;
                display: flex;
                flex-direction: column;
                background: var(--b3-theme-background);
                overflow: hidden;
                box-sizing: border-box;
                font-family: ${this.getPomodoroDomFontFamilyCss()};
            `;
        } else {
            // 悬浮窗口模式
            this.container.style.cssText = `
                position: fixed;
                bottom: 20px;
                right: 20px;
                width: 240px;
                background: var(--b3-theme-background);
                border: 1px solid var(--b3-table-border-color);
                border-radius: 12px;
                box-shadow: 0 8px 32px rgba(0, 0, 0, 0.15);
                z-index: 20;
                user-select: none;
                transition: transform 0.2s ease, opacity 0.2s ease;
                overflow: hidden;
                font-family: ${this.getPomodoroDomFontFamilyCss()};
            `;
        }

        // 创建最小化视图
        this.createMinimizedView();

        // 标题栏
        const header = document.createElement('div');
        header.className = 'pomodoro-header';
        header.style.cssText = `
            padding: 6px;
            background: var(--b3-theme-surface);
            border-radius: 12px 12px 0 0;
            border-bottom: 1px solid var(--b3-table-border-color);
            display: flex;
            justify-content: space-between;
            align-items: center;
            cursor: move;
        `;

        const title = document.createElement('div');
        title.className = 'pomodoro-title';
        title.style.cssText = `
            font-size: 14px;
            font-weight: 600;
            color: var(--b3-theme-on-surface);
            display: flex;
            align-items: center;
            gap: 8px;
        `;

        // 最小化按钮（替换原来的🍅图标）
        this.minimizeBtn = document.createElement('button');
        this.minimizeBtn.style.cssText = `
            background: none;
            border: none;
            color: var(--b3-theme-on-surface);
            cursor: pointer;
            padding: 4px;
            border-radius: 4px;
            font-size: 16px;
            line-height: 1;
            transition: all 0.2s;
            display: flex;
            align-items: center;
            justify-content: center;
        `;
        setPomodoroToolbarIcon(this.minimizeBtn, '⭕');
        this.minimizeBtn.title = i18n('miniMode');
        this.minimizeBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.toggleMinimize();
        });

        const titleText = document.createElement('span');
        title.appendChild(this.minimizeBtn);
        title.appendChild(titleText);

        const headerButtons = document.createElement('div');
        headerButtons.style.cssText = `
            display: flex;
            align-items: center;
            gap: 4px;
        `;

        // 创建主切换按钮和悬浮菜单
        const switchContainer = document.createElement('div');
        switchContainer.className = 'pomodoro-switch-container';
        switchContainer.style.cssText = `
            position: relative;
            display: flex;
            align-items: center;
        `;
        this.switchMenuAnchor = switchContainer;

        // 主切换按钮（根据当前状态显示不同图标）
        this.mainSwitchBtn = document.createElement('button');
        this.mainSwitchBtn.className = 'pomodoro-main-switch';
        this.mainSwitchBtn.style.cssText = `
            background: none;
            border: none;
            color: var(--b3-theme-on-surface);
            cursor: pointer;
            padding: 4px;
            border-radius: 4px;
            font-size: 14px;
            line-height: 1;
            opacity: 0.7;
            transition: all 0.2s;
            display: flex;
            align-items: center;
            justify-content: center;
        `;

        // 根据当前状态设置主按钮图标
        this.updateMainSwitchButton();

        // 创建悬浮菜单
        this.switchMenu = document.createElement('div');
        this.switchMenu.className = 'pomodoro-switch-menu';
        this.switchMenu.style.cssText = `
            position: absolute;
            top: 100%;
            right: 0;
            background: var(--b3-theme-surface);
            border: 1px solid var(--b3-theme-border);
            border-radius: 8px;
            box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
            z-index: 1000;
            display: none;
            flex-direction: column;
            padding: 4px;
            min-width: 120px;
            margin-top: 4px;
        `;

        // 计时模式切换按钮
        this.modeToggleBtn = document.createElement('button');
        this.modeToggleBtn.className = 'pomodoro-menu-item';
        this.modeToggleBtn.style.cssText = this.getMenuItemStyle();
        setPomodoroIcon(this.modeToggleBtn, `${this.isCountUp ? '🍅' : '⏱️'} ${this.isCountUp ? (i18n('switchToCountdown') || '切换到倒计时') : (i18n('switchToCountUp') || '切换到正计时')}`);
        this.modeToggleBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.toggleMode();
            this.hideSwitchMenu();
        });
        this.initMenuItemHoverEffects(this.modeToggleBtn);

        // 工作时间按钮
        const workBtn = document.createElement('button');
        workBtn.className = 'pomodoro-menu-item';
        workBtn.style.cssText = this.getMenuItemStyle();
        setPomodoroIcon(workBtn, `🍅 ${i18n('pomodoroWork') || '工作时间'}`);
        workBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.startWorkTime();
            this.hideSwitchMenu();
        });
        this.initMenuItemHoverEffects(workBtn);

        // 短时休息按钮
        const shortBreakBtn = document.createElement('button');
        shortBreakBtn.className = 'pomodoro-menu-item';
        shortBreakBtn.style.cssText = this.getMenuItemStyle();
        setPomodoroIcon(shortBreakBtn, `🍵 ${i18n('pomodoroBreak') || '短时休息'}`);
        shortBreakBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.startShortBreak();
            this.hideSwitchMenu();
        });
        this.initMenuItemHoverEffects(shortBreakBtn);

        // 长时休息按钮
        const longBreakBtn = document.createElement('button');
        longBreakBtn.className = 'pomodoro-menu-item';
        longBreakBtn.style.cssText = this.getMenuItemStyle();
        setPomodoroIcon(longBreakBtn, `🧘 ${i18n('pomodoroLongBreak') || '长时休息'}`);
        longBreakBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.startLongBreak();
            this.hideSwitchMenu();
        });
        this.initMenuItemHoverEffects(longBreakBtn);

        const editDurationBtn = document.createElement('button');
        editDurationBtn.className = 'pomodoro-menu-item';
        editDurationBtn.dataset.editDuration = '';
        editDurationBtn.style.cssText = this.getMenuItemStyle();
        setPomodoroIcon(editDurationBtn, `✏️ ${i18n('pomodoroEditDuration')}`);
        editDurationBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.hideSwitchMenu();
            this.editTime();
        });
        this.initMenuItemHoverEffects(editDurationBtn);

        const switchTargetBtn = document.createElement('button');
        switchTargetBtn.type = 'button';
        switchTargetBtn.className = 'pomodoro-menu-item';
        switchTargetBtn.style.cssText = this.getMenuItemStyle();
        setPomodoroIcon(switchTargetBtn, `🔄 ${i18n('pomodoroSwitchFocusTarget')}`);
        switchTargetBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.hideSwitchMenu();
            void this.openTaskEditDialog(true);
        });
        this.initMenuItemHoverEffects(switchTargetBtn);

        this.randomRestToggleBtn = document.createElement('button');
        this.randomRestToggleBtn.className = 'pomodoro-menu-item';
        this.randomRestToggleBtn.dataset.randomRestToggle = '';
        this.randomRestToggleBtn.style.cssText = this.getMenuItemStyle();
        this.updateRandomRestToggleButton();
        this.randomRestToggleBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.hideSwitchMenu();
            this.toggleRandomRest();
        });
        this.initMenuItemHoverEffects(this.randomRestToggleBtn);

        const settingsBtn = document.createElement('button');
        settingsBtn.className = 'pomodoro-menu-item';
        settingsBtn.style.cssText = this.getMenuItemStyle();
        setPomodoroIcon(settingsBtn, i18n('pomodoroSettings'));
        settingsBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.hideSwitchMenu();
            this.openPomodoroSettings();
        });
        this.initMenuItemHoverEffects(settingsBtn);

        for (const item of [workBtn, shortBreakBtn, longBreakBtn, this.modeToggleBtn]) item.dataset.menuGroup = 'status';
        for (const item of [editDurationBtn, this.randomRestToggleBtn, settingsBtn, switchTargetBtn]) item.dataset.menuGroup = 'more';

        // 将菜单项添加到菜单中
        this.switchMenu.appendChild(workBtn);
        this.switchMenu.appendChild(shortBreakBtn);
        this.switchMenu.appendChild(longBreakBtn);
        this.switchMenu.appendChild(this.modeToggleBtn);
        this.switchMenu.appendChild(editDurationBtn);
        this.switchMenu.appendChild(this.randomRestToggleBtn);
        this.switchMenu.appendChild(settingsBtn);
        this.switchMenu.appendChild(switchTargetBtn);
        if (!this.isTabMode) {
            const row = document.createElement('label');
            row.dataset.menuGroup = 'more';
            row.style.cssText = this.getMenuItemStyle() + 'box-sizing: border-box; justify-content: space-between;';
            row.textContent = i18n('pomodoroWindowStyle');
            const select = document.createElement('select');
            select.className = 'b3-select b3-select--small';
            select.dataset.windowStyle = '';
            for (const { value, label } of this.getWindowStyleOptions()) {
                select.add(new Option(label, value));
            }
            select.addEventListener('change', () => {
                this.hideSwitchMenu();
                if (this.isFullscreen) this.exitFullscreen();
                if (this.isMinimized) this.restore();
                if (select.value === 'mini') this.minimize();
                if (select.value === 'docked') this.enterDOMWindowDock();
            });
            row.appendChild(select);
            this.switchMenu.appendChild(row);
        }

        this.moreMenuBtn = document.createElement('button');
        this.moreMenuBtn.className = 'pomodoro-more-btn';
        this.moreMenuBtn.style.cssText = this.mainSwitchBtn.style.cssText;
        setPomodoroToolbarIcon(this.moreMenuBtn, '⋯');
        this.moreMenuBtn.title = i18n('more');
        this.moreMenuBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.toggleSwitchMenu('more');
        });

        // 将按钮和菜单添加到容器中
        switchContainer.appendChild(this.mainSwitchBtn);
        switchContainer.appendChild(this.moreMenuBtn);
        switchContainer.appendChild(this.switchMenu);

        // 主按钮点击事件
        this.mainSwitchBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.toggleSwitchMenu();
        });

        // 主按钮悬停效果
        this.mainSwitchBtn.addEventListener('mouseenter', () => {
            this.mainSwitchBtn.style.opacity = '1';
            this.mainSwitchBtn.style.transform = 'scale(1.1)';
        });

        this.mainSwitchBtn.addEventListener('mouseleave', () => {
            this.mainSwitchBtn.style.opacity = '0.7';
            this.mainSwitchBtn.style.transform = 'scale(1)';
        });

        // 点击外部关闭菜单
        document.addEventListener('click', (e) => {
            const target = e.target as Node;
            if (!switchContainer.contains(target) && !this.switchMenu.contains(target)) {
                this.hideSwitchMenu();
            }
        });

        // 展开/折叠按钮（仅在Tab模式下显示）
        this.expandToggleBtn = document.createElement('button');
        this.expandToggleBtn.className = 'pomodoro-expand-toggle';
        this.expandToggleBtn.style.cssText = `
            background: none;
            border: none;
            color: var(--b3-theme-on-surface);
            cursor: pointer;
            padding: 4px;
            border-radius: 4px;
            font-size: 14px;
            line-height: 1;
            opacity: 0.7;
            transition: all 0.2s;
            display: none;
            align-items: center;
            justify-content: center;
        `;
        setPomodoroIcon(this.expandToggleBtn, this.isExpanded ? '📉' : '📈');
        this.expandToggleBtn.title = this.isExpanded ? i18n('collapse') || '折叠' : i18n('expand') || '展开';
        this.expandToggleBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.toggleExpand();
        });

        // 全屏模式切换按钮
        this.fullscreenBtn = document.createElement('button');
        this.fullscreenBtn.className = 'pomodoro-menu-item pomodoro-fullscreen-btn';
        this.fullscreenBtn.dataset.menuGroup = 'more';
        this.fullscreenBtn.style.cssText = this.getMenuItemStyle();
        setPomodoroIcon(this.fullscreenBtn, `⛶ ${i18n('fullscreenMode')}`);
        this.fullscreenBtn.title = i18n('fullscreenMode') || '全屏模式';
        this.fullscreenBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.hideSwitchMenu();
            this.toggleFullscreen();
        });
        this.initMenuItemHoverEffects(this.fullscreenBtn);
        this.switchMenu.appendChild(this.fullscreenBtn);



        const closeBtn = document.createElement('button');
        closeBtn.className = 'pomodoro-close';
        closeBtn.style.cssText = `
            background: none;
            border: none;
            color: var(--b3-theme-on-surface);
            cursor: pointer;
            padding: 4px;
            border-radius: 4px;
            font-size: 16px;
            line-height: 1;
            opacity: 0.7;
            transition: opacity 0.2s;
        `;
        setPomodoroToolbarIcon(closeBtn, '×');
        closeBtn.title = i18n('close') || '关闭';
        closeBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.handleClose();
        });

        // 创建吸附模式按钮（DOM窗口专用）
        const dockBtn = document.createElement('button');
        dockBtn.className = 'pomodoro-dock-btn';
        dockBtn.style.cssText = `
            background: none;
            border: none;
            color: var(--b3-theme-on-surface);
            cursor: pointer;
            padding: 4px;
            border-radius: 4px;
            font-size: 14px;
            line-height: 1;
            opacity: 0.7;
            transition: all 0.2s;
            display: flex;
            align-items: center;
            justify-content: center;
        `;
        setPomodoroToolbarIcon(dockBtn, this.getDockPositionEmoji(this.settings.pomodoroDockPosition));
        dockBtn.title = i18n('dockToEdge') || '吸附到屏幕边缘';
        // 保存引用以便后续更新
        (this as any).dockBtnElement = dockBtn;
        dockBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.toggleDOMWindowDock();
        });
        dockBtn.addEventListener('mouseenter', () => {
            dockBtn.style.opacity = '1';
            dockBtn.style.transform = 'scale(1.1)';
        });
        dockBtn.addEventListener('mouseleave', () => {
            dockBtn.style.opacity = '0.7';
            dockBtn.style.transform = 'scale(1)';
        });

        // 左侧按钮：最小化 + 吸附 + 模式切换
        title.appendChild(this.minimizeBtn);
        title.appendChild(dockBtn);
        title.appendChild(switchContainer);

        headerButtons.appendChild(this.expandToggleBtn);
        headerButtons.appendChild(closeBtn);
        header.appendChild(title);
        header.appendChild(headerButtons);

        // 主体内容
        const content = document.createElement('div');
        content.className = 'pomodoro-content';
        content.style.cssText = `
            padding: 0px 16px 6px;
        `;

        // 事件名称显示
        const focusTarget = document.createElement('div');
        focusTarget.className = 'pomodoro-focus-target';
        const eventTitle = document.createElement('div');
        eventTitle.className = 'pomodoro-event-title';
        eventTitle.style.cssText = `
            font-size: 14px;
            font-weight: 600;
            color: var(--b3-theme-on-surface);
            text-align: center;
            border-radius: 6px;
            border: 1px solid var(--b3-theme-border);
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            cursor: pointer;
            transition: background-color 0.2s ease, transform 0.2s ease;
            padding: 4px 8px;
            font-family: ${this.getPomodoroDomFontFamilyCss()} !important;
            max-width: 100%;
            box-sizing: border-box;
            pointer-events: auto;
            user-select: none;
        `;
        eventTitle.textContent = this.reminder.title || i18n("unnamedNote");
        eventTitle.title = this.isHabitFocusTarget() ? i18n('pomodoroSwitchFocusTarget') : i18n('openNote') + ': ' + eventTitle.textContent;

        // 添加悬停效果
        eventTitle.addEventListener('mouseenter', () => {
            eventTitle.style.backgroundColor = 'var(--b3-theme-surface-hover)';
            eventTitle.style.borderColor = 'var(--b3-theme-primary)';
        });
        eventTitle.addEventListener('mouseleave', () => {
            eventTitle.style.backgroundColor = 'transparent';
            eventTitle.style.borderColor = 'var(--b3-theme-border)';
        });

        // 添加点击事件
        eventTitle.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.handleTaskTitleClick();
        });

        // 添加右击事件（打开任务编辑弹窗）
        eventTitle.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.openTaskEditDialog();
        });

        focusTarget.appendChild(eventTitle);

        // 主要布局容器
        const mainContainer = document.createElement('div');
        mainContainer.className = 'pomodoro-main-container';
        mainContainer.style.cssText = `
            display: flex;
            align-items: center;
            gap: 16px;
            margin-bottom: 10px;
        `;

        // 左侧圆环进度条
        const progressContainer = document.createElement('div');
        progressContainer.style.cssText = `
            position: relative;
            width: 80px;
            height: 80px;
            flex-shrink: 0;
        `;

        // 创建 SVG 圆环
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.classList.add('pomodoro-progress-ring');
        svg.style.cssText = `
            width: 80px;
            height: 80px;
            transform: rotate(-90deg);
        `;
        svg.setAttribute('viewBox', '0 0 80 80');

        // 背景圆环
        const bgCircle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        bgCircle.setAttribute('cx', '40');
        bgCircle.setAttribute('cy', '40');
        bgCircle.setAttribute('r', '36');
        bgCircle.setAttribute('fill', 'none');
        bgCircle.setAttribute('stroke', '#e0e0e0');
        bgCircle.setAttribute('stroke-width', '6');
        bgCircle.setAttribute('opacity', '0.3');

        // 进度圆环
        this.circularProgress = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        this.circularProgress.setAttribute('cx', '40');
        this.circularProgress.setAttribute('cy', '40');
        this.circularProgress.setAttribute('r', '36');
        this.circularProgress.setAttribute('fill', 'none');
        this.circularProgress.setAttribute('stroke', '#FF6B6B');
        this.circularProgress.setAttribute('stroke-width', '6');
        this.circularProgress.setAttribute('stroke-linecap', 'round');

        const circumference = 2 * Math.PI * 36;
        this.currentCircumference = circumference; // 保存当前圆周长度
        this.circularProgress.style.cssText = `
            stroke-dasharray: ${circumference};
            stroke-dashoffset: ${circumference};
            transition: stroke-dashoffset 0.3s ease, stroke 0.3s ease;
        `;

        svg.appendChild(bgCircle);
        svg.appendChild(this.circularProgress);

        // 圆环中心的控制按钮容器
        const centerContainer = document.createElement('div');
        centerContainer.style.cssText = `
            position: absolute;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            display: flex;
            align-items: center;
            justify-content: center;
            width: 60px;
            height: 60px;
        `;

        // 状态图标
        const statusIcon = document.createElement('div');
        statusIcon.className = 'pomodoro-status-icon';
        statusIcon.style.cssText = `
            font-size: 28px;
            line-height: 1;
            display: flex;
            align-items: center;
            justify-content: center;
            width: 100%;
            height: 100%;
            position: absolute;
            top: 0;
            left: 0;
            transition: opacity 0.2s ease;
        `;
        setPomodoroIcon(statusIcon, '🍅');

        this.startPauseBtn = document.createElement('button');
        this.startPauseBtn.className = 'circle-control-btn';
        this.startPauseBtn.style.cssText = `
            background: var(--b3-theme-surface);
            border: 1px solid var(--b3-theme-border);
            cursor: pointer;
            font-size: 18px;
            color: var(--b3-theme-on-surface);
            padding: 0;
            border-radius: 50%;
            transition: all 0.2s ease;
            display: flex;
            align-items: center;
            justify-content: center;
            width: 32px;
            height: 32px;
            position: absolute;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            opacity: 0;
            box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
        `;
        setPomodoroIcon(this.startPauseBtn, '▶️');
        this.startPauseBtn.addEventListener('click', () => this.toggleTimer());

        this.stopBtn = document.createElement('button');
        this.stopBtn.className = 'circle-control-btn';
        this.stopBtn.style.cssText = `
            background: var(--b3-theme-surface);
            border: 1px solid var(--b3-theme-border);
            cursor: pointer;
            font-size: 14px;
            color: var(--b3-theme-on-surface);
            padding: 0;
            border-radius: 50%;
            transition: all 0.2s ease;
            display: none;
            align-items: center;
            justify-content: center;
            width: 28px;
            height: 28px;
            position: absolute;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%) translateX(16px);
            opacity: 0;
            box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
        `;
        setPomodoroIcon(this.stopBtn, '⏹');
        this.stopBtn.addEventListener('click', () => this.resetTimer());

        // 添加悬浮效果
        centerContainer.addEventListener('mouseenter', () => {
            // 状态图标变透明
            statusIcon.style.opacity = '0.3';

            if (!this.isRunning) {
                this.startPauseBtn.style.opacity = '1';
                this.startPauseBtn.style.transform = 'translate(-50%, -50%)';
                this.stopBtn.style.opacity = '0';
                this.stopBtn.style.display = 'none';
            } else if (this.isPaused) {
                // 暂停状态：显示继续按钮和停止按钮
                // 根据按钮大小自适应计算间距
                const startBtnWidth = parseFloat(getComputedStyle(this.startPauseBtn).width) || 32;
                const stopBtnWidth = parseFloat(getComputedStyle(this.stopBtn).width) || 28;
                const gap = Math.max(4, startBtnWidth * 0.15); // 按钮之间的间距，至少4px
                const startOffset = -(stopBtnWidth / 2 + gap / 2);
                const stopOffset = startBtnWidth / 2 + gap / 2;

                this.startPauseBtn.style.opacity = '1';
                this.stopBtn.style.opacity = '1';
                this.stopBtn.style.display = 'flex';
                this.startPauseBtn.style.transform = `translate(-50%, -50%) translateX(${startOffset}px)`;
                this.stopBtn.style.transform = `translate(-50%, -50%) translateX(${stopOffset}px)`;
            } else {
                // 运行状态：显示暂停按钮
                this.startPauseBtn.style.opacity = '1';
                this.startPauseBtn.style.transform = 'translate(-50%, -50%)';
                this.stopBtn.style.opacity = '0';
                this.stopBtn.style.display = 'none';
            }
        });

        centerContainer.addEventListener('mouseleave', () => {
            // 状态图标恢复
            statusIcon.style.opacity = '1';

            // 隐藏所有按钮并重置位置
            this.startPauseBtn.style.opacity = '0';
            this.stopBtn.style.opacity = '0';
            this.stopBtn.style.display = 'none';
            this.startPauseBtn.style.transform = 'translate(-50%, -50%)';
            this.stopBtn.style.transform = 'translate(-50%, -50%) translateX(16px)';
        });

        centerContainer.appendChild(statusIcon);
        centerContainer.appendChild(this.startPauseBtn);
        centerContainer.appendChild(this.stopBtn);

        progressContainer.appendChild(svg);
        progressContainer.appendChild(centerContainer);

        // 右侧时间和状态信息
        const timeInfo = document.createElement('div');
        timeInfo.style.cssText = `
            flex: 1;
            display: flex;
            flex-direction: column;
            gap: 4px;
        `;

        this.statusDisplay = document.createElement('div');
        this.statusDisplay.className = 'pomodoro-status';
        this.statusDisplay.style.cssText = `
            font-size: 12px;
            color: var(--b3-theme-on-surface-variant);
            font-weight: 500;
            text-transform: uppercase;
            letter-spacing: 0.5px;
        `;
        this.statusDisplay.textContent = i18n('pomodoroWork') || '工作时间';

        this.timeDisplay = document.createElement('div');
        this.timeDisplay.className = 'pomodoro-time';
        this.timeDisplay.style.cssText = `
            font-size: 24px;
            font-weight: 700;
            color: var(--b3-theme-on-surface);
            font-variant-numeric: tabular-nums;
            line-height: 1.2;
            cursor: pointer;
            user-select: none;
            border-radius: 4px;
            padding: 2px 4px;
            transition: background-color 0.2s;
        `;
        this.timeDisplay.title = i18n('editTime') || '双击编辑时间';

        // 添加双击事件监听器
        this.timeDisplay.addEventListener('dblclick', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.editTime();
        });

        // 添加悬停效果
        this.timeDisplay.addEventListener('mouseenter', () => {
            this.timeDisplay.style.backgroundColor = 'var(--b3-theme-surface-hover)';
        });
        this.timeDisplay.addEventListener('mouseleave', () => {
            this.timeDisplay.style.backgroundColor = 'transparent';
        });

        // 番茄数量显示（正计时模式下显示）
        const pomodoroCountContainer = document.createElement('div');
        pomodoroCountContainer.className = 'pomodoro-count';
        pomodoroCountContainer.style.cssText = `
            font-size: 14px;
            color: var(--b3-theme-on-surface-variant);
            display: flex;
            align-items: center;
            gap: 4px;
            justify-content: space-between;
            width: 100%;
        `;

        // 番茄数量左侧部分
        const pomodoroCountLeft = document.createElement('div');
        pomodoroCountLeft.style.cssText = `
            display: flex;
            align-items: center;
            gap: 4px;
        `;
        // 番茄图标与计数
        pomodoroCountLeft.innerHTML = '';
        const pomodoroIcon = document.createElement('span');
        setPomodoroIcon(pomodoroIcon, '🍅');
        pomodoroIcon.style.cssText = `font-size:14px;`;
        const pomodoroCountSpan = document.createElement('span');
        pomodoroCountSpan.id = 'pomodoroCount';
        pomodoroCountSpan.textContent = this.completedPomodoros.toString();
        pomodoroCountSpan.style.cssText = `font-weight:600; margin-left:4px;`;
        pomodoroCountLeft.appendChild(pomodoroIcon);
        pomodoroCountLeft.appendChild(pomodoroCountSpan);

        // 随机微休息启用时显示骰子图标（靠右，紧邻番茄计数）
        const diceEl = document.createElement('span');
        diceEl.className = 'pomodoro-dice';
        setPomodoroIcon(diceEl, '🎲');
        diceEl.title = i18n('randomRestTitle') || '随机微休息';
        diceEl.style.cssText = `
            margin-left:8px;
            font-size:14px;
            cursor:default;
            opacity:0.9;
            display: ${this.randomRestEnabled ? 'inline' : 'none'};
        `;
        pomodoroCountLeft.appendChild(diceEl);

        // 随机微休息计数显示（紧邻骰子）
        const randomCountEl = document.createElement('span');
        randomCountEl.id = 'randomRestCount';
        randomCountEl.textContent = this.randomRestCount.toString();
        randomCountEl.style.cssText = `
            margin-left:4px;
            font-weight:600;
            color: var(--b3-theme-on-surface-variant);
            display: ${this.randomRestEnabled ? 'inline' : 'none'};
        `;
        pomodoroCountLeft.appendChild(randomCountEl);

        // 声音设置放在更多菜单中，保留静音和当前阶段音量控制。
        const volumeControlContainer = document.createElement('div');
        volumeControlContainer.className = 'pomodoro-menu-item';
        volumeControlContainer.dataset.menuGroup = 'more';
        volumeControlContainer.style.cssText = this.getMenuItemStyle() + 'flex-direction: column; align-items: stretch; gap: 8px;';

        // 创建声音控制按钮
        this.soundControlBtn = document.createElement('button');
        this.soundControlBtn.className = 'pomodoro-sound-control';
        this.soundControlBtn.style.cssText = `
            background: none;
            border: none;
            color: var(--b3-theme-on-surface-variant);
            cursor: pointer;
            padding: 4px;
            border-radius: 4px;
            font-size: 14px;
            line-height: 1;
            opacity: 0.7;
            transition: all 0.2s;
            display: flex;
            align-items: center;
            justify-content: center;
            position: relative;
        `;
        setPomodoroToolbarIcon(this.soundControlBtn, this.isBackgroundAudioMuted ? '🔇' : '🔊');
        this.soundControlBtn.title = this.isBackgroundAudioMuted ? i18n('enableBackgroundAudio') || '开启背景音' : i18n('muteBackgroundAudio') || '静音背景音';

        // 创建音量控制容器
        this.createVolumeControl();

        const volumeHeading = document.createElement('div');
        volumeHeading.style.cssText = 'display: flex; align-items: center; justify-content: space-between; gap: 8px;';
        const volumeLabel = document.createElement('span');
        volumeLabel.textContent = i18n('backgroundVolume');
        volumeHeading.appendChild(volumeLabel);
        volumeHeading.appendChild(this.soundControlBtn);
        volumeControlContainer.appendChild(volumeHeading);
        volumeControlContainer.appendChild(this.volumeContainer);
        this.switchMenu.appendChild(volumeControlContainer);

        // 组装番茄数量容器
        pomodoroCountContainer.appendChild(pomodoroCountLeft);

        // 添加声音控制按钮事件
        this.soundControlBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.toggleBackgroundAudio();
        });

        timeInfo.appendChild(this.statusDisplay);
        timeInfo.appendChild(this.timeDisplay);
        timeInfo.appendChild(pomodoroCountContainer);

        mainContainer.appendChild(progressContainer);
        mainContainer.appendChild(timeInfo);

        // 统计信息容器
        this.statsContainer = document.createElement('div');
        this.statsContainer.className = 'pomodoro-stats';
        this.statsContainer.style.cssText = `
            display: ${this.isExpanded ? 'flex' : 'none'};
            justify-content: space-between;
            padding: 12px;
            background: var(--b3-theme-surface);
            border-radius: 8px;
            transition: all 0.3s ease;
            width: 100%;
            box-sizing: border-box;
        `;

        const todayStats = document.createElement('div');
        todayStats.style.cssText = `
            flex: 1;
            text-align: center;
            padding: 0 8px;
            cursor: pointer;
            transition: opacity 0.15s ease;
        `;
        todayStats.addEventListener('click', () => {
            this.showStatsPanel();
        });
        todayStats.addEventListener('mouseenter', () => {
            todayStats.style.opacity = '0.75';
        });
        todayStats.addEventListener('mouseleave', () => {
            todayStats.style.opacity = '1';
        });

        const todayLabel = document.createElement('div');
        todayLabel.style.cssText = `
            font-size: 11px;
            color: var(--b3-theme-on-surface-variant);
            margin-bottom: 4px;
        `;
        todayLabel.textContent = i18n('todayFocus') || '今日专注';

        this.todayFocusDisplay = document.createElement('div');
        this.todayFocusDisplay.style.cssText = `
            font-size: 16px;
            font-weight: 600;
            color: #FF6B6B;
        `;

        todayStats.appendChild(todayLabel);
        todayStats.appendChild(this.todayFocusDisplay);

        const weekStats = document.createElement('div');
        weekStats.style.cssText = `
            flex: 1;
            text-align: center;
            padding: 0 8px;
            border-left: 1px solid var(--b3-theme-border);
            cursor: pointer;
            transition: opacity 0.15s ease;
        `;
        weekStats.addEventListener('click', () => {
            this.showStatsPanel();
        });
        weekStats.addEventListener('mouseenter', () => {
            weekStats.style.opacity = '0.75';
        });
        weekStats.addEventListener('mouseleave', () => {
            weekStats.style.opacity = '1';
        });

        const weekLabel = document.createElement('div');
        weekLabel.style.cssText = `
            font-size: 11px;
            color: var(--b3-theme-on-surface-variant);
            margin-bottom: 4px;
        `;
        weekLabel.textContent = i18n('weekFocus') || '本周专注';

        this.weekFocusDisplay = document.createElement('div');
        this.weekFocusDisplay.style.cssText = `
            font-size: 16px;
            font-weight: 600;
            color: #4CAF50;
        `;

        weekStats.appendChild(weekLabel);
        weekStats.appendChild(this.weekFocusDisplay);

        this.statsContainer.appendChild(todayStats);
        this.statsContainer.appendChild(weekStats);


        content.appendChild(focusTarget);
        content.appendChild(mainContainer);
        content.appendChild(this.statsContainer);

        // 根据模式调整按钮显示和布局
        if (this.isTabMode) {
            // Tab模式下隐藏某些不需要的按钮
            this.minimizeBtn.style.display = 'none';
            this.fullscreenBtn.style.display = 'none';
            closeBtn.style.display = 'none'; // 隐藏关闭按钮

            // Tab模式下默认隐藏header，不占用空间
            header.style.display = 'none';
            header.style.position = 'absolute';
            header.style.top = '0';
            header.style.left = '0';
            header.style.right = '0';
            header.style.zIndex = '1000';
            header.style.borderRadius = '0';
            header.style.boxShadow = '0 2px 8px rgba(0,0,0,0.15)';

            // 创建悬浮设置按钮
            const settingsBtn = document.createElement('button');
            settingsBtn.className = 'pomodoro-settings-btn';
            settingsBtn.style.cssText = `
                position: absolute;
                top: 8px;
                right: 8px;
                width: 32px;
                height: 32px;
                background: var(--b3-theme-surface);
                border: 1px solid var(--b3-theme-border);
                border-radius: 50%;
                color: var(--b3-theme-on-surface);
                cursor: pointer;
                font-size: 16px;
                display: flex;
                align-items: center;
                justify-content: center;
                opacity: 0.6;
                transition: all 0.2s ease;
                z-index: 999;
            `;
            setPomodoroIcon(settingsBtn, '⚙️');
            settingsBtn.title = i18n('settings') || '设置';

            // 设置按钮悬停效果
            settingsBtn.addEventListener('mouseenter', () => {
                settingsBtn.style.opacity = '1';
                settingsBtn.style.transform = 'scale(1.1)';
            });
            settingsBtn.addEventListener('mouseleave', () => {
                settingsBtn.style.opacity = '0.6';
                settingsBtn.style.transform = 'scale(1)';
            });

            // 点击设置按钮切换header显示
            let headerVisible = false;
            settingsBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                headerVisible = !headerVisible;
                header.style.display = headerVisible ? 'flex' : 'none';
            });

            // 点击其他区域关闭header
            this.container.addEventListener('click', (e) => {
                const target = e.target as HTMLElement;
                // 排除eventTitle和设置按钮的点击
                if (headerVisible &&
                    !header.contains(target) &&
                    target !== settingsBtn &&
                    !target.closest('.pomodoro-focus-target')) {
                    headerVisible = false;
                    header.style.display = 'none';
                }
            });

            // 将设置按钮添加到容器
            this.container.appendChild(settingsBtn);

            // Tab模式下强制展开统计信息
            this.isExpanded = true;
            this.statsContainer.style.display = 'flex';

            // Tab模式：调整元素样式以适配大屏幕
            // Tab模式下header已经设置为悬浮，这里不需要重复设置
            // header的悬浮样式在上面已经设置好

            // 调整content样式 - 占据全部空间（header已隐藏）
            content.style.cssText = `
                padding: 1vh 1vw;
                width: 100%;
                height: 100%;
                display: flex;
                flex-direction: column;
                align-items: center;
                justify-content: center;
                overflow: hidden;
                box-sizing: border-box;
                position: relative;
            `;

            // 事件标题使用相对单位
            eventTitle.style.fontSize = 'clamp(14px, 3vh, 32px)';
            eventTitle.style.padding = 'clamp(4px, 1vh, 16px) clamp(8px, 2vw, 32px)';
            focusTarget.style.marginBottom = 'clamp(5px, 2vh, 20px)';
            eventTitle.style.flexShrink = '0';

            // 主容器使用flex和相对单位
            mainContainer.style.cssText = `
                display: flex;
                align-items: center;
                gap: 2vw;
                margin-bottom: 1vh;
                flex-shrink: 1;
                min-height: 0;
            `;

            // 放大圆环
            progressContainer.style.width = '300px';
            progressContainer.style.height = '300px';

            svg.style.width = '300px';
            svg.style.height = '300px';
            svg.setAttribute('viewBox', '0 0 300 300');

            // 调整圆环参数
            const radius = 140;
            bgCircle.setAttribute('cx', '150');
            bgCircle.setAttribute('cy', '150');
            bgCircle.setAttribute('r', radius.toString());
            bgCircle.setAttribute('stroke-width', '12');
            this.circularProgress.setAttribute('cx', '150');
            this.circularProgress.setAttribute('cy', '150');
            this.circularProgress.setAttribute('r', radius.toString());
            this.circularProgress.setAttribute('stroke-width', '12');

            const newCircumference = 2 * Math.PI * radius;
            this.currentCircumference = newCircumference; // 更新当前圆周长度
            // 先设置 strokeDasharray，不要设置初始 offset，让 updateDisplay 来计算
            this.circularProgress.setAttribute('stroke-dasharray', newCircumference.toString());
            this.circularProgress.setAttribute('stroke-dashoffset', newCircumference.toString()); // 初始为完全隐藏
            this.circularProgress.style.transition = 'stroke-dashoffset 0.3s ease, stroke 0.3s ease';

            // 放大中心控制区域
            centerContainer.style.width = '220px';
            centerContainer.style.height = '220px';

            // 放大状态图标
            statusIcon.style.fontSize = '100px';

            // 放大控制按钮
            this.startPauseBtn.style.width = '80px';
            this.startPauseBtn.style.height = '80px';
            this.startPauseBtn.style.fontSize = '40px';

            this.stopBtn.style.width = '70px';
            this.stopBtn.style.height = '70px';
            this.stopBtn.style.fontSize = '35px';

            // Tab模式下的统计容器样式 - 自适应宽度和高度
            this.statsContainer.style.cssText = `
                display: flex;
                justify-content: space-between;
                padding: clamp(8px, 1vh, 16px) clamp(12px, 2vw, 24px);
                background: var(--b3-theme-surface);
                border-radius: 8px;
                transition: all 0.3s ease;
                width: 100%;
                max-width: 100%;
                flex-shrink: 0;
                margin-top: auto;
                box-sizing: border-box;
            `;

            // Tab模式初始化完成后立即更新显示，确保进度圆圈正确
            // 延迟一下确保DOM已渲染
            setTimeout(() => {
                this.updateDisplay();
            }, 0);
        }

        // 添加最小化视图到容器（所有模式都需要）
        this.container.appendChild(this.minimizedView);
        this.container.appendChild(header);
        this.container.appendChild(content);

        // 根据模式添加到不同位置
        if (this.isTabMode && targetContainer) {
            // Tab模式：添加到指定容器
            targetContainer.appendChild(this.container);
            // 添加响应式布局监听
            this.setupResponsiveLayout(targetContainer, progressContainer, svg, bgCircle, centerContainer, statusIcon);
        } else {
            // 悬浮窗口模式：添加到body并启用拖拽
            this.makeDraggable(header);
            document.body.appendChild(this.container);

            if (this.domResizeListener) {
                window.removeEventListener('resize', this.domResizeListener);
            }
            this.domResizeListener = () => {
                this.ensureDomContainerWithinBounds();
            };
            window.addEventListener('resize', this.domResizeListener);

            this.initializeWindowMode();
            if (this.isDocked) {
                this.enterDOMWindowDock();
            } else if (this.isMiniMode) {
                this.minimize();
            }
        }

        // 更新显示
        this.updateDisplay();
    }

    private createVolumeControl() {
        // 创建音量控制容器
        this.volumeContainer = document.createElement('div');
        this.volumeContainer.className = 'pomodoro-volume-container';
        this.volumeContainer.style.cssText = `
            display: flex;
            align-items: center;
            gap: 8px;
            white-space: nowrap;
            width: 100%;
            min-width: 0;
        `;

        // 音量滑块
        this.volumeSlider = document.createElement('input') as HTMLInputElement;
        this.volumeSlider.type = 'range';
        this.volumeSlider.min = '0';
        this.volumeSlider.max = '1';
        this.volumeSlider.step = '0.1';
        const currentVolume = this.isWorkPhase ? this.workVolume : (this.isLongBreak ? this.longBreakVolume : this.breakVolume);
        this.volumeSlider.value = currentVolume.toString();
        this.volumeSlider.style.cssText = `
            flex: 1;
            min-width: 0;
            height: 4px;
            background: var(--b3-theme-surface-lighter);
            border-radius: 2px;
            outline: none;
            cursor: pointer;
            -webkit-appearance: none;
            appearance: none;
        `;

        // 滑块样式
        const style = document.createElement('style');
        style.textContent = `
            .pomodoro-volume-container input[type="range"]::-webkit-slider-thumb {
                appearance: none;
                width: 12px;
                height: 12px;
                border-radius: 50%;
                background: var(--b3-theme-primary);
                cursor: pointer;
                border: none;
                box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2);
            }
            .pomodoro-volume-container input[type="range"]::-moz-range-thumb {
                appearance: none;
                width: 12px;
                height: 12px;
                border-radius: 50%;
                background: var(--b3-theme-primary);
                cursor: pointer;
                border: none;
                box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2);
            }
        `;
        document.head.appendChild(style);

        // 音量百分比显示
        const volumePercent = document.createElement('span');
        volumePercent.style.cssText = `
            font-size: 12px;
            color: var(--b3-theme-on-surface-variant);
            min-width: 30px;
            text-align: right;
        `;
        volumePercent.textContent = Math.round(currentVolume * 100) + '%';

        // 滑块事件：调整当前阶段的音量
        this.volumeSlider.addEventListener('input', (e) => {
            const target = e.target as HTMLInputElement;
            const volume = parseFloat(target.value);
            if (this.isWorkPhase) {
                this.workVolume = volume;
            } else if (this.isLongBreak) {
                this.longBreakVolume = volume;
            } else {
                this.breakVolume = volume;
            }
            volumePercent.textContent = Math.round(volume * 100) + '%';
            this.updateAudioVolume();
        });

        this.volumeContainer.appendChild(this.volumeSlider);
        this.volumeContainer.appendChild(volumePercent);
    }

    private toggleBackgroundAudio() {
        this.isBackgroundAudioMuted = !this.isBackgroundAudioMuted;

        const activeAudio = this.isWorkPhase ? this.workAudio : (this.isLongBreak ? this.longBreakAudio : this.breakAudio);
        const activeSrc = activeAudio ? activeAudio.src : '';

        // 判断是否为 BrowserWindow 模式
        const isBrowserWindow = !this.isTabMode && this.container && typeof (this.container as any).webContents !== 'undefined';

        if (isBrowserWindow) {
            // BrowserWindow 模式：更新窗口显示
            try {
                if (this.isBackgroundAudioMuted) {
                    this.setBrowserWindowAudioVolume(0, false, activeSrc);
                } else {
                    const curVol = this.isWorkPhase ? this.workVolume : (this.isLongBreak ? this.longBreakVolume : this.breakVolume);
                    this.setBrowserWindowAudioVolume(curVol, this.isRunning && !this.isPaused, activeSrc);
                }
            } catch (e) { }
            this.updateBrowserWindowDisplay(this.container as any);
        } else {
            // DOM 模式：更新按钮显示
            if (this.soundControlBtn) {
                setPomodoroToolbarIcon(this.soundControlBtn, this.isBackgroundAudioMuted ? '🔇' : '🔊');
                this.soundControlBtn.title = this.isBackgroundAudioMuted ? i18n('enableBackgroundAudio') || '开启背景音' : i18n('muteBackgroundAudio') || '静音背景音';
            }
        }

        // 更新音频音量
        this.updateAudioVolume();

        // 如果是 BrowserWindow 模式且存在窗口，也同步窗口内的音频元素音量
        try {
            const isBrowserWindow2 = !this.isTabMode && PomodoroTimer.browserWindowInstance;
            if (isBrowserWindow2) {
                const curVol = this.isWorkPhase ? this.workVolume : (this.isLongBreak ? this.longBreakVolume : this.breakVolume);
                const vol = this.isBackgroundAudioMuted ? 0 : curVol;
                this.setBrowserWindowAudioVolume(vol, !this.isBackgroundAudioMuted && this.isRunning && !this.isPaused, activeSrc);
            }
        } catch (e) { }

        // 取消静音后同步更多菜单中的音量滑块。
        if (!this.isBackgroundAudioMuted && !isBrowserWindow) {
            const curVol = this.isWorkPhase ? this.workVolume : (this.isLongBreak ? this.longBreakVolume : this.breakVolume);
            const volumePercent = this.volumeContainer?.querySelector('span:last-child');
            if (volumePercent) {
                volumePercent.textContent = Math.round(curVol * 100) + '%';
            }
            if (this.volumeSlider) {
                this.volumeSlider.value = curVol.toString();
            }
        }

        const statusText = this.isBackgroundAudioMuted ? (i18n('backgroundAudioMuted') || '背景音已静音') : (i18n('backgroundAudioEnabled') || '背景音已开启');
        showMessage(statusText, 1500);
    }

    private updateAudioVolume() {
        if (this.workAudio) {
            this.workAudio.volume = this.isBackgroundAudioMuted ? 0 : this.workVolume;
            this.setAudioBufferVolume(this.workAudio.src, this.isBackgroundAudioMuted ? 0 : this.workVolume);
        }
        if (this.breakAudio) {
            this.breakAudio.volume = this.isBackgroundAudioMuted ? 0 : this.breakVolume;
            this.setAudioBufferVolume(this.breakAudio.src, this.isBackgroundAudioMuted ? 0 : this.breakVolume);
        }
        if (this.longBreakAudio) {
            this.longBreakAudio.volume = this.isBackgroundAudioMuted ? 0 : this.longBreakVolume;
            this.setAudioBufferVolume(this.longBreakAudio.src, this.isBackgroundAudioMuted ? 0 : this.longBreakVolume);
        }
    }

    private setBackgroundVolume(volume: number) {
        volume = Math.max(0, Math.min(1, volume));
        // 拖动滑块时取消静音；拖到 0 则自动置为静音状态
        if (volume === 0) {
            this.isBackgroundAudioMuted = true;
        } else if (this.isBackgroundAudioMuted) {
            this.isBackgroundAudioMuted = false;
        }
        if (this.isWorkPhase) {
            this.workVolume = volume;
            this.settings.workVolume = volume;
        } else if (this.isLongBreak) {
            this.longBreakVolume = volume;
            this.settings.longBreakVolume = volume;
        } else {
            this.breakVolume = volume;
            this.settings.breakVolume = volume;
        }
        this.settings.backgroundAudioMuted = this.isBackgroundAudioMuted;

        // 立即更新 DOM 模式音频音量
        this.updateAudioVolume();

        // BrowserWindow 模式：防抖同步到窗口内音频元素，避免拖动滑块时频繁 executeJavaScript
        const isBrowserWindow = !this.isTabMode && PomodoroTimer.browserWindowInstance;
        if (isBrowserWindow) {
            if (this.volumeSyncTimeout) {
                clearTimeout(this.volumeSyncTimeout);
            }
            this.volumeSyncTimeout = window.setTimeout(() => {
                this.volumeSyncTimeout = null;
                try {
                    const activeAudio = this.isWorkPhase ? this.workAudio : (this.isLongBreak ? this.longBreakAudio : this.breakAudio);
                    const activeSrc = activeAudio ? activeAudio.src : '';
                    this.setBrowserWindowAudioVolume(
                        this.isBackgroundAudioMuted ? 0 : volume,
                        !this.isBackgroundAudioMuted && this.isRunning && !this.isPaused,
                        activeSrc
                    );
                } catch (e) { }
            }, 80);
        }

        // 持久化到插件设置（防抖，避免拖动时连续写盘）
        if (this.volumeSaveTimeout) {
            clearTimeout(this.volumeSaveTimeout);
        }
        this.volumeSaveTimeout = window.setTimeout(() => {
            this.volumeSaveTimeout = null;
            try {
                const pluginAny = this.plugin as any;
                if (pluginAny?.saveSettings) {
                    pluginAny.saveSettings({ ...pluginAny.settings, ...this.getVolumeSettingsForSave() });
                }
            } catch (e) {
                console.warn("[PomodoroTimer] Failed to save volume settings:", e);
            }
        }, 300);

        // 同步 DOM 模式音量控制显示
        if (this.volumeSlider) {
            this.volumeSlider.value = volume.toString();
        }
        const volumePercent = this.volumeContainer?.querySelector('span:last-child');
        if (volumePercent) {
            volumePercent.textContent = Math.round(volume * 100) + '%';
        }
        if (this.soundControlBtn) {
            setPomodoroToolbarIcon(this.soundControlBtn, (this.isBackgroundAudioMuted || volume === 0) ? '🔇' : '🔊');
        }
    }

    private getVolumeSettingsForSave() {
        return {
            workVolume: this.workVolume,
            breakVolume: this.breakVolume,
            longBreakVolume: this.longBreakVolume,
            backgroundAudioMuted: this.isBackgroundAudioMuted
        };
    }

    private createMinimizedView() {
        this.minimizedView = document.createElement('div');
        this.minimizedView.className = 'pomodoro-minimized-view';
        this.minimizedView.style.cssText = `
            display: none;
            position: absolute;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            align-items: center;
            justify-content: center;
        `;

        const miniCard = document.createElement('div');
        miniCard.className = 'pomodoro-minimized-card';
        miniCard.style.cssText = `
            position: relative;
            width: 100%;
            height: 100%;
            display: flex;
            align-items: center;
            justify-content: center;
        `;

        // 进度背景
        this.minimizedBg = document.createElement('div');
        this.minimizedBg.className = 'pomodoro-minimized-bg';
        this.minimizedBg.style.cssText = `
            position: absolute;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            border-radius: 50%;
            background: conic-gradient(from -90deg,
                var(--progress-color, #FF6B6B) var(--progress-angle, 0deg),
                rgba(255, 255, 255, 0.1) var(--progress-angle, 0deg));
            transition: all 0.3s ease;
        `;

        // 覆盖层（自动适配主题）
        this.minimizedOverlay = document.createElement('div');
        this.minimizedOverlay.className = 'pomodoro-minimized-overlay';
        this.minimizedOverlay.style.cssText = `
            position: absolute;
            top: 2px;
            left: 2px;
            right: 2px;
            bottom: 2px;
            background: var(--b3-theme-background);
            opacity: 0.9;
            border-radius: 50%;
            z-index: 1;
        `;

        // 中心图标
        this.minimizedIcon = document.createElement('div');
        this.minimizedIcon.className = 'pomodoro-minimized-icon';
        this.minimizedIcon.style.cssText = `
            position: relative;
            z-index: 2;
            font-size: 24px;
            text-shadow: 0 1px 3px rgba(0, 0, 0, 0.3);
            user-select: none;
            cursor: pointer;
        `;
        setPomodoroIcon(this.minimizedIcon, '🍅');

        this.minimizedModeBtn = document.createElement('button');
        this.minimizedModeBtn.className = 'pomodoro-minimized-mode-btn';
        this.minimizedModeBtn.style.cssText = `
            display: none;
            position: relative;
            z-index: 2;
            border: none;
            background: transparent;
            color: var(--b3-theme-on-surface);
            cursor: pointer;
            align-items: center;
            justify-content: center;
            padding: 0;
        `;
        setPomodoroIcon(this.minimizedModeBtn, '🍅');
        this.minimizedModeBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.toggleSwitchMenu();
        });

        const minimizedBarLayout = document.createElement('div');
        minimizedBarLayout.className = 'pomodoro-minimized-bar-layout';
        minimizedBarLayout.style.cssText = `
            display: none;
            width: 100%;
            height: 100%;
            position: relative;
            z-index: 2;
        `;

        const minimizedInfo = document.createElement('div');
        minimizedInfo.className = 'pomodoro-minimized-info';
        minimizedInfo.style.cssText = `
            display: flex;
            flex-direction: column;
            min-width: 0;
            flex: 1;
        `;

        this.minimizedTitle = document.createElement('div');
        this.minimizedTitle.className = 'pomodoro-minimized-title';
        this.minimizedTitle.style.cssText = `
            display: none;
        `;

        const minimizedTopRow = document.createElement('div');
        minimizedTopRow.className = 'pomodoro-minimized-top-row';
        minimizedTopRow.style.cssText = `
            display: flex;
            align-items: center;
            min-width: 0;
        `;

        this.minimizedTimeDisplay = document.createElement('div');
        this.minimizedTimeDisplay.className = 'pomodoro-minimized-time';
        this.minimizedTimeDisplay.style.cssText = `
            min-width: 0;
            white-space: nowrap;
            font-variant-numeric: tabular-nums;
            font-family: 'SF Mono', Monaco, 'Cascadia Code', monospace;
        `;

        const minimizedActions = document.createElement('div');
        minimizedActions.className = 'pomodoro-minimized-actions';
        minimizedActions.style.cssText = `
            display: flex;
            align-items: center;
        `;

        this.minimizedPlayPauseBtn = document.createElement('button');
        this.minimizedPlayPauseBtn.className = 'pomodoro-minimized-action-btn pomodoro-minimized-play-btn';
        this.minimizedPlayPauseBtn.style.cssText = `
            border: none;
            background: rgba(255,255,255,0.92);
            color: #2f2f2f;
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            justify-content: center;
        `;
        setPomodoroIcon(this.minimizedPlayPauseBtn, '▶️');
        this.minimizedPlayPauseBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.toggleTimer();
        });

        this.minimizedStopBtn = document.createElement('button');
        this.minimizedStopBtn.className = 'pomodoro-minimized-action-btn pomodoro-minimized-stop-btn';
        this.minimizedStopBtn.style.cssText = `
            border: none;
            background: rgba(255,255,255,0.92);
            color: #2f2f2f;
            cursor: pointer;
            display: none;
            align-items: center;
            justify-content: center;
        `;
        setPomodoroIcon(this.minimizedStopBtn, '⏹');
        this.minimizedStopBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.resetTimer();
        });

        const minimizedProgressTrack = document.createElement('div');
        minimizedProgressTrack.className = 'pomodoro-minimized-progress-track';
        minimizedProgressTrack.style.cssText = `
            width: 100%;
            overflow: hidden;
            position: relative;
        `;
        this.minimizedProgressFill = document.createElement('div');
        this.minimizedProgressFill.className = 'pomodoro-minimized-progress-fill';
        this.minimizedProgressFill.style.cssText = `
            width: 0%;
            height: 100%;
            transition: width 0.3s ease, background-color 0.3s ease;
        `;
        minimizedProgressTrack.appendChild(this.minimizedProgressFill);

        minimizedActions.appendChild(this.minimizedPlayPauseBtn);
        minimizedActions.appendChild(this.minimizedStopBtn);
        minimizedTopRow.appendChild(this.minimizedTimeDisplay);
        minimizedTopRow.appendChild(minimizedActions);
        minimizedInfo.appendChild(minimizedTopRow);
        minimizedInfo.appendChild(minimizedProgressTrack);
        minimizedBarLayout.appendChild(this.minimizedModeBtn);
        minimizedBarLayout.appendChild(minimizedInfo);

        // 恢复按钮
        this.restoreBtn = document.createElement('button');
        this.restoreBtn.className = 'pomodoro-restore-btn';
        this.restoreBtn.style.cssText = `
            position: absolute;
            background: var(--b3-theme-primary);
            color: #fff;
            border: none;
            border-radius: 50%;
            cursor: pointer;
            display: none;
            align-items: center;
            justify-content: center;
            box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3);
            transition: all 0.2s ease;
            z-index: 10;
        `;
        setPomodoroToolbarIcon(this.restoreBtn, '↗');
        this.restoreBtn.title = i18n('restoreWindow') || '恢复窗口';
        this.restoreBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.restore();
        });

        // 添加按钮悬停效果
        this.restoreBtn.addEventListener('mouseenter', () => {
            this.restoreBtn.style.background = 'var(--b3-theme-primary-light)';
            this.restoreBtn.style.transform = 'scale(1.1)';
        });
        this.restoreBtn.addEventListener('mouseleave', () => {
            this.restoreBtn.style.background = 'var(--b3-theme-primary)';
            this.restoreBtn.style.transform = 'scale(1)';
        });

        miniCard.appendChild(this.minimizedBg);
        miniCard.appendChild(this.minimizedOverlay);
        miniCard.appendChild(this.minimizedIcon);
        miniCard.appendChild(this.minimizedTitle);
        miniCard.appendChild(minimizedBarLayout);
        miniCard.appendChild(this.restoreBtn);
        this.minimizedView.appendChild(miniCard);

        // 最小化视图悬停时显示恢复按钮
        this.minimizedView.addEventListener('mouseenter', () => {
            this.restoreBtn.style.display = 'flex';
        });
        this.minimizedView.addEventListener('mouseleave', () => {
            this.restoreBtn.style.removeProperty('display');
        });

        // 为最小化视图添加拖拽支持
        this.minimizedView.addEventListener('mousedown', (e) => {
            const target = e.target as Element;
            if (!target.closest('button') && !target.closest('.pomodoro-switch-menu')) {
                // 触发容器的拖拽，因为最小化视图在容器内部
                const mousedownEvent = new MouseEvent('mousedown', {
                    bubbles: true,
                    cancelable: true,
                    clientX: e.clientX,
                    clientY: e.clientY
                });
                this.container.dispatchEvent(mousedownEvent);
            }
        });
    }

    private toggleMinimize() {
        if (this.isMinimized) {
            this.restore();
        } else {
            this.minimize();
        }
    }

    /**
     * 自动调整 DOM 模式下悬浮窗口的位置，确保其在视口/屏幕范围内，避免缩小再放大或窗口改变时超出屏幕
     */
    private ensureDomContainerWithinBounds(margin: number = 0) {
        if (this.isTabMode || this.isFullscreen || this.isDocked || !this.container || typeof (this.container as any).webContents !== 'undefined') {
            return;
        }

        const viewportWidth = window.innerWidth || document.documentElement.clientWidth || 0;
        const viewportHeight = window.innerHeight || document.documentElement.clientHeight || 0;

        if (viewportWidth <= 0 || viewportHeight <= 0) return;

        const rect = this.container.getBoundingClientRect();
        const width = this.container.offsetWidth || rect.width || (this.isMinimized ? 60 : 240);
        const height = this.container.offsetHeight || rect.height || (this.isMinimized ? 60 : 235);

        const maxLeft = Math.max(0, viewportWidth - width - margin);
        const maxTop = Math.max(0, viewportHeight - height - margin);
        const minLeft = Math.min(margin, maxLeft);
        const minTop = Math.min(margin, maxTop);

        const hasExplicitLeft = Boolean(this.container.style.left && this.container.style.left !== 'auto');
        const hasExplicitTop = Boolean(this.container.style.top && this.container.style.top !== 'auto');

        if (hasExplicitLeft || hasExplicitTop) {
            let currentLeft = hasExplicitLeft ? parseFloat(this.container.style.left) : rect.left;
            let currentTop = hasExplicitTop ? parseFloat(this.container.style.top) : rect.top;

            if (isNaN(currentLeft)) currentLeft = rect.left;
            if (isNaN(currentTop)) currentTop = rect.top;

            const clampedLeft = Math.max(minLeft, Math.min(currentLeft, maxLeft));
            const clampedTop = Math.max(minTop, Math.min(currentTop, maxTop));

            if (clampedLeft !== currentLeft || clampedTop !== currentTop) {
                this.container.style.left = `${clampedLeft}px`;
                this.container.style.top = `${clampedTop}px`;
                this.container.style.right = 'auto';
                this.container.style.bottom = 'auto';
            }
        } else {
            // 没有显式设置 left/top（使用默认的 bottom/right 定位）
            // 检查 rect 是否超出屏幕边界（比如窗口变小或内容放大）
            if (rect.right > viewportWidth || rect.bottom > viewportHeight || rect.left < 0 || rect.top < 0) {
                const clampedLeft = Math.max(minLeft, Math.min(rect.left, maxLeft));
                const clampedTop = Math.max(minTop, Math.min(rect.top, maxTop));
                this.container.style.left = `${clampedLeft}px`;
                this.container.style.top = `${clampedTop}px`;
                this.container.style.right = 'auto';
                this.container.style.bottom = 'auto';
            }
        }
    }

    private minimize() {
        // 保存进入 mini 模式前的正常窗口位置
        const hasLeft = Boolean(this.container.style.left && this.container.style.left !== 'auto');
        const hasTop = Boolean(this.container.style.top && this.container.style.top !== 'auto');
        if (hasLeft || hasTop) {
            const currentLeft = hasLeft ? parseFloat(this.container.style.left) : this.container.getBoundingClientRect().left;
            const currentTop = hasTop ? parseFloat(this.container.style.top) : this.container.getBoundingClientRect().top;
            if (!isNaN(currentLeft) && !isNaN(currentTop)) {
                this.domNormalPosition = { left: currentLeft, top: currentTop };
            }
        }

        this.isMinimized = true;
        this.isMiniMode = true;
        this.applyDomMinimizedStyle();
        const miniStyle = this.getMiniWindowStyle();

        // 如果之前有保存过 mini 模式位置，恢复到该位置
        if (this.domMiniPosition) {
            this.container.style.left = this.domMiniPosition.left + 'px';
            this.container.style.top = this.domMiniPosition.top + 'px';
            this.container.style.right = 'auto';
            this.container.style.bottom = 'auto';
        }

        // 添加最小化动画类
        if (miniStyle === 'ring') {
            this.container.classList.add('minimizing');

            setTimeout(() => {
                this.container.classList.remove('minimizing');
                this.container.classList.add('minimized');
                this.updateMinimizedDisplay();
                this.ensureDomContainerWithinBounds();
            }, 300);
        } else {
            this.container.classList.add('minimized');
            this.updateMinimizedDisplay();
            this.ensureDomContainerWithinBounds();
        }
    }

    private restore() {
        // 在退出 mini 模式前，保存当前的 mini 位置
        const hasLeft = Boolean(this.container.style.left && this.container.style.left !== 'auto');
        const hasTop = Boolean(this.container.style.top && this.container.style.top !== 'auto');
        if (hasLeft || hasTop) {
            const currentLeft = hasLeft ? parseFloat(this.container.style.left) : this.container.getBoundingClientRect().left;
            const currentTop = hasTop ? parseFloat(this.container.style.top) : this.container.getBoundingClientRect().top;
            if (!isNaN(currentLeft) && !isNaN(currentTop)) {
                this.domMiniPosition = { left: currentLeft, top: currentTop };
            }
        }

        this.isMinimized = false;
        this.isMiniMode = false;

        // 如果之前有保存过 normal 窗口位置，恢复到该位置
        if (this.domNormalPosition) {
            this.container.style.left = this.domNormalPosition.left + 'px';
            this.container.style.top = this.domNormalPosition.top + 'px';
            this.container.style.right = 'auto';
            this.container.style.bottom = 'auto';
        }

        // 添加展开动画类
        this.container.classList.remove('minimized');
        this.container.classList.remove('minimized-style-ring', 'minimized-style-horizontal', 'minimized-style-minimal');
        this.hideSwitchMenu(true);
        this.ensureDomContainerWithinBounds();

        setTimeout(() => {
            // 恢复时不显示统计数据
            // this.isExpanded = false;
            // this.statsContainer.style.display = 'none';
            // this.expandToggleBtn.innerHTML = '📈';
            // this.expandToggleBtn.title = '展开';
            this.ensureDomContainerWithinBounds();
            this.updateDisplay();
        }, 300);
    }

    private updateMinimizedDisplay() {
        if (!this.isMinimized) return;
        this.applyDomMinimizedStyle();

        // 计算进度
        const { progress, color, icon, timeText } = this.getDomMinimizedState();

        // 转换为角度（360度 = 100%进度）
        const angle = progress * 360;

        // 更新CSS变量
        this.minimizedBg.style.setProperty('--progress-color', color);
        this.minimizedBg.style.setProperty('--progress-angle', `${angle}deg`);
        if (this.minimizedProgressFill) {
            this.minimizedProgressFill.style.width = `${progress * 100}%`;
            this.minimizedProgressFill.style.backgroundColor = color;
        }

        if (this.minimizedIcon) {
            setPomodoroIcon(this.minimizedIcon, icon);
        }
        if (this.minimizedModeBtn) {
            setPomodoroIcon(this.minimizedModeBtn, icon);
        }
        if (this.minimizedTimeDisplay) {
            this.minimizedTimeDisplay.textContent = timeText;
        }
        if (this.minimizedTitle) {
            this.minimizedTitle.textContent = this.reminder.title || (i18n('unnamedNote') || '未命名笔记');
            this.minimizedTitle.title = this.reminder.title || (i18n('unnamedNote') || '未命名笔记');
        }
        if (this.minimizedPlayPauseBtn) {
            setPomodoroIcon(this.minimizedPlayPauseBtn, this.isRunning && !this.isPaused ? '⏸' : '▶️');
        }
        if (this.minimizedStopBtn) {
            this.minimizedStopBtn.style.display = this.isRunning && this.isPaused ? 'inline-flex' : 'none';
        }
    }

    private makeDraggable(handle: HTMLElement) {
        let isDragging = false;
        let isTouchDragging = false;
        let currentX = 0;
        let currentY = 0;
        let initialX = 0;
        let initialY = 0;
        let touchStartX = 0;
        let touchStartY = 0;
        let touchDragTimer: number | null = null;
        const TOUCH_LONG_PRESS_DELAY = 380;
        const TOUCH_MOVE_CANCEL_THRESHOLD = 10;

        const startDrag = (e: MouseEvent) => {
            // 如果点击的是恢复按钮，不触发拖拽
            if (e.target === this.restoreBtn || this.restoreBtn.contains(e.target as Node)) {
                return;
            }

            const targetElement = e.target as Element;
            const isInteractiveTarget = !!targetElement.closest('button') || !!targetElement.closest('.pomodoro-switch-menu');

            // 如果是最小化视图中的非交互区域，或普通模式中的非按钮区域，允许拖拽
            if ((this.isMinimized && !isInteractiveTarget) || (!this.isMinimized && !targetElement.closest('button'))) {
                e.preventDefault();
                isDragging = true;

                const rect = this.container.getBoundingClientRect();
                initialX = e.clientX - rect.left;
                initialY = e.clientY - rect.top;

                this.container.style.transition = 'none';
                this.container.style.pointerEvents = 'none';

                // 最小化状态下保持指针事件
                if (this.isMinimized) {
                    this.container.style.pointerEvents = 'auto';
                    // 确保恢复按钮的事件不被阻止
                    this.restoreBtn.style.pointerEvents = 'auto';
                } else {
                    const buttons = this.container.querySelectorAll('button');
                    buttons.forEach(btn => {
                        (btn as HTMLElement).style.pointerEvents = 'auto';
                    });
                }

                document.addEventListener('mousemove', drag);
                document.addEventListener('mouseup', stopDrag);
            }
        };

        const getTouchTarget = (touchEvent: TouchEvent): Element | null => {
            const touch = touchEvent.touches[0] || touchEvent.changedTouches[0];
            if (!touch) return null;
            return document.elementFromPoint(touch.clientX, touch.clientY);
        };

        const shouldAllowTouchDrag = (touchEvent: TouchEvent): boolean => {
            if (!touchEvent.touches.length) return false;

            const targetElement = (touchEvent.target as Element) || getTouchTarget(touchEvent);
            if (!targetElement) return false;

            if (targetElement === this.restoreBtn || this.restoreBtn?.contains(targetElement)) {
                return false;
            }

            const isInteractiveTarget = !!targetElement.closest('button') || !!targetElement.closest('.pomodoro-switch-menu');
            return (this.isMinimized && !isInteractiveTarget) || (!this.isMinimized && !targetElement.closest('button'));
        };

        const clearTouchDragTimer = () => {
            if (touchDragTimer !== null) {
                window.clearTimeout(touchDragTimer);
                touchDragTimer = null;
            }
        };

        const startTouchDrag = (touchEvent: TouchEvent) => {
            if (!shouldAllowTouchDrag(touchEvent)) {
                return;
            }

            const touch = touchEvent.touches[0];
            if (!touch) return;

            isDragging = true;
            isTouchDragging = true;

            const rect = this.container.getBoundingClientRect();
            initialX = touch.clientX - rect.left;
            initialY = touch.clientY - rect.top;

            this.container.style.transition = 'none';
            this.container.style.pointerEvents = 'auto';
            this.restoreBtn.style.pointerEvents = 'auto';

            document.addEventListener('touchmove', dragTouch, { passive: false });
            document.addEventListener('touchend', stopTouchDrag);
            document.addEventListener('touchcancel', stopTouchDrag);
        };

        const scheduleTouchDrag = (touchEvent: TouchEvent) => {
            if (!shouldAllowTouchDrag(touchEvent)) {
                clearTouchDragTimer();
                return;
            }

            const touch = touchEvent.touches[0];
            if (!touch) return;

            touchStartX = touch.clientX;
            touchStartY = touch.clientY;
            clearTouchDragTimer();
            touchDragTimer = window.setTimeout(() => {
                startTouchDrag(touchEvent);
            }, TOUCH_LONG_PRESS_DELAY);
        };

        // 为头部和容器都添加拖拽监听
        handle.addEventListener('mousedown', startDrag);
        this.container.addEventListener('mousedown', (e) => {
            if (this.isMinimized) {
                startDrag(e);
            }
        });
        handle.addEventListener('touchstart', (e) => {
            scheduleTouchDrag(e);
        }, { passive: true });
        handle.addEventListener('touchmove', (e) => {
            if (!touchDragTimer || !e.touches.length || isTouchDragging) return;
            const touch = e.touches[0];
            const moved = Math.hypot(touch.clientX - touchStartX, touch.clientY - touchStartY);
            if (moved > TOUCH_MOVE_CANCEL_THRESHOLD) {
                clearTouchDragTimer();
            }
        }, { passive: true });
        handle.addEventListener('touchend', () => {
            if (!isTouchDragging) {
                clearTouchDragTimer();
            }
        });
        handle.addEventListener('touchcancel', () => {
            clearTouchDragTimer();
        });
        this.container.addEventListener('touchstart', (e) => {
            if (this.isMinimized) {
                scheduleTouchDrag(e);
            }
        }, { passive: true });
        this.container.addEventListener('touchmove', (e) => {
            if (!this.isMinimized || !touchDragTimer || !e.touches.length || isTouchDragging) return;
            const touch = e.touches[0];
            const moved = Math.hypot(touch.clientX - touchStartX, touch.clientY - touchStartY);
            if (moved > TOUCH_MOVE_CANCEL_THRESHOLD) {
                clearTouchDragTimer();
            }
        }, { passive: true });
        this.container.addEventListener('touchend', () => {
            if (this.isMinimized && !isTouchDragging) {
                clearTouchDragTimer();
            }
        });
        this.container.addEventListener('touchcancel', () => {
            if (this.isMinimized) {
                clearTouchDragTimer();
            }
        });

        const drag = (e: MouseEvent) => {
            if (!isDragging) return;

            e.preventDefault();
            currentX = e.clientX - initialX;
            currentY = e.clientY - initialY;

            const maxX = window.innerWidth - this.container.offsetWidth;
            const maxY = window.innerHeight - this.container.offsetHeight;

            currentX = Math.max(0, Math.min(currentX, maxX));
            currentY = Math.max(0, Math.min(currentY, maxY));

            // 清除原有的定位样式，使用left和top进行拖拽定位
            this.container.style.left = currentX + 'px';
            this.container.style.top = currentY + 'px';
            this.container.style.right = 'auto';
            this.container.style.bottom = 'auto';
        };

        const dragTouch = (e: TouchEvent) => {
            if (!isDragging || !isTouchDragging || !e.touches.length) return;

            e.preventDefault();
            const touch = e.touches[0];
            currentX = touch.clientX - initialX;
            currentY = touch.clientY - initialY;

            const maxX = window.innerWidth - this.container.offsetWidth;
            const maxY = window.innerHeight - this.container.offsetHeight;

            currentX = Math.max(0, Math.min(currentX, maxX));
            currentY = Math.max(0, Math.min(currentY, maxY));

            this.container.style.left = currentX + 'px';
            this.container.style.top = currentY + 'px';
            this.container.style.right = 'auto';
            this.container.style.bottom = 'auto';
        };

        const stopDrag = () => {
            isDragging = false;
            isTouchDragging = false;
            this.container.style.transition = 'transform 0.2s ease, opacity 0.2s ease';
            this.container.style.pointerEvents = 'auto';

            if (this.isMinimized) {
                this.domMiniPosition = { left: currentX, top: currentY };
            } else {
                this.domNormalPosition = { left: currentX, top: currentY };
            }

            document.removeEventListener('mousemove', drag);
            document.removeEventListener('mouseup', stopDrag);
            clearTouchDragTimer();
        };

        const stopTouchDrag = () => {
            if (!isTouchDragging && !touchDragTimer) return;
            isDragging = false;
            isTouchDragging = false;
            this.container.style.transition = 'transform 0.2s ease, opacity 0.2s ease';
            this.container.style.pointerEvents = 'auto';

            if (this.isMinimized) {
                this.domMiniPosition = { left: currentX, top: currentY };
            } else {
                this.domNormalPosition = { left: currentX, top: currentY };
            }

            document.removeEventListener('touchmove', dragTouch);
            document.removeEventListener('touchend', stopTouchDrag);
            document.removeEventListener('touchcancel', stopTouchDrag);
            clearTouchDragTimer();
        };
    }

    /**
     * 获取菜单项的样式
     */
    private getMenuItemStyle(): string {
        return `
            background: none;
            border: none;
            color: var(--b3-theme-on-surface);
            cursor: pointer;
            padding: 8px 12px;
            border-radius: 4px;
            font-size: 12px;
            line-height: 1;
            transition: all 0.2s;
            display: flex;
            align-items: center;
            gap: 6px;
            width: 100%;
            text-align: left;
            white-space: nowrap;
        `;
    }

    /**
     * 初始化菜单项悬停效果
     */
    private initMenuItemHoverEffects(menuItem: HTMLElement) {
        menuItem.addEventListener('mouseenter', () => {
            menuItem.style.background = 'var(--b3-theme-surface-hover)';
        });

        menuItem.addEventListener('mouseleave', () => {
            menuItem.style.background = 'none';
        });
    }

    /**
     * 更新主切换按钮的显示
     */
    private updateMainSwitchButton() {
        if (!this.mainSwitchBtn) return;

        setPomodoroToolbarIcon(this.mainSwitchBtn, '🔄');
        this.mainSwitchBtn.title = i18n('pomodoroSwitchStatus');
    }

    /**
     * 切换显示/隐藏切换菜单
     */
    private toggleSwitchMenu(mode: 'status' | 'more' = 'status') {
        if (this.switchMenu.style.display === 'flex' && this.switchMenuMode === mode) {
            this.hideSwitchMenu();
        } else {
            this.switchMenuMode = mode;
            this.showSwitchMenu();
        }
    }

    private getWindowStyleOptions() {
        return [
            { value: 'mini', label: i18n('pomodoroWindowModeMini') },
            { value: 'docked', label: i18n('pomodoroWindowModeDock') },
            { value: 'full', label: i18n('pomodoroWindowModeFull') }
        ] as const;
    }

    private showSwitchMenu() {
        const anchorBtn = this.getSwitchMenuAnchorButton();
        if (!this.switchMenu || !anchorBtn) return;

        if (this.switchMenuHideTimer) {
            window.clearTimeout(this.switchMenuHideTimer);
            this.switchMenuHideTimer = null;
        }

        if (this.switchMenu.parentElement !== document.body) {
            document.body.appendChild(this.switchMenu);
        }

        this.switchMenu.style.position = 'fixed';
        this.switchMenu.style.right = 'auto';
        this.switchMenu.style.zIndex = String(this.resolveSwitchMenuZIndex());
        this.switchMenu.style.transition = 'none';
        this.switchMenu.style.opacity = '1';
        this.switchMenu.style.transform = 'none';
        this.switchMenu.style.display = 'flex';
        this.switchMenu.querySelectorAll<HTMLElement>('[data-menu-group]').forEach(item => {
            const visible = this.isMinimized || item.dataset.menuGroup === this.switchMenuMode;
            item.style.display = visible ? '' : 'none';
        });
        this.fullscreenBtn.style.display = this.isTabMode ? 'none' : this.fullscreenBtn.style.display;
        const styleSelect = this.switchMenu.querySelector<HTMLSelectElement>('select[data-window-style]');
        if (styleSelect) styleSelect.value = this.isMinimized ? 'mini' : 'full';
        setPomodoroIcon(this.fullscreenBtn, `⛶ ${i18n(this.isFullscreen ? 'exitFullscreen' : 'fullscreenMode')}`);
        (this.fullscreenBtn as HTMLButtonElement).disabled = this.isDocked;
        const editDurationBtn = this.switchMenu.querySelector<HTMLButtonElement>('[data-edit-duration]');
        if (editDurationBtn) editDurationBtn.disabled = this.isCountUp && this.isWorkPhase;
        // 更新菜单内容
        this.updateSwitchMenuContent();
        this.updateSwitchMenuPosition();
    }

    /**
     * 隐藏切换菜单
     */
    private hideSwitchMenu(immediate: boolean = false) {
        if (!this.switchMenu) return;

        if (this.switchMenuHideTimer) {
            window.clearTimeout(this.switchMenuHideTimer);
            this.switchMenuHideTimer = null;
        }

        this.switchMenu.style.transition = 'none';
        this.switchMenu.style.opacity = '1';
        this.switchMenu.style.transform = 'none';
        this.switchMenu.style.display = 'none';
        this.restoreSwitchMenuPosition();
    }

    private getSwitchMenuAnchorButton() {
        if (this.isMinimized && this.minimizedModeBtn) return this.minimizedModeBtn;
        return this.switchMenuMode === 'more' ? this.moreMenuBtn : this.mainSwitchBtn;
    }

    private updateSwitchMenuPosition() {
        const anchorBtn = this.getSwitchMenuAnchorButton();
        if (!this.switchMenu || !anchorBtn) return;
        if (this.switchMenu.style.display !== 'flex') return;

        const buttonRect = anchorBtn.getBoundingClientRect();
        const menuRect = this.switchMenu.getBoundingClientRect();
        const viewportWidth = window.innerWidth || document.documentElement.clientWidth || 0;
        const viewportHeight = window.innerHeight || document.documentElement.clientHeight || 0;
        const gap = 6;
        const viewportPadding = 8;

        let left = buttonRect.right - menuRect.width;
        left = Math.max(viewportPadding, Math.min(left, viewportWidth - menuRect.width - viewportPadding));

        let top = buttonRect.bottom + gap;
        const topAbove = buttonRect.top - menuRect.height - gap;
        if (top + menuRect.height > viewportHeight - viewportPadding && topAbove >= viewportPadding) {
            top = topAbove;
        } else {
            top = Math.max(viewportPadding, Math.min(top, viewportHeight - menuRect.height - viewportPadding));
        }

        this.switchMenu.style.left = `${Math.round(left)}px`;
        this.switchMenu.style.top = `${Math.round(top)}px`;
    }

    private restoreSwitchMenuPosition() {
        if (!this.switchMenu) return;

        this.switchMenu.style.position = 'absolute';
        this.switchMenu.style.top = '100%';
        this.switchMenu.style.right = '0';
        this.switchMenu.style.left = '';
        this.switchMenu.style.zIndex = '1000';

        if (this.switchMenuAnchor && this.switchMenu.parentElement !== this.switchMenuAnchor) {
            this.switchMenuAnchor.appendChild(this.switchMenu);
        }
    }

    private resolveSwitchMenuZIndex(): number {
        const fallbackZIndex = 10001;
        if (!this.container || typeof window === 'undefined') {
            return fallbackZIndex;
        }

        const computedZIndex = window.getComputedStyle(this.container).zIndex;
        const parsedZIndex = Number.parseInt(computedZIndex, 10);
        if (Number.isFinite(parsedZIndex)) {
            return parsedZIndex + 1;
        }

        const inlineZIndex = Number.parseInt(this.container.style.zIndex || '', 10);
        if (Number.isFinite(inlineZIndex)) {
            return inlineZIndex + 1;
        }

        return fallbackZIndex;
    }

    /**
     * 更新切换菜单的内容
     */
    private updateSwitchMenuContent() {
        if (this.modeToggleBtn) {
            // 更新计时模式切换按钮的文字
            setPomodoroIcon(this.modeToggleBtn, `${this.isCountUp ? '🍅' : '⏱️'} ${this.isCountUp ? (i18n('switchToCountdown') || '切换到倒计时') : (i18n('switchToCountUp') || '切换到正计时')}`);
        }
        this.updateRandomRestToggleButton();
    }

    private updateRandomRestToggleButton() {
        if (!this.randomRestToggleBtn) return;
        const label = i18n(this.randomRestEnabled ? 'randomRestTurnedOn' : 'randomRestTurnedOff');
        setPomodoroIcon(this.randomRestToggleBtn, `🎲 ${label}`);
    }

    private toggleMode() {
        if (this.isRunning) {
            showMessage(i18n('pleaseStopTimerFirst') || '请先停止当前计时器再切换模式', 2000);
            return;
        }

        this.isCountUp = !this.isCountUp;

        // 更新主按钮和菜单内容
        this.updateMainSwitchButton();
        this.updateSwitchMenuContent();

        // 如果是BrowserWindow模式，更新窗口内容
        if (PomodoroTimer.browserWindowInstance && !PomodoroTimer.browserWindowInstance.isDestroyed()) {
            this.updateBrowserWindowContent(PomodoroTimer.browserWindowInstance);
        }

        // 重置状态
        this.resetTimer();

        const modeText = this.isCountUp ? (i18n('countUpMode') || '正计时') : (i18n('countdownMode') || '倒计时');
        showMessage((i18n('switchedToMode') || '已切换到') + modeText + (i18n('mode') || '模式'), 2000);
    }

    private openPomodoroSettings() {
        try {
            // 此方法运行在插件所在的思源窗口中，不能激活番茄钟独立窗口。
            const electronReq = (window as any).require;
            const electron = electronReq?.('electron');
            const remote = electronReq?.('@electron/remote') || electron?.remote;
            const mainWindow = remote?.getCurrentWindow();
            if (mainWindow && !mainWindow.isDestroyed()) {
                if (mainWindow.isMinimized()) mainWindow.restore();
                mainWindow.show();
                mainWindow.focus();
            } else {
                window.focus();
            }
        } catch (error) {
            window.focus();
            console.warn('[PomodoroTimer] Failed to activate SiYuan window for settings:', error);
        }
        this.plugin?.openSetting?.(i18n('pomodoroSettings'));
    }

    private showNativeSwitchMenuPopup(kind: 'status' | 'more' | 'all' = 'all') {
        const electronReq = typeof window !== 'undefined' ? ((window as any).require || (window as any).exports?.require || (window as any).parent?.require) : null;
        if (!electronReq) return;
        const remote = electronReq('@electron/remote') || electronReq('electron')?.remote;
        if (!remote || !remote.Menu) return;

        const { Menu, MenuItem } = remote;
        const menu = new Menu();
        const nativeImage = electronReq('electron')?.nativeImage || remote.nativeImage;
        const iconColor = remote.nativeTheme?.shouldUseDarkColors ? '#e5e5e5' : '#333333';
        const menuIcon = (name: Parameters<typeof getNativePomodoroMenuIcon>[0]) => {
            try {
                return getNativePomodoroMenuIcon(name, nativeImage, iconColor);
            } catch (error) {
                console.warn('[PomodoroTimer] Failed to create native menu icon:', error);
                return undefined;
            }
        };

        const workText = i18n('pomodoroWork') || '工作时间';
        const shortBreakText = i18n('pomodoroBreak') || '短时休息';
        const longBreakText = i18n('pomodoroLongBreak') || '长时休息';
        const switchToCountdownText = i18n('switchToCountdown') || '切换到倒计时';
        const switchToCountUpText = i18n('switchToCountUp') || '切换到正计时';

        const phaseItems = [
            { label: workText, icon: menuIcon('work'), click: () => this.startWorkTime() },
            { label: shortBreakText, icon: menuIcon('shortBreak'), click: () => this.startShortBreak() },
            { label: longBreakText, icon: menuIcon('longBreak'), click: () => this.startLongBreak() }
        ];
        if (kind !== 'more') {
            for (const item of phaseItems) menu.append(new MenuItem(item));
        }

        const modeItem = {
            label: this.isCountUp ? switchToCountdownText : switchToCountUpText,
            icon: menuIcon(this.isCountUp ? 'hourglass' : 'timer'),
            click: () => this.toggleMode()
        };
        if (kind !== 'more') menu.append(new MenuItem(modeItem));
        const pomodoroWindow = PomodoroTimer.browserWindowInstance;
        const moreItems = [{
            label: i18n('pomodoroEditDuration'),
            icon: menuIcon('pencil'),
            enabled: !(this.isCountUp && this.isWorkPhase),
            click: () => this.editTime()
        }, {
            label: i18n(this.randomRestEnabled ? 'randomRestTurnedOn' : 'randomRestTurnedOff'),
            icon: menuIcon(this.randomRestEnabled ? 'randomRest' : 'randomRestOff'),
            click: () => this.toggleRandomRest()
        }, {
            label: (i18n('pomodoroSettings') || '番茄钟设置').replace(/^🍅\s*/, ''),
            icon: menuIcon('settings'),
            click: () => this.openPomodoroSettings()
        }, {
            label: pomodoroWindow?.isFullScreen?.() ? i18n('exitFullscreen') : i18n('fullscreenMode'),
            icon: menuIcon(pomodoroWindow?.isFullScreen?.() ? 'exitFullscreen' : 'fullscreen'),
            accelerator: 'F11',
            enabled: !this.isDocked,
            click: () => this.toggleFullscreen()
        }, {
            label: i18n('backgroundVolume'),
            icon: menuIcon('volume'),
            click: () => {
                if (!pomodoroWindow || pomodoroWindow.isDestroyed()) return;
                pomodoroWindow.webContents.executeJavaScript('toggleVolumeMenu()').catch(error => {
                    console.warn('[PomodoroTimer] Failed to open volume settings:', error);
                });
            }
        }, {
            label: i18n('pomodoroSwitchFocusTarget'),
            icon: menuIcon('timer'),
            click: () => { void this.openTaskEditDialog(true); }
        }, {
            label: i18n('pomodoroWindowStyle'),
            icon: menuIcon('windowStyle'),
            submenu: this.getWindowStyleOptions().map(({ value, label }) => ({
                label,
                type: 'radio',
                checked: value === (this.isDocked ? 'docked' : this.isMiniMode ? 'mini' : 'full'),
                click: () => {
                    if (value === 'docked') {
                        if (!this.isDocked) this.toggleBrowserWindowDock(pomodoroWindow, remote.screen);
                    } else if (this.isDocked) {
                        this.isMiniMode = value === 'mini';
                        this.toggleBrowserWindowDock(pomodoroWindow, remote.screen);
                    } else if (this.isMiniMode !== (value === 'mini')) {
                        this.toggleBrowserWindowMiniMode(pomodoroWindow);
                    }
                }
            }))
        }];
        if (kind === 'more') {
            for (const item of moreItems) menu.append(new MenuItem(item));
        } else if (kind === 'all') {
            // 迷你窗口只有一个菜单入口，状态直接显示在首层，其余操作收进更多。
            menu.append(new MenuItem({ label: i18n('more'), submenu: moreItems }));
        }
        if (pomodoroWindow && !pomodoroWindow.isDestroyed()) {
            menu.popup({ window: pomodoroWindow });
        } else {
            menu.popup();
        }
    }

    /**
     * 设置响应式布局，根据窗口大小调整元素尺寸
     */
    private setupResponsiveLayout(
        container: HTMLElement,
        progressContainer: HTMLElement,
        svg: SVGSVGElement,
        bgCircle: SVGCircleElement,
        centerContainer: HTMLElement,
        statusIcon: HTMLElement
    ) {
        const updateLayout = () => {
            const containerWidth = container.clientWidth;
            const containerHeight = container.clientHeight;

            // 获取content区域的实际可用高度（减去header高度）
            const header = this.container.querySelector('.pomodoro-header') as HTMLElement;
            const headerHeight = header ? header.offsetHeight : 40;
            const availableHeight = containerHeight - headerHeight;

            // 根据容器大小计算元素尺寸，考虑宽度和可用高度
            const minDimension = Math.min(containerWidth * 0.9, availableHeight * 0.6);

            // 圆环大小：动态计算，最小100px，最大500px
            let circleSize = Math.max(100, Math.min(500, minDimension));
            let radius = circleSize / 2.2;

            // 根据圆环大小动态计算描边宽度
            const strokeWidth = Math.max(4, Math.min(15, circleSize * 0.08));

            // 更新圆环尺寸
            progressContainer.style.width = `${circleSize}px`;
            progressContainer.style.height = `${circleSize}px`;
            svg.style.width = `${circleSize}px`;
            svg.style.height = `${circleSize}px`;
            svg.setAttribute('viewBox', `0 0 ${circleSize} ${circleSize}`);

            const center = circleSize / 2;
            bgCircle.setAttribute('cx', center.toString());
            bgCircle.setAttribute('cy', center.toString());
            bgCircle.setAttribute('r', radius.toString());
            bgCircle.setAttribute('stroke-width', strokeWidth.toString());
            this.circularProgress.setAttribute('cx', center.toString());
            this.circularProgress.setAttribute('cy', center.toString());
            this.circularProgress.setAttribute('r', radius.toString());
            this.circularProgress.setAttribute('stroke-width', strokeWidth.toString());

            // 更新进度条周长
            const circumference = 2 * Math.PI * radius;
            this.currentCircumference = circumference; // 更新当前圆周长度
            this.circularProgress.style.strokeDasharray = `${circumference}`;
            // 不要在这里设置offset，让updateDisplay根据当前进度计算

            // 更新中心控制区域
            const centerSize = circleSize * 0.7;
            centerContainer.style.width = `${centerSize}px`;
            centerContainer.style.height = `${centerSize}px`;

            // 更新状态图标大小
            const iconSize = circleSize * 0.3;
            statusIcon.style.fontSize = `${iconSize}px`;

            // 更新控制按钮大小
            const btnSize = circleSize * 0.25;
            this.startPauseBtn.style.width = `${btnSize}px`;
            this.startPauseBtn.style.height = `${btnSize}px`;
            this.startPauseBtn.style.fontSize = `${btnSize * 0.5}px`;

            const stopBtnSize = btnSize * 0.85;
            this.stopBtn.style.width = `${stopBtnSize}px`;
            this.stopBtn.style.height = `${stopBtnSize}px`;
            this.stopBtn.style.fontSize = `${stopBtnSize * 0.5}px`;

            // 更新时间显示大小 - 使用circleSize作为基准更合理
            const timeSize = Math.max(24, Math.min(100, circleSize * 0.25));
            this.timeDisplay.style.fontSize = `${timeSize}px`;

            // 更新状态文字大小
            const statusSize = Math.max(12, Math.min(28, circleSize * 0.1));
            this.statusDisplay.style.fontSize = `${statusSize}px`;

            // 更新事件标题大小
            const eventTitle = this.container.querySelector('.pomodoro-event-title') as HTMLElement;
            if (eventTitle) {
                const titleSize = Math.max(12, Math.min(50, availableHeight * 0.05));
                eventTitle.style.fontSize = `${titleSize}px`;
                eventTitle.style.padding = `${Math.max(4, titleSize * 0.3)}px ${Math.max(8, titleSize * 0.6)}px`;
                // 确保标题在小窗口下也能正常显示省略号
                eventTitle.style.maxWidth = `${Math.max(110, containerWidth - 40)}px`;
                eventTitle.style.minWidth = '0'; // 允许缩小
            }

            // 更新统计信息大小
            if (this.statsContainer) {
                const statsVisible = availableHeight > 250; // 高度太小时隐藏统计
                this.statsContainer.style.display = statsVisible ? 'flex' : 'none';

                if (statsVisible) {
                    const statsSize = Math.max(15, Math.min(16, availableHeight * 0.04));
                    const statsValueSize = Math.max(20, Math.min(28, availableHeight * 0.07));

                    const statLabels = this.statsContainer.querySelectorAll('div[style*="font-size: 11px"], div[style*="font-size: 16px"]');
                    statLabels.forEach((label: HTMLElement) => {
                        if (label.textContent === (i18n('todayFocus') || '今日专注') ||
                            label.textContent === (i18n('weekFocus') || '本周专注')) {
                            label.style.fontSize = `${statsSize}px`;
                        }
                    });

                    if (this.todayFocusDisplay) this.todayFocusDisplay.style.fontSize = `${statsValueSize}px`;
                    if (this.weekFocusDisplay) this.weekFocusDisplay.style.fontSize = `${statsValueSize}px`;

                    // 自适应padding和宽度
                    this.statsContainer.style.padding = `${Math.max(8, availableHeight * 0.02)}px ${Math.max(12, containerWidth * 0.02)}px`;
                    this.statsContainer.style.width = '100%';
                    this.statsContainer.style.maxWidth = '100%';
                }
            }

            // 更新番茄计数的字体大小。
            const pomodoroCount = this.container.querySelector('.pomodoro-count') as HTMLElement;
            if (pomodoroCount) {
                const countSize = Math.max(12, Math.min(50, availableHeight * 0.035));
                pomodoroCount.style.fontSize = `${countSize}px`;
            }

            // 强制重新渲染进度
            this.updateDisplay();
        };

        // 初始化时执行一次
        setTimeout(updateLayout, 100);

        // 监听Resize事件
        const resizeObserver = new ResizeObserver(() => {
            updateLayout();
        });

        resizeObserver.observe(container);
    }

    private toggleExpand() {
        this.isExpanded = !this.isExpanded;

        if (this.isExpanded) {
            this.statsContainer.style.display = 'flex';
            setPomodoroIcon(this.expandToggleBtn, '📉');
            this.expandToggleBtn.title = i18n('collapse') || '折叠';
            this.container.style.height = 'auto';
            this.ensureDomContainerWithinBounds();
        } else {
            this.statsContainer.style.display = 'none';
            setPomodoroIcon(this.expandToggleBtn, '📈');
            this.expandToggleBtn.title = i18n('expand') || '展开';
            this.container.style.height = 'auto';
            this.ensureDomContainerWithinBounds();
        }

        if (this.isExpanded) {
            this.updateStatsDisplay();
            setTimeout(() => this.ensureDomContainerWithinBounds(), 50);
        }
    }

    private async updateStatsDisplay() {
        if (!this.isExpanded) return;

        try {
            const todayTime = this.recordManager.getTodayFocusTime();
            const weekTime = this.recordManager.getWeekFocusTime();

            // BrowserWindow 模式：更新窗口内容
            if (!this.isTabMode && this.container && (this.container as any).webContents) {
                const todayTimeStr = this.recordManager.formatTime(todayTime);
                const weekTimeStr = this.recordManager.formatTime(weekTime);
                // BrowserWindow 中没有主题变量，使用内联颜色以保证进度可见
                const dailyFocusGoalHours = this.settings.dailyFocusGoal ?? 0;
                const surfaceColor = this.getCssVariable('--b3-theme-surface');
                const successColor = this.getCssVariable('--b3-card-success-background');
                const warnColor = '#FF6B6B';
                let progress = 0;
                let color = warnColor;
                if (dailyFocusGoalHours > 0) {
                    const goalMinutes = dailyFocusGoalHours * 60;
                    progress = Math.min((todayTime / goalMinutes) * 100, 100);
                    color = todayTime >= goalMinutes ? 'rgb(76, 175, 80)' : warnColor;
                }

                // 计算吸附模式下的当前番茄钟进度（仅基于当前番茄钟会话）
                let dockProgress = 0;
                try {
                    if (this.isWorkPhase && this.currentPhaseOriginalDuration > 0 && this.isRunning) {
                        const totalSeconds = this.currentPhaseOriginalDuration * 60;
                        if (this.isCountUp) {
                            dockProgress = Math.min((this.timeElapsed / totalSeconds) * 100, 100);
                        } else {
                            const elapsed = Math.max(0, totalSeconds - this.timeLeft);
                            dockProgress = Math.min((elapsed / totalSeconds) * 100, 100);
                        }
                    } else {
                        // 未开始或非工作阶段时，吸附进度应为 0
                        dockProgress = 0;
                    }
                } catch (e) {
                    dockProgress = 0;
                }

                await (this.container as any).webContents.executeJavaScript(`
                    try {
                        if (document.getElementById('todayFocusTime')) {
                            document.getElementById('todayFocusTime').textContent = '${todayTimeStr.replace(/'/g, "\\'")}';
                        }
                        if (document.getElementById('weekFocusTime')) {
                            document.getElementById('weekFocusTime').textContent = '${weekTimeStr.replace(/'/g, "\\'")}';
                        }
                        const stats=document.querySelector('.pomodoro-stats');
                        if(stats) stats.style.background = 'linear-gradient(to right, ${successColor} ${progress}%, ${surfaceColor} ${progress}%)';
                        const todayEl=document.getElementById('todayFocusTime'); if(todayEl) todayEl.style.color='${color}';
                        // 如果处于吸附模式，更新进度条高度（显示当前番茄钟进度，未开始为 0）
                        const dockFill = document.getElementById('dockedProgressBar');
                        if(dockFill) dockFill.style.height = (Math.max(0, Math.min(100, ${dockProgress})) + '%');
                    } catch(e) { console.error('[PomodoroTimer] updateStatsDisplay script error:', e); }
                `);
                return;
            }

            // DOM 模式：直接更新元素
            if (!this.todayFocusDisplay || !this.weekFocusDisplay) {
                return;
            }

            this.todayFocusDisplay.textContent = this.recordManager.formatTime(todayTime);
            this.weekFocusDisplay.textContent = this.recordManager.formatTime(weekTime);

            const dailyFocusGoalHours = this.settings.dailyFocusGoal ?? 0;
            if (dailyFocusGoalHours > 0) {
                const goalMinutes = dailyFocusGoalHours * 60;
                const progress = Math.min((todayTime / goalMinutes) * 100, 100);
                if (this.statsContainer) {
                    this.statsContainer.style.background = `linear-gradient(to right, var(--b3-card-success-background) ${progress}%, var(--b3-theme-surface) ${progress}%)`;
                }

                if (todayTime >= goalMinutes) {
                    this.todayFocusDisplay.style.color = 'rgb(76, 175, 80)';
                } else {
                    this.todayFocusDisplay.style.color = '#FF6B6B';
                }
            } else {
                if (this.statsContainer) {
                    this.statsContainer.style.background = 'var(--b3-theme-surface)';
                }
                this.todayFocusDisplay.style.color = '#FF6B6B';
            }
        } catch (error) {
            console.error("Failed to update statistics display:", error);
            if (this.todayFocusDisplay) this.todayFocusDisplay.textContent = '0m';
            if (this.weekFocusDisplay) this.weekFocusDisplay.textContent = '0m';
        }
    }

    private updateDisplay() {
        // 如果窗口已关闭，不执行任何更新
        if (this.isWindowClosed) {
            return;
        }

        let displayTime: number;
        let minutes: number;
        let seconds: number;

        if (this.isCountUp) {
            // 正计时模式
            if (this.isWorkPhase) {
                // 工作时间：正计时显示
                displayTime = this.timeElapsed;
                minutes = Math.floor(displayTime / 60);
                seconds = displayTime % 60;
            } else {
                // 休息时间：倒计时显示
                displayTime = this.breakTimeLeft;
                minutes = Math.floor(displayTime / 60);
                seconds = displayTime % 60;
            }
        } else {
            // 倒计时模式
            displayTime = this.timeLeft;
            minutes = Math.floor(displayTime / 60);
            seconds = displayTime % 60;
        }

        const timeStr = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;

        // BrowserWindow 模式：使用统一的更新方法
        if (!this.isTabMode && this.container && (this.container as any).webContents) {
            try {
                if (!(this.container as any).isDestroyed()) {
                    this.updateBrowserWindowDisplay(this.container);
                    return;
                } else if (!this.isRecreatingWindow) {
                    // BrowserWindow 被销毁（例如系统休眠恢复后），且不是在重建窗口中
                    console.warn('[PomodoroTimer] BrowserWindow was destroyed, stopping timer');
                    this.close();
                    return;
                } else {
                    // 窗口正在重建中，跳过本次更新
                    return;
                }
            } catch (error) {
                if (!this.isRecreatingWindow) {
                    // 非重建过程中出错，可能是暂时性问题，不立即关闭
                    console.warn('[PomodoroTimer] Error checking window state:', error);
                }
                // 跳过本次更新，等待下次 tick 重试
                return;
            }
        }

        // DOM 模式：直接更新元素
        if (!this.timeDisplay) return;

        this.timeDisplay.textContent = timeStr;

        // 进度条逻辑
        let progress: number;
        // 使用当前实际的圆周长度（由响应式布局计算）
        const circumference = this.currentCircumference;

        if (this.isCountUp && this.isWorkPhase) {
            // 正计时工作时间：根据番茄时长计算当前番茄的进度
            const pomodoroLength = this.settings.workDuration * 60;
            const currentCycleTime = this.timeElapsed % pomodoroLength;
            progress = currentCycleTime / pomodoroLength;
        } else if (this.isCountUp && !this.isWorkPhase) {
            // 正计时休息时间：倒计时进度
            const totalBreakTime = this.isLongBreak ?
                this.settings.longBreakDuration * 60 :
                this.settings.breakDuration * 60;
            progress = (totalBreakTime - this.breakTimeLeft) / totalBreakTime;
        } else {
            // 倒计时模式
            progress = ((this.totalTime - this.timeLeft) / this.totalTime);
        }

        const offset = circumference * (1 - progress);
        if (this.circularProgress) {
            this.circularProgress.style.strokeDashoffset = offset.toString();
        }

        // 更新颜色和状态显示
        let color = '#FF6B6B';
        let statusText = i18n('pomodoroWork') || '工作时间';
        let statusIconHtml = this.isCountUp ? '⏱' : '🍅';

        if (!this.isWorkPhase) {
            if (this.isLongBreak) {
                color = '#9C27B0';
                statusText = i18n('pomodoroLongBreak') || '长时休息';
                statusIconHtml = '🧘‍♀️';
            } else {
                color = '#4CAF50';
                statusText = i18n('pomodoroBreak') || '短时休息';
                statusIconHtml = '🍵';
            }
        }

        if (this.circularProgress) {
            this.circularProgress.setAttribute('stroke', color);
        }
        if (this.statusDisplay) {
            this.statusDisplay.textContent = statusText;
        }

        // 更新状态图标
        const statusIcon = this.container?.querySelector('.pomodoro-status-icon');
        if (statusIcon) {
            setPomodoroIcon(statusIcon, statusIconHtml);
        }

        // 更新番茄数量
        const pomodoroCountElement = this.container?.querySelector('#pomodoroCount');
        if (pomodoroCountElement) {
            pomodoroCountElement.textContent = this.completedPomodoros.toString();
        }
        // 同步骰子图标显示状态
        const diceEl = this.container?.querySelector('.pomodoro-dice') as HTMLElement | null;
        if (diceEl) {
            try {
                diceEl.style.display = this.randomRestEnabled ? 'inline' : 'none';
            } catch (e) {
                // 忽略DOM更新错误
            }
        }
        // 更新随机微休息计数显示
        const randomCountEl = this.container?.querySelector('#randomRestCount') as HTMLElement | null;
        if (randomCountEl) {
            try {
                randomCountEl.textContent = this.randomRestCount.toString();
                randomCountEl.style.display = this.randomRestEnabled ? 'inline' : 'none';
            } catch (e) {
                // 忽略DOM更新错误
            }
        }

        // 更新DOM窗口吸附模式的进度条
        if (this.isDocked && !this.isTabMode && !(this.container as any)?.webContents) {
            this.updateDockedProgressBar();
        }

        // 更新按钮状态和位置
        if (!this.startPauseBtn) return;

        if (!this.isRunning) {
            setPomodoroIcon(this.startPauseBtn, '▶️');
            // 重置按钮位置
            this.startPauseBtn.style.transform = 'translate(-50%, -50%)';
            if (this.stopBtn) this.stopBtn.style.display = 'none';
        } else if (this.isPaused) {
            setPomodoroIcon(this.startPauseBtn, '▶️');
            if (this.stopBtn) {
                this.stopBtn.style.display = 'flex';
                // 暂停状态下自动设置按钮位置，避免重叠
                const startBtnWidth = parseFloat(getComputedStyle(this.startPauseBtn).width) || 32;
                const stopBtnWidth = parseFloat(getComputedStyle(this.stopBtn).width) || 28;
                const gap = Math.max(4, startBtnWidth * 0.15);
                const startOffset = -(stopBtnWidth / 2 + gap / 2);
                const stopOffset = startBtnWidth / 2 + gap / 2;
                this.startPauseBtn.style.transform = `translate(-50%, -50%) translateX(${startOffset}px)`;
                this.stopBtn.style.transform = `translate(-50%, -50%) translateX(${stopOffset}px)`;
            }
        } else {
            setPomodoroIcon(this.startPauseBtn, '⏸');
            // 重置按钮位置
            this.startPauseBtn.style.transform = 'translate(-50%, -50%)';
            this.stopBtn.style.display = 'none';
        }

        // 如果是最小化状态，确保 container 包含 minimized 类，并更新最小化显示
        if (this.isMinimized) {
            if (this.container && !this.container.classList.contains('minimized')) {
                this.container.classList.add('minimized');
            }
            this.updateMinimizedDisplay();
            return;
        }
    }

    private async toggleTimer() {
        // 确保在用户手势上下文中初始化音频
        if (!this.audioInitialized) {
            this.initializeAudioPlayback();
        }

        // 检查是否是 BrowserWindow 模式
        const isBrowserWindow = !this.isTabMode && this.container && typeof (this.container as any).webContents !== 'undefined';

        if (!this.isRunning) {
            await this.startTimer();
        } else {
            if (this.isPaused) {
                await this.resumeTimer();
            } else {
                await this.pauseTimer();

                // 只在非 BrowserWindow 模式下直接操作 DOM
                if (!isBrowserWindow) {
                    // 暂停后立即显示继续和停止按钮，使用自适应间距
                    const statusIcon = this.container.querySelector('.pomodoro-status-icon') as HTMLElement;
                    if (statusIcon) {
                        statusIcon.style.opacity = '0.3';
                    }

                    // 根据按钮大小自适应计算间距
                    const startBtnWidth = parseFloat(getComputedStyle(this.startPauseBtn).width) || 32;
                    const stopBtnWidth = parseFloat(getComputedStyle(this.stopBtn).width) || 28;
                    const gap = Math.max(4, startBtnWidth * 0.15); // 按钮之间的间距，至少4px
                    const startOffset = -(stopBtnWidth / 2 + gap / 2);
                    const stopOffset = startBtnWidth / 2 + gap / 2;

                    this.startPauseBtn.style.opacity = '1';
                    this.stopBtn.style.opacity = '1';
                    this.stopBtn.style.display = 'flex';
                    this.startPauseBtn.style.transform = `translate(-50%, -50%) translateX(${startOffset}px)`;
                    this.stopBtn.style.transform = `translate(-50%, -50%) translateX(${stopOffset}px)`;
                }
            }
        }

        // 立即更新显示
        this.updateDisplay();
    }

    private async startTimer() {
        this.closePomodoroEndWindow();
        this.isRunning = true;
        this.isPaused = false;
        // 播放不等待专注记录落盘，也不阻塞计时和按钮更新。
        void this.playPhaseBackgroundAudio(true);

        // 改进的时间继承逻辑
        if (this.startTime === 0) {
            // 新番茄钟或重置后的首次启动
            if (this.isCountUp) {
                // 正计时模式：从已有的时间开始
                this.startTime = Date.now() - (this.timeElapsed * 1000);
            } else {
                // 倒计时模式：从已有的进度开始
                const elapsedTime = this.totalTime - this.timeLeft;
                this.startTime = Date.now() - (elapsedTime * 1000);
            }
        } else {
            // 继承状态后的启动，调整开始时间以保持正确的经过时间
            if (this.isCountUp) {
                if (this.isWorkPhase) {
                    // 正计时工作时间：基于当前已用时间重新计算开始时间
                    this.startTime = Date.now() - (this.timeElapsed * 1000);
                } else {
                    // 正计时休息时间：基于剩余时间重新计算开始时间
                    const totalBreakTime = this.isLongBreak ?
                        this.settings.longBreakDuration * 60 :
                        this.settings.breakDuration * 60;
                    const usedBreakTime = totalBreakTime - this.breakTimeLeft;
                    this.startTime = Date.now() - (usedBreakTime * 1000);
                }
            } else {
                // 倒计时模式：基于剩余时间重新计算开始时间
                const elapsedTime = this.totalTime - this.timeLeft;
                this.startTime = Date.now() - (elapsedTime * 1000);
            }
        }

        this.phaseStartTime = this.phaseStartTime || this.startTime || Date.now();
        if (this.isWorkPhase) {
            void this.ensureActiveWorkSessionStarted(this.phaseStartTime);
        } else {
            this.activeWorkSessionId = null;
            this.activeWorkSessionStartTime = 0;
        }

        // 启动随机微休息定时器（仅在工作时间）
        if (this.isWorkPhase) {
            this.startRandomRestTimer();
        } else {
            this.openBreakPopup();
        }

        if (this.timer) {
            clearInterval(this.timer);
            this.timer = null;
        }

        this.timer = window.setInterval(() => {
            this.reconcileTimerState();
        }, 500);

        // 调度移动端通知
        this.scheduleAllMobileNotifications();

        // 更新显示
        this.updateDisplay();
    }

    /**
     * 基于真实时间同步当前阶段状态，避免后台节流导致停在 00:00 但不切阶段。
     */
    private reconcileTimerState(shouldUpdateDisplay: boolean = true) {
        if (this.isWindowClosed) {
            if (this.timer) {
                clearInterval(this.timer);
                this.timer = null;
            }
            return false;
        }

        if (this.isCompletingPhase) {
            return false;
        }

        if (!this.isRunning || this.isPaused) {
            return false;
        }

        const currentTime = Date.now();
        if (!this.startTime || this.startTime <= 0 || this.startTime > currentTime) {
            return false;
        }

        const elapsedSinceStart = Math.floor((currentTime - this.startTime) / 1000);
        let phaseCompleted = false;

        if (this.isCountUp) {
            if (this.isWorkPhase) {
                this.timeElapsed = elapsedSinceStart;

                const pomodoroLength = Math.max(1, this.settings.workDuration * 60);
                const completedCycles = Math.floor(this.timeElapsed / pomodoroLength);
                const triggerTime = completedCycles * pomodoroLength;

                if (this.timeElapsed > 0 && completedCycles > 0 && this.lastPomodoroTriggerTime < triggerTime) {
                    this.lastPomodoroTriggerTime = triggerTime;
                    phaseCompleted = true;
                    void this.completePomodoroPhase();
                }
            } else {
                const totalBreakTime = this.isLongBreak ?
                    this.settings.longBreakDuration * 60 :
                    this.settings.breakDuration * 60;

                this.breakTimeLeft = totalBreakTime - elapsedSinceStart;

                if (this.breakTimeLeft <= 0) {
                    this.breakTimeLeft = 0;
                    phaseCompleted = true;
                    void this.completeBreakPhase();
                }
            }
        } else {
            this.timeLeft = this.totalTime - elapsedSinceStart;

            if (this.timeLeft <= 0) {
                this.timeLeft = 0;
                phaseCompleted = true;
                void this.completePhase();
            }
        }

        if (shouldUpdateDisplay) {
            this.updateDisplay();
        }

        return phaseCompleted;
    }

    private stopForAutoTransition() {
        this.isRunning = false;
        this.isPaused = false;
        this.startTime = 0;
        this.pausedTime = 0;
        this.phaseStartTime = 0;

        if (this.timer) {
            clearInterval(this.timer);
            this.timer = null;
        }

        if (this.autoTransitionTimer) {
            clearTimeout(this.autoTransitionTimer);
            this.autoTransitionTimer = null;
        }
    }

    private async pauseTimer() {
        this.isPaused = true;
        this.closeRestPopup('scheduled');

        if (this.timer) {
            clearInterval(this.timer);
            this.timer = null;
        }

        // 记录暂停时已经经过的时间（单位：秒）
        const currentTime = Date.now();
        this.pausedTime = Math.floor((currentTime - this.startTime) / 1000);

        // 同步更新当前显示时间为精确值，避免 interval 精度导致的偏差
        if (this.isCountUp) {
            if (this.isWorkPhase) {
                this.timeElapsed = this.pausedTime;
            } else {
                const totalBreakTime = this.isLongBreak ?
                    this.settings.longBreakDuration * 60 :
                    this.settings.breakDuration * 60;
                this.breakTimeLeft = Math.max(0, totalBreakTime - this.pausedTime);
            }
        } else {
            this.timeLeft = Math.max(0, this.totalTime - this.pausedTime);
            this.timeElapsed = this.pausedTime;
        }

        // 停止随机微休息定时器
        this.stopRandomRestTimer();

        // 停止移动端通知并停止音频
        this.cancelAllMobileNotifications();
        this.stopAllAudio();

        // 更新显示
        this.updateDisplay();
    }

    private async resumeTimer() {
        this.isPaused = false;
        void this.playPhaseBackgroundAudio(true);

        // 重新计算开始时间，保持已暂停的时间
        // 注意：startTime 应该是"如果从0开始计时应该在什么时候开始"
        // 所以是 现在 - pausedTime（已经过的秒数）
        this.startTime = Date.now() - (this.pausedTime * 1000);

        // 重新启动随机微休息定时器（仅在工作时间）
        if (this.isWorkPhase) {
            this.startRandomRestTimer();
        }

        this.timer = window.setInterval(() => {
            this.reconcileTimerState();
        }, 500);

        // 调度移动端通知
        this.scheduleAllMobileNotifications();

        // 更新显示
        this.updateDisplay();
    }

    private async startWorkTime() {
        if (!this.audioInitialized) {
            await this.initializeAudioPlayback();
        }

        if (this.timer) {
            clearInterval(this.timer);
            this.timer = null;
        }

        this.stopAllAudio();
        this.stopRandomRestTimer(); // 停止随机微休息
        this.cancelAllMobileNotifications(); // 取消移动端通知

        this.isWorkPhase = true;
        this.isLongBreak = false;
        this.isRunning = false;
        this.isPaused = false;
        this.pausedTime = 0; // 重置暂停时间
        this.startTime = 0; // 重置开始时间
        this.resetPhaseTracking();
        this.lastPomodoroTriggerTime = -1; // 重置上次触发时间

        // 设置当前阶段的原始时长
        this.currentPhaseOriginalDuration = this.settings.workDuration;

        if (this.isCountUp) {
            this.timeElapsed = 0;
            // 不重置番茄计数，保持累计
            // this.completedPomodoros = 0;
        } else {
            this.timeLeft = this.settings.workDuration * 60;
            this.totalTime = this.timeLeft;
        }

        this.updateDisplay();
        this.updateMainSwitchButton(); // 更新主按钮显示
        showMessage('🍅 ' + (i18n('pomodoroWork') || '开始工作时间'));
    }

    private async startShortBreak() {
        if (!this.audioInitialized) {
            await this.initializeAudioPlayback();
        }

        if (this.timer) {
            clearInterval(this.timer);
            this.timer = null;
        }

        this.stopAllAudio();
        this.stopRandomRestTimer(); // 停止随机微休息
        this.cancelAllMobileNotifications(); // 取消移动端通知

        this.isWorkPhase = false;
        this.isLongBreak = false;
        this.isRunning = false;
        this.isPaused = false;
        this.pausedTime = 0; // 重置暂停时间
        this.startTime = 0; // 重置开始时间
        this.resetPhaseTracking();
        this.lastPomodoroTriggerTime = -1; // 重置上次触发时间

        // 设置当前阶段的原始时长
        this.currentPhaseOriginalDuration = this.settings.breakDuration;

        if (this.isCountUp) {
            this.timeElapsed = 0;
            this.breakTimeLeft = this.settings.breakDuration * 60;
        } else {
            this.timeLeft = this.settings.breakDuration * 60;
            this.totalTime = this.timeLeft;
        }

        this.updateDisplay();
        this.updateMainSwitchButton(); // 更新主按钮显示
        showMessage('🍵 ' + (i18n('pomodoroBreak') || '开始短时休息'));
    }

    private async startLongBreak() {
        if (!this.audioInitialized) {
            await this.initializeAudioPlayback();
        }

        if (this.timer) {
            clearInterval(this.timer);
            this.timer = null;
        }

        this.stopAllAudio();
        this.stopRandomRestTimer(); // 停止随机微休息
        this.cancelAllMobileNotifications(); // 取消移动端通知

        this.isWorkPhase = false;
        this.isLongBreak = true;
        this.isRunning = false;
        this.isPaused = false;
        this.pausedTime = 0; // 重置暂停时间
        this.startTime = 0; // 重置开始时间
        this.resetPhaseTracking();
        this.lastPomodoroTriggerTime = -1; // 重置上次触发时间

        // 设置当前阶段的原始时长
        this.currentPhaseOriginalDuration = this.settings.longBreakDuration;

        if (this.isCountUp) {
            this.timeElapsed = 0;
            this.breakTimeLeft = this.settings.longBreakDuration * 60;
        } else {
            this.timeLeft = this.settings.longBreakDuration * 60;
            this.totalTime = this.timeLeft;
        }

        this.updateDisplay();
        this.updateMainSwitchButton(); // 更新主按钮显示
        showMessage('🧘 ' + (i18n('pomodoroLongBreak') || '开始长时休息'));
    }

    private async recordInterruptedWorkSession(
        minutes: number,
        focusTarget: any,
        originalDuration: number
    ): Promise<PomodoroSession | null> {
        const recordedMinutes = Math.max(1, Math.round(Number(minutes) || 0));
        try {
            const interruptedSession = await this.finishActiveWorkSession(
                recordedMinutes,
                focusTarget.id,
                focusTarget.title || i18n('pomodoroFocusTitle'),
                originalDuration,
                this.isCountUp,
                this.isCountUp
            );
            await this.updateReminderPomodoroCount(recordedMinutes, { notify: false, focusTarget });
            this.updateStatsDisplay();
            window.dispatchEvent(new CustomEvent('reminderUpdated'));
            showMessage(i18n('pomodoroRecorded') || '已记录此次专注', 2000);
            this.openPomodoroCompletionNotePopup(interruptedSession);
            return interruptedSession;
        } catch (err) {
            console.error("Failed to record pomodoro focus:", err);
            showMessage(i18n('pomodoroRecordFailed') || '记录失败', 3000);
            return null;
        }
    }

    private async resetTimer() {
        // 如果在工作阶段中途停止（正计时或倒计时都有可能），询问用户是否将已用时间记录为一次番茄计时
        if (this.isWorkPhase) {
            // 计算已用秒数：正计时直接使用 timeElapsed，倒计时使用 totalTime - timeLeft
            const elapsedSeconds = this.isCountUp ? this.timeElapsed : (this.totalTime - this.timeLeft);
            if (elapsedSeconds > 0) {
                const minutes = Math.floor(elapsedSeconds / 60);
                const focusTarget = this.reminder;
                const originalDuration = this.currentPhaseOriginalDuration;

                // 检查是否是 BrowserWindow 模式
                const isBrowserWindow = !this.isTabMode && this.container && typeof (this.container as any).webContents !== 'undefined';

                if (isBrowserWindow) {
                    // BrowserWindow 模式：使用自定义确认弹窗
                    this.openConfirmWindow(
                        i18n('pomodoroStopConfirmTitle') || '中断番茄钟',
                        String(i18n('pomodoroStopConfirmContent', { minutes: minutes.toString() }) || `检测到你已专注 ${minutes} 分钟，是否将此次专注记录为番茄？`),
                        async () => {
                            await this.recordInterruptedWorkSession(minutes, focusTarget, originalDuration);
                        },
                        async () => {
                            if (this.activeWorkSessionId) {
                                await this.recordManager.deleteSession(this.activeWorkSessionId);
                            }
                            this.activeWorkSessionId = null;
                            this.activeWorkSessionStartTime = 0;
                        }
                    );
                } else {
                    // 普通模式：使用思源 confirm 弹窗
                    await confirm(
                        i18n('pomodoroStopConfirmTitle') || '中断番茄钟',
                        String(i18n('pomodoroStopConfirmContent', { minutes: minutes.toString() }) || `检测到你已专注 ${minutes} 分钟，是否将此次专注记录为番茄？`),
                        async () => {
                            await this.recordInterruptedWorkSession(minutes, focusTarget, originalDuration);
                        },
                        async () => {
                            if (this.activeWorkSessionId) {
                                await this.recordManager.deleteSession(this.activeWorkSessionId);
                            }
                            this.activeWorkSessionId = null;
                            this.activeWorkSessionStartTime = 0;
                        }
                    );
                }
            } else {
                if (this.activeWorkSessionId) {
                    await this.recordManager.deleteSession(this.activeWorkSessionId);
                }
                this.activeWorkSessionId = null;
                this.activeWorkSessionStartTime = 0;
            }
        }

        this.isRunning = false;
        this.isPaused = false;
        this.isWorkPhase = true;
        this.isLongBreak = false;
        this.timeElapsed = 0;
        this.breakTimeLeft = 0;
        this.pausedTime = 0; // 重置暂停时间
        this.startTime = 0; // 重置开始时间
        this.phaseStartTime = 0;
        // 注释掉清空番茄计数的代码，保持总计数
        // this.completedPomodoros = 0;

        // BrowserWindow 模式下没有 statusDisplay DOM 元素
        if (this.statusDisplay) {
            this.statusDisplay.textContent = i18n('pomodoroWork') || '工作时间';
        }

        // 重置当前阶段的原始时长为工作时长
        this.currentPhaseOriginalDuration = this.settings.workDuration;

        if (this.timer) {
            clearInterval(this.timer);
            this.timer = null;
        }

        this.closePomodoroEndWindow();
        this.stopRandomRestTimer(); // 停止随机微休息
        this.cancelAllMobileNotifications(); // 取消移动端通知

        if (this.isCountUp) {
            this.timeElapsed = 0;
        } else {
            this.timeLeft = this.settings.workDuration * 60;
            this.totalTime = this.timeLeft;
        }

        // 重置按钮位置（仅 DOM 模式）
        if (this.startPauseBtn) {
            this.startPauseBtn.style.transform = 'translate(-50%, -50%)';
        }
        if (this.stopBtn) {
            this.stopBtn.style.display = 'none';
            this.stopBtn.style.transform = 'translate(-50%, -50%) translateX(16px)';
        }

        this.updateDisplay();
        this.updateMainSwitchButton(); // 更新主按钮显示

        // 非自动模式下，更新统计显示
        if (!this.autoMode) {
            setTimeout(() => {
                this.updateStatsDisplay();
            }, 100);
        }

        // 如果有 pending 设置（在运行时跳过的设置更新），现在应用它们
        if (this.pendingSettings) {
            await this.updateState(
                this.pendingSettings.reminder,
                this.pendingSettings.settings,
                this.pendingSettings.isCountUp,
                this.pendingSettings.inheritState,
                false, // 不强制，因为现在已经停止了
                false  // 显示通知
            );
        }
    }

    /**
     * 初始化系统弹窗功能
     */
    private async initSystemNotification() {
        if (!this.systemNotificationEnabled) {
            return;
        }

        try {
            // 动态导入node-notifier，避免在不支持的环境中报错
            if (typeof require !== 'undefined') {
            }
        } catch (error) {
            console.warn("Failed to initialize system popup; disabling this feature:", error);
            this.systemNotificationEnabled = false;
        }
    }

    /**
     * 显示系统弹窗通知
     * 注意：调用方负责检查各自的通知开关（systemNotificationEnabled / randomRestSystemNotificationEnabled），
     * 本函数不做统一拦截，避免随机微休息通知被番茄钟通知开关错误屏蔽。
     */
    private async showSystemNotification(title: string, message: string, autoCloseDelay?: number, scheduledTime?: Date | string, silent: boolean = false): Promise<number | undefined> {
        // 判断是否是移动端
        if (this.plugin?.isInMobileApp) {
            // 手机端：使用内核接口进行系统通知
            try {
                if (scheduledTime) {
                    return await sendNotification(title, message, scheduledTime);
                } else {
                    return await sendNotification(title, message);
                }
            } catch (error) {
                console.warn("Failed to send system notification on mobile:", error);
            }
            return;
        }

        try {
            if ('Notification' in window && Notification.permission === 'granted') {
                // 使用浏览器通知作为备选方案
                const notification = new Notification(title, {
                    body: message,
                    requireInteraction: !autoCloseDelay,
                    silent
                });

                // 点击通知时的处理
                notification.onclick = () => {
                    window.focus();
                    notification.close();
                };

                // 如果设置了自动关闭延迟
                if (autoCloseDelay && autoCloseDelay > 0) {
                    setTimeout(() => {
                        notification.close();
                    }, autoCloseDelay * 1000);
                }
            }
        } catch (error) {
            console.warn("Failed to show system popup:", error);
        }
    }

    /**
     * 取消所有已调度的移动端系统通知
     */
    private cancelAllMobileNotifications() {
        if (this.scheduledNotificationIds.length > 0) {
            this.scheduledNotificationIds.forEach(id => {
                try {
                    cancelNotification(id);
                } catch (e) {
                    console.warn(`[PomodoroTimer] Failed to cancel mobile notification: id=${id}`, e);
                }
            });
            this.scheduledNotificationIds = [];
        }
    }

    /**
     * 调度番茄钟相关的移动端系统通知
     */
    private async scheduleAllMobileNotifications() {
        // 先清理旧通知
        this.cancelAllMobileNotifications();

        // 检查开关
        if (!this.systemNotificationEnabled) return;

        // 仅移动端调度
        if (!this.plugin?.isInMobileApp) return;

        const now = Date.now();

        try {
            if (this.isWorkPhase) {
                // 1. 调度番茄钟结束通知 (倒计时模式)
                if (!this.isCountUp && this.timeLeft > 0) {
                    const scheduledTime = new Date(now + this.timeLeft * 1000);
                    const title = `🍅 ${i18n('pomodoroWorkEnd') || '工作时间结束！'}`;
                    const eventTitle = this.reminder.title || (i18n('pomodoroFocusDefault') || '番茄专注');
                    const message = `「${eventTitle}」${i18n('pomodoroWorkEndDesc') || '的工作时间已结束，是时候休息一下了！'}`;

                    const id = await this.showSystemNotification(title, message, undefined, scheduledTime);
                    if (typeof id === 'number') this.scheduledNotificationIds.push(id);
                }

                // 2. 调度微休息通知
                if (this.randomRestEnabled) {
                    const minInterval = (Number(this.settings.randomRestMinInterval) || 1) * 60 * 1000;
                    const maxInterval = (Number(this.settings.randomRestMaxInterval) || 1) * 60 * 1000;
                    const breakDuration = (Number(this.settings.randomRestBreakDuration) || 0) * 1000;
                    const totalWorkMs = this.settings.workDuration * 60 * 1000;
                    const workRemainingMs = this.isCountUp ? (totalWorkMs - this.timeElapsed * 1000) : (this.timeLeft * 1000);
                    const workEndTime = now + workRemainingMs;

                    let currentTime = now;
                    // 循环预生成该工作阶段内所有的微休息
                    while (true) {
                        const randomInterval = minInterval + Math.random() * (Math.max(minInterval, maxInterval) - minInterval);
                        currentTime += randomInterval;

                        if (currentTime < workEndTime - 60000) { // 至少离结束还有1分钟才调度微休息
                            const startTime = new Date(currentTime);
                            const endTime = new Date(currentTime + breakDuration);

                            // 微休息开始通知
                            const startId = await this.showSystemNotification(
                                i18n('randomRestSettings'),
                                i18n('randomRest', { duration: this.settings.randomRestBreakDuration }),
                                this.randomRestAutoClose ? this.randomRestAutoCloseDelay : undefined,
                                startTime
                            );
                            if (typeof startId === 'number') this.scheduledNotificationIds.push(startId);

                            // 微休息结束通知
                            const endId = await this.showSystemNotification(
                                i18n('randomRestSettings'),
                                i18n('randomRestComplete') || '微休息时间结束，可以继续专注工作了！',
                                this.randomRestAutoClose ? this.randomRestAutoCloseDelay : undefined,
                                endTime
                            );
                            if (typeof endId === 'number') this.scheduledNotificationIds.push(endId);
                        } else {
                            break;
                        }
                    }
                }
            } else {
                // 休息阶段：调度休息结束通知
                const breakTimeLeftMs = this.isCountUp ? (this.breakTimeLeft * 1000) : (this.timeLeft * 1000);
                if (breakTimeLeftMs > 0) {
                    const scheduledTime = new Date(now + breakTimeLeftMs);
                    const breakType = this.isLongBreak ? (i18n('pomodoroLongBreak') || '长时休息') : (i18n('pomodoroBreak') || '短时休息');
                    const title = i18n("breakFinishedTitle", { type: String(breakType) });
                    const eventTitle = this.reminder.title || (i18n('pomodoroFocusDefault') || '番茄专注');
                    const message = i18n("breakFinishedNextFocus", { title: String(eventTitle), type: String(breakType) });

                    const id = await this.showSystemNotification(title, message, undefined, scheduledTime);
                    if (typeof id === 'number') this.scheduledNotificationIds.push(id);
                }
            }
        } catch (e) {
            console.warn("[PomodoroTimer] Failed to schedule mobile notification:", e);
        }
    }


    // 完成番茄阶段（正计时模式）
    private triggerHabitAutoCheckInAfterPomodoro(focusTarget = this.reminder) {
        try {
            if (!focusTarget?.id || !focusTarget.autoCheckInAfterPomodoro) return;
            window.dispatchEvent(new CustomEvent('habitPomodoroCompleted', {
                detail: {
                    habitId: focusTarget.id,
                    autoCheckInEmoji: focusTarget.autoCheckInEmoji
                }
            }));
        } catch (error) {
            console.warn("Failed to trigger automatic habit check-in event:", error);
        }
    }

    private async completePomodoroPhase() {
        // 先取消所有已调度的移动端通知
        this.cancelAllMobileNotifications();

        // 防重入
        if (this.isCompletingPhase) {
            console.warn("[PomodoroTimer] Blocked completePomodoroPhase reentry");
            return;
        }
        this.isCompletingPhase = true;
        const focusTarget = this.reminder;
        try {
            // 正计时模式下不停止计时器，只记录番茄数量
            if (!this.isCountUp) {
                // 倒计时模式才停止计时器
                if (this.timer) {
                    clearInterval(this.timer);
                    this.timer = null;
                }

                this.stopAllAudio();
                this.stopRandomRestTimer(); // 添加停止随机微休息

                // 打开番茄钟结束弹窗（如果启用），休息结束后才关闭
                this.openPomodoroEndWindow();

                // 先打开弹窗，再播放提示音，与倒计时和休息结束的顺序一致。
                if (this.workEndAudio) {
                    await this.safePlayAudio(this.workEndAudio);
                }

                // 显示系统弹窗通知
                if (this.systemNotificationEnabled) {
                    const eventTitle = focusTarget.title || (i18n('pomodoroFocusDefault') || '番茄专注');
                    this.showSystemNotification(
                        `🍅 ${i18n('pomodoroWorkEnd') || '工作番茄完成！'}`,
                        `「${eventTitle}」${i18n('pomodoroWorkEndDesc') || '的工作时间已结束，是时候休息一下了！'}`
                    );
                } else {
                    // 只有在系统弹窗关闭时才显示思源笔记弹窗
                    showMessage(`🍅 ${i18n('pomodoroWorkCompleted') || '工作番茄完成！开始休息吧～'}`, 3000);
                }

                // 切换到休息阶段
                this.isWorkPhase = false;
                this.isLongBreak = false;
                this.isRunning = false;
                this.isPaused = false;
                this.breakTimeLeft = this.settings.breakDuration * 60;

                this.updateDisplay();
                this.updateMainSwitchButton(); // 更新主按钮

                setTimeout(() => {
                    this.updateStatsDisplay();
                }, 100);

                // 清理 pending 设置
                this.pendingSettings = null;
                // 倒计时模式：记录完成的工作番茄（每个实例独立记录）
                const eventId = focusTarget.id;
                const eventTitle = focusTarget.title || i18n("pomodoroFocusTitle");

                // 计算实际完成的时间（分钟）
                const actualDuration = Math.round(this.totalTime / 60);

                const completedSession = await this.finishActiveWorkSession(
                    actualDuration,
                    eventId,
                    eventTitle,
                    actualDuration,
                    true,
                    false
                );
                this.openPomodoroCompletionNotePopup(completedSession);
                this.phaseStartTime = 0;
            } else {
                // 正计时模式完成番茄后也要停止随机微休息
                this.stopRandomRestTimer();
            }

            // 更新番茄数量（正计时和倒计时都需要）
            this.completedPomodoros++;
            const completedFocusMinutes = this.isCountUp
                ? Math.max(1, Math.round(Number(this.currentPhaseOriginalDuration || this.settings?.workDuration || 25)))
                : Math.max(1, Math.round(this.totalTime / 60));
            void this.updateReminderPomodoroCount(completedFocusMinutes, { focusTarget });
            this.triggerHabitAutoCheckInAfterPomodoro(focusTarget);

            // 正计时模式下静默更新显示，不记录时间（时间在手动停止时统一记录）
            if (this.isCountUp) {
                setTimeout(() => {
                    this.updateStatsDisplay();
                    this.updateDisplay(); // 更新番茄数量显示
                }, 100);
            }
        } finally {
            this.isCompletingPhase = false;
        }
    }

    // 完成休息阶段（正计时模式）
    private async completeBreakPhase() {
        // 先取消所有已调度的移动端通知
        this.cancelAllMobileNotifications();

        // 防重入
        if (this.isCompletingPhase) {
            console.warn("[PomodoroTimer] Blocked completeBreakPhase reentry");
            return;
        }
        this.isCompletingPhase = true;
        try {
            if (this.timer) {
                clearInterval(this.timer);
                this.timer = null;
            }
            this.stopAllAudio();
            this.stopRandomRestTimer(); // 添加停止随机微休息

            // 休息结束，关闭番茄钟结束弹窗
            this.closePomodoroEndWindow();

            // 打开休息结束弹窗（先打开弹窗，再播放提示音，避免 closePomodoroEndWindow 内部的 stopAllAudio 把刚播放的声音切掉）
            this.openPomodoroEndWindow(false);

            // 自动切换会先停止背景音，结束提示音需在切换完成后播放。
            if (!this.autoMode && this.breakEndAudio) {
                this.playAudioWithoutBlocking(this.breakEndAudio);
            }

            // 显示系统弹窗通知
            const breakType = this.isLongBreak ? (i18n('pomodoroLongBreak') || '长时休息') : (i18n('pomodoroBreak') || '短时休息');

            if (this.systemNotificationEnabled) {
                const eventTitle = this.reminder.title || (i18n('pomodoroFocusDefault') || '番茄专注');
                this.showSystemNotification(
                    i18n("breakFinishedTitle", { type: String(breakType) }),
                    i18n("breakFinishedNextWork", { title: String(eventTitle), type: String(breakType) })
                );
            }

            // 记录完成的休息时间（每个实例独立记录）
            this.recordCompletedBreakPhase();

            // 检查是否启用自动模式并进入下一阶段
            if (this.autoMode) {
                showMessage(`🍵 ${breakType}${i18n('pomodoroBreakEndAutoWork') || '结束！自动开始下一个工作阶段'}`, 3000);

                this.stopForAutoTransition();
                this.updateDisplay();
                this.updateMainSwitchButton();

                const switchToWork = async () => {
                    await this.autoSwitchToWork();
                    if (this.breakEndAudio) {
                        this.playAudioWithoutBlocking(this.breakEndAudio);
                    }
                };
                // 检查是否为 BrowserWindow 模式，如果是则跳过 setTimeout 延迟以防被 Chromium 挂起后台节流
                const isBrowserWindowActive = PomodoroTimer.browserWindowInstance && !PomodoroTimer.browserWindowInstance.isDestroyed();
                if (isBrowserWindowActive) {
                    await switchToWork();
                } else {
                    this.autoTransitionTimer = window.setTimeout(() => {
                        this.autoTransitionTimer = null;
                        void switchToWork();
                    }, 1000); // 延迟1秒切换
                }
            } else {
                showMessage(`🍵 ${breakType}${i18n('pomodoroBreakEndAutoWork') || '结束！自动开始下一个工作阶段'}`, 3000);

                this.isWorkPhase = true;
                this.isLongBreak = false;
                this.isRunning = false;
                this.isPaused = false;
                this.breakTimeLeft = 0;

                // 更新 DOM 显示（如果存在）
                if (this.statusDisplay) this.statusDisplay.textContent = i18n('pomodoroWork') || '工作时间';
                this.timeLeft = this.settings.workDuration * 60;
                this.totalTime = this.timeLeft;
                // 设置当前阶段的原始时长
                this.currentPhaseOriginalDuration = this.settings.workDuration;

                this.updateDisplay();
                this.updateMainSwitchButton(); // 更新主按钮

                // 如果是独立 BrowserWindow，额外推送一次状态更新
                try {
                    if (!this.isTabMode && this.container && (this.container as any).webContents) {
                        this.updateBrowserWindowDisplay(this.container);
                    }
                } catch (e) { }

                setTimeout(() => {
                    this.updateStatsDisplay();
                }, 100);

                // 非自动模式下，休息阶段完成后恢复窗口（如果处于吸附模式）
                if (this.isDocked) {
                    this.restoreFromDockedMode();
                }
            }
        } finally {
            this.isCompletingPhase = false;
            this.updateDisplay();
        }
    }

    // 完成阶段（倒计时模式）
    private async completePhase() {
        // 先取消所有已调度的移动端通知
        this.cancelAllMobileNotifications();

        // 防重入：避免 async 执行期间 setInterval 再次触发
        if (this.isCompletingPhase) {
            console.warn("[PomodoroTimer] Blocked completePhase reentry");
            return;
        }
        this.isCompletingPhase = true;
        try {
            if (this.timer) {
                clearInterval(this.timer);
                this.timer = null;
            }

            this.stopAllAudio();
            this.stopRandomRestTimer(); // 添加停止随机微休息

            if (this.isWorkPhase) {
                // 工作阶段结束，停止随机微休息

                const nextPomodoroCount = this.completedPomodoros + 1;
                const shouldTakeLongBreak = nextPomodoroCount % this.longBreakInterval === 0;
                // 自动休息已有倒计时弹窗时，避免叠加工作结束弹窗。
                if (this.autoMode && this.isBreakPopupEnabled(shouldTakeLongBreak)) {
                    this.closePomodoroEndWindow();
                    this.nativeEndPopupDismissed = false;
                } else {
                    this.openPomodoroEndWindow();
                }

                // 显示系统弹窗通知
                if (this.systemNotificationEnabled) {
                    const eventTitle = this.reminder.title || (i18n('pomodoroFocusDefault') || '番茄专注');
                    this.showSystemNotification(
                        `🍅 ${i18n('pomodoroWorkEnd') || '工作时间结束！'}`,
                        `「${eventTitle}」${i18n('pomodoroWorkEndDesc') || '的工作时间已结束，是时候休息一下了！'}`
                    );
                }

                // 自动切换会先停止背景音，结束提示音需在切换完成后播放。
                if (!this.autoMode && this.workEndAudio) {
                    this.playAudioWithoutBlocking(this.workEndAudio);
                }

                // 计算实际完成的时间（分钟）
                // 在倒计时模式下，实际完成时间 = totalTime（设定的总时间）
                const actualDuration = Math.round(this.totalTime / 60);

                this.recordCompletedWorkPhase(actualDuration);

                // 更新番茄数量计数
                this.completedPomodoros++;
                void this.updateReminderPomodoroCount(actualDuration);
                this.triggerHabitAutoCheckInAfterPomodoro();

                // 检查是否启用自动模式
                if (this.autoMode) {
                    // 只有在系统弹窗关闭时才显示思源笔记弹窗
                    if (!this.systemNotificationEnabled) {
                        showMessage(`🍅 ${i18n('pomodoroWorkEndAutoBreak') || '工作时间结束！自动开始休息'}`, 3000);
                    }

                    this.stopForAutoTransition();
                    this.updateDisplay();
                    this.updateMainSwitchButton();

                    const switchToBreak = async () => {
                        await this.autoSwitchToBreak(shouldTakeLongBreak);
                        if (this.workEndAudio) {
                            this.playAudioWithoutBlocking(this.workEndAudio);
                        }
                    };
                    // 自动切换到休息阶段（如果是 BrowserWindow 模式，跳过延迟防 Chromium 挂起）
                    const isBrowserWindowActive = PomodoroTimer.browserWindowInstance && !PomodoroTimer.browserWindowInstance.isDestroyed();
                    if (isBrowserWindowActive) {
                        await switchToBreak();
                    } else {
                        this.autoTransitionTimer = window.setTimeout(() => {
                            this.autoTransitionTimer = null;
                            void switchToBreak();
                        }, 1000);
                    }
                } else {                // 非自动模式下，也要根据番茄钟数量判断休息类型
                    if (shouldTakeLongBreak) {
                        // 只有在系统弹窗关闭时才显示思源笔记弹窗
                        if (!this.systemNotificationEnabled) {
                            showMessage(`🍅 ${(i18n('pomodoroCompletedLongBreak') || '工作时间结束！已完成${count}个番茄，开始长时休息').replace('${count}', String(this.completedPomodoros))}`, 3000);
                        }
                        this.isWorkPhase = false;
                        this.isLongBreak = true;
                        // 只在 DOM 模式下更新 statusDisplay
                        if (this.statusDisplay) {
                            this.statusDisplay.textContent = i18n('pomodoroLongBreak') || '长时休息';
                        }
                        this.timeLeft = this.settings.longBreakDuration * 60;
                        this.totalTime = this.timeLeft;
                        // 设置当前阶段的原始时长
                        this.currentPhaseOriginalDuration = this.settings.longBreakDuration;
                    } else {
                        // 只有在系统弹窗关闭时才显示思源笔记弹窗
                        if (!this.systemNotificationEnabled) {
                            showMessage(`🍅 ${i18n('pomodoroWorkEndAutoBreak') || '工作时间结束！开始短时休息'}`, 3000);
                        }
                        this.isWorkPhase = false;
                        this.isLongBreak = false;
                        // 只在 DOM 模式下更新 statusDisplay
                        if (this.statusDisplay) {
                            this.statusDisplay.textContent = i18n('pomodoroBreak') || '短时休息';
                        }
                        this.timeLeft = this.settings.breakDuration * 60;
                        this.totalTime = this.timeLeft;
                        // 设置当前阶段的原始时长
                        this.currentPhaseOriginalDuration = this.settings.breakDuration;
                    }
                    this.isRunning = false;
                    this.isPaused = false;
                    this.updateDisplay();

                    // 非自动模式下，工作阶段完成后恢复窗口（如果处于吸附模式）
                    if (!this.autoMode && this.isDocked) {
                        this.restoreFromDockedMode();
                    }
                }
            } else {
                // 休息结束，关闭番茄钟结束弹窗
                this.closePomodoroEndWindow();

                // 打开休息结束弹窗（先打开弹窗，再播放提示音，避免 closePomodoroEndWindow 内部的 stopAllAudio 把刚播放的声音切掉）
                this.openPomodoroEndWindow(false);

                // 自动切换会先停止背景音，结束提示音需在切换完成后播放。
                if (!this.autoMode && this.breakEndAudio) {
                    this.playAudioWithoutBlocking(this.breakEndAudio);
                }

                // 记录完成的休息时间（每个实例独立记录）
                this.recordCompletedBreakPhase();

                const breakType = this.isLongBreak ? (i18n('pomodoroLongBreak') || '长时休息') : (i18n('pomodoroBreak') || '短时休息');

                // 显示系统弹窗通知
                if (this.systemNotificationEnabled) {
                    const eventTitle = this.reminder.title || (i18n('pomodoroFocusDefault') || '番茄专注');
                    this.showSystemNotification(
                        i18n("breakFinishedTitle", { type: String(breakType) }),
                        i18n("breakFinishedNextPomodoro", { title: String(eventTitle), type: String(breakType) })
                    );
                }

                // 检查是否启用自动模式
                if (this.autoMode) {
                    // 只有在系统弹窗关闭时才显示思源笔记弹窗
                    showMessage(`🍵 ${breakType}${i18n('pomodoroBreakEndAutoWork') || '结束！自动开始下一个番茄钟'}`, 3000);

                    this.stopForAutoTransition();
                    this.updateDisplay();
                    this.updateMainSwitchButton();

                    const switchToWork = async () => {
                        await this.autoSwitchToWork();
                        if (this.breakEndAudio) {
                            this.playAudioWithoutBlocking(this.breakEndAudio);
                        }
                    };
                    // 自动切换到工作阶段（如果是 BrowserWindow 模式，跳过延迟防 Chromium 挂起）
                    const isBrowserWindowActive = PomodoroTimer.browserWindowInstance && !PomodoroTimer.browserWindowInstance.isDestroyed();
                    if (isBrowserWindowActive) {
                        await switchToWork();
                    } else {
                        this.autoTransitionTimer = window.setTimeout(() => {
                            this.autoTransitionTimer = null;
                            void switchToWork();
                        }, 1000);
                    }
                } else {
                    // 非自动模式：切换到工作阶段（不自动开始）
                    if (!this.systemNotificationEnabled) {
                        showMessage(`🍵 ${breakType}${i18n('pomodoroBreakEndSwitchWork') || '结束！切换到工作时间（不自动开始）'}`, 3000);
                    }
                    this.isWorkPhase = true;
                    this.isLongBreak = false;
                    if (this.statusDisplay) this.statusDisplay.textContent = i18n('pomodoroWork') || '工作时间';
                    this.timeLeft = this.settings.workDuration * 60;
                    this.totalTime = this.timeLeft;
                    // 设置当前阶段的原始时长
                    this.currentPhaseOriginalDuration = this.settings.workDuration;
                    this.isRunning = false;
                    this.isPaused = false;
                    this.updateDisplay();
                    this.updateMainSwitchButton();
                    try {
                        if (!this.isTabMode && this.container && (this.container as any).webContents) {
                            this.updateBrowserWindowDisplay(this.container);
                        }
                    } catch (e) { }

                    // 非自动模式下，休息阶段完成后恢复窗口（如果处于吸附模式）
                    if (this.isDocked) {
                        this.restoreFromDockedMode();
                    }
                }
            }

            // 如果不是自动模式，更新统计显示
            if (!this.autoMode) {
                setTimeout(() => {
                    this.updateStatsDisplay();
                }, 100);
            }

            // 如果有 pending 设置（在运行时跳过的设置更新），现在应用它们
            if (this.pendingSettings) {
                await this.updateState(
                    this.pendingSettings.reminder,
                    this.pendingSettings.settings,
                    this.pendingSettings.isCountUp,
                    this.pendingSettings.inheritState,
                    false, // 不强制，因为现在已经停止了
                    false  // 显示通知
                );
            }
        } finally {
            this.isCompletingPhase = false;
            this.updateDisplay();
        }
    }
    /**
 * 自动切换到休息阶段
 * @param isLongBreak 是否为长休息
 */
    private async autoSwitchToBreak(isLongBreak: boolean = false) {
        // 停止所有音频和定时器
        this.stopAllAudio(true);
        this.stopRandomRestTimer();
        if (this.timer) {
            clearInterval(this.timer);
            this.timer = null;
        }
        if (this.autoTransitionTimer) {
            clearTimeout(this.autoTransitionTimer);
            this.autoTransitionTimer = null;
        }

        // 设置休息阶段
        this.isWorkPhase = false;
        this.isLongBreak = isLongBreak;
        this.isRunning = true;
        this.isPaused = false;
        this.pausedTime = 0; // 重置暂停时间

        const breakDuration = isLongBreak ? this.settings.longBreakDuration : this.settings.breakDuration;

        // 设置当前阶段的原始时长
        this.currentPhaseOriginalDuration = breakDuration;

        if (this.isCountUp) {
            this.timeElapsed = 0;
            this.breakTimeLeft = breakDuration * 60;
        } else {
            this.timeLeft = breakDuration * 60;
            this.totalTime = this.timeLeft;
        }

        // 开始计时
        const phaseStart = Date.now();
        this.startTime = phaseStart;
        this.phaseStartTime = phaseStart;
        this.activeWorkSessionId = null;
        this.activeWorkSessionStartTime = 0;
        this.timer = window.setInterval(() => {
            this.reconcileTimerState();
        }, 500);

        // 调度移动端通知
        this.scheduleAllMobileNotifications();

        this.updateDisplay();
        this.updateStatsDisplay();
        this.openBreakPopup();
        void this.playPhaseBackgroundAudio();
    }

    /**
     * 自动切换到工作阶段
     */
    private async autoSwitchToWork() {
        // 停止所有音频和定时器
        this.stopAllAudio(true);
        this.stopRandomRestTimer();
        if (this.timer) {
            clearInterval(this.timer);
            this.timer = null;
        }
        if (this.autoTransitionTimer) {
            clearTimeout(this.autoTransitionTimer);
            this.autoTransitionTimer = null;
        }

        // 设置工作阶段
        this.isWorkPhase = true;
        this.isLongBreak = false;
        this.isRunning = true;
        this.isPaused = false;
        this.pausedTime = 0; // 重置暂停时间
        this.lastPomodoroTriggerTime = -1;

        // 设置当前阶段的原始时长
        this.currentPhaseOriginalDuration = this.settings.workDuration;

        if (this.isCountUp) {
            this.timeElapsed = 0;
            this.breakTimeLeft = 0;
        } else {
            this.timeLeft = this.settings.workDuration * 60;
            this.totalTime = this.timeLeft;
        }

        // 启动随机微休息定时器
        if (this.isWorkPhase) {
            this.startRandomRestTimer();
        }

        // 开始计时
        const phaseStart = Date.now();
        this.startTime = phaseStart;
        this.phaseStartTime = phaseStart;
        void this.ensureActiveWorkSessionStarted(phaseStart);
        this.timer = window.setInterval(() => {
            this.reconcileTimerState();
        }, 500);

        // 调度移动端通知
        this.scheduleAllMobileNotifications();

        this.updateDisplay();
        this.updateStatsDisplay();
        void this.playPhaseBackgroundAudio();
    }

    private stopAllAudio(preserveEndPopupAudio = false) {
        // 先作废异步播放请求，再停止已启动的音源，防止加载/解码完成后重新响起。
        this.audioPlaybackGeneration += 1;
        this.stopAllAudioBuffers();
        if (!preserveEndPopupAudio && this.pomodoroEndWindow && !this.pomodoroEndWindow.isDestroyed()) {
            try {
                this.pomodoroEndWindow.webContents.setAudioMuted(true);
            } catch (error) {
                console.warn('[PomodoroTimer] Failed to mute end popup:', error);
            }
        }

        // BrowserWindow 模式下，同时停止 BW 内音频和主窗口音频元素
        try {
            const bwInstance = PomodoroTimer.browserWindowInstance;
            if (bwInstance && !bwInstance.isDestroyed()) {
                try {
                    this.stopAllAudioInBrowserWindow();
                } catch (e) { }
            }
        } catch (e) { }

        // 停止并重置所有可能的主窗口音频实例
        const audios = [
            this.workAudio, this.breakAudio, this.longBreakAudio,
            this.workEndAudio, this.breakEndAudio,
            this.randomRestEndSound, ...(this.randomRestSounds || [])
        ];

        audios.forEach(audio => {
            if (audio) {
                try {
                    audio.pause();
                    audio.currentTime = 0;
                } catch (e) { }
            }
        });
    }


    private parsePomodoroMetric(value: any): number {
        const numericValue = Number(value);
        if (!Number.isFinite(numericValue) || numericValue <= 0) return 0;
        return Math.floor(numericValue);
    }

    private async updateBlockPomodoroAttrsByBlockId(blockId: string | undefined, focusMinutes: number): Promise<boolean> {
        if (!blockId) return false;

        const addedMinutes = Math.max(1, Math.round(Number(focusMinutes) || 0));
        try {
            if (!await getBlockByID(blockId)) {
                this.blockPomodoroMetricCache = null;
                return false;
            }
            let currentCount = 0;
            let currentMinutes = 0;
            if (this.blockPomodoroMetricCache && this.blockPomodoroMetricCache.blockId === blockId) {
                currentCount = this.blockPomodoroMetricCache.count;
                currentMinutes = this.blockPomodoroMetricCache.minutes;
            } else {
                const blockAttrs = await getBlockAttrs(blockId);
                currentCount = this.parsePomodoroMetric(blockAttrs?.[BLOCK_POMODORO_COUNT_ATTR]);
                currentMinutes = this.parsePomodoroMetric(blockAttrs?.[BLOCK_POMODORO_MINUTES_ATTR]);
            }

            const nextCount = currentCount + 1;
            const nextMinutes = currentMinutes + addedMinutes;

            const result = await setBlockAttrs(blockId, {
                [BLOCK_POMODORO_COUNT_ATTR]: String(nextCount),
                [BLOCK_POMODORO_MINUTES_ATTR]: String(nextMinutes),
            });
            if (result === null) {
                this.blockPomodoroMetricCache = null;
                return false;
            }
            this.blockPomodoroMetricCache = { blockId, count: nextCount, minutes: nextMinutes };
            return true;
        } catch (error) {
            this.blockPomodoroMetricCache = null;
            console.warn("Failed to write block pomodoro attributes:", error);
            return false;
        }
    }

    private async updateReminderPomodoroCount(
        focusMinutes?: number,
        options?: { notify?: boolean; focusTarget?: any }
    ) {
        const addedMinutes = Math.max(
            1,
            Math.round(Number(focusMinutes || this.currentPhaseOriginalDuration || this.settings?.workDuration || 25))
        );
        const notify = options?.notify !== false;
        const reminder = options?.focusTarget ?? this.reminder;
        const shouldUpdateReminderData = !reminder?.isBlockPomodoro;

        const reminderDataTask = async (): Promise<boolean> => {
            if (!shouldUpdateReminderData) return false;
            try {
                const reminderData = await this.plugin.loadReminderData();
                let reminderDataChanged = false;

                // 每个实例（包括重复实例）使用自己的ID来保存番茄钟计数
                const targetId = reminder.id;

                // 对于重复实例，需要确保在 reminderData 中存在对应的条目
                // 因为重复实例不会直接保存在 reminderData 中，所以需要特殊处理
                if (reminder.isRepeatInstance) {
                    // 获取原始任务
                    const originalReminder = reminderData[reminder.originalId];
                    if (!originalReminder) {
                        console.warn("Original reminder item not found:", reminder.originalId);
                    } else {
                        // 为重复实例创建独立的番茄钟计数记录（保存在 repeat.instancePomodoroCount 中）
                        if (!originalReminder.repeat) {
                            originalReminder.repeat = {};
                        }
                        if (!originalReminder.repeat.instancePomodoroCount) {
                            originalReminder.repeat.instancePomodoroCount = {};
                        }

                        // 使用实例ID作为key保存番茄钟计数
                        if (typeof originalReminder.repeat.instancePomodoroCount[targetId] !== 'number') {
                            originalReminder.repeat.instancePomodoroCount[targetId] = 0;
                        }
                        originalReminder.repeat.instancePomodoroCount[targetId]++;
                        reminderDataChanged = true;
                    }
                } else {
                    // 普通任务直接保存
                    if (reminderData[targetId]) {
                        if (typeof reminderData[targetId].pomodoroCount !== 'number') {
                            reminderData[targetId].pomodoroCount = 0;
                        }

                        reminderData[targetId].pomodoroCount++;
                        reminderDataChanged = true;
                    } else {
                        console.debug("Current pomodoro timer has no bound reminder data; only updating block attributes:", targetId);
                    }
                }

                if (reminderDataChanged) {
                    await this.plugin.saveReminderData(reminderData);
                }
                return reminderDataChanged;
            } catch (error) {
                console.error("Failed to update reminder pomodoro count:", error);
                return false;
            }
        };

        const [reminderDataChanged, blockAttrsChanged] = await Promise.all([
            reminderDataTask(),
            this.updateBlockPomodoroAttrsByBlockId(reminder?.blockId, addedMinutes),
        ]);
        if (notify && (reminderDataChanged || blockAttrsChanged)) {
            window.dispatchEvent(new CustomEvent('reminderUpdated'));
        }
    }

    private editTime() {
        // 如果是BrowserWindow模式，使用专门的编辑方法
        if (!this.isTabMode && this.container && typeof (this.container as any).webContents !== 'undefined') {
            this.editTimeInBrowserWindow(this.container as any);
            return;
        }

        // 如果正在运行且未暂停，则不允许编辑
        if (this.isRunning && !this.isPaused) {

            showMessage(i18n('editTimeNotAllowed') || '请先暂停计时器再编辑时间', 2000);
            return;
        }

        let currentTimeString: string;

        if (this.isCountUp) {
            if (this.isWorkPhase) {
                // 正计时工作模式，不允许编辑
                return;
            } else {
                // 正计时休息模式，编辑剩余休息时间
                const currentMinutes = Math.floor(this.breakTimeLeft / 60);
                const currentSeconds = this.breakTimeLeft % 60;
                currentTimeString = `${currentMinutes.toString().padStart(2, '0')}:${currentSeconds.toString().padStart(2, '0')}`;
            }
        } else {
            // 倒计时模式，编辑当前时间
            const currentMinutes = Math.floor(this.timeLeft / 60);
            const currentSeconds = this.timeLeft % 60;
            currentTimeString = `${currentMinutes.toString().padStart(2, '0')}:${currentSeconds.toString().padStart(2, '0')}`;
        }

        // 创建输入框
        const input = document.createElement('input');
        input.type = 'text';
        input.value = currentTimeString;

        // 根据是否全屏模式设置不同的样式
        if (this.isFullscreen) {
            input.style.cssText = `
                font-size: 20vh !important;
                font-weight: 600 !important;
                color: var(--b3-theme-on-surface);
                background: transparent;
                border: 2px solid var(--b3-theme-primary);
                border-radius: 8px;
                padding: 2vh 1vw;
                width: 60vw;
                text-align: center;
                font-variant-numeric: tabular-nums;
                outline: none;
                text-shadow: 0 0 20px rgba(255, 255, 255, 0.3);
                line-height: 1;
                font-family: 'SF Mono', Monaco, 'Cascadia Code', monospace;
            `;
        } else {
            input.style.cssText = `
                font-size: 24px;
                font-weight: 700;
                color: var(--b3-theme-on-surface);
                background: var(--b3-theme-surface);
                border: 2px solid var(--b3-theme-primary);
                border-radius: 4px;
                padding: 2px 4px;
                width: 80px;
                max-width: 200px;
                text-align: center;
                font-variant-numeric: tabular-nums;
                outline: none;
            `;
        }
        input.placeholder = 'MM:SS';

        // 替换时间显示
        const parent = this.timeDisplay.parentNode;
        parent.replaceChild(input, this.timeDisplay);
        input.focus();
        input.select();

        // 标记编辑状态，防止重复操作
        let isEditingFinished = false;

        // 处理输入完成
        const finishEdit = () => {
            if (isEditingFinished) return;
            isEditingFinished = true;

            // 检查输入框是否仍在父节点中
            if (input.parentNode !== parent) {
                return;
            }

            const inputValue = input.value.trim();
            let newTimeInSeconds = this.parseTimeStringToSeconds(inputValue);

            if (newTimeInSeconds === null) {
                showMessage(i18n('invalidTimeFormat') || '时间格式无效，请使用 MM:SS 格式（如 25:00）', 3000);
                parent.replaceChild(this.timeDisplay, input);
                return;
            }

            // 限制时间范围（1秒到999分59秒）
            if (newTimeInSeconds < 1 || newTimeInSeconds > 59999) {
                showMessage(i18n('timeRangeLimit') || '时间必须在 00:01 到 999:59 之间', 3000);
                parent.replaceChild(this.timeDisplay, input);
                return;
            }            // 更新对应的时间
            if (this.isCountUp && !this.isWorkPhase) {
                // 正计时休息模式
                this.breakTimeLeft = newTimeInSeconds;
                // 更新当前休息阶段的原始时长
                this.currentPhaseOriginalDuration = newTimeInSeconds / 60;
                if (this.isLongBreak) {
                    this.settings.longBreakDuration = this.currentPhaseOriginalDuration;
                } else {
                    this.settings.breakDuration = this.currentPhaseOriginalDuration;
                }
            } else if (!this.isCountUp) {
                // 倒计时模式
                this.timeLeft = newTimeInSeconds;
                this.totalTime = newTimeInSeconds;
                // 更新当前阶段的原始时长
                this.currentPhaseOriginalDuration = newTimeInSeconds / 60;
                if (this.isWorkPhase) {
                    this.settings.workDuration = this.currentPhaseOriginalDuration;
                } else if (this.isLongBreak) {
                    this.settings.longBreakDuration = this.currentPhaseOriginalDuration;
                } else {
                    this.settings.breakDuration = this.currentPhaseOriginalDuration;
                }
            }

            // 恢复时间显示
            parent.replaceChild(this.timeDisplay, input);
            this.updateDisplay();

            const minutes = Math.floor(newTimeInSeconds / 60);
            const seconds = newTimeInSeconds % 60;
            const phaseText = this.isWorkPhase ? (i18n('pomodoroWork') || '工作时间') : (this.isLongBreak ? (i18n('pomodoroLongBreak') || '长时休息') : (i18n('pomodoroBreak') || '短时休息'));
            showMessage(`${phaseText}${i18n('setTo') || '已设置为'} ${minutes}:${seconds.toString().padStart(2, '0')}`, 2000);
        };

        // 处理取消编辑
        const cancelEdit = () => {
            if (isEditingFinished) return;
            isEditingFinished = true;

            // 检查输入框是否仍在父节点中
            if (input.parentNode === parent) {
                parent.replaceChild(this.timeDisplay, input);
            }
        };

        // 事件监听
        input.addEventListener('blur', finishEdit);
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                finishEdit();
            } else if (e.key === 'Escape') {
                e.preventDefault();
                cancelEdit();
            }
        });

        // 限制输入格式
        input.addEventListener('input', () => {
            let value = input.value;
            value = value.replace(/[^0-9:]/g, '')

            // 增加长度限制，支持到 999:59
            if (value.length > 6) {
                value = value.substring(0, 6);
            }

            input.value = value;
        });
    }

    private parseTimeStringToSeconds(timeStr: string): number | null {
        if (!timeStr) return null;

        let minutes = 0;
        let seconds = 0;

        if (timeStr.includes(':')) {
            const parts = timeStr.split(':');
            if (parts.length > 2) return null;

            // 处理像 "25:" 或 ":30" 这样的输入
            minutes = parts[0] ? parseInt(parts[0], 10) : 0;
            seconds = parts[1] ? parseInt(parts[1], 10) : 0;
        } else {
            // 纯数字输入
            const numStr = timeStr.trim();

            // 如果是4位数字，自动识别为 MMSS 格式（如 0010 = 00:10）
            if (numStr.length === 4 && /^\d{4}$/.test(numStr)) {
                minutes = parseInt(numStr.substring(0, 2), 10);
                seconds = parseInt(numStr.substring(2, 4), 10);
            } else {
                // 其他情况视为分钟数
                minutes = parseInt(numStr, 10);
                seconds = 0;
            }
        }

        if (isNaN(minutes) || isNaN(seconds)) return null;
        if (minutes < 0 || seconds < 0) return null;
        if (seconds >= 60) return null;

        return minutes * 60 + seconds;
    }

    /**
     * 在BrowserWindow中编辑时间
     */
    private editTimeInBrowserWindow(window: any) {
        if (!window || window.isDestroyed()) {
            return;
        }

        // 如果正在运行且未暂停，则不允许编辑
        if (this.isRunning && !this.isPaused) {
            showMessage(i18n('editTimeNotAllowed') || '请先暂停计时器再编辑时间', 2000);
            return;
        }

        let currentTimeString: string;
        if (this.isCountUp) {
            if (this.isWorkPhase) {
                return; // 正计时工作模式，不允许编辑
            } else {
                const currentMinutes = Math.floor(this.breakTimeLeft / 60);
                const currentSeconds = this.breakTimeLeft % 60;
                currentTimeString = `${currentMinutes.toString().padStart(2, '0')}:${currentSeconds.toString().padStart(2, '0')}`;
            }
        } else {
            const currentMinutes = Math.floor(this.timeLeft / 60);
            const currentSeconds = this.timeLeft % 60;
            currentTimeString = `${currentMinutes.toString().padStart(2, '0')}:${currentSeconds.toString().padStart(2, '0')}`;
        }

        // Mini 模式的时间区域不可见，展开后使用与双击相同的行内编辑器。
        if (this.isMiniMode) {
            this.toggleBrowserWindowMiniMode(window);
        }

        const editScript = `
            (function() {
                const existingInput = document.getElementById('pomodoro-time-input');
                if (existingInput) {
                    existingInput.focus();
                    existingInput.select();
                    return;
                }
                const timeDisplay = document.getElementById('timeDisplay');
                if (!timeDisplay) return;

                const parent = timeDisplay.parentNode;
                const input = document.createElement('input');
                input.id = 'pomodoro-time-input';
                input.type = 'text';
                input.value = '${currentTimeString}';
                input.placeholder = 'MM:SS';
                input.style.cssText = \`
                    font-size: clamp(18px, 10vmin, 16vh);
                    font-weight: 700;
                    color: var(--b3-theme-on-surface);
                    background: var(--b3-theme-surface);
                    border: 2px solid var(--b3-theme-primary);
                    border-radius: 4px;
                    padding: 2px 4px;
                    width: clamp(80px, 30vw, 1000px);
                    text-align: center;
                    font-variant-numeric: tabular-nums;
                    outline: none;
                    font-family: 'SF Mono', Monaco, 'Cascadia Code', monospace;
                    -webkit-app-region: no-drag;
                \`;

                parent.replaceChild(input, timeDisplay);
                if (typeof applyNormalResponsiveLayout === 'function') applyNormalResponsiveLayout();
                input.focus();
                input.select();

                let isEditingFinished = false;

                const finishEdit = () => {
                    if (isEditingFinished) return;
                    isEditingFinished = true;

                    if (input.parentNode !== parent) return;

                    const inputValue = input.value.trim();
                    parent.replaceChild(timeDisplay, input);
                    if (typeof applyNormalResponsiveLayout === 'function') applyNormalResponsiveLayout();

                    // 通知主进程应用新时间
                    require('electron').ipcRenderer.send('pomodoro-time-edit-${window.id}', inputValue);
                };

                const cancelEdit = () => {
                    if (isEditingFinished) return;
                    isEditingFinished = true;
                    if (input.parentNode === parent) {
                        parent.replaceChild(timeDisplay, input);
                        if (typeof applyNormalResponsiveLayout === 'function') applyNormalResponsiveLayout();
                    }
                    require('electron').ipcRenderer.send('pomodoro-time-edit-${window.id}', null);
                };

                input.addEventListener('blur', finishEdit);
                input.addEventListener('keydown', (e) => {
                    if (e.key === 'Enter') {
                        e.preventDefault();
                        finishEdit();
                    } else if (e.key === 'Escape') {
                        e.preventDefault();
                        cancelEdit();
                    }
                });

                input.addEventListener('input', () => {
                    let value = input.value;
                    value = value.replace(/[^0-9:]/g, '');
                    if (value.length > 6) {
                        value = value.substring(0, 6);
                    }
                    input.value = value;
                });
            })();
        `;

        try {
            // 先设置 IPC 监听器，再执行 JavaScript
            let electron: any;
            try {
                electron = (window as any).require('electron');
            } catch (e) {
                try {
                    electron = (global as any).require('electron');
                } catch (e2) {
                    console.error('[PomodoroTimer] Cannot get electron module');
                    return;
                }
            }

            let remote = electron.remote;
            if (!remote) {
                try {
                    remote = (window as any).require('@electron/remote');
                } catch (e) {
                    try {
                        remote = (global as any).require('@electron/remote');
                    } catch (e2) {
                        console.error('[PomodoroTimer] Cannot get remote module');
                        return;
                    }
                }
            }

            const ipcMain = remote?.ipcMain;
            if (!ipcMain) {
                console.error('[PomodoroTimer] Cannot get ipcMain');
                return;
            }

            const editHandler = (_event: any, inputValue: string) => {
                if (inputValue === null) return;
                const newTimeInSeconds = this.parseTimeStringToSeconds(inputValue);

                if (newTimeInSeconds === null) {
                    showMessage(i18n('invalidTimeFormat') || '时间格式不正确，请使用 MM:SS 格式', 2000);
                    this.updateBrowserWindowDisplay(window);
                    return;
                }

                if (newTimeInSeconds < 1 || newTimeInSeconds > 59999) {
                    showMessage(i18n('timeRangeLimit') || '时间范围应在 00:01 到 999:59 之间', 2000);
                    this.updateBrowserWindowDisplay(window);
                    return;
                }

                if (this.isCountUp && !this.isWorkPhase) {
                    this.breakTimeLeft = newTimeInSeconds;
                    this.currentPhaseOriginalDuration = newTimeInSeconds / 60;
                    if (this.isLongBreak) {
                        this.settings.longBreakDuration = this.currentPhaseOriginalDuration;
                    } else {
                        this.settings.breakDuration = this.currentPhaseOriginalDuration;
                    }
                } else if (!this.isCountUp) {
                    this.timeLeft = newTimeInSeconds;
                    this.totalTime = newTimeInSeconds;
                    this.currentPhaseOriginalDuration = newTimeInSeconds / 60;
                    if (this.isWorkPhase) {
                        this.settings.workDuration = this.currentPhaseOriginalDuration;
                    } else if (this.isLongBreak) {
                        this.settings.longBreakDuration = this.currentPhaseOriginalDuration;
                    } else {
                        this.settings.breakDuration = this.currentPhaseOriginalDuration;
                    }
                }

                this.updateBrowserWindowDisplay(window);

                const minutes = Math.floor(newTimeInSeconds / 60);
                const seconds = newTimeInSeconds % 60;
                const phaseText = this.isWorkPhase ? (i18n('pomodoroWork') || '工作时间') : (this.isLongBreak ? (i18n('pomodoroLongBreak') || '长时休息') : (i18n('pomodoroBreak') || '短时休息'));
                showMessage(`${phaseText}${i18n('setTo') || '已设置为'} ${minutes}:${seconds.toString().padStart(2, '0')}`, 2000);

                // 移除监听器
                ipcMain.removeListener(`pomodoro-time-edit-${window.id}`, editHandler);
            };

            ipcMain.removeAllListeners(`pomodoro-time-edit-${window.id}`);
            ipcMain.once(`pomodoro-time-edit-${window.id}`, editHandler);

            // 执行 JavaScript 创建输入框
            window.webContents.executeJavaScript(editScript).catch((e: any) => console.error(e));
        } catch (error) {
            console.error('[PomodoroTimer] editTimeInBrowserWindow error:', error);
        }
    }

    show(autoStart: boolean = true): Promise<void> {
        if (!autoStart) return this.componentsReady;
        // 所有启动入口在窗口和音频准备完成后直接计时；重复调用不重启或恢复暂停的计时。
        if (!this.startOnShowPromise) {
            this.startOnShowPromise = this.componentsReady.then(async () => {
                if (!this.isWindowClosed && !this.timer) {
                    await this.startTimer();
                }
            }).catch((error) => {
                console.error('[PomodoroTimer] Failed to start timer:', error);
                showMessage(i18n('operationFailed'), 3000);
            });
        }
        return this.startOnShowPromise;
    }

    /**
     * 设置计时模式
     * @param isCountUp true为正计时模式，false为倒计时模式
     */
    public setCountUpMode(isCountUp: boolean) {
        // 如果正在运行，先停止
        if (this.isRunning) {
            this.resetTimer();
        }

        this.isCountUp = isCountUp;

        // 检查是否是 BrowserWindow 模式
        const isBrowserWindow = !this.isTabMode && this.container && typeof (this.container as any).webContents !== 'undefined';

        if (!isBrowserWindow && this.modeToggleBtn) {
            // 更新模式切换按钮标题
            this.modeToggleBtn.title = this.isCountUp ? (i18n('switchToCountdown') || '切换到倒计时') : (i18n('switchToCountUp') || '切换到正计时');
        }

        // 更新标题图标（仅在非 BrowserWindow 模式）
        const titleIcon = !isBrowserWindow ? this.container.querySelector('.pomodoro-title span') : null;
        if (titleIcon) {
            setPomodoroIcon(titleIcon, this.isCountUp ? '🍅' : '🍅');
        }

        // 重置状态并更新显示
        this.resetTimer();
    }

    close() {
        this.isWindowClosed = true; // 标记窗口已关闭
        this.hideSwitchMenu(true);
        this.closeRestPopup();

        if (this.timer) {
            clearInterval(this.timer);
        }

        // 清理自动切换定时器
        if (this.autoTransitionTimer) {
            clearTimeout(this.autoTransitionTimer);
            this.autoTransitionTimer = null;
        }

        this.stopAllAudio();
        this.stopRandomRestTimer(); // 停止随机微休息
        this.detachAudioUnlockListeners();

        // 清理 AudioContext 资源，避免内存和音频资源泄露
        if (this.audioCtx) {
            try {
                this.audioCtx.close();
            } catch (e) {
                console.warn('[PomodoroTimer] Failed to close AudioContext:', e);
            }
            this.audioCtx = null;
        }
        this.audioBuffers.clear();
        this.activeSources.clear();

        if (this.isFullscreen) {
            this.exitFullscreen();
        }
        if (this.exitFullscreenBtn && this.exitFullscreenBtn.parentNode) {
            this.exitFullscreenBtn.parentNode.removeChild(this.exitFullscreenBtn);
        }

        // 关闭BrowserWindow实例
        if (this.container && typeof (this.container as any).close === 'function') {
            // 如果container是BrowserWindow
            try {
                if (PomodoroTimer.browserWindowInstance === this.container) {
                    (this.container as any).destroy();
                }
            } catch (e) {
                console.error('[PomodoroTimer] Failed to close BrowserWindow:', e);
            }
        } else if (this.container && this.container.parentNode) {
            // 如果是DOM元素
            this.container.parentNode.removeChild(this.container);
        }

        if (this.domResizeListener) {
            window.removeEventListener('resize', this.domResizeListener);
            this.domResizeListener = null;
        }

        // 清理 pending 设置
        this.pendingSettings = null;
    }

    /**
     * 插件代码热重载前释放旧实例持有的资源，但保留独立 BrowserWindow。
     * 新插件实例会通过 recoverOrphanedWindow() 读取窗口内的 localState 并继续计时。
     */
    public detachForPluginReload(): boolean {
        const pomodoroWindow = this.container as any;
        if (
            this.isTabMode ||
            this.isWindowClosed ||
            !pomodoroWindow ||
            typeof pomodoroWindow.isDestroyed !== 'function' ||
            pomodoroWindow.isDestroyed()
        ) {
            return false;
        }

        try {
            // 先把旧实例的精确状态推送到独立窗口，供新实例恢复。
            this.updateBrowserWindowDisplay(pomodoroWindow);

            if (this.timer) {
                clearInterval(this.timer);
                this.timer = null;
            }
            if (this.autoTransitionTimer) {
                clearTimeout(this.autoTransitionTimer);
                this.autoTransitionTimer = null;
            }
            if (this.volumeSyncTimeout) {
                clearTimeout(this.volumeSyncTimeout);
                this.volumeSyncTimeout = null;
            }
            if (this.switchMenuHideTimer) {
                clearTimeout(this.switchMenuHideTimer);
                this.switchMenuHideTimer = null;
            }

            this.stopRandomRestTimer();
            this.closeRestPopup('scheduled');
            this.detachAudioUnlockListeners();

            if (this.domResizeListener) {
                window.removeEventListener('resize', this.domResizeListener);
                this.domResizeListener = null;
            }

            // 独立窗口完全由本类创建和管理。移除旧实例闭包，避免热重载后继续持有整棵旧插件对象。
            for (const eventName of ['focus', 'always-on-top-changed', 'moved', 'closed', 'destroyed']) {
                pomodoroWindow.removeAllListeners(eventName);
            }

            // 清除旧实例的 IPC 回调。恢复流程会为同一窗口重新绑定到新实例。
            try {
                const electronReq = (window as any).require;
                const remote = electronReq?.('@electron/remote') || electronReq?.('electron')?.remote;
                const ipcMain = remote?.ipcMain;
                if (ipcMain) {
                    ipcMain.removeAllListeners(`pomodoro-action-${pomodoroWindow.id}`);
                    ipcMain.removeAllListeners(`pomodoro-control-${pomodoroWindow.id}`);
                    ipcMain.removeAllListeners(`pomodoro-mouse-${pomodoroWindow.id}`);
                }
            } catch (error) {
                console.warn("[PomodoroTimer] Failed to clean up old instance IPC listeners:", error);
            }

            if (PomodoroTimer.browserWindowTimer === this) {
                PomodoroTimer.browserWindowTimer = null;
            }
            if (PomodoroTimer.browserWindowInstance === pomodoroWindow) {
                PomodoroTimer.browserWindowInstance = null;
            }

            // BrowserWindow 内的背景音频独立运行；这里只释放旧主窗口实例自己的音频资源。
            if (this.audioCtx) {
                void this.audioCtx.close().catch(() => { });
                this.audioCtx = null;
            }
            this.audioBuffers.clear();
            this.activeSources.clear();

            this.pendingSettings = null;
            console.log("[PomodoroTimer] Plugin code reloaded: released old instance and preserved standalone window");
            return true;
        } catch (error) {
            console.warn("[PomodoroTimer] Failed to preserve standalone window for plugin reload:", error);
            return false;
        }
    }

    destroy() {
        this.isWindowClosed = true; // 标记窗口已关闭
        this.close();
    }

    /**
     * 处理由用户触发的关闭操作，在专注中途时询问是否保存记录
     */
    public async handleClose() {
        if (this.isWorkPhase) {
            const elapsedSeconds = this.isCountUp ? this.timeElapsed : (this.totalTime - this.timeLeft);
            if (elapsedSeconds > 0) {
                const minutes = Math.floor(elapsedSeconds / 60);
                const focusTarget = this.reminder;
                const originalDuration = this.currentPhaseOriginalDuration;

                // 检查是否是 BrowserWindow 模式
                const isBrowserWindow = !this.isTabMode && this.container && typeof (this.container as any).webContents !== 'undefined';

                const saveRecord = async () => {
                    await this.recordInterruptedWorkSession(minutes, focusTarget, originalDuration);
                };

                if (isBrowserWindow) {
                    this.openConfirmWindow(
                        i18n('pomodoroStopConfirmTitle') || '中断番茄钟',
                        String(i18n('pomodoroStopConfirmContent', { minutes: minutes.toString() }) || `检测到你已专注 ${minutes} 分钟，是否将此次专注记录为番茄？`),
                        async () => {
                            await saveRecord();
                            this.destroy(); // 确认保存则保存并关闭
                        },
                        async () => {
                            if (this.activeWorkSessionId) {
                                await this.recordManager.deleteSession(this.activeWorkSessionId);
                            }
                            this.destroy(); // 取消则直接关闭
                        }
                    );
                    return; // 异步等待用户选择
                } else {
                    // 普通模式：使用思源 confirm 弹窗
                    confirm(
                        i18n('pomodoroStopConfirmTitle') || '中断番茄钟',
                        String(i18n('pomodoroStopConfirmContent', { minutes: minutes.toString() }) || `检测到你已专注 ${minutes} 分钟，是否将此次专注记录为番茄？`),
                        async () => {
                            await saveRecord();
                            this.destroy(); // 确认保存则保存并关闭
                        },
                        async () => {
                            if (this.activeWorkSessionId) {
                                await this.recordManager.deleteSession(this.activeWorkSessionId);
                            }
                            this.destroy(); // 取消则直接关闭
                        }
                    );
                    return; // 异步等待用户选择
                }
            } else {
                if (this.activeWorkSessionId) {
                    await this.recordManager.deleteSession(this.activeWorkSessionId);
                }
            }
        }

        // 如果不在工作阶段，或者没有已用时间，直接清理关闭
        this.destroy();
    }

    /**
     * 检查番茄钟窗口是否仍然存在
     * @returns 如果窗口存在且未被关闭返回true，否则返回false
     */
    public isWindowActive(): boolean {
        if (this.isWindowClosed) {
            return false;
        }

        // 检查是否是 BrowserWindow 模式
        // 注意：this.container 类型定义为 HTMLElement，但在 BrowserWindow 模式下会被赋值为 BrowserWindow 实例
        const containerAny = this.container as any;
        if (!this.isTabMode && containerAny && typeof containerAny.isDestroyed === 'function') {
            return !containerAny.isDestroyed();
        }

        // 检查DOM元素是否仍然存在且在文档中
        return this.container &&
            this.container.parentNode &&
            document.contains(this.container);
    }

    /**
     * 外部暂停番茄钟（供其他组件调用）
     */
    public pauseFromExternal() {
        if (this.isRunning && !this.isPaused) {
            this.pauseTimer();
        }
    }

    /**
     * 外部恢复番茄钟（供其他组件调用）
     */
    public async resumeFromExternal() {
        if (this.isRunning && this.isPaused) {
            await this.resumeTimer();
        }
    }

    /**
     * 更新番茄钟状态（用于跨窗口同步）
     * @param reminder 新的提醒对象
     * @param settings 新的设置
     * @param isCountUp 是否正计时
     * @param inheritState 要继承的状态
     */
    public async updateState(reminder: any, settings: any, isCountUp: boolean, inheritState?: any, force: boolean = false, suppressNotification: boolean = false) {

        // 如果正在运行且未暂停，且没有强制更新标记，则跳过更新（避免影响正在运行的计时器）
        if (!force && this.isRunning && !this.isPaused) {
            // Don't modify the current instance settings while it is running.
            // Store pendingSettings indicator if caller or plugin needs to know about it.
            this.pendingSettings = { reminder, settings, isCountUp, inheritState, timestamp: Date.now() };
            return;
        }

        // 停止当前计时器
        if (this.isRunning) {
            // 如果是任务切换，先记录当前任务的进度
            if (inheritState && reminder.id && this.reminder.id && reminder.id !== this.reminder.id) {
                await this.recordPartialWorkSession();
            }
            await this.pauseTimer();
            // 暂停后，用当前实例的精确时间更新 inheritState，
            // 避免 applyInheritedState 用旧状态覆盖 pauseTimer 计算出的精确值
            if (inheritState) {
                inheritState = {
                    ...inheritState,
                    timeElapsed: this.timeElapsed,
                    timeLeft: this.timeLeft,
                    breakTimeLeft: this.breakTimeLeft,
                    pausedTime: this.pausedTime,
                    phaseStartTime: this.phaseStartTime,
                    activeWorkSessionId: this.activeWorkSessionId,
                    activeWorkSessionStartTime: this.activeWorkSessionStartTime
                };
            }
        }

        // 停止所有音频
        this.stopAllAudio();

        // 更新基本信息
        this.reminder = reminder;
        this.settings = settings;
        this.isCountUp = isCountUp;
        // 已经应用了新的设置，清理 pending 状态
        this.pendingSettings = null;
        // 更新音频/随机提示相关设置
        try {
            this.isBackgroundAudioMuted = (settings.backgroundAudioMuted || false);
            this.workVolume = Math.max(0, Math.min(1, settings.workVolume ?? 0.5));
            this.breakVolume = Math.max(0, Math.min(1, settings.breakVolume ?? 0.5));
            this.longBreakVolume = Math.max(0, Math.min(1, settings.longBreakVolume ?? 0.5));
            this.workEndVolume = Math.max(0, Math.min(1, settings.workEndVolume ?? 1));
            this.breakEndVolume = Math.max(0, Math.min(1, settings.breakEndVolume ?? 1));
            this.randomRestVolume = Math.max(0, Math.min(1, settings.randomRestVolume ?? 1));
            this.randomRestEndVolume = Math.max(0, Math.min(1, settings.randomRestEndVolume ?? 1));
            this.systemNotificationEnabled = settings.pomodoroSystemNotification !== false;
            this.randomRestEnabled = settings.randomRestEnabled || false;
            this.randomRestSystemNotificationEnabled = settings.randomRestSystemNotification !== false;
            this.randomRestAutoClose = true; // 新增
            this.randomRestAutoCloseDelay = 5; // 新增
            this.autoMode = settings.autoMode || false;
            this.longBreakInterval = Math.max(1, settings.longBreakInterval || 4);
        } catch (e) {
            console.warn("Failed to parse new pomodoro timer settings:", e);
        }

        // 重新初始化音频（如果设置改变）
        this.initAudio();
        // 更新音量状态
        this.updateAudioVolume();

        // 如果有继承状态，应用它
        if (inheritState) {
            this.applyInheritedState(inheritState);

            // 只有当不是任务切换继承时，才根据新的设置重新计算总时长
            // (任务切换时，applyInheritedState 已经正确设置了 totalTime 为剩余时间)
            const isTaskInheritance = inheritState.reminderId && this.reminder.id && inheritState.reminderId !== this.reminder.id;

            console.log(`[PomodoroTimer] updateState: isTaskInheritance=${isTaskInheritance}, inheritId=${inheritState.reminderId}, currentId=${this.reminder.id}`);

            if (!isTaskInheritance) {
                // 根据新的设置和继承的状态重新计算总时长 (totalTime)
                try {
                    if (!this.isCountUp) {
                        if (this.isWorkPhase) {
                            const oldTotal = (inheritState.currentPhaseOriginalDuration || this.currentPhaseOriginalDuration) * 60;
                            const elapsed = typeof inheritState.timeElapsed === 'number' ? inheritState.timeElapsed : (oldTotal - (inheritState.timeLeft || oldTotal));
                            const newTotal = (settings.workDuration || this.settings.workDuration) * 60;
                            this.totalTime = newTotal;
                            const newLeft = Math.max(0, newTotal - elapsed);
                            this.timeLeft = newLeft;
                        } else {
                            // 休息阶段
                            const oldBreakTotal = (inheritState.currentPhaseOriginalDuration || (this.isLongBreak ? this.settings.longBreakDuration : this.settings.breakDuration)) * 60;
                            const breakElapsed = (typeof inheritState.breakTimeLeft === 'number') ? Math.max(0, oldBreakTotal - inheritState.breakTimeLeft) : 0;
                            const newBreakTotal = (this.isLongBreak ? (settings.longBreakDuration || this.settings.longBreakDuration) : (settings.breakDuration || this.settings.breakDuration)) * 60;
                            this.totalTime = newBreakTotal;
                            const newBreakLeft = Math.max(0, newBreakTotal - breakElapsed);
                            this.breakTimeLeft = newBreakLeft;
                        }
                    } else {
                        // 正计时模式：更新时间计数器的原始时长以便统计/界面显示
                        if (this.isWorkPhase) {
                            this.currentPhaseOriginalDuration = settings.workDuration || this.currentPhaseOriginalDuration;
                        } else if (this.isLongBreak) {
                            this.currentPhaseOriginalDuration = settings.longBreakDuration || this.currentPhaseOriginalDuration;
                        } else {
                            this.currentPhaseOriginalDuration = settings.breakDuration || this.currentPhaseOriginalDuration;
                        }
                    }
                } catch (e) {
                    console.warn("Failed to recalculate time when updating inherited state:", e);
                }
            }
        } else {
            // 否则重置为初始状态
            this.isRunning = false;
            this.isPaused = false;
            this.isWorkPhase = true;
            this.isLongBreak = false;
            this.timeLeft = settings.workDuration * 60;
            this.timeElapsed = 0;
            this.breakTimeLeft = 0;
            this.totalTime = this.timeLeft;
            this.currentPhaseOriginalDuration = settings.workDuration;
        }

        // 检查是否是 BrowserWindow 模式
        const isBrowserWindow = !this.isTabMode && this.container && typeof (this.container as any).webContents !== 'undefined';

        // 更新事件标题显示（在更新其他显示之前，仅在非 BrowserWindow 模式）
        if (!isBrowserWindow) {
            const eventTitle = this.container.querySelector('.pomodoro-event-title') as HTMLElement;
            if (eventTitle) {
                eventTitle.textContent = reminder.title || (i18n('unnamedNote') || '未命名笔记');
                eventTitle.title = this.isHabitFocusTarget() ? i18n('pomodoroSwitchFocusTarget') : i18n('openNote') + ': ' + eventTitle.textContent;
            } else {
                console.warn("PomodoroTimer: title element not found");
            }
        }

        // 更新显示
        this.updateDisplay();
        this.updateStatsDisplay();

        // 如果之前在运行，现在继续运行
        if (inheritState && inheritState.isRunning && !inheritState.isPaused) {
            await this.resumeTimer();
        }

        // 根据随机微休息开关，重新启动或停止随机微休息定时器
        if (this.randomRestEnabled) {
            if (this.isWorkPhase && this.isRunning && !this.isPaused) {
                this.startRandomRestTimer();
            }
        } else {
            this.stopRandomRestTimer();
        }

        // 同步更新音量滑块UI（如果存在）
        if (this.volumeSlider) {
            try {
                const curVol = this.isWorkPhase ? this.workVolume : (this.isLongBreak ? this.longBreakVolume : this.breakVolume);
                this.volumeSlider.value = curVol.toString();
                const volumePercent = this.volumeContainer?.querySelector('span:last-child');
                if (volumePercent) {
                    volumePercent.textContent = Math.round(curVol * 100) + '%';
                }
            } catch (e) {
                console.warn("Failed to update volume slider UI:", e);
            }
        }

        // 当 updateState 被动触发（如广播、跨窗口同步）或在 caller 需要禁止提示时，传入 suppressNotification=true
        if (!suppressNotification) {
            showMessage(i18n('pomodoroUpdated') || '番茄钟已更新', 1500);
        }
    }

    /**
     * 打开相关笔记
     */
    private async openRelatedNote() {
        try {
            // 获取块ID
            let blockId = this.reminder.blockId;

            // 如果是重复事件实例，使用原始事件的blockId
            if (this.reminder.isRepeatInstance && this.reminder.originalId) {
                const reminderData = await this.plugin.loadReminderData();
                const originalReminder = reminderData[this.reminder.originalId];
                if (originalReminder) {
                    blockId = originalReminder.blockId;
                }
            }

            if (!blockId) {
                if (this.reminder.url?.startsWith('siyuan://blocks/')) {
                    window.open(this.reminder.url, '_blank');
                    return;
                }
                showMessage(i18n('cannotGetNoteId') || '无法获取笔记ID', 2000);
                return;
            }

            // 检查块是否存在
            const block = await getBlockByID(blockId);
            if (!block) {
                showMessage(i18n('noteNotExist') || '笔记不存在或已被删除', 3000);
                return;
            }

            openBlock(blockId)

            showMessage(i18n('openingNote') || '正在打开笔记...', 1000);

        } catch (error) {
            console.error("Failed to open note:", error);
            showMessage(i18n('openNoteFailed') || '打开笔记失败', 2000);
        }
    }

    public showStatsPanel() {
        // 尝试激活/恢复思源主窗口
        window.focus();
        try {
            const electron = (window as any).require?.('electron');
            const remote = (window as any).require?.('@electron/remote') || electron?.remote;
            if (remote) {
                const mainWin = remote.getCurrentWindow();
                if (mainWin) {
                    if (mainWin.isMinimized()) {
                        mainWin.restore();
                    }
                    mainWin.show();
                    mainWin.focus();
                }
            }
        } catch (e) {
            console.warn('[PomodoroTimer] Failed to restore/focus main window via electron:', e);
        }

        // 打开统计对话框
        showStatsDialog(this.plugin, 'pomodoro');
    }

    private async hasBoundBlock(): Promise<boolean> {
        let blockId = this.reminder.blockId;
        if (this.reminder.isRepeatInstance && this.reminder.originalId) {
            try {
                const reminderData = await this.plugin.loadReminderData();
                const originalReminder = reminderData[this.reminder.originalId];
                if (originalReminder) {
                    blockId = originalReminder.blockId;
                }
            } catch (err) {
                console.warn('[PomodoroTimer] Failed to load reminder data for original repeating task:', err);
            }
        }
        return !!blockId;
    }

    private isHabitFocusTarget(): boolean {
        return this.reminder.type === 'habit' || !!this.reminder.isHabit || !!this.reminder.checkInEmojis
            || /^habit[-_]/.test(this.reminder.id || '');
    }

    private async bindFocusTarget(target: any): Promise<void> {
        if (this.isWindowClosed || !target?.id) throw new Error('Pomodoro timer is no longer available');
        if (this.isBindingFocusTarget) throw new Error('A pomodoro focus target is already being selected');
        this.isBindingFocusTarget = true;
        const title = target.title || i18n('untitledTask');
        try {
            for (;;) {
                const pendingSession = this.activeWorkSessionStartPromise;
                if (pendingSession) await pendingSession;
                if (this.isWindowClosed) throw new Error('Pomodoro timer was closed while selecting a focus target');
                if (this.activeWorkSessionStartPromise) continue;

                const sessionId = this.activeWorkSessionId;
                if (!sessionId) break;
                const saved = await this.recordManager.updateActiveSessionTarget(sessionId, target.id, title);
                // A phase can end while records are being written. Bind to whichever work phase is current.
                if (this.activeWorkSessionId !== sessionId) continue;
                if (!saved) throw new Error('Failed to bind the current pomodoro session');
                break;
            }

            if (this.isWindowClosed) throw new Error('Pomodoro timer was closed while selecting a focus target');
            this.reminder = { ...target, title };
            const win = this.container as any;
            if (win?.webContents && !win.isDestroyed()) {
                this.updateBrowserWindowDisplay(win);
            } else {
                win?.querySelectorAll?.('.pomodoro-event-title, #miniTaskTitle').forEach((element: HTMLElement) => {
                    element.textContent = title;
                    element.title = this.isHabitFocusTarget() ? i18n('pomodoroSwitchFocusTarget') : title;
                });
            }
            this.updateStatsDisplay();
            window.dispatchEvent(new CustomEvent('reminderUpdated'));
        } finally {
            this.isBindingFocusTarget = false;
        }
    }

    public async openTaskEditDialog(selectTarget = false, onTargetSelected?: () => void) {
        if (this.isOpeningEditDialog || this.isWindowClosed) {
            return;
        }
        this.isOpeningEditDialog = true;
        let hasStoredTask = !!this.reminder.isSubscribed;
        const isHabit = this.isHabitFocusTarget();

        try {
            // 尝试激活/恢复思源主窗口
            window.focus();
            try {
                const electron = (window as any).require?.('electron');
                const remote = (window as any).require?.('@electron/remote') || electron?.remote;
                if (remote) {
                    const mainWin = remote.getCurrentWindow();
                    if (mainWin) {
                        if (mainWin.isMinimized()) {
                            mainWin.restore();
                        }
                        mainWin.show();
                        mainWin.focus();
                    }
                }
            } catch (e) {
                console.warn('[PomodoroTimer] Failed to restore/focus main window via electron:', e);
            }

            // 先从数据库加载最新的、完整的属性（特别是项目 projectId 和分组 customGroupId），避免简化版的 reminder 丢失设置
            if (this.plugin && !selectTarget) {
                try {
                    if (isHabit) {
                        const habitData = await this.plugin.loadHabitData();
                        const found = habitData[this.reminder.id];
                        if (found) {
                            this.reminder = Object.assign({}, found, this.reminder);
                        }
                    } else {
                        const reminderData = await this.plugin.loadReminderData();
                        let found = reminderData[this.reminder.id];
                        if (!found && this.reminder.originalId) {
                            found = reminderData[this.reminder.originalId];
                        }
                        hasStoredTask = !!found || hasStoredTask;
                        if (found) {
                            // 我们保留 this.reminder 上的 runtime/instance 属性 (如 isRepeatInstance, instanceDate 等)
                            // 并继承 database 中完整的字段值 (如 projectId, customGroupId 等)
                            const merged = { ...found };
                            for (const key of Object.keys(this.reminder)) {
                                if (this.reminder[key] !== undefined) {
                                    merged[key] = this.reminder[key];
                                }
                            }
                            this.reminder = merged;
                        }
                    }
                } catch (err) {
                    console.error("[PomodoroTimer] Failed to load complete task/habit data:", err);
                }
            }

            if (isHabit && !selectTarget) {
                const { HabitEditDialog } = await import("../dialog/HabitEditDialog");
                const editDialog = new HabitEditDialog(
                    this.reminder,
                    async (updatedHabit) => {
                        if (updatedHabit) {
                            try {
                                const habitData = await this.plugin.loadHabitData();
                                const oldHabit = habitData[updatedHabit.id];
                                habitData[updatedHabit.id] = updatedHabit;
                                await this.plugin.saveHabitData(habitData);

                                // 同步移动端通知
                                if (this.plugin && typeof this.plugin.updateMobileNotification === 'function') {
                                    await this.plugin.updateMobileNotification(updatedHabit, oldHabit, 7);
                                }

                                // 编辑窗口仍可保存习惯，但切换后的计时目标由选择器决定。
                                if (this.reminder.id !== updatedHabit.id) {
                                    window.dispatchEvent(new CustomEvent('habitUpdated'));
                                    window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'habitPanel' } }));
                                    return;
                                }
                                this.reminder = updatedHabit;

                                // 更新 UI
                                const titleEls = document.querySelectorAll('.pomodoro-event-title');
                                titleEls.forEach((el: HTMLElement) => {
                                    el.textContent = this.reminder.title || i18n('unnamedNote') || '未命名笔记';
                                    el.title = i18n('pomodoroSwitchFocusTarget');
                                });

                                const miniTitleEl = document.getElementById('miniTaskTitle');
                                if (miniTitleEl) {
                                    miniTitleEl.textContent = this.reminder.title || i18n('unnamedNote') || '未命名笔记';
                                    miniTitleEl.setAttribute('title', this.reminder.title || i18n('unnamedNote') || '未命名笔记');
                                }

                                // 同时更新 BrowserWindow 上的显示
                                if (this.container && typeof (this.container as any).webContents !== 'undefined') {
                                    this.updateBrowserWindowDisplay(this.container);
                                }
                            } catch (err) {
                                console.error("Failed to update pomodoro habit title:", err);
                            }
                        }
                        window.dispatchEvent(new CustomEvent('habitUpdated'));
                        window.dispatchEvent(new CustomEvent('reminderUpdated', { detail: { source: 'habitPanel' } }));
                    },
                    this.plugin
                );
                await editDialog.show(onSelected => this.openTaskEditDialog(true, onSelected));
                return;
            }

            // 动态引入 QuickReminderDialog，以防循环依赖
            const { QuickReminderDialog } = await import("../dialog/QuickReminderDialog");

            const editCurrentTask = hasStoredTask && !selectTarget;
            const currentReminder = this.reminder;
            const editDialog = new QuickReminderDialog(
                undefined,
                undefined,
                async (updatedReminder?: any) => {
                    // 回调：加载最新提醒数据
                    try {
                        let updated = updatedReminder;

                        // 如果传入的不是完整的 reminder，而是 reminderData 或者是 undefined，我们就从数据库中查出
                        if (editCurrentTask && (!updated || !updated.id || !updated.title)) {
                            const reminderData = await this.plugin.loadReminderData();
                            updated = reminderData[currentReminder.id];
                            if (!updated && currentReminder.originalId) {
                                updated = reminderData[currentReminder.originalId];
                            }
                        }

                        if (updated?.id && (!editCurrentTask || this.reminder.id === currentReminder.id)) {
                            const nextReminder = editCurrentTask && currentReminder.isRepeatInstance
                                ? Object.assign({}, currentReminder, updated, {
                                    id: currentReminder.id,
                                    originalId: currentReminder.originalId
                                }) : updated;
                            await this.bindFocusTarget(nextReminder);
                            onTargetSelected?.();
                        }
                    } catch (err) {
                        console.error("Failed to update pomodoro task title:", err);
                    }
                    window.dispatchEvent(new CustomEvent('reminderUpdated'));
                },
                undefined,
                {
                    mode: editCurrentTask ? 'edit' : 'quick',
                    reminder: editCurrentTask ? this.reminder : undefined,
                    defaultTitle: selectTarget || hasStoredTask || this.reminder.id === 'pomodoro-standalone' ? undefined : this.reminder.title,
                    plugin: this.plugin
                }
            );
            await editDialog.show();
            await editDialog.enableFocusTargetSelection(async target => {
                await this.bindFocusTarget(target);
                onTargetSelected?.();
            }, editCurrentTask ? 'task' : isHabit ? 'select-habit' : 'select-task');
        } catch (error) {
            console.error('Failed to open the pomodoro focus target dialog:', error);
            if (!this.isWindowClosed) showMessage(i18n('operationFailed'), 3000, 'error');
        } finally {
            this.isOpeningEditDialog = false;
        }
    }

    public async handleTaskTitleClick() {
        if (this.isHabitFocusTarget()) {
            await this.openTaskEditDialog(true);
            return;
        }
        const hasBlock = await this.hasBoundBlock();
        if (hasBlock || this.reminder.url?.startsWith('siyuan://blocks/')) {
            await this.openRelatedNote();
        } else {
            await this.openTaskEditDialog();
        }
    }

    private toggleFullscreen() {
        const win = this.container as any;
        if (win?.webContents && !win.isDestroyed()) {
            this.setBrowserWindowFullscreen(!win.isFullScreen());
            return;
        }
        if (this.isFullscreen) {
            this.exitFullscreen();
        } else {
            this.enterFullscreen();
        }
    }

    private setBrowserWindowFullscreen(fullscreen: boolean) {
        const win = this.container as any;
        if (!win?.webContents || win.isDestroyed() || win.isFullScreen() === fullscreen || (fullscreen && this.isDocked)) {
            return;
        }
        // 圆环 mini 的正方形约束不能带入全屏，否则宽屏会被限制为正方形。
        if (fullscreen) win.setAspectRatio(0);
        win.setFullScreen(fullscreen);
    }

    private setupBrowserWindowFullscreen(pomodoroWindow: any) {
        // 热重载后复用的旧窗口也需要解除创建时的 fullscreenable 限制。
        pomodoroWindow.setFullScreenable(true);
        const syncFullscreen = () => {
            const timer = PomodoroTimer.browserWindowTimer;
            if (!timer || pomodoroWindow.isDestroyed() || PomodoroTimer.browserWindowInstance !== pomodoroWindow) return;
            timer.isFullscreen = pomodoroWindow.isFullScreen();
            if (!timer.isFullscreen) {
                pomodoroWindow.setAspectRatio(timer.isMiniMode && timer.getMiniWindowStyle() === 'ring' ? 1 : 0);
            }
            timer.updateBrowserWindowDisplay(pomodoroWindow);
        };
        pomodoroWindow.removeAllListeners('enter-full-screen');
        pomodoroWindow.removeAllListeners('leave-full-screen');
        pomodoroWindow.on('enter-full-screen', syncFullscreen);
        pomodoroWindow.on('leave-full-screen', syncFullscreen);
    }

    /**
     * DOM窗口吸附模式切换
     */
    private toggleDOMWindowDock() {
        if (this.isDocked) {
            this.exitDOMWindowDock();
        } else {
            this.enterDOMWindowDock();
        }
    }

    /**
     * 进入DOM窗口吸附模式
     */
    private enterDOMWindowDock() {
        if (!this.container || this.isTabMode) return;

        this.isDocked = true;
        this.container.classList.add('docked-mode');

        // 保存当前位置和大小
        if (!this.normalWindowBounds) {
            const rect = this.container.getBoundingClientRect();
            this.normalWindowBounds = {
                x: rect.left,
                y: rect.top,
                width: rect.width,
                height: rect.height
            };
        }

        // 隐藏 header
        const header = this.container.querySelector('.pomodoro-header') as HTMLElement;
        if (header) {
            header.style.display = 'none';
        }

        // 隐藏 content
        const content = this.container.querySelector('.pomodoro-content') as HTMLElement;
        if (content) {
            content.style.display = 'none';
        }

        // 应用吸附样式
        const position = this.settings.pomodoroDockPosition || 'right';
        this.container.style.position = 'fixed';
        this.container.style.zIndex = '10000';

        if (position === 'right') {
            this.container.style.width = '8px';
            this.container.style.height = '100vh';
            this.container.style.right = '0';
            this.container.style.left = 'auto';
            this.container.style.top = '0';
            this.container.style.bottom = '0';
        } else if (position === 'left') {
            this.container.style.width = '8px';
            this.container.style.height = '100vh';
            this.container.style.left = '0';
            this.container.style.right = 'auto';
            this.container.style.top = '0';
            this.container.style.bottom = '0';
        } else if (position === 'top') {
            this.container.style.width = '100vw';
            this.container.style.height = '8px';
            this.container.style.top = '0';
            this.container.style.left = '0';
            this.container.style.right = '0';
            this.container.style.bottom = 'auto';
        } else if (position === 'bottom') {
            this.container.style.width = '100vw';
            this.container.style.height = '8px';
            this.container.style.bottom = '0';
            this.container.style.left = '0';
            this.container.style.right = '0';
            this.container.style.top = 'auto';
        }

        this.container.style.borderRadius = '0';
        this.container.style.boxShadow = 'none';

        // 创建进度条容器（如果不存在）
        this.createDockedProgressBar(position);

        showMessage(i18n('enterDockMode') || '已进入吸附模式，点击进度条恢复正常', 2000);
    }

    /**
     * 退出DOM窗口吸附模式
     */
    private exitDOMWindowDock() {
        if (!this.container) return;

        this.isDocked = false;
        this.container.classList.remove('docked-mode');

        // 移除进度条容器
        const progressContainer = this.container.querySelector('.dom-docked-progress-container') as HTMLElement;
        if (progressContainer) {
            progressContainer.remove();
        }

        // 恢复 header 显示
        const header = this.container.querySelector('.pomodoro-header') as HTMLElement;
        if (header) {
            header.style.display = 'flex';
        }

        // 恢复 content 显示
        const content = this.container.querySelector('.pomodoro-content') as HTMLElement;
        if (content) {
            content.style.display = 'block';
            content.style.padding = '0px 16px 6px';
        }

        // 恢复原始样式
        this.container.style.position = 'fixed';
        this.container.style.width = '240px';
        this.container.style.height = 'auto';
        this.container.style.borderRadius = '12px';
        this.container.style.boxShadow = '0 8px 32px rgba(0, 0, 0, 0.15)';

        // 恢复位置
        if (this.normalWindowBounds) {
            this.container.style.left = this.normalWindowBounds.x + 'px';
            this.container.style.top = this.normalWindowBounds.y + 'px';
            this.container.style.right = 'auto';
            this.container.style.bottom = 'auto';
        } else {
            this.container.style.right = '20px';
            this.container.style.bottom = '20px';
            this.container.style.left = 'auto';
            this.container.style.top = 'auto';
        }

        showMessage(i18n('exitDockMode') || '已退出吸附模式', 1500);
    }

    /**
     * 创建DOM窗口吸附模式的进度条
     */
    private createDockedProgressBar(position: string) {
        if (!this.container) return;

        // 移除旧的进度条
        const oldProgress = this.container.querySelector('.dom-docked-progress-container');
        if (oldProgress) oldProgress.remove();

        const isHorizontal = position === 'top' || position === 'bottom';
        const isBottom = position === 'bottom';

        // 创建外层容器（全尺寸点击区域）
        const container = document.createElement('div');
        container.className = 'dom-docked-progress-container';
        container.style.cssText = `
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            height: 100%;
            cursor: pointer;
            pointer-events: auto;
            z-index: 10001;
        `;

        // 创建背景层（灰色轨道）
        const track = document.createElement('div');
        track.style.cssText = `
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            height: 100%;
            background: rgba(128, 128, 128, 0.3);
        `;

        // 创建进度填充层
        const fill = document.createElement('div');
        fill.className = 'dom-docked-progress-fill';
        fill.style.cssText = `
            position: absolute;
            ${isHorizontal
                ? (isBottom ? 'left: 0; bottom: 0; height: 100%; width: 0%;' : 'left: 0; top: 0; height: 100%; width: 0%;')
                : 'bottom: 0; left: 0; width: 100%; height: 0%;'}
            background: #4CAF50;
            transition: ${isHorizontal ? 'width' : 'height'} 0.5s ease, background-color 0.3s ease;
        `;

        container.appendChild(track);
        container.appendChild(fill);

        const handleRestore = (e: MouseEvent) => {
            e.preventDefault();
            e.stopPropagation();
            if (e.type === (this.settings.pomodoroDockRestoreEvent || 'click')) {
                this.exitDOMWindowDock();
            }
        };
        container.addEventListener('click', handleRestore);
        container.addEventListener('dblclick', handleRestore);

        // 悬停效果
        container.addEventListener('mouseenter', () => {
            fill.style.filter = 'brightness(1.2)';
        });
        container.addEventListener('mouseleave', () => {
            fill.style.filter = 'brightness(1)';
        });

        this.container.appendChild(container);

        // 更新进度
        this.updateDockedProgressBar();
    }

    /**
     * 更新DOM窗口吸附模式的进度条
     */
    private updateDockedProgressBar() {
        if (!this.container || !this.isDocked) return;

        const progressFill = this.container.querySelector('.dom-docked-progress-fill') as HTMLElement;
        if (!progressFill) return;

        const position = this.settings.pomodoroDockPosition || 'right';
        const isHorizontal = position === 'top' || position === 'bottom';

        let progress = 0;
        if (this.isCountUp) {
            progress = 0;
        } else if (this.totalTime > 0) {
            progress = (this.totalTime - this.timeLeft) / this.totalTime;
        }

        progress = Math.max(0, Math.min(1, progress));

        if (isHorizontal) {
            progressFill.style.width = (progress * 100) + '%';
        } else {
            progressFill.style.height = (progress * 100) + '%';
        }

        // 根据阶段改变颜色
        let color = '#FF6B6B'; // 红色-工作
        if (!this.isWorkPhase) {
            if (this.isLongBreak) {
                color = '#9C27B0'; // 紫色-长休息
            } else {
                color = '#4CAF50'; // 绿色-短休息
            }
        }
        progressFill.style.background = color;
    }

    private enterFullscreen() {
        this.isFullscreen = true;
        this.container.classList.add('fullscreen');

        // 创建退出全屏按钮
        this.exitFullscreenBtn = document.createElement('button');
        this.exitFullscreenBtn.className = 'pomodoro-exit-fullscreen';
        this.exitFullscreenBtn.textContent = i18n('exitFullscreenMode') || '退出全屏';
        this.exitFullscreenBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.exitFullscreen();
        });
        document.body.appendChild(this.exitFullscreenBtn);

        this.addEscapeKeyListener();
        showMessage(i18n('enterFullscreenMode') || '已进入全屏模式，按ESC或点击右上角按钮退出', 2000);
    }

    private exitFullscreen() {
        if ((this.container as any)?.webContents) {
            this.setBrowserWindowFullscreen(false);
            return;
        }
        this.isFullscreen = false;
        this.container.classList.remove('fullscreen');

        // 移除退出全屏按钮
        if (this.exitFullscreenBtn && this.exitFullscreenBtn.parentNode) {
            this.exitFullscreenBtn.parentNode.removeChild(this.exitFullscreenBtn);
        }

        this.removeEscapeKeyListener();
        this.ensureDomContainerWithinBounds();
        setTimeout(() => this.ensureDomContainerWithinBounds(), 100);
        showMessage(i18n('exitFullscreenMode') || '已退出全屏模式', 1500);
    }

    private addEscapeKeyListener() {
        this.escapeKeyHandler = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && this.isFullscreen) {
                e.preventDefault();
                this.exitFullscreen();
            }
        };
        document.addEventListener('keydown', this.escapeKeyHandler);
    }

    /**
     * 记录当前任务的部分专注时间（用于切换任务继承时或意外关闭时）
     * @param forceId 可选，强制使用指定的任务ID
     * @param forceTitle 可选，强制使用指定的任务标题
     * @param state 可选，使用指定的状态数据
     */
    public async recordPartialWorkSession(forceId?: string, forceTitle?: string, state?: any) {
        // 只有工作阶段需要记录
        const isWork = state ? state.isWorkPhase : this.isWorkPhase;
        if (!isWork) return;

        let elapsedSecs = 0;
        if (state) {
            elapsedSecs = state.timeElapsed || 0;
        } else {
            if (this.startTime > 0) {
                elapsedSecs = Math.floor((Date.now() - this.startTime) / 1000);
            } else {
                elapsedSecs = this.timeElapsed;
            }
        }

        // 至少专注了 10 秒才记录，避免误触或频繁切换产生的碎片记录
        if (elapsedSecs < 10) {
            const activeSessionId = state ? state.activeWorkSessionId : this.activeWorkSessionId;
            if (activeSessionId) {
                await this.recordManager.deleteSession(activeSessionId);
            }
            if (!state) {
                this.activeWorkSessionId = null;
                this.activeWorkSessionStartTime = 0;
            }
            return;
        }

        const eventId = forceId || this.reminder.id;
        const eventTitle = forceTitle || this.reminder.title || (i18n('pomodoroFocusDefault') || '番茄专注');
        const minutes = elapsedSecs / 60;
        const originalDuration = state ? state.currentPhaseOriginalDuration : this.currentPhaseOriginalDuration;
        const targetBlockId = (state && typeof state.blockId === "string" ? state.blockId : "") || this.reminder?.blockId;
        const activeSessionId = state ? state.activeWorkSessionId : this.activeWorkSessionId;
        const startTimestamp = state
            ? (state.activeWorkSessionStartTime || state.phaseStartTime || state.startTime)
            : (this.activeWorkSessionStartTime || this.phaseStartTime || this.startTime);
        const startTime = startTimestamp > 0 ? new Date(startTimestamp) : undefined;
        const isCountUpMode = state ? state.isCountUp : this.isCountUp;

        try {
            if (activeSessionId) {
                await this.recordManager.finishWorkSession(
                    activeSessionId,
                    minutes,
                    eventId,
                    eventTitle,
                    originalDuration || 25,
                    false, // 标记为未完成（中途切换或手动停止）
                    isCountUpMode,
                    {
                        startTime,
                        endTime: new Date()
                    }
                );
            } else {
                await this.recordManager.recordWorkSession(
                    minutes,
                    eventId,
                    eventTitle,
                    originalDuration || 25,
                    false, // 标记为未完成（中途切换或手动停止）
                    isCountUpMode,
                    {
                        startTime,
                        endTime: new Date()
                    }
                );
            }
            if (!state) {
                this.activeWorkSessionId = null;
                this.activeWorkSessionStartTime = 0;
            }
            const blockAttrsChanged = await this.updateBlockPomodoroAttrsByBlockId(targetBlockId, minutes);
            if (blockAttrsChanged) {
                window.dispatchEvent(new CustomEvent('reminderUpdated'));
            }
            console.log(`[PomodoroTimer] Recorded partial focus time: ${eventTitle}, ${Math.round(minutes * 10) / 10} minutes`);
        } catch (error) {
            console.error("[PomodoroTimer] Failed to record partial focus time:", error);
        }
    }

    private removeEscapeKeyListener() {
        if (this.escapeKeyHandler) {
            document.removeEventListener('keydown', this.escapeKeyHandler);
            this.escapeKeyHandler = null;
        }
    }

    private initializeWindowMode() {
        // 默认模式只用于首次创建，后续重建和任务继承保留当前窗口模式。
        if (this.windowModeInitialized) return;
        this.isMiniMode = this.settings.pomodoroDefaultWindowMode === 'mini';
        this.isDocked = this.settings.pomodoroDefaultWindowMode === 'docked';
        this.windowModeInitialized = true;
    }

    private disableBrowserWindowMaximize(pomodoroWindow: any) {
        // 无边框窗口的拖拽区域仍会响应系统双击最大化，需要单独禁用。
        if (pomodoroWindow.isMaximized()) {
            pomodoroWindow.unmaximize();
        }
        pomodoroWindow.setMaximizable(false);
    }

    private async createBrowserWindow() {
        this.isWindowClosed = false; // 重置窗口关闭状态，确保计时器逻辑能正常运行
        try {
            let electron: any;
            try {
                electron = (window as any).require('electron');
            } catch (e) {
                console.error("[PomodoroTimer] Failed to require electron", e);
                throw new Error('Cannot require electron');
            }

            let remote = electron.remote;
            if (!remote) {
                try {
                    remote = (window as any).require('@electron/remote');
                } catch (e) { }
            }

            if (!remote) {
                console.error("[PomodoroTimer] Failed to get electron remote");
                throw new Error('Cannot get electron remote');
            }

            const BrowserWindowConstructor = remote.BrowserWindow;
            if (!BrowserWindowConstructor) {
                console.error("[PomodoroTimer] Failed to get BrowserWindow constructor");
                throw new Error('Cannot get BrowserWindow constructor');
            }

            // 检查是否已有BrowserWindow实例
            let pomodoroWindow = PomodoroTimer.browserWindowInstance;

            if (pomodoroWindow && !pomodoroWindow.isDestroyed()) {
                this.disableBrowserWindowMaximize(pomodoroWindow);
                // 复用已有窗口，更新内容

                // 如果有之前的Timer实例，先尝试从旧实例同步窗口模式状态
                const oldTimer = PomodoroTimer.browserWindowTimer;
                if (oldTimer && oldTimer !== this) {
                    try {
                        // 只有在没有继承状态时，才从旧实例复制模式状态
                        // 如果有继承状态（通过applyInheritedState设置），则保持继承的状态
                        const hasInheritedState = this.windowModeInitialized;

                        if (!hasInheritedState) {
                            // 复制吸附/迷你与窗口 bounds 状态，保证新实例反映实际窗口行为
                            this.isDocked = !!oldTimer.isDocked;
                            this.isMiniMode = !!oldTimer.isMiniMode;
                            this.normalWindowBounds = oldTimer.normalWindowBounds ? { ...oldTimer.normalWindowBounds } : null;
                        } else {
                            console.log("[PomodoroTimer] Preserving inherited window mode state; not overwriting from old instance");
                        }
                    } catch (err) {
                        console.warn("[PomodoroTimer] Failed to sync window mode from old instance:", err);
                    }
                } else {
                    // 如果没有旧实例，尝试从窗口 DOM class 推断当前模式（作为兜底）
                    try {
                        const classes: string = await pomodoroWindow.webContents.executeJavaScript('Array.from(document.body.classList).join(" ")');
                        if (classes && typeof classes === 'string') {
                            this.isDocked = classes.includes('docked-mode');
                            this.isMiniMode = classes.includes('mini-mode');
                        }
                    } catch (err) {
                        // ignore
                    }
                }

                // 更新当前实例引用
                this.windowModeInitialized = true;
                PomodoroTimer.browserWindowTimer = this;
                this.container = pomodoroWindow;

                // 先显示已有窗口；内容刷新可能涉及页面重载和字体加载。
                pomodoroWindow.show();
                pomodoroWindow.focus();
                await this.updateBrowserWindowContent(pomodoroWindow);

                return;
            }

            // 创建新窗口
            this.initializeWindowMode();

            const screen = remote.screen || electron.screen;
            if (!screen) {
                console.error("[PomodoroTimer] Failed to get screen object");
                throw new Error('Cannot get screen object');
            }

            const primaryDisplay = screen.getPrimaryDisplay();
            const { width: screenWidth, height: screenHeight } = primaryDisplay.workAreaSize;

            let winWidth = 240;
            let winHeight = 235;
            let x = screenWidth - winWidth - 20;
            let y = screenHeight - winHeight - 20;
            let transparent = false;
            let backgroundColor = this.getCssVariable('--b3-theme-background');

            if (this.isDocked) {
                // Docked mode settings
                const barWidth = 8;
                const position = this.settings.pomodoroDockPosition || 'right';

                if (position === 'top') {
                    winWidth = screenWidth;
                    winHeight = barWidth;
                    x = 0;
                    y = 0;
                } else if (position === 'left') {
                    winWidth = barWidth;
                    winHeight = screenHeight;
                    x = 0;
                    y = 0;
                } else if (position === 'bottom') {
                    winWidth = screenWidth;
                    winHeight = barWidth;
                    x = 0;
                    y = screenHeight - barWidth;
                } else {
                    // Default to right
                    winWidth = barWidth;
                    winHeight = screenHeight;
                    x = screenWidth - barWidth;
                    y = 0;
                }

                // User defined debug position - kept logic same as original but now flexible

                transparent = true;
                backgroundColor = '#00000000';
            } else if (this.isMiniMode) {
                // 迷你模式：根据样式设置窗口尺寸
                const miniBounds = this.resolveMiniWindowBounds(this.inheritedWindowBounds);
                winWidth = miniBounds.width;
                winHeight = miniBounds.height;
                // 如果有继承的窗口位置，使用它；否则使用默认位置
                if (this.inheritedWindowBounds) {
                    x = this.inheritedWindowBounds.x;
                    y = this.inheritedWindowBounds.y;
                    console.log("[PomodoroTimer] Mini mode using inherited window position:", this.inheritedWindowBounds);
                }
            } else {
                // 非吸附模式：优先使用 normalWindowBounds（从吸附模式恢复时的正常位置）
                // 然后才使用 inheritedWindowBounds（任务切换时的继承位置）
                if (this.normalWindowBounds) {
                    // 优先使用保存的正常窗口位置（从吸附/迷你模式恢复时）
                    x = this.normalWindowBounds.x;
                    y = this.normalWindowBounds.y;
                    // 只继承位置，固定使用标准尺寸 240x235，避免 High DPI / 阴影边距等 getBounds() 误差累积导致窗口不断变大
                    winWidth = 240;
                    winHeight = 235;
                    console.log("[PomodoroTimer] Using saved normal window position:", this.normalWindowBounds);
                } else if (this.inheritedWindowBounds) {
                    // 只继承位置，不继承大小，避免 getBounds() 的阴影/缩放误差累积导致窗口越来越大
                    x = this.inheritedWindowBounds.x;
                    y = this.inheritedWindowBounds.y;
                    winWidth = 240;
                    winHeight = 235;
                    console.log("[PomodoroTimer] Using inherited window position:", this.inheritedWindowBounds);
                }
            }

            pomodoroWindow = new BrowserWindowConstructor({
                width: winWidth,
                height: winHeight,
                x: x,
                y: y,
                frame: false,
                alwaysOnTop: true,
                movable: true,
                skipTaskbar: false,
                hasShadow: !this.isDocked,
                resizable: !this.isDocked,
                maximizable: false,
                fullscreenable: true,
                minWidth: 40,
                minHeight: 40,
                transparent: transparent,
                webPreferences: {
                    nodeIntegration: true,
                    contextIsolation: false,
                    webSecurity: false,
                    enableRemoteModule: true,
                    autoplayPolicy: 'no-user-gesture-required',
                    backgroundThrottling: false
                },
                show: false,
                backgroundColor: backgroundColor
            });

            // Set alwaysOnTop level to screen-saver to prevent being covered by fullscreen apps
            try {
                pomodoroWindow.setAlwaysOnTop(true, "screen-saver");
            } catch (e) {
                console.warn('[PomodoroTimer] Failed to set alwaysOnTop to screen-saver on creation:', e);
            }

            // 确保新窗口启用 @electron/remote，否则子窗口内无法获取 remote 导致按钮失效
            try {
                const remoteMain = (window as any).require?.('@electron/remote/main');
                if (remoteMain?.enable && pomodoroWindow?.webContents) {
                    remoteMain.enable(pomodoroWindow.webContents);
                }
            } catch (err) {
                console.warn('[PomodoroTimer] enable remote for window failed:', err);
            }

            pomodoroWindow.setMenu(null);

            const bgColor = this.getCssVariable('--b3-theme-background');
            const textColor = this.getCssVariable('--b3-theme-on-background');
            const surfaceColor = this.getCssVariable('--b3-theme-surface');
            const borderColor = this.adjustColor(this.getCssVariable('--b3-theme-surface'), 20);
            const hoverColor = this.adjustColor(this.getCssVariable('--b3-theme-surface'), 10);
            const successColor = this.getCssVariable('--b3-card-success-background');
            const dailyFocusGoal = this.settings.dailyFocusGoal || 0;

            const currentState = this.getCurrentState();
            const timeStr = this.formatTime(currentState.isCountUp ? currentState.timeElapsed : currentState.timeLeft);
            const statusText = currentState.isWorkPhase ? (i18n('pomodoroWork') || '工作时间') :
                (currentState.isLongBreak ? (i18n('pomodoroLongBreak') || '长时休息') : (i18n('pomodoroBreak') || '短时休息'));

            const todayTimeStr = this.recordManager.formatTime(this.recordManager.getTodayFocusTime());
            const weekTimeStr = this.recordManager.formatTime(this.recordManager.getWeekFocusTime());

            const actionChannel = `pomodoro-action-${pomodoroWindow.id}`;
            const controlChannel = `pomodoro-control-${pomodoroWindow.id}`;
            const ipcMain = (remote as any).ipcMain;

            const { fontFamily, fontFaceCss } = this.getPomodoroBrowserWindowFontConfig();
            const htmlContent = this.generateBrowserWindowHTML(actionChannel, controlChannel, currentState, timeStr, statusText, todayTimeStr, weekTimeStr, bgColor, textColor, surfaceColor, borderColor, hoverColor, this.getCssVariable('--b3-theme-background-light'), this.reminder.title || (i18n('unnamedNote') || '未命名笔记'), this.isBackgroundAudioMuted, this.randomRestEnabled, this.randomRestCount, successColor, dailyFocusGoal, fontFamily, fontFaceCss);

            this.container = pomodoroWindow as any;

            // 保存窗口实例到静态变量
            PomodoroTimer.browserWindowInstance = pomodoroWindow;
            PomodoroTimer.browserWindowTimer = this;
            this.setupBrowserWindowFullscreen(pomodoroWindow);

            void pomodoroWindow.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(htmlContent)).then(() => {
                void this.preloadBrowserWindowBackgroundAudio(pomodoroWindow);
            }).catch(error => console.warn('[PomodoroTimer] Failed to load timer window:', error));

            // 恢复逻辑计时循环（修复切换吸附模式/窗口重建后丢失计时功能和数据记录的问题）
            if (this.isRunning && !this.isPaused) {
                if (!this.timer) {
                    this.startTickLoop();
                }
                if (this.isWorkPhase && this.randomRestEnabled) {
                    // 窗口重建恢复：保留已计算的随机触发时间，不重新随机
                    this.startRandomRestTimer(true);
                }
            }

            // 监听渲染进程的操作请求（通过主进程 IPC）
            const actionHandler = (_event: any, method: string, ...args: any[]) => {
                this.callMethod(method, ...args);
            };
            const controlHandler = (_event: any, action: string, pinState?: boolean) => {
                switch (action) {
                    case 'pin':
                        this.isAlwaysOnTopPinned = !!pinState;
                        if (this.isAlwaysOnTopPinned) {
                            pomodoroWindow.setAlwaysOnTop(true, "screen-saver");
                        } else {
                            pomodoroWindow.setAlwaysOnTop(false);
                        }
                        break;
                    case 'minimize':
                        pomodoroWindow.minimize();
                        break;
                    case 'close':
                        this.handleClose();
                        break;
                    // heartbeat 已移除以避免向已销毁对象发送 IPC
                    case 'toggleMiniMode':
                        this.toggleBrowserWindowMiniMode(pomodoroWindow);
                        break;
                    case 'toggleDock':
                        this.toggleBrowserWindowDock(pomodoroWindow, screen);
                        break;
                    case 'restoreFromDocked':
                        this.restoreFromDocked(pomodoroWindow, screen);
                        break;
                    default:
                        break;
                }
            };

            // Register focus and always-on-top-changed listeners to ensure it stays topmost if pinned
            try {
                pomodoroWindow.removeAllListeners('focus');
                pomodoroWindow.on('focus', () => {
                    const activeTimer = PomodoroTimer.browserWindowTimer;
                    if (activeTimer && activeTimer.isAlwaysOnTopPinned) {
                        try {
                            pomodoroWindow.setAlwaysOnTop(true, "screen-saver");
                        } catch (e) {
                            console.warn('[PomodoroTimer] Failed to restore alwaysOnTop on focus:', e);
                        }
                    }
                });

                pomodoroWindow.removeAllListeners('always-on-top-changed');
                pomodoroWindow.on('always-on-top-changed', (event: any, alwaysOnTopState: boolean) => {
                    const activeTimer = PomodoroTimer.browserWindowTimer;
                    if (activeTimer && activeTimer.isAlwaysOnTopPinned && !alwaysOnTopState) {
                        try {
                            pomodoroWindow.setAlwaysOnTop(true, "screen-saver");
                        } catch (e) { }
                    }
                });

                pomodoroWindow.removeAllListeners('moved');
                pomodoroWindow.on('moved', () => {
                    if (!pomodoroWindow || pomodoroWindow.isDestroyed() || this.isDocked || pomodoroWindow.isFullScreen()) return;
                    try {
                        const bounds = pomodoroWindow.getBounds();
                        if (this.isMiniMode) {
                            this.miniWindowBounds = {
                                x: bounds.x,
                                y: bounds.y,
                                width: bounds.width,
                                height: bounds.height
                            };
                        } else {
                            this.normalWindowBounds = {
                                x: bounds.x,
                                y: bounds.y,
                                width: 240,
                                height: 235
                            };
                        }
                    } catch (e) { }
                });
            } catch (err) {
                console.warn('[PomodoroTimer] Failed to register window focus/always-on-top/moved listeners:', err);
            }

            ipcMain?.on(actionChannel, actionHandler);
            ipcMain?.on(controlChannel, controlHandler);

            pomodoroWindow.once('ready-to-show', () => {
                pomodoroWindow.show();

                // 在 ready-to-show 时立即恢复背景音频（比 setTimeout 更快，减少音频中断）
                if (!this.isBackgroundAudioMuted && this.isRunning && !this.isPaused) {
                    let src = '';
                    let vol = this.workVolume;
                    if (this.isWorkPhase) { src = this.settings.workSound; vol = this.workVolume; }
                    else if (this.isLongBreak) { src = this.settings.longBreakSound; vol = this.longBreakVolume; }
                    else { src = this.settings.breakSound; vol = this.breakVolume; }

                    if (src) {
                        // 极短延迟确保 DOM 完全就绪，然后立即播放
                        setTimeout(async () => {
                            await this.playSoundInBrowserWindow(src, { loop: true, volume: vol });
                        }, 50);
                    }
                }

                // 如果继承了迷你模式状态，应用迷你模式设置
                if (this.isMiniMode) {
                    console.log("[PomodoroTimer] Applying inherited mini mode settings");
                    this.applyMiniWindowBounds(pomodoroWindow, this.inheritedWindowBounds || pomodoroWindow.getBounds());

                    // 添加迷你模式样式
                    setTimeout(() => {
                        if (pomodoroWindow && !pomodoroWindow.isDestroyed()) {
                            pomodoroWindow.webContents.executeJavaScript(`
document.body.classList.add('mini-mode');
document.body.classList.remove('docked-mode');
`).catch((e: any) => console.error("[PomodoroTimer] Failed to apply mini mode styles:", e));
                        }
                    }, 100);
                } else if (this.isDocked) { // 吸附模式下的鼠标穿透处理
                    this.setupDockedMouseEvents(pomodoroWindow);
                }

                // 渲染完毕后推送当前状态
                const self = this;
                setTimeout(() => {
                    if (pomodoroWindow && !pomodoroWindow.isDestroyed()) {
                        self.updateBrowserWindowDisplay(pomodoroWindow);
                        self.updateStatsDisplay();
                    }
                }, 200);
            });

            pomodoroWindow.on('closed', () => {
                // 移除IPC监听器（无论是否在重建，都要清理旧窗口的监听器）
                ipcMain?.removeListener(actionChannel, actionHandler);
                ipcMain?.removeListener(controlChannel, controlHandler);

                // 清理静态变量引用
                if (PomodoroTimer.browserWindowInstance === pomodoroWindow) {
                    PomodoroTimer.browserWindowInstance = null;
                }

                // 如果是窗口重建（吸附模式切换），不要杀死计时器和音频状态
                if (this.isRecreatingWindow) {
                    console.log("[PomodoroTimer] Rebuilding window; preserving timer and audio state");
                    return;
                }

                this.isWindowClosed = true;
                this.stopAllAudio();
                this.stopRandomRestTimer();
                this.closeRestPopup('scheduled');

                if (PomodoroTimer.browserWindowTimer === this) {
                    PomodoroTimer.browserWindowTimer = null;
                }

                // 清理计时器
                if (this.timer) {
                    clearInterval(this.timer);
                    this.timer = null;
                }
                if (this.autoTransitionTimer) {
                    clearTimeout(this.autoTransitionTimer);
                    this.autoTransitionTimer = null;
                }

                this.detachAudioUnlockListeners();
            });

            // 监听窗口销毁事件（在系统休眠恢复等情况下可能先于closed事件触发）
            pomodoroWindow.on('destroyed', () => {
                // 移除IPC监听器
                ipcMain?.removeListener(actionChannel, actionHandler);
                ipcMain?.removeListener(controlChannel, controlHandler);

                // 清理静态变量引用
                if (PomodoroTimer.browserWindowInstance === pomodoroWindow) {
                    PomodoroTimer.browserWindowInstance = null;
                }

                // 如果是窗口重建（吸附模式切换），不要杀死计时器和音频状态
                if (this.isRecreatingWindow) {
                    console.log("[PomodoroTimer] Rebuilding window (destroyed event); preserving timer and audio state");
                    return;
                }

                console.warn('[PomodoroTimer] BrowserWindow was destroyed unexpectedly');
                this.isWindowClosed = true;
                this.stopAllAudio();
                this.stopRandomRestTimer();
                this.closeRestPopup('scheduled');

                if (PomodoroTimer.browserWindowTimer === this) {
                    PomodoroTimer.browserWindowTimer = null;
                }

                // 清理计时器
                if (this.timer) {
                    clearInterval(this.timer);
                    this.timer = null;
                }
                if (this.autoTransitionTimer) {
                    clearTimeout(this.autoTransitionTimer);
                    this.autoTransitionTimer = null;
                }

                this.detachAudioUnlockListeners();
            });

        } catch (error) {
            console.error("Failed to create pomodoro window:", error);
            throw error;
        }
    }

    public async showFloatingWindow(): Promise<boolean> {
        await this.componentsReady;
        if (this.isTabMode || !this.isWindowActive() || this.isStandaloneWindow()) return false;
        this.container.hidden = false;
        if (this.container.style.display === 'none') this.container.style.display = '';
        if (this.container.style.visibility === 'hidden') this.container.style.visibility = '';
        if (this.isDocked) this.exitDOMWindowDock();
        if (this.isMinimized) this.restore();
        this.ensureDomContainerWithinBounds(8);
        const siyuan = (window as any).siyuan;
        if (siyuan) {
            siyuan.zIndex = Math.max(20, Number(siyuan.zIndex) || 0) + 1;
            this.container.style.zIndex = String(siyuan.zIndex);
        }
        return true;
    }

    public isStandaloneWindow(): boolean {
        const win = this.container as any;
        return !this.isTabMode && !this.isWindowClosed &&
            typeof win?.isDestroyed === 'function' && !win.isDestroyed();
    }

    public static async toggleExistingStandaloneWindow(plugin: any): Promise<boolean> {
        const win = await PomodoroTimer.scanForOrphanedWindow(plugin);
        if (!win || win.isDestroyed()) return false;
        // 最小化的窗口在 Electron 中仍可能被认为可见，先处理恢复。
        if (win.isMinimized()) {
            win.restore();
            win.show();
            win.focus();
        } else if (win.isVisible()) {
            win.hide();
        } else {
            win.show();
            win.focus();
        }
        return true;
    }

    public static async recoverOrphanedWindow(plugin: any, settings: any): Promise<PomodoroTimer | null> {
        // Scan first, BEFORE creating any instance to avoid side effects (like opening a new window)
        const win = await PomodoroTimer.scanForOrphanedWindow(plugin);

        if (win) {
            console.log('[PomodoroTimer] Found orphan during recovery scan', win.id);

            let recoveredReminder = { id: 'recovered', title: 'Recovering...' };
            let recoveredState = null;

            // Try to recover state BEFORE creating the instance
            try {
                recoveredState = await win.webContents.executeJavaScript('window.localState');
                if (recoveredState) {
                    if (recoveredState.reminderTitle) recoveredReminder.title = recoveredState.reminderTitle;
                    if (recoveredState.reminderId) recoveredReminder.id = recoveredState.reminderId;
                    if (recoveredState.blockId) (recoveredReminder as any).blockId = recoveredState.blockId;
                }
            } catch (e) {
                console.warn('[PomodoroTimer] Failed to pre-recover state', e);
            }

            // Create timer with potentially recovered info, PASSING THE FOUND WINDOW
            const timer = new PomodoroTimer(recoveredReminder, settings, false, null, plugin, undefined, win);

            // Apply full state if available
            if (recoveredState) {
                timer.isRunning = recoveredState.isRunning;
                timer.isPaused = recoveredState.isPaused;
                timer.isWorkPhase = recoveredState.isWorkPhase;
                timer.isLongBreak = recoveredState.isLongBreak;
                timer.isCountUp = recoveredState.isCountUp;

                timer.timeLeft = recoveredState.timeLeft || 0;
                timer.timeElapsed = recoveredState.timeElapsed || 0;
                timer.breakTimeLeft = recoveredState.breakTimeLeft || 0;
                timer.totalTime = recoveredState.totalTime || 0;

                timer.completedPomodoros = recoveredState.completedPomodoros || 0;
                timer.startTime = recoveredState.startTime || Date.now();
                timer.phaseStartTime = recoveredState.phaseStartTime || recoveredState.startTime || timer.startTime || 0;
                timer.activeWorkSessionId = recoveredState.activeWorkSessionId || null;
                timer.activeWorkSessionStartTime = recoveredState.activeWorkSessionStartTime || timer.phaseStartTime || 0;
                timer.pausedTime = recoveredState.pausedTime || 0;
                timer.currentPhaseOriginalDuration = recoveredState.currentPhaseOriginalDuration || settings.workDuration;

                // Restore Reminder/Block IDs explicitly
                if (recoveredState.reminderId) timer.reminder.id = recoveredState.reminderId;
                if (recoveredState.blockId) timer.reminder.blockId = recoveredState.blockId;
                if (recoveredState.reminderUrl) timer.reminder.url = recoveredState.reminderUrl;
                if (recoveredState.isBlockPomodoro) timer.reminder.isBlockPomodoro = true;
                await timer.restoreHabitFocusTarget();

                // Restore random notification state
                timer.randomRestEnabled = recoveredState.randomRestEnabled || false;
                timer.randomRestCount = recoveredState.randomRestCount || 0;
                if (recoveredState.randomRestNextTriggerTime) {
                    timer.randomRestNextTriggerTime = recoveredState.randomRestNextTriggerTime;
                }

                // Resume logic loop if needed
                if (timer.isRunning && !timer.isPaused) {
                    if (timer.isWorkPhase && !timer.activeWorkSessionId) {
                        void timer.ensureActiveWorkSessionStarted(timer.activeWorkSessionStartTime || timer.phaseStartTime || Date.now());
                    }
                    timer.startTickLoop();
                    // FIX: 恢复随机微休息定时器（如果启用且在工作阶段）
                    if (timer.randomRestEnabled && timer.isWorkPhase) {
                        timer.startRandomRestTimer(true);
                    }
                } else {
                    // If paused or stopped, ensure UI reflects it
                }

                // Try to recover mode (docked/mini) from DOM classes
                try {
                    const classes: string = await win.webContents.executeJavaScript('Array.from(document.body.classList).join(" ")');
                    if (classes && typeof classes === 'string') {
                        (timer as any).isDocked = classes.includes('docked-mode');
                        (timer as any).isMiniMode = classes.includes('mini-mode');
                    }
                } catch (err) {
                    console.warn('[PomodoroTimer] Failed to detect window mode during recovery', err);
                }

                // Try to recover pin state from window.isPinned
                try {
                    const pinned: boolean = await win.webContents.executeJavaScript('window.isPinned !== false');
                    (timer as any).isAlwaysOnTopPinned = pinned;
                    if (pinned) {
                        win.setAlwaysOnTop(true, "screen-saver");
                    }
                } catch (err) {
                    console.warn('[PomodoroTimer] Failed to detect window pin state during recovery', err);
                }

                // FIX: 如果恢复为吸附模式，需要设置鼠标穿透
                if (timer.isDocked) {
                    console.log("[PomodoroTimer] Restoring docked mode and enabling mouse passthrough");
                    timer.setupDockedMouseEvents(win);
                }

                // Force UI update to match the restored state immediately
                await timer.refreshRecoveredBrowserWindow(win);
            }

            return timer;
        }
        return null;
    }

    private async restoreHabitFocusTarget(): Promise<void> {
        if (!this.isHabitFocusTarget() || !this.plugin) return;
        const targetId = this.reminder.id;
        try {
            const habits = await this.plugin.loadHabitData();
            if (this.reminder.id === targetId && habits?.[targetId]) {
                this.reminder = { ...this.reminder, ...habits[targetId] };
            }
        } catch (error) {
            console.warn('Failed to restore the pomodoro habit target:', error);
        }
    }

    private async refreshRecoveredBrowserWindow(win: any): Promise<void> {
        try {
            const controls = await win.webContents.executeJavaScript(`(() => {
                return {
                    hasCurrentTitle: !!document.querySelector('.pomodoro-focus-target > .pomodoro-event-title')
                        && !document.querySelector('.pomodoro-clear-target'),
                    isMiniMode: document.body.classList.contains('mini-mode'),
                    isDocked: document.body.classList.contains('docked-mode')
                };
            })()`);
            if (!controls.hasCurrentTitle) {
                this.isMiniMode = controls.isMiniMode;
                this.isDocked = controls.isDocked;
                await this.updateBrowserWindowContent(win, true);
                return;
            }
        } catch (error) {
            console.warn('Failed to check the recovered pomodoro window controls:', error);
        }
        this.updateBrowserWindowDisplay(win);
    }

    private static async scanForOrphanedWindow(plugin?: any): Promise<any> {
        try {
            let remote: any;
            try { remote = (window as any).require('@electron/remote'); }
            catch (e) { try { remote = (window as any).require('electron').remote; } catch (e2) { } }
            if (!remote) return null;

            const workspaceDir = plugin?.getWorkspaceDir?.() || '';
            const wins = remote.BrowserWindow.getAllWindows();
            for (const win of wins) {
                if (win.isDestroyed()) continue;
                try {
                    // Method 1: Check injected flag
                    let isPomodoro = await win.webContents.executeJavaScript('window.isPomodoroWindow === true').catch(() => false);

                    // Method 2: Check window title (fallback)
                    if (!isPomodoro) {
                        try {
                            const title = win.getTitle();
                            if (title === 'Pomodoro Timer') {
                                isPomodoro = true;
                            }
                        } catch (e) { }
                    }

                    if (isPomodoro && await PomodoroTimer.isWindowFromWorkspace(win, workspaceDir)) {
                        return win;
                    }
                } catch (e) { }
            }
        } catch (e) { }
        return null;
    }

    private async findAndAttachOrphanedWindow() {
        if (this.isTabMode) return;

        if (PomodoroTimer.browserWindowInstance) return;

        try {
            const win = await PomodoroTimer.scanForOrphanedWindow(this.plugin);
            if (win) {
                if (PomodoroTimer.browserWindowInstance === win) return;

                console.log('[PomodoroTimer] Found orphaned window, attaching...', win.id);

                // 1. Recover State FROM the window
                try {
                    const recoveredState = await win.webContents.executeJavaScript('window.localState');
                    console.log('[PomodoroTimer] Recovered state:', recoveredState);

                    if (recoveredState) {
                        this.isRunning = recoveredState.isRunning;
                        this.isPaused = recoveredState.isPaused;
                        this.isWorkPhase = recoveredState.isWorkPhase;
                        this.isLongBreak = recoveredState.isLongBreak;
                        this.isCountUp = recoveredState.isCountUp;
                        this.timeLeft = recoveredState.timeLeft;
                        this.timeElapsed = recoveredState.timeElapsed;
                        this.breakTimeLeft = recoveredState.breakTimeLeft || 0;
                        this.totalTime = recoveredState.totalTime;
                        this.completedPomodoros = recoveredState.completedPomodoros || 0;
                        this.startTime = recoveredState.startTime || 0;
                        this.phaseStartTime = recoveredState.phaseStartTime || recoveredState.startTime || this.startTime || 0;
                        this.activeWorkSessionId = recoveredState.activeWorkSessionId || null;
                        this.activeWorkSessionStartTime = recoveredState.activeWorkSessionStartTime || this.phaseStartTime || 0;
                        this.pausedTime = recoveredState.pausedTime || 0;
                        this.currentPhaseOriginalDuration = recoveredState.currentPhaseOriginalDuration || this.settings.workDuration;

                        // Restore random notification state
                        this.randomRestEnabled = recoveredState.randomRestEnabled || false;
                        this.randomRestCount = recoveredState.randomRestCount || 0;

                        // Restore alwaysOnTop pin state
                        try {
                            const pinned = await win.webContents.executeJavaScript('window.isPinned !== false');
                            this.isAlwaysOnTopPinned = pinned;
                            if (pinned) {
                                win.setAlwaysOnTop(true, "screen-saver");
                            }
                        } catch (e) {
                            this.isAlwaysOnTopPinned = true;
                        }

                        if (recoveredState.reminderTitle) {
                            this.reminder.title = recoveredState.reminderTitle;
                        }
                        if (recoveredState.reminderId) {
                            this.reminder.id = recoveredState.reminderId;
                        }
                        if (recoveredState.blockId) {
                            this.reminder.blockId = recoveredState.blockId;
                        }
                        if (recoveredState.reminderUrl) this.reminder.url = recoveredState.reminderUrl;
                        if (recoveredState.isBlockPomodoro) this.reminder.isBlockPomodoro = true;
                        await this.restoreHabitFocusTarget();

                        if (this.isRunning && this.isWorkPhase && !this.activeWorkSessionId) {
                            void this.ensureActiveWorkSessionStarted(this.activeWorkSessionStartTime || this.phaseStartTime || Date.now());
                        }
                    }
                } catch (e) {
                    console.warn('[PomodoroTimer] Failed to extract state from orphaned window', e);
                }

                PomodoroTimer.browserWindowInstance = win;
                this.windowModeInitialized = true;
                this.container = win;
                PomodoroTimer.browserWindowTimer = this;

                this.registerIPCListeners(win);

                await this.refreshRecoveredBrowserWindow(win);

                if (this.isRunning && !this.isPaused) {
                    this.startTickLoop();
                    // FIX: 恢复随机微休息定时器（如果启用且在工作阶段）
                    // 孤儿窗口接管恢复：保留已计算的随机触发时间，不重新随机
                    if (this.randomRestEnabled && this.isWorkPhase) {
                        this.startRandomRestTimer(true);
                    }
                }
            }
        } catch (e) {
            console.error('Error scanning for orphaned windows:', e);
        }
    }

    private startTickLoop() {
        if (this.timer) clearInterval(this.timer);
        this.timer = window.setInterval(() => {
            this.reconcileTimerState(false);
        }, 500);
    }

    private registerIPCListeners(pomodoroWindow: any) {
        if (!pomodoroWindow || pomodoroWindow.isDestroyed()) return;

        try {
            this.disableBrowserWindowMaximize(pomodoroWindow);
            const electronReq = (window as any).require;
            const remote = electronReq?.('@electron/remote') || electronReq?.('electron')?.remote;
            const ipcMain = remote?.ipcMain;

            if (!ipcMain) return;

            const actionChannel = `pomodoro-action-${pomodoroWindow.id}`;
            const controlChannel = `pomodoro-control-${pomodoroWindow.id}`;

            // Remove old listeners just in case
            ipcMain.removeAllListeners(actionChannel);
            ipcMain.removeAllListeners(controlChannel);

            let screen: any = null;
            try {
                screen = remote?.screen;
            } catch (e) { }

            const actionHandler = (_event: any, method: string, ...args: any[]) => {
                this.callMethod(method, ...args);
            };

            const controlHandler = (_event: any, action: string, pinState?: boolean) => {
                switch (action) {
                    case 'pin':
                        this.isAlwaysOnTopPinned = !!pinState;
                        if (this.isAlwaysOnTopPinned) {
                            pomodoroWindow.setAlwaysOnTop(true, "screen-saver");
                        } else {
                            pomodoroWindow.setAlwaysOnTop(false);
                        }
                        break;
                    case 'minimize':
                        pomodoroWindow.minimize();
                        break;
                    case 'close':
                        void this.handleClose();
                        break;
                    case 'toggleMiniMode':
                        this.toggleBrowserWindowMiniMode(pomodoroWindow);
                        break;
                    case 'toggleDock':
                        this.toggleBrowserWindowDock(pomodoroWindow, screen);
                        break;
                    case 'restoreFromDocked':
                        this.restoreFromDocked(pomodoroWindow, screen);
                        break;
                    default:
                        break;
                }
            };

            // Register focus and always-on-top-changed listeners to ensure it stays topmost if pinned
            try {
                pomodoroWindow.removeAllListeners('focus');
                pomodoroWindow.on('focus', () => {
                    const activeTimer = PomodoroTimer.browserWindowTimer;
                    if (activeTimer && activeTimer.isAlwaysOnTopPinned) {
                        try {
                            pomodoroWindow.setAlwaysOnTop(true, "screen-saver");
                        } catch (e) {
                            console.warn('[PomodoroTimer] Failed to restore alwaysOnTop on focus:', e);
                        }
                    }
                });

                pomodoroWindow.removeAllListeners('always-on-top-changed');
                pomodoroWindow.on('always-on-top-changed', (event: any, alwaysOnTopState: boolean) => {
                    const activeTimer = PomodoroTimer.browserWindowTimer;
                    if (activeTimer && activeTimer.isAlwaysOnTopPinned && !alwaysOnTopState) {
                        try {
                            pomodoroWindow.setAlwaysOnTop(true, "screen-saver");
                        } catch (e) { }
                    }
                });

                // 恢复孤儿窗口后也要把移动位置写回新实例，避免继续引用旧插件实例。
                pomodoroWindow.removeAllListeners('moved');
                pomodoroWindow.on('moved', () => {
                    if (!pomodoroWindow || pomodoroWindow.isDestroyed() || this.isDocked || pomodoroWindow.isFullScreen()) return;
                    try {
                        const bounds = pomodoroWindow.getBounds();
                        if (this.isMiniMode) {
                            this.miniWindowBounds = {
                                x: bounds.x,
                                y: bounds.y,
                                width: bounds.width,
                                height: bounds.height
                            };
                        } else {
                            this.normalWindowBounds = {
                                x: bounds.x,
                                y: bounds.y,
                                width: 240,
                                height: 235
                            };
                        }
                    } catch (e) { }
                });
            } catch (err) {
                console.warn('[PomodoroTimer] Failed to register window state listeners in registerIPCListeners:', err);
            }

            ipcMain.on(actionChannel, actionHandler);
            ipcMain.on(controlChannel, controlHandler);

            // 恢复后的窗口关闭时，清理的必须是新实例，而不是重载前的旧实例。
            let windowDisposed = false;
            const handleWindowDisposed = () => {
                if (windowDisposed) return;
                windowDisposed = true;

                ipcMain.removeListener(actionChannel, actionHandler);
                ipcMain.removeListener(controlChannel, controlHandler);
                if (PomodoroTimer.browserWindowInstance === pomodoroWindow) {
                    PomodoroTimer.browserWindowInstance = null;
                }
                if (PomodoroTimer.browserWindowTimer === this) {
                    PomodoroTimer.browserWindowTimer = null;
                }

                this.isWindowClosed = true;
                this.stopAllAudio();
                this.stopRandomRestTimer();
                this.closeRestPopup('scheduled');
                if (this.timer) {
                    clearInterval(this.timer);
                    this.timer = null;
                }
                if (this.autoTransitionTimer) {
                    clearTimeout(this.autoTransitionTimer);
                    this.autoTransitionTimer = null;
                }
                this.detachAudioUnlockListeners();
            };
            pomodoroWindow.once('closed', handleWindowDisposed);
            pomodoroWindow.once('destroyed', handleWindowDisposed);

            // 在吸附模式下启用鼠标可以穿透透明区域（仅进度条响应鼠标）
            // FIX: 恢复孤儿窗口时也需要设置鼠标穿透
            if (this.isDocked && pomodoroWindow && !pomodoroWindow.isDestroyed()) {
                this.setupDockedMouseEvents(pomodoroWindow);
            }

        } catch (e) {
            console.error('Error registering IPC listeners:', e);
        }
    }

    /**
     * 设置吸附模式下的鼠标穿透事件
     * 使窗口透明区域鼠标穿透，仅进度条响应鼠标
     */
    private setupDockedMouseEvents(pomodoroWindow: any) {
        if (!pomodoroWindow || pomodoroWindow.isDestroyed()) return;

        try {
            const electronReq = (window as any).require;
            const remote = electronReq?.('@electron/remote') || electronReq?.('electron')?.remote;
            const ipcMain = remote?.ipcMain;

            if (!ipcMain) {
                console.warn('[PomodoroTimer] ipcMain not available');
                return;
            }

            const mouseEventsChannel = `pomodoro-mouse-${pomodoroWindow.id}`;

            // 先移除旧监听器，避免重复
            ipcMain.removeAllListeners(mouseEventsChannel);

            const mouseHandler = (_event: any, ignore: boolean) => {
                if (pomodoroWindow && !pomodoroWindow.isDestroyed()) {
                    try {
                        if (ignore) {
                            pomodoroWindow.setIgnoreMouseEvents(true, { forward: true });
                        } else {
                            pomodoroWindow.setIgnoreMouseEvents(false);
                        }
                    } catch (e) {
                        console.warn('[PomodoroTimer] setIgnoreMouseEvents failed', e);
                    }
                }
            };

            ipcMain.on(mouseEventsChannel, mouseHandler);

            // 注入鼠标事件监听脚本
            pomodoroWindow.webContents.executeJavaScript(`
                (function() {
                    try {
                        const ipc = window.require('electron').ipcRenderer;
                        const channel = '${mouseEventsChannel}';
                        const bar = document.querySelector('.progress-bar-container');
                        
                        if (!bar) {
                            console.error('[PomodoroTimer] Progress bar container not found');
                            return;
                        }
                        
                        // 移除旧的事件监听器（如果存在）
                        bar.onmouseenter = null;
                        bar.onmouseleave = null;
                        
                        bar.addEventListener('mouseenter', () => {
                            console.log('[PomodoroTimer] Mouse entered progress bar');
                            ipc.send(channel, false); // 不忽略鼠标（捕获点击）
                        });
                        bar.addEventListener('mouseleave', () => {
                            console.log('[PomodoroTimer] Mouse left progress bar');
                            ipc.send(channel, true); // 忽略鼠标（穿透）
                        });
                        
                        // 检查鼠标是否已经在进度条上
                        const rect = bar.getBoundingClientRect();
                        const isMouseOver = document.elementFromPoint(rect.left + rect.width/2, rect.top + rect.height/2) === bar;
                        
                        if (isMouseOver) {
                            console.log('[PomodoroTimer] Mouse already over progress bar');
                            ipc.send(channel, false);
                        } else {
                            // 默认设置为穿透
                            ipc.send(channel, true);
                        }
                    } catch (e) {
                        console.error('[PomodoroTimer] Error in mouse events script:', e);
                    }
                })();
            `).catch((e: any) => console.error('[PomodoroTimer] Failed to inject mouse events script', e));

            // 确保清理函数移除这个监听器
            const cleanup = () => {
                ipcMain?.removeListener(mouseEventsChannel, mouseHandler);
            };
            pomodoroWindow.once('closed', cleanup);
            pomodoroWindow.once('destroyed', cleanup);
        } catch (e) {
            console.error('[PomodoroTimer] setupDockedMouseEvents error:', e);
        }
    }

    private generateBrowserWindowHTML(
        actionChannel: string,
        controlChannel: string,
        currentState: any,
        timeStr: string,
        statusText: string,
        todayTimeStr: string,
        weekTimeStr: string,
        bgColor: string,
        textColor: string,
        surfaceColor: string,
        borderColor: string,
        hoverColor: string,
        backgroundLightColor: string,
        reminderTitle: string,
        isBackgroundAudioMuted: boolean,
        randomRestEnabled: boolean,
        randomRestCount: number,
        successColor: string,
        dailyFocusGoal: number,
        fontFamily: string,
        fontFaceCss: string,
        miniModeTitle?: string,
        dockModeTitle?: string
    ): string {
        // 设置默认值
        miniModeTitle = miniModeTitle || (i18n('miniMode') || '迷你模式');
        dockModeTitle = dockModeTitle || (i18n('dockToEdge') || '吸附到屏幕边缘');

        // 计算初始状态图标
        let initialStatusIcon = '🍅';
        if (!currentState.isWorkPhase) {
            initialStatusIcon = currentState.isLongBreak ? '🧘' : '🍵';
        } else {
            initialStatusIcon = currentState.isCountUp ? '⏱' : '🍅';
        }
        const miniStyle = this.getMiniWindowStyle();
        const styleMap = {
            ring: 'mini-style-ring',
            horizontal: 'mini-style-bar',
            minimal: 'mini-style-minimal'
        };
        const initialStyleClass = styleMap[miniStyle] || 'mini-style-ring';
        const switchToCountdownText = i18n('switchToCountdown') || '切换到倒计时';
        const switchToCountUpText = i18n('switchToCountUp') || '切换到正计时';
        const workText = i18n('pomodoroWork') || '工作时间';
        const shortBreakText = i18n('pomodoroBreak') || '短时休息';
        const longBreakText = i18n('pomodoroLongBreak') || '长时休息';
        const unnamedNoteText = i18n('unnamedNote') || '未命名笔记';
        const escapeHtml = (value: string) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;'
        }[char] || char));
        const displayReminderTitle = reminderTitle || unnamedNoteText;
        const safeReminderTitle = escapeHtml(displayReminderTitle);
        const unnamedNoteTextJson = JSON.stringify(unnamedNoteText);

        return `<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <title>Pomodoro Timer</title>
    <script>window.isPomodoroWindow = true;</script>
    <style>
        ${fontFaceCss}
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
            background: ${this.isDocked ? 'transparent !important' : bgColor};
            color: ${textColor};
            font-family: ${fontFamily};
            overflow: hidden;
            user-select: none;
            height: 100vh;
            display: flex;
            flex-direction: column;
            min-width: 1px !important;
        }
        .custom-titlebar {
            -webkit-app-region: drag;
            padding: 6px;
            border-bottom: 1px solid ${borderColor};
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 8px;
            min-width: 0;
        }
        .titlebar-left, .titlebar-buttons { display: flex; align-items: center; gap: 4px; min-width: 0; }
        .titlebar-left { flex: 1 1 auto; overflow: visible; }
        .titlebar-buttons { flex: 0 0 auto; }
        .titlebar-btn {
            -webkit-app-region: no-drag;
            background: none;
            border: none;
            color: ${textColor};
            font-family: inherit;
            cursor: pointer;
            padding: 4px;
            border-radius: 4px;
            font-size: clamp(12px, 3vmin, 2.4vh);
            opacity: 0.7;
            transition: all 0.2s;
        }
        .titlebar-btn:hover { opacity: 1; background: ${hoverColor}; }
        .titlebar-btn.close-btn:hover { background: #e81123; color: white; }
        .pin-btn.active { opacity: 1 !important; background: ${hoverColor} !important;  }
        body.normal-compact-titlebar .custom-titlebar {
            padding: 4px;
            gap: 4px;
        }
        body.normal-compact-titlebar .titlebar-left,
        body.normal-compact-titlebar .titlebar-buttons {
            gap: 2px;
        }
        body.normal-compact-titlebar .titlebar-btn {
            padding: 2px;
            font-size: clamp(11px, 2.5vmin, 2vh);
        }
        body.normal-hide-left-buttons .titlebar-left {
            display: none;
        }
        .switch-container {
            position: relative;
            -webkit-app-region: no-drag;
            overflow: visible;
            flex-shrink: 0;
        }
        /* Electron 拖拽区域不会触发点击；菜单展开时允许空白处接收关闭事件。 */
        body.volume-menu-open,
        body.volume-menu-open * {
            -webkit-app-region: no-drag !important;
        }
        .volume-menu {
            -webkit-app-region: no-drag;
            position: fixed;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            background: ${bgColor};
            border: 1px solid ${borderColor};
            border-radius: 10px;
            box-shadow: 0 8px 24px rgba(0, 0, 0, 0.2);
            z-index: 10000;
            display: none;
            align-items: center;
            gap: 10px;
            padding: 12px;
            width: 220px;
            max-width: calc(100vw - 16px);
            pointer-events: auto;
        }
        .volume-menu.show { display: flex; }
        .volume-menu-controls { display: flex; flex-direction: column; gap: 10px; flex: 1; min-width: 0; }
        .volume-mute-btn {
            -webkit-app-region: no-drag;
            flex-shrink: 0;
            width: 28px;
            height: 28px;
            border: none;
            border-radius: 6px;
            background: ${surfaceColor};
            color: ${textColor};
            font-size: 16px;
            cursor: pointer;
        }
        .volume-mute-btn:hover { background: ${hoverColor}; }
        .volume-menu-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            color: ${textColor};
            font-size: 13px;
            font-weight: 500;
        }
        .volume-percent {
            color: ${textColor};
            font-size: 13px;
            min-width: 40px;
            text-align: right;
            font-variant-numeric: tabular-nums;
        }
        .volume-slider {
            -webkit-app-region: no-drag;
            width: 100%;
            height: 5px;
            background: ${backgroundLightColor};
            border-radius: 3px;
            outline: none;
            cursor: pointer !important;
            -webkit-appearance: none;
            appearance: none;
            pointer-events: auto;
        }
        .volume-slider::-webkit-slider-thumb {
            -webkit-appearance: none;
            appearance: none;
            width: 16px;
            height: 16px;
            border-radius: 50%;
            background: #4CAF50;
            cursor: pointer !important;
            border: none;
            box-shadow: 0 1px 4px rgba(0, 0, 0, 0.25);
        }
        .volume-slider::-moz-range-thumb {
            width: 16px;
            height: 16px;
            border-radius: 50%;
            background: #4CAF50;
            cursor: pointer !important;
            border: none;
            box-shadow: 0 1px 4px rgba(0, 0, 0, 0.25);
        }
        .pomodoro-content {
            flex: 1;
            padding: 0 16px 6px;
            display: flex;
            flex-direction: column;
        }
        .pomodoro-focus-target {
            -webkit-app-region: no-drag;
            position: relative;
            display: flex;
            align-items: center;
            min-width: 0;
            margin-bottom: 5px;
        }
        .pomodoro-event-title {
            flex: 1;
            min-width: 0;
            font-size: clamp(12px, 3vmin, 5vh);
            font-weight: 600;
            text-align: center;
            border-radius: 6px;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            cursor: pointer;
            padding: 4px 8px;
            transition: all 0.2s;
        }
        .pomodoro-event-title:hover { background: ${hoverColor}; border-color: #4CAF50; }
        .pomodoro-main-container { -webkit-app-region: drag; display: flex; align-items: center; justify-content: center; gap: var(--normal-gap); margin-bottom: 10px; flex: 1; min-height: 0; }
        .progress-container { -webkit-app-region: drag; position: relative; width: var(--normal-ring-size); height: var(--normal-ring-size); flex-shrink: 0; min-width: 0; min-height: 0; }
        .progress-ring { width: 100%; height: 100%; transform: rotate(-90deg); }
        .progress-ring-bg { fill: none; stroke: ${backgroundLightColor}; stroke-width: 6; opacity: 0.3; }
        .progress-ring-circle {
            fill: none;
            stroke: #FF6B6B;
            stroke-width: 6;
            stroke-linecap: round;
            stroke-dasharray: 226.19;
            stroke-dashoffset: 226.19;
            transition: stroke-dashoffset 0.5s ease, stroke 0.3s ease;
        }
        .center-content {
            -webkit-app-region: no-drag;
            position: absolute;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            display: flex;
            align-items: center;
            justify-content: center;
            width: 75%;
            height: 75%;
        }
        .pomodoro-status-icon {
            font-size: clamp(14px, 10vmin, 8vh);
            transition: opacity 0.2s;
            position: absolute;
            z-index: 1;
        }
        .control-buttons {
            display: flex;
            gap: 4px;
            position: absolute;
            z-index: 2;
            opacity: 0;
            transition: opacity 0.2s;
        }
        .progress-container:hover .control-buttons { opacity: 1; }
        .progress-container:hover .pomodoro-status-icon { opacity: 0.3; }
        /* mini 模式下：只有悬浮到 emoji 上才显示按钮，圆环中间空白可拖动 */
        body.mini-mode .center-content {
            -webkit-app-region: drag;
            cursor: move;
        }
        body.mini-mode .pomodoro-status-icon:hover ~ .control-buttons,
        body.mini-mode .control-buttons:hover {
            opacity: 1;
        }
        body.mini-mode .pomodoro-status-icon:hover {
            opacity: 0.3;
        }
        .circle-control-btn {
            background: rgba(255, 255, 255, 0.9);
            border: none;
            cursor: pointer;
            font-size: clamp(16px, 9vmin, 6vh);
            color: #333;
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            width: clamp(32px, 16vmin, 11vh);
            height: clamp(32px, 16vmin, 11vh);
            box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
            transition: all 0.2s;
        }
        .circle-control-btn:hover { transform: scale(1.1); }
        .time-info { -webkit-app-region: no-drag; display: flex; flex-direction: column; gap: 4px; min-width: 0; flex: 0 1 auto; }
        .pomodoro-status {
            font-size: var(--normal-status-size);
            opacity: 0.7;
            font-weight: 500;
            text-transform: uppercase;
            letter-spacing: 0.5px;
        }
        .pomodoro-time {
            font-size: var(--normal-time-size);
            font-weight: 700;
            font-variant-numeric: tabular-nums;
            line-height: 1.2;
            cursor: pointer;
            border-radius: 4px;
            padding: 2px 4px;
            transition: background 0.2s;
            font-family: 'SF Mono', Monaco, 'Cascadia Code', monospace;
            max-width: min(40vw, calc(100vw - var(--normal-ring-size) - 56px));
            text-align: center;
        }
        .pomodoro-time:hover { background: ${hoverColor}; }
        .pomodoro-count {
            font-size: var(--normal-count-size);
            opacity: 0.7;
            display: flex;
            align-items: center;
            gap: 4px;
        }
        .pomodoro-count span:nth-child(2), #randomCount { font-weight: 600; }
        .pomodoro-dice { margin-left: 8px; font-size: var(--normal-count-size); opacity: 0.9; }
        .pomodoro-stats {
            display: flex;
            justify-content: space-between;
            padding: 12px;
            background: ${surfaceColor};
            border-radius: 8px;
            flex-shrink: 0;
        }
        .stat-item { flex: 1; text-align: center; padding: 0 8px; cursor: pointer; transition: opacity 0.2s; }
        .stat-item:hover { opacity: 0.85; }
        .stat-item:first-child { border-right: 1px solid ${borderColor}; }
        .stat-label { font-size: var(--normal-stat-label-size); opacity: 0.7; margin-bottom: 4px; }
        .stat-value { font-size: var(--normal-stat-value-size); font-weight: 600; color: #FF6B6B; }
        body.normal-hide-time .time-info { display: none; }
        body.normal-hide-time .pomodoro-main-container { justify-content: center; gap: 0; }
        body.normal-hide-stats .pomodoro-stats { display: none; }
        
        /* 迷你模式样式 */
        .mini-layout,
        .mini-switch-menu {
            display: none;
        }
        :root {
            --normal-ring-size: clamp(80px, 45vmin, 40vh);
            --normal-gap: clamp(16px, 4vw, 8vw);
            --normal-time-size: clamp(16px, 8vmin, 12vh);
            --normal-status-size: clamp(10px, 2.5vmin, 3vh);
            --normal-count-size: clamp(12px, 3vmin, 2.5vh);
            --normal-stat-label-size: clamp(9px, 2.2vmin, 1.8vh);
            --normal-stat-value-size: clamp(14px, 3.5vmin, 2.8vh);
            --mini-w: 320px;
            --mini-h: 80px;
            --mini-base: 80px;
        }
        .mini-restore-btn,
        .mini-emoji-btn,
        .mini-action-btn,
        .mini-switch-menu {
            -webkit-app-region: no-drag;
        }
        .mini-restore-btn {
            position: absolute;
            top: 10px;
            right: 10px;
            width: 26px;
            height: 26px;
            border: none;
            border-radius: 50%;
            background: var(--b3-theme-primary, #4CAF50);
            color: #fff;
            cursor: pointer;
            display: none;
            align-items: center;
            justify-content: center;
            box-shadow: 0 8px 18px rgba(0, 0, 0, 0.22);
            z-index: 30;
            font-size: 15px;
            transition: transform 0.18s ease, background 0.18s ease;
        }
        .mini-restore-btn:hover {
            background: var(--b3-theme-primary-light, #66BB6A);
            transform: scale(1.06);
        }
        .mini-switch-menu {
            position: absolute;
            top: 54px;
            left: 12px;
            min-width: 150px;
            padding: 6px;
            border-radius: 12px;
            border: 1px solid ${borderColor};
            background: ${surfaceColor};
            box-shadow: 0 18px 36px rgba(15, 23, 42, 0.2);
            flex-direction: column;
            gap: 4px;
            z-index: 40;
        }
        .mini-switch-menu.show {
            display: flex;
        }
        .mini-switch-item {
            border: none;
            background: transparent;
            color: ${textColor};
            font-family: inherit;
            font-size: 12px;
            text-align: left;
            border-radius: 9px;
            padding: 8px 10px;
            cursor: pointer;
            transition: background 0.18s ease;
        }
        .mini-switch-item:hover {
            background: ${hoverColor};
        }
        .mini-emoji-btn {
            border: none;
            background: transparent;
            cursor: pointer;
            display: flex;
            align-items: center;
            justify-content: center;
            color: ${textColor};
        }
        .mini-action-btn {
            border: none;
            background: rgba(255, 255, 255, 0.92);
            color: #2f2f2f;
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            box-shadow: 0 8px 16px rgba(15, 23, 42, 0.12);
            transition: transform 0.18s ease, background 0.18s ease, opacity 0.18s ease;
        }
        .mini-action-btn:hover {
            transform: translateY(-1px);
            background: #fff;
        }
        .mini-action-btn.is-hidden {
            display: none !important;
        }
        .mini-progress-track {
            width: 100%;
            position: relative;
            display: block;
            flex-shrink: 0;
            border-radius: 999px;
            overflow: hidden;
            background: ${backgroundLightColor};
        }
        .mini-progress-fill {
            display: block;
            width: 0%;
            height: 100%;
            border-radius: inherit;
            background: #FF6B6B;
            transition: width 0.3s ease, background-color 0.3s ease;
        }
        .mini-bar-center,
        .mini-bar-actions,
        .mini-minimal-actions,
        .mini-focus-target,
        .mini-task-title {
            display: none;
        }
        body.mini-mode .custom-titlebar { display: none; }
        body.mini-mode .pomodoro-content {
            -webkit-app-region: drag;
            padding: 0;
            display: flex;
            align-items: center;
            justify-content: center;
            cursor: move;
            position: relative;
            width: 100%;
            height: 100%;
        }
        body.mini-mode .mini-restore-btn {
            display: flex;
        }
        body.mini-mode .pomodoro-focus-target,
        body.mini-mode .time-info,
        body.mini-mode .pomodoro-stats {
            display: none;
        }
        body.mini-mode.mini-style-ring .pomodoro-main-container {
            -webkit-app-region: drag;
            margin: 0;
        }
        body.mini-mode.mini-style-ring .progress-container {
            -webkit-app-region: drag;
            width: calc(100vw - 4px);
            height: calc(100vh - 4px);
            max-width: calc(100vh - 4px);
            max-height: calc(100vw - 4px);
            cursor: move;
            overflow: hidden;
        }
        body.mini-mode.mini-style-ring .progress-ring,
        body.mini-mode.mini-style-ring .progress-ring-bg,
        body.mini-mode.mini-style-ring .progress-ring-circle {
            -webkit-app-region: drag;
            pointer-events: none;
        }
        body.mini-mode.mini-style-ring .pomodoro-status-icon {
            -webkit-app-region: no-drag;
            font-size: 35vmin;
            cursor: pointer;
        }
        body.mini-mode.mini-style-ring .control-buttons {
            -webkit-app-region: no-drag;
        }
        body.mini-mode.mini-style-ring .circle-control-btn {
            -webkit-app-region: no-drag;
            width: 45vmin;
            height: 45vmin;
            font-size: 20vmin;
        }
        body.mini-mode.mini-style-ring .mini-restore-btn {
            position: fixed;
            top: 6vh;
            right: 6vw;
            width: clamp(10px, 13vmin, 130px);
            height: clamp(10px, 13vmin, 130px);
            font-size: clamp(8px, 11vmin, 110px);
        }
        body.mini-mode:not(.mini-style-ring) .pomodoro-main-container {
            display: none;
        }
        body.mini-mode:not(.mini-style-ring) .mini-layout {
            display: flex;
            position: relative;
            width: 100%;
            height: 100%;
            padding: 0;
            align-items: center;
            justify-content: center;
            overflow: hidden;
        }
        body.mini-mode.mini-style-bar .mini-card {
            width: 100%;
            height: 100%;
            box-sizing: border-box;
            overflow: hidden;
            border-radius: clamp(10px, 2vh, 14px);
            background: linear-gradient(135deg, ${surfaceColor}, ${bgColor});
            border: none;
            box-shadow: 0 14px 32px rgba(15, 23, 42, 0.18);
            display: flex;
            align-items: flex-end;
            padding: clamp(7px, calc(var(--mini-h) * 0.3), 10px) clamp(8px, 1.3vw, 12px) clamp(2px, 0.5vh, 4px);
            gap: clamp(6px, 1vw, 10px);
            position: relative;
        }
        body.mini-mode.mini-style-bar .mini-emoji-btn {
            width: clamp(14px, calc(var(--mini-h) * 0.5), 30px);
            height: clamp(14px, calc(var(--mini-h) * 0.5), 30px);
            border-radius: clamp(5px, calc(var(--mini-h) * 0.16), 10px);
            background: rgba(255, 255, 255, 0.48);
            font-size: clamp(10px, calc(var(--mini-h) * 0.34), 18px);
            flex-shrink: 0;
        }
        body.mini-mode.mini-style-bar .mini-bar-center {
            flex: 1;
            min-width: 0;
            display: flex;
            flex-direction: column;
            gap: clamp(2px, 0.4vh, 3px);
        }
        body.mini-mode.mini-style-bar .mini-bar-header {
            display: flex;
            align-items: center;
            gap: clamp(4px, calc(var(--mini-w) * 0.015), 10px);
            min-width: 0;
        }
        body.mini-mode.mini-style-bar .mini-focus-target {
            display: flex;
            position: absolute;
            top: 2px;
            left: clamp(8px, 1.3vw, 12px);
            right: clamp(24px, calc(var(--mini-h) * 0.9), 32px);
            margin-bottom: 0;
            pointer-events: auto;
        }
        body.mini-mode.mini-style-bar .mini-task-title {
            display: block;
            flex: 1;
            min-width: 0;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            font-size: clamp(7px, calc(var(--mini-h) * 0.32), 10px);
            font-weight: 600;
            line-height: 1.1;
            color: ${textColor};
            opacity: 0.68;
            pointer-events: auto;
            cursor: pointer;
            transition: opacity 0.2s;
        }
        body.mini-mode.mini-style-bar .mini-task-title:hover {
            opacity: 0.95;
        }
        body.mini-mode.mini-style-bar .mini-time-label {
            flex: 0 0 auto;
            font-size: clamp(10px, calc(var(--mini-h) * 0.4), 20px);
            font-weight: 700;
            line-height: 1;
            letter-spacing: 0.2px;
            color: ${textColor};
            font-family: 'SF Mono', Monaco, 'Cascadia Code', monospace;
        }
        body.mini-mode.mini-style-bar .mini-progress-track {
            width: 100%;
            height: clamp(2px, 0.45vh, 4px);
        }
        body.mini-mode.mini-style-bar .mini-bar-actions {
            display: flex;
            align-items: center;
            gap: clamp(3px, calc(var(--mini-w) * 0.01), 6px);
            flex-shrink: 0;
            margin-left: 0;
        }
        body.mini-mode.mini-style-bar .mini-action-btn {
            width: clamp(14px, calc(var(--mini-h) * 0.42), 24px);
            height: clamp(14px, calc(var(--mini-h) * 0.42), 24px);
            border-radius: clamp(4px, calc(var(--mini-h) * 0.12), 8px);
            font-size: clamp(9px, calc(var(--mini-h) * 0.22), 13px);
        }
        body.mini-mode.mini-style-bar .mini-restore-btn {
            top: 4px;
            right: 4px;
            width: clamp(16px, calc(var(--mini-h) * 0.38), 22px);
            height: clamp(16px, calc(var(--mini-h) * 0.38), 22px);
            font-size: clamp(9px, calc(var(--mini-h) * 0.2), 12px);
        }
        body.mini-mode.mini-style-minimal .mini-card {
            width: 100%;
            height: 100%;
            box-sizing: border-box;
            overflow: hidden;
            border-radius: clamp(6px, 1.1vh, 8px);
            background: transparent;
            border: none;
            box-shadow: none;
            display: flex;
            align-items: center;
            gap: clamp(3px, 0.5vw, 4px);
            padding: clamp(2px, 0.4vh, 3px) clamp(4px, 0.8vw, 6px);
            position: relative;
        }
        body.mini-mode.mini-style-minimal {
            background: transparent !important;
        }
        body.mini-mode.mini-style-minimal .mini-emoji-btn {
            display: none;
        }
        body.mini-mode.mini-style-minimal .mini-bar-center {
            flex: 1;
            min-width: 0;
            display: flex;
            align-items: center;
            gap: 0;
            padding-top: clamp(6px, calc(var(--mini-h) * 0.32), 10px);
        }
        body.mini-mode.mini-style-minimal .mini-time-label {
            display: none;
        }
        body.mini-mode.mini-style-minimal .mini-progress-track {
            flex: 1;
            width: 100%;
            height: clamp(4px, calc(var(--mini-h) * 0.22), 6px);
        }
        body.mini-mode.mini-style-minimal .mini-minimal-actions {
            display: flex;
            position: absolute;
            top: 1px;
            left: 50%;
            transform: translateX(-50%);
            gap: clamp(2px, calc(var(--mini-w) * 0.012), 5px);
            z-index: 2;
            opacity: 0;
            pointer-events: none;
            transition: opacity 0.18s ease;
        }
        body.mini-mode.mini-style-minimal .mini-layout:hover .mini-minimal-actions {
            opacity: 1;
            pointer-events: auto;
        }
        body.mini-mode.mini-style-minimal .mini-action-btn {
            width: clamp(9px, calc(var(--mini-h) * 0.5), 18px);
            height: clamp(9px, calc(var(--mini-h) * 0.5), 18px);
            border-radius: clamp(3px, calc(var(--mini-h) * 0.12), 6px);
            font-size: clamp(7px, calc(var(--mini-h) * 0.22), 10px);
        }
        body.mini-mode.mini-style-minimal .mini-restore-btn {
            top: 2px;
            right: 2px;
            width: clamp(10px, calc(var(--mini-h) * 0.45), 16px);
            height: clamp(10px, calc(var(--mini-h) * 0.45), 16px);
            font-size: clamp(6px, calc(var(--mini-h) * 0.18), 9px);
        }
        
        .fullscreen-exit-btn {
            display: none;
            position: fixed;
            top: 20px;
            right: 20px;
            z-index: 100;
            width: 44px;
            height: 44px;
            border: 1px solid ${borderColor};
            border-radius: 12px;
            background: ${surfaceColor};
            color: ${textColor};
            font-size: 26px;
            cursor: pointer;
        }
        body.fullscreen-mode,
        body.fullscreen-mode.mini-mode {
            background: ${bgColor} !important;
        }
        body.fullscreen-mode,
        body.fullscreen-mode * {
            -webkit-app-region: no-drag !important;
        }
        body.fullscreen-mode .fullscreen-exit-btn {
            display: block;
        }
        body.fullscreen-mode:not(.mini-mode) .titlebar-buttons {
            margin-right: 68px;
        }
        body.fullscreen-mode.mini-mode .pomodoro-content {
            flex: 1;
            height: 100vh;
        }
        body.fullscreen-mode.mini-mode.mini-style-ring .progress-container {
            width: 72vmin;
            height: 72vmin;
            max-width: none;
            max-height: none;
        }
        body.fullscreen-mode.mini-mode.mini-style-ring .pomodoro-status-icon {
            font-size: 22vmin;
        }
        body.fullscreen-mode.mini-mode.mini-style-ring .circle-control-btn {
            width: 20vmin;
            height: 20vmin;
            font-size: 9vmin;
        }
        body.fullscreen-mode.mini-mode:not(.mini-style-ring) .mini-layout {
            flex: 0 1 auto;
            width: min(90vw, 1400px);
        }
        body.fullscreen-mode.mini-mode.mini-style-bar .mini-layout {
            height: clamp(180px, 30vh, 340px);
        }
        body.fullscreen-mode.mini-mode.mini-style-bar .mini-card {
            border-radius: 24px;
            padding: 64px 28px 24px;
            gap: 24px;
        }
        body.fullscreen-mode.mini-mode.mini-style-bar .mini-focus-target {
            top: 20px;
            left: 28px;
            right: 28px;
        }
        body.fullscreen-mode.mini-mode.mini-style-bar .mini-task-title {
            font-size: clamp(20px, 3vmin, 36px);
        }
        body.fullscreen-mode.mini-mode.mini-style-bar .mini-emoji-btn {
            width: clamp(56px, 9vmin, 112px);
            height: clamp(56px, 9vmin, 112px);
            font-size: clamp(36px, 6vmin, 72px);
            border-radius: 16px;
        }
        body.fullscreen-mode.mini-mode.mini-style-bar .mini-bar-center {
            gap: 16px;
        }
        body.fullscreen-mode.mini-mode.mini-style-bar .mini-bar-header {
            gap: 24px;
        }
        body.fullscreen-mode.mini-mode.mini-style-bar .mini-time-label {
            font-size: clamp(42px, 8vmin, 96px);
        }
        body.fullscreen-mode.mini-mode .mini-progress-track {
            height: clamp(8px, 1.2vmin, 14px);
        }
        body.fullscreen-mode.mini-mode.mini-style-bar .mini-bar-actions {
            gap: 12px;
        }
        body.fullscreen-mode.mini-mode.mini-style-bar .mini-action-btn {
            width: clamp(44px, 6vmin, 72px);
            height: clamp(44px, 6vmin, 72px);
            font-size: clamp(24px, 3vmin, 36px);
            border-radius: 12px;
        }
        body.fullscreen-mode.mini-mode.mini-style-minimal .mini-layout {
            height: clamp(100px, 16vh, 180px);
        }
        body.fullscreen-mode.mini-mode.mini-style-minimal .mini-card {
            padding: 16px 24px;
        }
        body.fullscreen-mode.mini-mode.mini-style-minimal .mini-bar-center {
            padding-top: 44px;
        }
        body.fullscreen-mode.mini-mode.mini-style-minimal .mini-minimal-actions {
            top: 8px;
            gap: 12px;
            opacity: 1;
            pointer-events: auto;
        }
        body.fullscreen-mode.mini-mode.mini-style-minimal .mini-action-btn {
            width: 36px;
            height: 36px;
            font-size: 20px;
            border-radius: 8px;
        }
        body.fullscreen-mode.mini-mode .mini-restore-btn {
            position: fixed;
            top: auto;
            bottom: 20px;
            right: 20px;
            width: 44px;
            height: 44px;
            font-size: 24px;
        }

        /* 吸附模式样式 */
        body.docked-mode { background: transparent !important; overflow: hidden; }
        body.docked-mode .custom-titlebar,
        body.docked-mode .pomodoro-event-title,
        body.docked-mode .time-info,
        body.docked-mode .pomodoro-stats,
        body.docked-mode .pomodoro-main-container { display: none; }
        body.docked-mode .pomodoro-content { display: none; padding: 0; height: 100vh; display: flex; align-items: stretch; }
        
        body.docked-mode .progress-bar-container {
            display: flex;
            ${(this.settings.pomodoroDockPosition === 'top' || this.settings.pomodoroDockPosition === 'bottom') ?
                `flex-direction: row;
             justify-content: flex-start;
             width: 100%;
             height: 8px;` :
                `flex-direction: column;
             justify-content: flex-end;
             width: 8px;
             height: 100%;`
            }
            background: rgba(128, 128, 128, 0.3);
            cursor: pointer;
            position: relative;
        }
        body.docked-mode .progress-bar-fill {
            ${(this.settings.pomodoroDockPosition === 'top' || this.settings.pomodoroDockPosition === 'bottom') ?
                `width: 0%;
             height: 100%;
             transition: width 0.5s ease, background-color 0.3s ease;` :
                `width: 100%;
             height: 0%;
             transition: height 0.5s ease, background-color 0.3s ease;`
            }
            background: #4CAF50;
        }
        body:not(.docked-mode) .progress-bar-container { display: none; }
        .mini-time-label {
            font-family: 'SF Mono', Monaco, 'Cascadia Code', monospace;
        }
    </style>
</head>
</head>
<body class="${this.isDocked ? 'docked-mode' : ''} ${this.isMiniMode ? `mini-mode ${initialStyleClass}` : ''} ${currentState.isFullscreen ? 'fullscreen-mode' : ''}">
    <button class="fullscreen-exit-btn" onclick="callMethod('exitFullscreen')" title="${i18n('exitFullscreen')} (Esc)">${renderPomodoroToolbarIcon('⛶')}</button>
    <div class="custom-titlebar">
        <div class="titlebar-left">
            <button class="titlebar-btn" id="miniModeBtn" onclick="toggleMiniMode()" title="${miniModeTitle}">
                ${renderPomodoroToolbarIcon('⭕')}
            </button>
            <button class="titlebar-btn" id="dockBtn" onclick="toggleDock()" title="${dockModeTitle}">
                ${renderPomodoroToolbarIcon(this.getDockPositionEmoji(this.settings.pomodoroDockPosition))}
            </button>
            <div class="switch-container">
                <button class="titlebar-btn" id="statusBtn" onclick="toggleStatusMenu(event)" title="${i18n('pomodoroSwitchStatus')}">
                    ${renderPomodoroToolbarIcon('🔄')}
                </button>
            </div>
        </div>
        <div class="titlebar-buttons">
            <button class="titlebar-btn" id="moreBtn" onclick="toggleMoreMenu(event)" title="${i18n('more')}">${renderPomodoroToolbarIcon('⋯')}</button>
            <button class="titlebar-btn pin-btn ${currentState.isPinned !== false ? 'active' : ''}" id="pinBtn" onclick="togglePin()" title="${currentState.isPinned !== false ? (i18n('cancelPin') || '取消置顶') : (i18n('pinWindow') || '置顶窗口')}">${renderPomodoroToolbarIcon('📌')}</button>
            <button class="titlebar-btn" onclick="minimizeWindow()" title="${i18n('minimize')}">${renderPomodoroToolbarIcon('─')}</button>
            <button class="titlebar-btn close-btn" onclick="closeWindow()" title="${i18n('close')}">${renderPomodoroToolbarIcon('×')}</button>
        </div>
    </div>
    <div class="pomodoro-content">
        <div class="progress-bar-container" onclick="restoreFromDocked(event)" ondblclick="restoreFromDocked(event)">
            <div class="progress-bar-fill" id="dockedProgressBar"></div>
        </div>
        <div class="pomodoro-focus-target">
            <div class="pomodoro-event-title" onclick="callMethod('handleTaskTitleClick')" oncontextmenu="event.preventDefault(); callMethod('openTaskEditDialog')">${safeReminderTitle}</div>
        </div>
        <div class="pomodoro-main-container">
            <div class="progress-container">
                <svg class="progress-ring" viewBox="0 0 80 80">
                    <circle class="progress-ring-bg" cx="40" cy="40" r="36"></circle>
                    <circle class="progress-ring-circle" id="progressCircle" cx="40" cy="40" r="36"></circle>
                </svg>
                <div class="center-content">
                    <div class="pomodoro-status-icon" id="statusIcon" onclick="toggleMiniSwitchMenu(event)">${renderPomodoroIcons(initialStatusIcon)}</div>
                    <div class="control-buttons">
                        <button class="circle-control-btn" id="ringPlayPauseBtn" onclick="callMethod('toggleTimer')">${renderPomodoroIcons('▶️')}</button>
                        <button class="circle-control-btn" id="stopBtn" onclick="callMethod('resetTimer')" style="display:none">${renderPomodoroIcons('⏹')}</button>
                    </div>
                </div>
                <button class="mini-restore-btn" onclick="toggleMiniMode()" title="${i18n('restoreWindow') || '恢复窗口'}">${renderPomodoroToolbarIcon('↗')}</button>
            </div>
            <div class="time-info">
                <div class="pomodoro-status" id="statusDisplay">${statusText}</div>
                <div class="pomodoro-time" id="timeDisplay" ondblclick="callMethod('editTime')">${timeStr}</div>
                <div class="pomodoro-count">
                    <span>${renderPomodoroIcons('🍅')}</span>
                    <span id="pomodoroCount">${currentState.completedPomodoros}</span>
                    <span class="pomodoro-dice" id="diceIcon" style="display:${randomRestEnabled ? 'inline' : 'none'}">${renderPomodoroIcons('🎲')}</span>
                    <span id="randomCount" style="display:${randomRestEnabled ? 'inline' : 'none'}">${randomRestCount}</span>
                </div>
            </div>
        </div>
        <div class="pomodoro-stats">
            <div class="stat-item" onclick="callMethod('showStats')">
                <div class="stat-label">${i18n('todayFocus') || '今日专注'}</div>
                <div class="stat-value" id="todayFocusTime">${todayTimeStr}</div>
            </div>
            <div class="stat-item" onclick="callMethod('showStats')">
                <div class="stat-label">${i18n('weekFocus') || '本周专注'}</div>
                <div class="stat-value" id="weekFocusTime">${weekTimeStr}</div>
            </div>
        </div>
        <div class="mini-layout">
            <div class="mini-card">
                <button class="mini-restore-btn" onclick="toggleMiniMode()" title="${i18n('restoreWindow') || '恢复窗口'}">${renderPomodoroToolbarIcon('↗')}</button>
                <div class="pomodoro-focus-target mini-focus-target">
                    <div class="mini-task-title" id="miniTaskTitle" title="${safeReminderTitle}" onclick="callMethod('handleTaskTitleClick')" oncontextmenu="event.preventDefault(); callMethod('openTaskEditDialog')">${safeReminderTitle}</div>
                </div>
                <button class="mini-emoji-btn" id="miniStatusTrigger" onclick="toggleMiniSwitchMenu(event)">${renderPomodoroIcons(initialStatusIcon)}</button>
                <div class="mini-bar-center">
                    <div class="mini-bar-header">
                        <div class="mini-time-label" id="miniTimeDisplay">${timeStr}</div>
                        <div class="mini-bar-actions">
                            <button class="mini-action-btn" id="miniPlayPauseBtn" onclick="callMethod('toggleTimer')">${renderPomodoroIcons('▶️')}</button>
                            <button class="mini-action-btn is-hidden" id="miniStopBtn" onclick="callMethod('resetTimer')">${renderPomodoroIcons('⏹')}</button>
                        </div>
                    </div>
                    <div class="mini-progress-track">
                        <div class="mini-progress-fill" id="miniProgressFill"></div>
                    </div>
                </div>
                <div class="mini-minimal-actions">
                    <button class="mini-action-btn" id="miniMinimalPlayPauseBtn" onclick="callMethod('toggleTimer')">${renderPomodoroIcons('▶️')}</button>
                    <button class="mini-action-btn is-hidden" id="miniMinimalStopBtn" onclick="callMethod('resetTimer')">${renderPomodoroIcons('⏹')}</button>
                </div>
            </div>
            <div class="mini-switch-menu" id="miniSwitchMenu">
                <button class="mini-switch-item" id="miniSwitchModeMenuItem" onclick="callMethod('toggleMode')">
                    ${renderPomodoroIcons(`${currentState.isCountUp ? '🍅' : '⏱'} ${currentState.isCountUp ? switchToCountdownText : switchToCountUpText}`)}
                </button>
                <button class="mini-switch-item" onclick="callMethod('startWorkTime')">${renderPomodoroIcons(`🍅 ${workText}`)}</button>
                <button class="mini-switch-item" onclick="callMethod('startShortBreak')">${renderPomodoroIcons(`🍵 ${shortBreakText}`)}</button>
                <button class="mini-switch-item" onclick="callMethod('startLongBreak')">${renderPomodoroIcons(`🧘 ${longBreakText}`)}</button>
            </div>
        </div>
    </div>
    <div class="volume-menu" id="volumeMenu">
        <div class="volume-menu-controls">
        <div class="volume-menu-header">
            <span id="volumeMenuTitle">${i18n('backgroundVolume') || '背景音量'}</span>
            <span class="volume-percent" id="volumePercent">50%</span>
        </div>
        <input type="range" class="volume-slider" id="volumeSlider" min="0" max="1" step="0.01" title="${i18n('backgroundVolume') || '背景音量'}">
        </div>
        <button type="button" class="volume-mute-btn" id="volumeMuteBtn" onclick="toggleVolumeMute(event)"></button>
    </div>
    <script>
        const { html: renderPomodoroIcons, set: setPomodoroIcon } = (${createPomodoroIconRenderer.toString()})(${JSON.stringify(POMODORO_ICON_SVGS)});
        const { set: setPomodoroToolbarIcon } = (${createPomodoroIconRenderer.toString()})(${JSON.stringify(POMODORO_TOOLBAR_ICON_SVGS)});
        const { ipcRenderer } = require('electron');
        let remote;
        
        // Robustly try to get remote
        try {
            remote = require('@electron/remote');
        } catch (e) {
            try {
                remote = require('electron').remote;
            } catch (e2) {
                if (typeof window.require === 'function') {
                    try {
                        remote = window.require('@electron/remote');
                    } catch (e3) {
                        try {
                            remote = window.require('electron').remote;
                        } catch (e4) {}
                    }
                }
            }
        }

        let isPinned = ${currentState.isPinned !== false};
        window.isPinned = isPinned;
        
        // Initialize local state from arguments
        let localState = ${JSON.stringify({ ...currentState, isBackgroundAudioMuted, workspaceDir: this.plugin?.getWorkspaceDir?.() || '' })};
        // Expose localState globally for recovery
        window.localState = localState;
        window.pomodoroWorkspaceDir = localState.workspaceDir || '';
        
        let settings = ${JSON.stringify({
                workDuration: this.settings.workDuration,
                breakDuration: this.settings.breakDuration,
                longBreakDuration: this.settings.longBreakDuration,
                dailyFocusGoal: dailyFocusGoal,
                pomodoroDockPosition: this.settings.pomodoroDockPosition || 'top',
                pomodoroDockRestoreEvent: this.settings.pomodoroDockRestoreEvent || 'click',
                pomodoroMiniWindowStyle: this.getMiniWindowStyle()
            })};
        let syncTimerStatePending = false;

        function callMethod(method, ...args) {
            ipcRenderer.send('${actionChannel}', method, ...args);
            closeSwitchMenu();
            closeVolumeMenu();
        }

        function closeVolumeMenu() {
            document.body.classList.remove('volume-menu-open');
            const v = document.getElementById('volumeMenu');
            if (v) v.classList.remove('show');
        }

        function toggleVolumeMenu(e) {
            if (e) e.stopPropagation();
            const v = document.getElementById('volumeMenu');
            if (!v) return;
            const willShow = !v.classList.contains('show');
            if (willShow) {
                updateVolumeMenuUI();
            }
            v.classList.toggle('show', willShow);
            document.body.classList.toggle('volume-menu-open', willShow);
            closeSwitchMenu();
        }

        function toggleVolumeMute(e) {
            e.stopPropagation();
            // 先提交尚未发送的滑块值，避免稍后的节流回调覆盖静音状态。
            if (volumeSliderTimeout) {
                clearTimeout(volumeSliderTimeout);
                volumeSliderTimeout = null;
                sendVolumeToMain(localState[getActiveVolumeKey()]);
            }
            const key = getActiveVolumeKey();
            const isSilent = localState.isBackgroundAudioMuted || localState[key] === 0;
            if (isSilent && localState[key] === 0) {
                localState[key] = 0.5;
                sendVolumeToMain(localState[key]);
            } else {
                ipcRenderer.send('${actionChannel}', 'toggleBackgroundAudio');
            }
            localState.isBackgroundAudioMuted = !isSilent;
            setLocalAudioVolume(isSilent ? localState[key] : 0);
            updateVolumeMenuUI();
        }

        function getActiveVolumeKey() {
            return localState.isWorkPhase ? 'workVolume' : (localState.isLongBreak ? 'longBreakVolume' : 'breakVolume');
        }

        function updateVolumeMenuUI() {
            if (!localState) return;
            const slider = document.getElementById('volumeSlider');
            const percent = document.getElementById('volumePercent');
            const title = document.getElementById('volumeMenuTitle');
            const muteBtn = document.getElementById('volumeMuteBtn');
            const isMuted = localState.isBackgroundAudioMuted;
            const isWork = localState.isWorkPhase;
            const isLongBreak = localState.isLongBreak;
            const vol = isMuted ? 0 : (isWork ? localState.workVolume : (isLongBreak ? localState.longBreakVolume : localState.breakVolume));
            // 拖动过程中不覆盖滑块和百分比，避免滑块来回跳动（UI 由 input 事件实时更新）
            if (slider && !isVolumeSliderDragging) slider.value = vol;
            if (percent && !isVolumeSliderDragging) percent.textContent = Math.round(vol * 100) + '%';
            if (title) {
                if (isWork) {
                    title.textContent = '${i18n('workVolume') || '工作背景音音量'}';
                } else if (isLongBreak) {
                    title.textContent = '${i18n('longBreakVolume') || '长休息背景音音量'}';
                } else {
                    title.textContent = '${i18n('breakVolume') || '短休息背景音音量'}';
                }
            }
            const isSilent = isMuted || vol === 0;
            const icon = isSilent ? '🔇' : '🔊';
            if (muteBtn) {
                setPomodoroIcon(muteBtn, icon);
                muteBtn.title = isSilent ? '${i18n('enableBackgroundAudio') || '开启背景音'}' : '${i18n('muteBackgroundAudio') || '静音背景音'}';
                muteBtn.setAttribute('aria-label', muteBtn.title);
            }
        }

        function setLocalAudioVolume(vol) {
            document.querySelectorAll('audio').forEach(a => {
                try {
                    if (!a._userPaused && a.loop) {
                        a.volume = vol;
                    }
                } catch (e) {}
            });
        }

        let isVolumeSliderDragging = false;
        let volumeSliderTimeout = null;

        function sendVolumeToMain(vol) {
            ipcRenderer.send('${actionChannel}', 'setBackgroundVolume', vol);
        }

        function onVolumeSliderInput(value) {
            const vol = parseFloat(value);
            localState[getActiveVolumeKey()] = vol;
            localState.isBackgroundAudioMuted = vol === 0;
            const percent = document.getElementById('volumePercent');
            if (percent) percent.textContent = Math.round(vol * 100) + '%';
            updateVolumeMenuUI();
            // 本地立即更新音频音量，避免 IPC 往返延迟导致的声音卡顿或滑块回弹
            setLocalAudioVolume(vol);
            // 节流发送 IPC，避免拖动时消息堆积
            if (volumeSliderTimeout) return;
            volumeSliderTimeout = setTimeout(() => {
                volumeSliderTimeout = null;
                const slider = document.getElementById('volumeSlider');
                if (slider) sendVolumeToMain(parseFloat(slider.value));
            }, 80);
        }

        const volumeSliderEl = document.getElementById('volumeSlider');
        if (volumeSliderEl) {
            volumeSliderEl.addEventListener('pointerdown', () => { isVolumeSliderDragging = true; });
            volumeSliderEl.addEventListener('input', (e) => { onVolumeSliderInput(e.target.value); });
            volumeSliderEl.addEventListener('change', (e) => {
                isVolumeSliderDragging = false;
                if (volumeSliderTimeout) {
                    clearTimeout(volumeSliderTimeout);
                    volumeSliderTimeout = null;
                }
                sendVolumeToMain(parseFloat(e.target.value));
            });
            // 防止拖拽到元素外部释放时未清除标记
            document.addEventListener('pointerup', () => { isVolumeSliderDragging = false; });
        }

        function requestTimerSync() {
            ipcRenderer.send('${actionChannel}', 'syncTimerState');
        }
        
        function closeSwitchMenu() {
            const miniMenu = document.getElementById('miniSwitchMenu');
            if (miniMenu) miniMenu.classList.remove('show');
        }
        
        document.addEventListener('click', e => {
            if (!e.target.closest('#statusBtn') && !e.target.closest('.mini-layout')) closeSwitchMenu();
            if (!e.target.closest('#volumeMenu')) closeVolumeMenu();
        });

        function toggleSwitchMenu(e) {
            if (e) e.stopPropagation();
            closeVolumeMenu();
            closeSwitchMenu();
            ipcRenderer.send('${actionChannel}', 'showSwitchMenuPopup');
        }

        function toggleMiniSwitchMenu(e) {
            toggleSwitchMenu(e);
        }

        function toggleStatusMenu(e) {
            if (e) e.stopPropagation();
            closeVolumeMenu();
            closeSwitchMenu();
            ipcRenderer.send('${actionChannel}', 'showStatusMenuPopup');
        }

        function toggleMoreMenu(e) {
            if (e) e.stopPropagation();
            closeVolumeMenu();
            closeSwitchMenu();
            ipcRenderer.send('${actionChannel}', 'showMoreMenuPopup');
        }

        function applyMiniStyleClass() {
            document.body.classList.remove('mini-style-ring', 'mini-style-bar', 'mini-style-minimal');
            const styleMap = {
                ring: 'mini-style-ring',
                horizontal: 'mini-style-bar',
                minimal: 'mini-style-minimal'
            };
            const styleClass = styleMap[settings.pomodoroMiniWindowStyle] || 'mini-style-ring';
            document.body.classList.add(styleClass);
        }

        function applyMiniResponsiveVars() {
            const root = document.documentElement;
            const width = Math.max(window.innerWidth || 0, 1);
            const height = Math.max(window.innerHeight || 0, 1);
            const base = Math.max(Math.min(width, height), 1);
            root.style.setProperty('--mini-w', width + 'px');
            root.style.setProperty('--mini-h', height + 'px');
            root.style.setProperty('--mini-base', base + 'px');
        }

        function applyNormalResponsiveLayout() {
            document.body.classList.remove(
                'normal-hide-time',
                'normal-hide-stats',
                'normal-compact-titlebar',
                'normal-hide-left-buttons'
            );

            if (document.body.classList.contains('mini-mode') || document.body.classList.contains('docked-mode')) {
                return;
            }

            const root = document.documentElement;
            const width = Math.max(window.innerWidth || 0, 1);
            const height = Math.max(window.innerHeight || 0, 1);
            const titlebar = document.querySelector('.custom-titlebar');
            const titlebarLeft = document.querySelector('.titlebar-left');
            const titlebarButtons = document.querySelector('.titlebar-buttons');
            const eventTitle = document.querySelector('.pomodoro-event-title');

            const titlebarHeight = titlebar ? Math.ceil(titlebar.getBoundingClientRect().height) : 36;
            const eventHeight = eventTitle ? Math.ceil(eventTitle.getBoundingClientRect().height) : 32;
            const compactGap = Math.max(8, Math.min(16, width * 0.06));
            const horizontalPadding = 40;
            const contentBuffer = 18;
            const statsReserve = 60;
            const preferredRingSize = 80;
            const minRingSize = Math.max(36, Math.min(56, width - 24, height - titlebarHeight - 24));
            const minTimeInfoWidth = 86;
            const maxRingSize = Math.max(220, Math.min(420, Math.floor(Math.min(width * 0.54, height * 0.56))));
            let compactTitlebar = false;
            let hideLeftButtons = false;

            const titlebarNeedsCompression = () => {
                if (!titlebar || !titlebarButtons) {
                    return false;
                }

                const totalWidth = Math.ceil(titlebar.getBoundingClientRect().width);
                const rightWidth = Math.ceil(titlebarButtons.getBoundingClientRect().width);
                const leftWidth = titlebarLeft ? Math.ceil(titlebarLeft.getBoundingClientRect().width) : 0;
                const reservedGap = 12;

                return leftWidth + rightWidth + reservedGap > totalWidth;
            };

            let hideStats = width < 220 || (height - titlebarHeight - eventHeight - contentBuffer) < 132;
            let availableHeight = height - titlebarHeight - eventHeight - contentBuffer - (hideStats ? 0 : statsReserve);
            const isEditingTime = !!document.getElementById('pomodoro-time-input');
            let hideTime = !isEditingTime && (width < (horizontalPadding + preferredRingSize + minTimeInfoWidth + compactGap) || availableHeight < 92);
            let availableWidth = width - horizontalPadding - (hideTime ? 0 : (minTimeInfoWidth + compactGap));

            let ringSize = Math.min(maxRingSize, availableWidth, availableHeight);

            if (!isEditingTime && !hideTime && ringSize < preferredRingSize) {
                hideTime = true;
                availableWidth = width - horizontalPadding;
                ringSize = Math.min(maxRingSize, availableWidth, availableHeight);
            }

            if (!hideStats && ringSize < preferredRingSize) {
                hideStats = true;
                availableHeight = height - titlebarHeight - eventHeight - contentBuffer;
                ringSize = Math.min(maxRingSize, availableWidth, availableHeight);

                if (!isEditingTime && !hideTime && ringSize < preferredRingSize) {
                    hideTime = true;
                    availableWidth = width - horizontalPadding;
                    ringSize = Math.min(maxRingSize, availableWidth, availableHeight);
                }
            }

            ringSize = Math.max(minRingSize, Math.min(maxRingSize, ringSize));

            root.style.setProperty('--normal-ring-size', ringSize + 'px');
            root.style.setProperty('--normal-gap', (hideTime ? 0 : compactGap) + 'px');
            root.style.setProperty('--normal-time-size', Math.max(16, Math.min(64, ringSize * 0.23)) + 'px');
            root.style.setProperty('--normal-status-size', Math.max(10, Math.min(22, ringSize * 0.125)) + 'px');
            root.style.setProperty('--normal-count-size', Math.max(11, Math.min(22, ringSize * 0.135)) + 'px');
            root.style.setProperty('--normal-stat-label-size', Math.max(9, Math.min(16, width * 0.038)) + 'px');
            root.style.setProperty('--normal-stat-value-size', Math.max(13, Math.min(28, Math.min(width * 0.058, ringSize * 0.11))) + 'px');

            if (hideTime) {
                document.body.classList.add('normal-hide-time');
            }

            if (hideStats) {
                document.body.classList.add('normal-hide-stats');
            }

            if (titlebarNeedsCompression()) {
                compactTitlebar = true;
                document.body.classList.add('normal-compact-titlebar');
            }

            if (titlebarNeedsCompression()) {
                hideLeftButtons = true;
                closeSwitchMenu();
                document.body.classList.add('normal-hide-left-buttons');
            }

            if (compactTitlebar) {
                document.body.classList.add('normal-compact-titlebar');
            }

            if (hideLeftButtons) {
                document.body.classList.add('normal-hide-left-buttons');
            }
        }
        
        function togglePin() {
            isPinned = !isPinned;
            window.isPinned = isPinned;
            ipcRenderer.send('${controlChannel}', 'pin', isPinned);
            const btn = document.getElementById('pinBtn');
            if (btn) {
                if (isPinned) {
                    btn.classList.add('active');
                    btn.title = '${i18n('cancelPin') || '取消置顶'}';
                } else {
                    btn.classList.remove('active');
                    btn.title = '${i18n('pinWindow') || '置顶窗口'}';
                }
            }
        }
        
        function minimizeWindow() {
            ipcRenderer.send('${controlChannel}', 'minimize');
        }
        
        function closeWindow() {
            ipcRenderer.send('${controlChannel}', 'close');
        }
        
        function toggleMiniMode() {
            ipcRenderer.send('${controlChannel}', 'toggleMiniMode');
        }
        
        function toggleDock() {
            ipcRenderer.send('${controlChannel}', 'toggleDock');
        }
        
        function restoreFromDocked(event) {
            if (event.type !== settings.pomodoroDockRestoreEvent) return;
            ipcRenderer.send('${controlChannel}', 'restoreFromDocked');
        }
        
        // --- Independent Timer Logic ---
        
        function formatTime(seconds) {
            const m = Math.floor(seconds / 60);
            const s = Math.floor(seconds % 60);
            return \`\${m.toString().padStart(2, '0')}:\${s.toString().padStart(2, '0')}\`;
        }

        function calculateProgress(state) {
            let progress = 0;
            if (state.isCountUp && state.isWorkPhase) {
                const pomodoroLength = settings.workDuration * 60;
                const currentCycleTime = state.timeElapsed % pomodoroLength;
                progress = currentCycleTime / pomodoroLength;
            } else if (state.isCountUp && !state.isWorkPhase) {
                const totalBreakTime = state.isLongBreak ?
                    settings.longBreakDuration * 60 :
                    settings.breakDuration * 60;
                progress = (totalBreakTime - state.breakTimeLeft) / totalBreakTime;
            } else {
                progress = state.totalTime > 0 ? ((state.totalTime - state.timeLeft) / state.totalTime) : 0;
            }
            return Math.max(0, Math.min(1, progress));
        }

        function render() {
            if (!localState) return;
            document.body.classList.toggle('fullscreen-mode', !!localState.isFullscreen);
            applyMiniStyleClass();
            applyMiniResponsiveVars();
            applyNormalResponsiveLayout();

            let displayTime = 0;
            if (localState.isCountUp) {
                displayTime = localState.isWorkPhase ? localState.timeElapsed : localState.breakTimeLeft;
            } else {
                displayTime = localState.timeLeft;
            }
            const timeStr = formatTime(displayTime);

            const timeDisplay = document.getElementById('timeDisplay');
            if (timeDisplay && timeDisplay.textContent !== timeStr) {
                timeDisplay.textContent = timeStr;
            }
            const miniTimeDisplay = document.getElementById('miniTimeDisplay');
            if (miniTimeDisplay && miniTimeDisplay.textContent !== timeStr) {
                miniTimeDisplay.textContent = timeStr;
            }

            const progress = calculateProgress(localState);
            const circumference = 226.19;
            const offset = circumference * (1 - progress);
            const circle = document.getElementById('progressCircle');
            if (circle) {
                circle.style.strokeDashoffset = offset;
            }
            const miniProgressFill = document.getElementById('miniProgressFill');
            if (miniProgressFill) {
                miniProgressFill.style.width = (progress * 100) + '%';
            }
            
            const dockPos = settings.pomodoroDockPosition || 'right';
            const dockedBar = document.getElementById('dockedProgressBar');
            if (dockedBar) {
                if (dockPos === 'top' || dockPos === 'bottom') {
                    dockedBar.style.width = (progress * 100) + '%';
                    dockedBar.style.height = '100%'; 
                } else {
                    dockedBar.style.height = (progress * 100) + '%';
                    dockedBar.style.width = '100%';
                }
            }

            let statusText = '${workText}';
            let statusIcon = localState.isCountUp ? '⏱' : '🍅';
            let color = '#FF6B6B';

            if (!localState.isWorkPhase) {
                if (localState.isLongBreak) {
                    statusText = '${longBreakText}';
                    statusIcon = '🧘';
                    color = '#9C27B0';
                } else {
                    statusText = '${shortBreakText}';
                    statusIcon = '🍵';
                    color = '#4CAF50';
                }
            } else {
                statusText = '${workText}';
                statusIcon = localState.isCountUp ? '⏱' : '🍅';
                color = '#FF6B6B';
            }
            
            const statusDisplay = document.getElementById('statusDisplay');
            if (statusDisplay && statusDisplay.textContent !== statusText) statusDisplay.textContent = statusText;
            
            const statusIconEl = document.getElementById('statusIcon');
            setPomodoroIcon(statusIconEl, statusIcon);
            const miniStatusTrigger = document.getElementById('miniStatusTrigger');
            setPomodoroIcon(miniStatusTrigger, statusIcon);

            if (circle) circle.style.stroke = color;
            if (dockedBar) dockedBar.style.backgroundColor = color;
            if (miniProgressFill) miniProgressFill.style.backgroundColor = color;

            const miniSwitchModeMenuItem = document.getElementById('miniSwitchModeMenuItem');
            const modeLabel = (localState.isCountUp ? '🍅 ' + '${switchToCountdownText}' : '⏱ ' + '${switchToCountUpText}');
            setPomodoroIcon(miniSwitchModeMenuItem, modeLabel);
            
            const stopBtn = document.getElementById('stopBtn');
            const ringPlayBtn = document.getElementById('ringPlayPauseBtn');
            const miniPlayPauseBtn = document.getElementById('miniPlayPauseBtn');
            const miniStopBtn = document.getElementById('miniStopBtn');
            const miniMinimalPlayPauseBtn = document.getElementById('miniMinimalPlayPauseBtn');
            const miniMinimalStopBtn = document.getElementById('miniMinimalStopBtn');

            const playLabel = localState.isRunning && !localState.isPaused ? '⏸' : '▶️';
            const showStop = localState.isRunning && localState.isPaused;

            if (localState.isRunning) {
                if (localState.isPaused) {
                     setPomodoroIcon(ringPlayBtn, '▶️');
                     if (stopBtn) stopBtn.style.display = 'flex';
                } else {
                     setPomodoroIcon(ringPlayBtn, '⏸');
                     if (stopBtn) stopBtn.style.display = 'none';
                }
            } else {
                 setPomodoroIcon(ringPlayBtn, '▶️');
                 if (stopBtn) stopBtn.style.display = 'none';
            }
            [miniPlayPauseBtn, miniMinimalPlayPauseBtn].forEach(btn => {
                setPomodoroIcon(btn, playLabel);
            });
            [miniStopBtn, miniMinimalStopBtn].forEach(btn => {
                if (!btn) return;
                btn.classList.toggle('is-hidden', !showStop);
                btn.style.display = showStop ? 'inline-flex' : 'none';
            });

            const reminderTitleText = localState.reminderTitle || ${unnamedNoteTextJson};
            const miniCard = document.querySelector('.mini-card');
            if (miniCard) {
                miniCard.title = reminderTitleText ? reminderTitleText + ' - ' + statusText : statusText;
            }
            
            const pomodoroCount = document.getElementById('pomodoroCount');
            if (pomodoroCount) pomodoroCount.textContent = localState.completedPomodoros;

            if (localState.todayFocusTime) {
                const el = document.getElementById('todayFocusTime');
                if (el) el.textContent = localState.todayFocusTime;
            }
            if (localState.weekFocusTime) {
                 const el = document.getElementById('weekFocusTime');
                 if (el) el.textContent = localState.weekFocusTime;
            }
            const eventTitleEl = document.querySelector('.pomodoro-event-title');
            if (eventTitleEl) {
                 eventTitleEl.textContent = reminderTitleText;
                 eventTitleEl.title = reminderTitleText;
            }
            const miniTaskTitleEl = document.getElementById('miniTaskTitle');
            if (miniTaskTitleEl) {
                 if (miniTaskTitleEl.textContent !== reminderTitleText) {
                     miniTaskTitleEl.textContent = reminderTitleText;
                 }
                 miniTaskTitleEl.title = reminderTitleText;
            }

            const dailyGoalHours = settings.dailyFocusGoal || 0;
            const statsContainer = document.querySelector('.pomodoro-stats');
            if (statsContainer) {
                const todayMins = localState.todayFocusMinutes || 0;
                const surfCol = '${surfaceColor}';
                if (dailyGoalHours > 0) {
                    const goalMins = dailyGoalHours * 60;
                    const progress = Math.min((todayMins / goalMins) * 100, 100);
                    const succCol = '${successColor}';
                    statsContainer.style.background = "linear-gradient(to right, " + succCol + " " + progress + "%, " + surfCol + " " + progress + "%)";
                    
                    const todayEl = document.getElementById('todayFocusTime');
                    if (todayEl) {
                        todayEl.style.color = todayMins >= goalMins ? 'rgb(76, 175, 80)' : '#FF6B6B';
                    }
                } else {
                    statsContainer.style.background = surfCol;
                    const todayEl = document.getElementById('todayFocusTime');
                    if (todayEl) todayEl.style.color = '#FF6B6B';
                }
            }

            const randomCountDisp = document.getElementById('randomCount');
            const diceIcon = document.getElementById('diceIcon');
            
            if (localState.randomRestEnabled) {
                 if (randomCountDisp) {
                     randomCountDisp.textContent = localState.randomRestCount;
                     randomCountDisp.style.display = 'inline';
                 }
                 if (diceIcon) diceIcon.style.display = 'inline';
            } else {
                 if (randomCountDisp) randomCountDisp.style.display = 'none';
                 if (diceIcon) diceIcon.style.display = 'none';
            }

            updateVolumeMenuUI();
            
            const dockBtn = document.getElementById('dockBtn');
            if (dockBtn) {
                const posEmojiMap = {
                    'top': '⬆️',
                    'bottom': '⬇️',
                    'left': '⬅️',
                    'right': '➡️'
                };
                const emoji = posEmojiMap[settings.pomodoroDockPosition] || '➡️';
                setPomodoroToolbarIcon(dockBtn, emoji);
            }
        }

        // Main Timer Loop (independent of main window)
        setInterval(() => {
            if (localState.isRunning && !localState.isPaused && !localState.isCompletingPhase) {
                const now = Date.now();
                // FIX: 检查 startTime 是否有效（避免刚开始或窗口重建时进度条瞬间跳跃）
                if (!localState.startTime || localState.startTime <= 0 || localState.startTime > now) {
                    return; // 跳过无效的时间计算，等待主进程同步正确的 startTime
                }
                // startTime is the timestamp when the timer logic says "start"
                // elapsed = now - startTime (in seconds)
                const elapsed = Math.floor((now - localState.startTime) / 1000);
                
                if (localState.isCountUp) {
                     if (localState.isWorkPhase) {
                         localState.timeElapsed = elapsed;
                         const pomodoroLength = Math.max(1, settings.workDuration * 60);
                         const completedCycles = Math.floor(localState.timeElapsed / pomodoroLength);
                         const triggerTime = completedCycles * pomodoroLength;
                         if (localState.timeElapsed > 0 && completedCycles > 0 && (localState.lastPomodoroTriggerTime ?? -1) < triggerTime) {
                             if (!syncTimerStatePending) {
                                 syncTimerStatePending = true;
                                 requestTimerSync();
                             }
                         }
                     } else {
                         const totalBreakTime = localState.isLongBreak ? settings.longBreakDuration * 60 : settings.breakDuration * 60;
                         localState.breakTimeLeft = Math.max(0, totalBreakTime - elapsed);
                         if (localState.breakTimeLeft <= 0 && !syncTimerStatePending) {
                             syncTimerStatePending = true;
                             requestTimerSync();
                         }
                     }
                } else {
                     localState.timeLeft = Math.max(0, localState.totalTime - elapsed);
                     if (localState.timeLeft <= 0 && !syncTimerStatePending) {
                         syncTimerStatePending = true;
                         requestTimerSync();
                     }
                }

                if ((localState.isCountUp && localState.isWorkPhase && localState.timeElapsed <= 0) ||
                    (localState.isCountUp && !localState.isWorkPhase && localState.breakTimeLeft > 0) ||
                    (!localState.isCountUp && localState.timeLeft > 0)) {
                    syncTimerStatePending = false;
                }
                
                render();
            }
        }, 100);

        // API called by Main Process to update state
        window.updateLocalState = (newState, newSettings) => {
            localState = { ...localState, ...newState };
            // Update global exposed state
            window.localState = localState;
            syncTimerStatePending = false;
            
            if (newSettings) {
                settings = { ...settings, ...newSettings };
            }
            render();
        }
        
        // Initial render
        render();
        window.addEventListener('resize', () => {
            applyMiniResponsiveVars();
            render();
        });
        document.addEventListener('keydown', (event) => {
            if (event.key === 'Escape' && localState.isFullscreen) {
                event.preventDefault();
                callMethod('exitFullscreen');
            } else if (event.key === 'F11' && !event.repeat) {
                event.preventDefault();
                callMethod('toggleFullscreen');
            }
        });

    </script>
</body>
</html>`;
    }

    /**
     * 更新BrowserWindow的内容（用于复用窗口并更新任务）
     */
    private async updateBrowserWindowContent(pomodoroWindow: any, preserveBounds = false) {
        if (!pomodoroWindow || pomodoroWindow.isDestroyed()) {
            console.error('[PomodoroTimer] Window is destroyed, cannot update content');
            return;
        }

        try {
            this.setupBrowserWindowFullscreen(pomodoroWindow);
            const currentState = this.getCurrentState();
            const actionChannel = `pomodoro-action-${pomodoroWindow.id}`;
            const controlChannel = `pomodoro-control-${pomodoroWindow.id}`;
            const colors = this.getPomodoroColors();
            const borderColor = this.adjustColor(colors.surface, 20);
            const hoverColor = this.adjustColor(colors.surface, 10);

            const { fontFamily, fontFaceCss } = this.getPomodoroBrowserWindowFontConfig();
            const htmlContent = this.generateBrowserWindowHTML(
                actionChannel,
                controlChannel,
                currentState,
                this.formatTime(currentState.isCountUp ? currentState.timeElapsed : currentState.timeLeft),
                currentState.isWorkPhase ? (i18n('pomodoroWork') || '工作时间') : (currentState.isLongBreak ? (i18n('pomodoroLongBreak') || '长时休息') : (i18n('pomodoroBreak') || '短时休息')),
                this.recordManager.formatTime(this.recordManager.getTodayFocusTime()),
                this.recordManager.formatTime(this.recordManager.getWeekFocusTime()),
                colors.background,
                colors.onBackground,
                colors.surface,
                borderColor,
                hoverColor,
                colors.backgroundLight,
                this.reminder.title || (i18n('unnamedNote') || '未命名笔记'),
                this.isBackgroundAudioMuted,
                this.randomRestEnabled,
                this.randomRestCount,
                colors.successBackground,
                (this.settings.dailyFocusGoal || 0),
                fontFamily,
                fontFaceCss
            );

            // 重新加载窗口内容
            await pomodoroWindow.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(htmlContent));
            void this.preloadBrowserWindowBackgroundAudio(pomodoroWindow);

            // 加载完成后，根据当前实例的模式（迷你/吸附）修正窗口大小、bounds 和 DOM class
            try {
                if (!preserveBounds && pomodoroWindow.isFullScreen()) {
                    // 重载内容或切换任务不能缩小全屏窗口，也不能重写全屏前的 bounds。
                    pomodoroWindow.setAspectRatio(0);
                } else if (!preserveBounds && this.isMiniMode) {
                    // 不要在复用/重载内容时缓存当前 bounds，避免把迷你尺寸误存为正常尺寸
                    try {
                        const bounds = pomodoroWindow.getBounds();
                        const targetBounds = this.resolveMiniWindowBounds(this.inheritedWindowBounds || bounds);
                        if (Math.round(bounds.width) !== targetBounds.width || Math.round(bounds.height) !== targetBounds.height) {
                            pomodoroWindow.setSize(targetBounds.width, targetBounds.height);
                        }
                        pomodoroWindow.setResizable(true);
                        pomodoroWindow.setAspectRatio(this.getMiniWindowStyle() === 'ring' ? 1 : 0);
                    } catch (e) { }
                    try {
                        await pomodoroWindow.webContents.executeJavaScript(`document.body.classList.add('mini-mode');document.body.classList.remove('docked-mode');`);
                    } catch (e) { }
                } else if (!preserveBounds && this.isDocked) {
                    // 不要在复用/重载内容时缓存当前 bounds，避免把吸附尺寸误存为正常尺寸
                    try {
                        const electronReq = (window as any).require;
                        const remote = electronReq?.('@electron/remote') || electronReq?.('electron')?.remote || (window as any).require('electron')?.remote;
                        const screen = remote?.screen || (electronReq?.('electron')?.screen || null);
                        if (screen && screen.getPrimaryDisplay) {
                            const primary = screen.getPrimaryDisplay();
                            const { width: sw, height: sh } = primary.workAreaSize;
                            const barWidth = 8;
                            const position = this.settings.pomodoroDockPosition || 'right';

                            if (position === 'top') {
                                pomodoroWindow.setBounds({ x: 0, y: 0, width: sw, height: barWidth });
                            } else if (position === 'left') {
                                pomodoroWindow.setBounds({ x: 0, y: 0, width: barWidth, height: sh });
                            } else if (position === 'bottom') {
                                pomodoroWindow.setBounds({ x: 0, y: sh - barWidth, width: sw, height: barWidth });
                            } else {
                                // Default right
                                pomodoroWindow.setBounds({ x: sw - barWidth, y: 0, width: barWidth, height: sh });
                            }
                            pomodoroWindow.setResizable(false);
                        }
                    } catch (e) { }
                    try {
                        await pomodoroWindow.webContents.executeJavaScript(`document.body.classList.add('docked-mode');document.body.classList.remove('mini-mode');`);
                    } catch (e) { }
                } else if (!preserveBounds) {
                    // 正常窗口，恢复可拖拽大小
                    try {
                        pomodoroWindow.setResizable(true);
                        if (this.normalWindowBounds) {
                            pomodoroWindow.setBounds({
                                x: this.normalWindowBounds.x,
                                y: this.normalWindowBounds.y,
                                width: 240,
                                height: 235
                            });
                            this.normalWindowBounds = null;
                        } else {
                            pomodoroWindow.setSize(240, 235);
                        }
                    } catch (e) { }
                    try {
                        await pomodoroWindow.webContents.executeJavaScript(`document.body.classList.remove('mini-mode');document.body.classList.remove('docked-mode');`);
                    } catch (e) { }
                }
            } catch (err) {
                console.warn("[PomodoroTimer] Error applying window mode to reused window:", err);
            }

            // Resume background audio if needed (because recreating window kills the audio)
            // loadURL 已经 await 完成，DOM 已就绪，缩短延迟以减少音频中断时间
            if (!this.isBackgroundAudioMuted && this.isRunning && !this.isPaused) {
                let src = '';
                let vol = this.workVolume;
                if (this.isWorkPhase) { src = this.settings.workSound; vol = this.workVolume; }
                else if (this.isLongBreak) { src = this.settings.longBreakSound; vol = this.longBreakVolume; }
                else { src = this.settings.breakSound; vol = this.breakVolume; }

                if (src) {
                    // loadURL 已 await，DOM 已就绪，仅需极短延迟确保渲染完成
                    setTimeout(async () => {
                        await this.playSoundInBrowserWindow(src, { loop: true, volume: vol });
                    }, 50);
                }
            }

            // 设置窗口事件监听器（如果需要重新注册）
            const electronReq = (window as any).require;
            const ipcMain = electronReq?.('electron')?.remote?.ipcMain || electronReq?.('@electron/remote')?.ipcMain || electronReq?.('electron')?.ipcMain;

            if (ipcMain) {
                // 清理旧的监听器
                const oldActionChannel = `pomodoro-action-${pomodoroWindow.id}`;
                const oldControlChannel = `pomodoro-control-${pomodoroWindow.id}`;
                ipcMain.removeAllListeners(oldActionChannel);
                ipcMain.removeAllListeners(oldControlChannel);

                // 解析 screen（用于 dock 操作）
                let screen: any = null;
                try {
                    const remote = electronReq?.('@electron/remote') || electronReq?.('electron')?.remote || (window as any).require('electron')?.remote;
                    screen = remote?.screen || electronReq?.('electron')?.screen || null;
                } catch (e) {
                    screen = null;
                }

                // 添加新的监听器，包含迷你/吸附/恢复等操作
                const actionHandler = (_event: any, method: string) => {
                    this.callMethod(method);
                };
                const controlHandler = (_event: any, action: string, pinState?: boolean) => {
                    switch (action) {
                        case 'pin':
                            this.isAlwaysOnTopPinned = !!pinState;
                            if (this.isAlwaysOnTopPinned) {
                                pomodoroWindow.setAlwaysOnTop(true, "screen-saver");
                            } else {
                                pomodoroWindow.setAlwaysOnTop(false);
                            }
                            break;
                        case 'minimize':
                            pomodoroWindow.minimize();
                            break;
                        case 'close':
                            pomodoroWindow.destroy();
                            break;
                        // heartbeat 已移除以避免向已销毁对象发送 IPC
                        case 'toggleMiniMode':
                            this.toggleBrowserWindowMiniMode(pomodoroWindow);
                            break;
                        case 'toggleDock':
                            this.toggleBrowserWindowDock(pomodoroWindow, screen);
                            break;
                        case 'restoreFromDocked':
                            this.restoreFromDocked(pomodoroWindow, screen);
                            break;
                        default:
                            break;
                    }
                };

                ipcMain.on(actionChannel, actionHandler);
                ipcMain.on(controlChannel, controlHandler);
            }

            // 在吸附模式下启用鼠标可以穿透透明区域（仅进度条响应鼠标）
            // FIX: 延迟执行确保 DOM 完全加载并稳定
            if (this.isDocked && pomodoroWindow && !pomodoroWindow.isDestroyed()) {
                setTimeout(() => {
                    if (this.isDocked && !pomodoroWindow.isDestroyed()) {
                        this.setupDockedMouseEvents(pomodoroWindow);
                    }
                }, 500);
            }

            // FIX: 恢复随机微休息定时器（如果启用且在工作阶段且正在运行）
            // 窗口重建恢复：保留已计算的随机触发时间，不重新随机
            if (this.randomRestEnabled && this.isWorkPhase && this.isRunning && !this.isPaused) {
                this.startRandomRestTimer(true);
            }

        } catch (error) {
            console.error("[PomodoroTimer] Failed to update window content:", error);
        }
    }

    /**
     * 更新独立窗口的显示
     */
    private updateBrowserWindowDisplay(window: any) {
        if (!window) return;
        try {
            if (window.isDestroyed && window.isDestroyed()) return;
        } catch (error) { return; }

        try {
            const currentState = this.getCurrentState();

            // Add extra info needed for display
            (currentState as any).todayFocusTime = this.recordManager.formatTime(this.recordManager.getTodayFocusTime());
            (currentState as any).weekFocusTime = this.recordManager.formatTime(this.recordManager.getWeekFocusTime());

            const settingsUpdate = {
                workDuration: this.settings.workDuration,
                breakDuration: this.settings.breakDuration,
                longBreakDuration: this.settings.longBreakDuration,
                dailyFocusGoal: (this.settings.dailyFocusGoal || 0),
                pomodoroDockPosition: this.settings.pomodoroDockPosition || 'top',
                pomodoroDockRestoreEvent: this.settings.pomodoroDockRestoreEvent || 'click',
                pomodoroMiniWindowStyle: this.getMiniWindowStyle()
            };

            // Send state to window using executeJavaScript
            const enhancedState = Object.assign({}, currentState, {
                isBackgroundAudioMuted: this.isBackgroundAudioMuted,
                workspaceDir: this.plugin?.getWorkspaceDir?.() || ''
            });
            const script = `if(window.updateLocalState) window.updateLocalState(${JSON.stringify(enhancedState)}, ${JSON.stringify(settingsUpdate)});`;

            window.webContents.executeJavaScript(script).catch(() => { });

        } catch (error) {
            console.warn('[PomodoroTimer] updateBrowserWindowDisplay failed', error);
        }
    }


    /**
     * 供 BrowserWindow 调用的方法
     */
    public callMethod(method: string, ...args: any[]) {
        try {
            switch (method) {
                case 'toggleTimer':
                    this.toggleTimer();
                    break;
                case 'resetTimer':
                    this.resetTimer();
                    break;
                case 'startWorkTime':
                    this.startWorkTime();
                    break;
                case 'startShortBreak':
                    this.startShortBreak();
                    break;
                case 'startLongBreak':
                    this.startLongBreak();
                    break;
                case 'toggleMode':
                    this.toggleMode();
                    break;
                case 'showSwitchMenuPopup':
                    this.showNativeSwitchMenuPopup();
                    break;
                case 'showStatusMenuPopup':
                    this.showNativeSwitchMenuPopup('status');
                    break;
                case 'showMoreMenuPopup':
                    this.showNativeSwitchMenuPopup('more');
                    break;
                case 'openPomodoroSettings':
                    this.openPomodoroSettings();
                    break;
                case 'toggleRandomRest':
                    this.toggleRandomRest();
                    break;
                case 'toggleFullscreen':
                    this.toggleFullscreen();
                    break;
                case 'exitFullscreen':
                    this.exitFullscreen();
                    break;
                case 'openRelatedNote':
                    this.openRelatedNote();
                    break;
                case 'handleTaskTitleClick':
                    this.handleTaskTitleClick();
                    break;
                case 'openTaskEditDialog':
                    this.openTaskEditDialog();
                    break;
                case 'showStats':
                    this.showStatsPanel();
                    break;
                case 'editTime':
                    this.editTime();
                    break;
                case 'toggleBackgroundAudio':
                    this.toggleBackgroundAudio();
                    break;
                case 'setBackgroundVolume':
                    this.setBackgroundVolume(args[0]);
                    break;
                case 'syncTimerState':
                    this.reconcileTimerState();
                    break;
                default:
                    console.warn('[PomodoroTimer] Unknown method:', method);
            }

            // 方法调用后更新窗口显示
            if (this.container && typeof (this.container as any).webContents !== 'undefined') {
                const self = this;
                setTimeout(() => self.updateBrowserWindowDisplay(self.container), 100);
            }
        } catch (error) {
            console.error('[PomodoroTimer] callMethod error:', method, error);
        }
    }

    /**
     * 切换 BrowserWindow 的迷你模式
     */
    private toggleBrowserWindowMiniMode(pomodoroWindow: any) {
        if (!pomodoroWindow || pomodoroWindow.isDestroyed()) {
            return;
        }

        try {
            if (pomodoroWindow.isFullScreen()) {
                pomodoroWindow.once('leave-full-screen', () => {
                    if (!pomodoroWindow.isDestroyed()) this.toggleBrowserWindowMiniMode(pomodoroWindow);
                });
                this.setBrowserWindowFullscreen(false);
                return;
            }
            // 如果窗口是最大化状态，先退出最大化
            if (pomodoroWindow.isMaximized && pomodoroWindow.isMaximized()) {
                pomodoroWindow.unmaximize();
                // 等待窗口恢复正常大小后再执行模式切换
                setTimeout(() => {
                    this.toggleBrowserWindowMiniMode(pomodoroWindow);
                }, 300);
                return;
            }

            this.isMiniMode = !this.isMiniMode;

            if (this.isMiniMode) {
                // 进入迷你模式
                // 保存当前窗口大小和位置
                const bounds = pomodoroWindow.getBounds();
                this.normalWindowBounds = {
                    x: bounds.x,
                    y: bounds.y,
                    width: 240,
                    height: 235
                };

                const miniStyle = this.getMiniWindowStyle();
                const miniBoundsSource = (miniStyle === 'ring' || miniStyle === 'horizontal' || miniStyle === 'minimal')
                    ? null
                    : pomodoroWindow.getBounds();
                this.applyMiniWindowBounds(pomodoroWindow, miniBoundsSource);

                // 如果之前有保存过 miniWindowBounds，恢复到该位置
                if (this.miniWindowBounds) {
                    pomodoroWindow.setPosition(this.miniWindowBounds.x, this.miniWindowBounds.y);
                }

                this.adjustBrowserWindowBounds(pomodoroWindow);

                // 添加迷你模式样式
                pomodoroWindow.webContents.executeJavaScript(`
document.body.classList.add('mini-mode');
document.body.classList.remove('docked-mode');
`).catch((e: any) => console.error(e));
            } else {
                // 退出迷你模式
                // 保存当前 mini 模式窗口位置
                const currentBounds = pomodoroWindow.getBounds();
                this.miniWindowBounds = {
                    x: currentBounds.x,
                    y: currentBounds.y,
                    width: currentBounds.width,
                    height: currentBounds.height
                };

                // 正常模式的窗口大小
                const normalWidth = 240;
                const normalHeight = 235;

                // 优先使用之前保存的正常窗口位置；若无则以 mini 模式窗口中心为基准
                let newX = this.normalWindowBounds ? this.normalWindowBounds.x : (currentBounds.x + (currentBounds.width - normalWidth) / 2);
                let newY = this.normalWindowBounds ? this.normalWindowBounds.y : (currentBounds.y + (currentBounds.height - normalHeight) / 2);

                // 获取屏幕尺寸以进行边界检查
                let minX = 0;
                let minY = 0;
                let maxX = 1920 - normalWidth;
                let maxY = 1080 - normalHeight;

                try {
                    const electronReq = (window as any).require;
                    const remote = electronReq?.('@electron/remote') || electronReq?.('electron')?.remote;
                    const screen = remote?.screen || electronReq?.('electron')?.screen;
                    if (screen) {
                        const targetDisplay = screen.getDisplayMatching
                            ? screen.getDisplayMatching({ x: newX, y: newY, width: normalWidth, height: normalHeight })
                            : (screen.getDisplayNearestPoint
                                ? screen.getDisplayNearestPoint({
                                    x: Math.round(newX + normalWidth / 2),
                                    y: Math.round(newY + normalHeight / 2)
                                })
                                : screen.getPrimaryDisplay?.());

                        if (targetDisplay && targetDisplay.workArea) {
                            const wa = targetDisplay.workArea;
                            minX = wa.x;
                            minY = wa.y;
                            maxX = Math.max(minX, wa.x + wa.width - normalWidth);
                            maxY = Math.max(minY, wa.y + wa.height - normalHeight);
                        }
                    }
                } catch (e) {
                    const availWidth = window.screen.availWidth || 1920;
                    const availHeight = window.screen.availHeight || 1080;
                    maxX = Math.max(0, availWidth - normalWidth);
                    maxY = Math.max(0, availHeight - normalHeight);
                }

                // 确保窗口不超出屏幕边界
                newX = Math.max(minX, Math.min(newX, maxX));
                newY = Math.max(minY, Math.min(newY, maxY));

                // 设置窗口大小和位置
                pomodoroWindow.setBounds({
                    x: Math.round(newX),
                    y: Math.round(newY),
                    width: normalWidth,
                    height: normalHeight
                });

                pomodoroWindow.setResizable(true);
                pomodoroWindow.setAspectRatio(0); // 取消比例限制

                // 移除迷你模式样式
                pomodoroWindow.webContents.executeJavaScript(`
document.body.classList.remove('mini-mode');
`).catch((e: any) => console.error(e));
            }

            // 更新显示
            setTimeout(() => this.updateBrowserWindowDisplay(pomodoroWindow), 100);
        } catch (error) {
            console.error('[PomodoroTimer] toggleBrowserWindowMiniMode error:', error);
        }
    }

    private adjustBrowserWindowBounds(pomodoroWindow: any) {
        if (!pomodoroWindow || pomodoroWindow.isDestroyed() || this.isDocked) return;
        try {
            const bounds = pomodoroWindow.getBounds();
            const electronReq = (window as any).require;
            const remote = electronReq?.('@electron/remote') || electronReq?.('electron')?.remote;
            const screen = remote?.screen || electronReq?.('electron')?.screen;
            if (screen) {
                const targetDisplay = screen.getDisplayMatching
                    ? screen.getDisplayMatching(bounds)
                    : (screen.getDisplayNearestPoint
                        ? screen.getDisplayNearestPoint({
                            x: Math.round(bounds.x + bounds.width / 2),
                            y: Math.round(bounds.y + bounds.height / 2)
                        })
                        : screen.getPrimaryDisplay?.());

                if (targetDisplay && targetDisplay.workArea) {
                    const wa = targetDisplay.workArea;
                    const minX = wa.x;
                    const minY = wa.y;
                    const maxX = Math.max(minX, wa.x + wa.width - bounds.width);
                    const maxY = Math.max(minY, wa.y + wa.height - bounds.height);

                    const clampedX = Math.max(minX, Math.min(bounds.x, maxX));
                    const clampedY = Math.max(minY, Math.min(bounds.y, maxY));

                    if (clampedX !== bounds.x || clampedY !== bounds.y) {
                        pomodoroWindow.setPosition(Math.round(clampedX), Math.round(clampedY));
                    }
                }
            }
        } catch (e) {
            console.warn('[PomodoroTimer] adjustBrowserWindowBounds error:', e);
        }
    }

    /**
     * 切换 BrowserWindow 的吸附模式
     */
    private toggleBrowserWindowDock(pomodoroWindow: any, _screen: any) {
        if (!pomodoroWindow || pomodoroWindow.isDestroyed()) {
            return;
        }

        try {
            if (pomodoroWindow.isFullScreen()) {
                pomodoroWindow.once('leave-full-screen', () => {
                    if (!pomodoroWindow.isDestroyed()) this.toggleBrowserWindowDock(pomodoroWindow, _screen);
                });
                this.setBrowserWindowFullscreen(false);
                return;
            }
            if (!this.isDocked) {
                // Entering docked mode -> Save current bounds
                if (!pomodoroWindow.isMaximized()) {
                    const bounds = pomodoroWindow.getBounds();
                    this.normalWindowBounds = {
                        x: bounds.x,
                        y: bounds.y,
                        width: 240,
                        height: 235
                    };
                }
                this.isMiniMode = false;
                this.isDocked = true;
            } else {
                // Leaving docked mode
                this.isDocked = false;
            }

            // 标记窗口正在重建，防止 closed 事件杀死计时器和音频状态
            this.isRecreatingWindow = true;

            // Close and recreate window to apply transparent/non-transparent settings
            pomodoroWindow.destroy();

            // Wait briefly for cleanup then recreate
            setTimeout(() => {
                this.isRecreatingWindow = false;
                this.createBrowserWindow();
            }, 50);

        } catch (error) {
            this.isRecreatingWindow = false;
            console.error('[PomodoroTimer] toggleBrowserWindowDock error:', error);
        }
    }

    /**
     * 从吸附模式恢复到正常模式
     */
    private restoreFromDocked(pomodoroWindow: any, screen: any) {
        if (!pomodoroWindow || pomodoroWindow.isDestroyed() || !this.isDocked) {
            return;
        }

        // 调用 toggleDock 来恢复
        this.toggleBrowserWindowDock(pomodoroWindow, screen);
    }

    /**
     * 从吸附模式恢复到正常模式（用于非自动模式下阶段完成时自动恢复）
     * 支持 BrowserWindow 模式和 DOM 窗口模式
     */
    private restoreFromDockedMode() {
        if (!this.isDocked) return;

        console.log("[PomodoroTimer] Phase completed in manual mode; automatically restoring from docked mode");

        // BrowserWindow 模式
        const pomodoroWindow = PomodoroTimer.browserWindowInstance;
        if (pomodoroWindow && !pomodoroWindow.isDestroyed()) {
            try {
                let electron: any;
                try {
                    electron = (window as any).require('electron');
                } catch (e) {
                    console.error('[PomodoroTimer] Failed to require electron', e);
                    return;
                }
                const screen = electron.remote?.screen || electron.screen;
                this.restoreFromDocked(pomodoroWindow, screen);
                showMessage(i18n('exitDockMode') || '已自动退出吸附模式', 2000);
            } catch (error) {
                console.error('[PomodoroTimer] restoreFromDockedMode error:', error);
            }
        } else if (!this.isTabMode && this.container) {
            // DOM 窗口模式
            this.exitDOMWindowDock();
            showMessage(i18n('exitDockMode') || '已自动退出吸附模式', 2000);
        }
    }

    private formatTime(seconds: number): string {
        const mins = Math.floor(Math.abs(seconds) / 60);
        const secs = Math.floor(Math.abs(seconds) % 60);
        return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')} `;
    }

    private applyDomMinimizedStyle() {
        if (!this.container) return;
        this.container.classList.remove('minimized-style-ring', 'minimized-style-horizontal', 'minimized-style-minimal');

        const style = this.getMiniWindowStyle();
        // DOM 模式使用与独立窗口相同的横条尺寸，避免按手机视口计算 mini 内部比例。
        const { width, height } = this.resolveMiniWindowBounds();
        this.container.style.setProperty('--pomodoro-mini-width', `${width}px`);
        this.container.style.setProperty('--pomodoro-mini-height', `${height}px`);
        if (style === 'horizontal') {
            this.container.classList.add('minimized-style-horizontal');
        } else if (style === 'minimal') {
            this.container.classList.add('minimized-style-minimal');
        } else {
            this.container.classList.add('minimized-style-ring');
        }
    }

    private getDomMinimizedState(): { progress: number; color: string; icon: string; timeText: string } {
        let progress = 0;
        let color = '#FF6B6B';

        if (this.isCountUp) {
            if (this.isWorkPhase) {
                const pomodoroLength = Math.max(1, this.settings.workDuration * 60);
                const currentCycleTime = this.timeElapsed % pomodoroLength;
                progress = currentCycleTime / pomodoroLength;
                color = '#FF6B6B';
            } else {
                const totalBreakTime = this.isLongBreak ?
                    this.settings.longBreakDuration * 60 :
                    this.settings.breakDuration * 60;
                progress = totalBreakTime > 0 ? (totalBreakTime - this.breakTimeLeft) / totalBreakTime : 0;
                color = this.isLongBreak ? '#9C27B0' : '#4CAF50';
            }
        } else {
            progress = this.totalTime > 0 ? (this.totalTime - this.timeLeft) / this.totalTime : 0;
            color = this.isWorkPhase ? '#FF6B6B' : (this.isLongBreak ? '#9C27B0' : '#4CAF50');
        }

        progress = Math.max(0, Math.min(1, progress));

        let icon = '🍅';
        if (this.isWorkPhase) {
            icon = this.isCountUp ? '⏱️' : '🍅';
        } else {
            icon = this.isLongBreak ? '🧘' : '🍵';
        }

        const displaySeconds = this.isCountUp
            ? (this.isWorkPhase ? this.timeElapsed : this.breakTimeLeft)
            : this.timeLeft;

        return {
            progress,
            color,
            icon,
            timeText: this.formatTime(displaySeconds).trim()
        };
    }

    private getMiniWindowStyle(): 'ring' | 'horizontal' | 'minimal' {
        const style = this.settings?.pomodoroMiniWindowStyle;
        if (style === 'horizontal' || style === 'minimal') {
            return style;
        }
        return 'ring';
    }

    private resolveMiniWindowBounds(bounds?: { width: number; height: number } | null): { width: number; height: number } {
        const style = this.getMiniWindowStyle();
        const defaults = {
            ring: { width: 50, height: 50 },
            horizontal: { width: 150, height: 32 },
            minimal: { width: 130, height: 22 }
        };
        const fallback = defaults[style];

        if (!bounds) {
            return fallback;
        }

        const width = Number(bounds.width);
        const height = Number(bounds.height);

        // 如果传入的 bounds 来自正常窗口（宽度 >= 200 或高度 >= 100），说明不是来自上一次迷你窗口的尺寸，直接使用默认尺寸
        if (width >= 200 || height >= 100) {
            return fallback;
        }

        if (style === 'ring') {
            const candidate = width > 0 ? width : (height > 0 ? height : fallback.width);
            if (!Number.isFinite(candidate) || candidate <= 0) {
                return fallback;
            }
            const size = Math.max(40, Math.min(100, Math.round(candidate)));
            return { width: size, height: size };
        }

        const minWidth = style === 'horizontal' ? 150 : 88;
        const maxWidth = style === 'horizontal' ? 260 : 220;
        const minHeight = style === 'horizontal' ? 24 : 18;
        const maxHeight = style === 'horizontal' ? 44 : 50;

        const nextWidth = Number.isFinite(width) && width > 0
            ? Math.max(minWidth, Math.min(maxWidth, Math.round(width)))
            : fallback.width;
        const nextHeight = Number.isFinite(height) && height > 0
            ? Math.max(minHeight, Math.min(maxHeight, Math.round(height)))
            : fallback.height;

        return { width: nextWidth, height: nextHeight };
    }

    private applyMiniWindowBounds(pomodoroWindow: any, bounds?: { width: number; height: number } | null) {
        const { width, height } = this.resolveMiniWindowBounds(bounds);
        pomodoroWindow.setSize(width, height);
        pomodoroWindow.setResizable(true);
        pomodoroWindow.setAspectRatio(this.getMiniWindowStyle() === 'ring' ? 1 : 0);
    }

    /**
     * 在 BrowserWindow 模式下设置音频权限维护机制
     * 注意：由于 BrowserWindow 创建时设置了 autoplayPolicy: 'no-user-gesture-required'
     * 并且音频会在 BrowserWindow 内播放，因此不需要在主窗口维护音频权限
     * 这个方法主要用于兼容性，实际上 initializeAudioPlayback 会在 BrowserWindow 模式下直接返回
     */
    public async updateSettings(settings: any) {
        const oldUseGlobalWindow = this.shouldUseGlobalPomodoroWindow(this.settings);
        const oldDockPosition = this.settings?.pomodoroDockPosition;
        const oldMiniWindowStyle = this.settings?.pomodoroMiniWindowStyle;
        this.settings = settings;

        // 更新 DOM 模式下吸附按钮的 emoji（无论是否处于吸附模式）
        if ((this as any).dockBtnElement) {
            setPomodoroToolbarIcon((this as any).dockBtnElement, this.getDockPositionEmoji(settings.pomodoroDockPosition));
        }

        const newUseGlobalWindow = this.shouldUseGlobalPomodoroWindow(settings);
        const isBrowserWindow =
            !this.isTabMode &&
            this.container &&
            typeof (this.container as any).webContents !== 'undefined';

        if (!this.isRunning && oldUseGlobalWindow !== newUseGlobalWindow) {
            if (newUseGlobalWindow && !isBrowserWindow) {
                if (this.container?.parentNode) {
                    this.container.parentNode.removeChild(this.container);
                }
                this.isWindowClosed = false;
                await this.createBrowserWindow();
            } else if (!newUseGlobalWindow && isBrowserWindow) {
                this.isRecreatingWindow = true;
                try {
                    const currentWindow = PomodoroTimer.browserWindowInstance;
                    if (currentWindow && !currentWindow.isDestroyed()) {
                        currentWindow.destroy();
                    }
                } finally {
                    const host = document.createElement('div');
                    document.body.appendChild(host);
                    this.createDOMWindow(host);
                    this.isWindowClosed = false;
                    if (PomodoroTimer.browserWindowTimer === this) {
                        PomodoroTimer.browserWindowTimer = null;
                    }
                    this.isRecreatingWindow = false;
                    this.updateDisplay();
                    this.updateStatsDisplay();
                }
            }
        }

        const pomodoroWindow = PomodoroTimer.browserWindowInstance;
        if (pomodoroWindow && !pomodoroWindow.isDestroyed()) {
            const needsWindowContentReload =
                oldDockPosition !== settings?.pomodoroDockPosition ||
                oldMiniWindowStyle !== settings?.pomodoroMiniWindowStyle;
            if (needsWindowContentReload) {
                // 仅窗口吸附方向或迷你样式变化时才重载独立窗口，避免普通设置变更中断计时和背景音
                await this.updateBrowserWindowContent(pomodoroWindow);
            } else {
                this.updateBrowserWindowDisplay(pomodoroWindow);
            }
        } else if (this.isDocked && !this.isTabMode) {
            // DOM 窗口吸附模式：如果吸附位置改变，重新应用吸附样式
            if (oldDockPosition !== settings.pomodoroDockPosition) {
                console.log('[PomodoroTimer] Dock position changed, reapplying dock style');
                // 先退出再重新进入吸附模式以应用新位置
                this.exitDOMWindowDock();
                this.enterDOMWindowDock();
            }
        }

        if (this.isMinimized && this.container && typeof (this.container as any).webContents === 'undefined') {
            this.applyDomMinimizedStyle();
            this.updateMinimizedDisplay();
        }
    }

    private getCacheKey(resolvedUrl: string): string {
        if (!resolvedUrl) return '';
        try {
            return new URL(resolvedUrl, window.location.href).href;
        } catch (e) {
            return resolvedUrl;
        }
    }

    private async initAudioContext() {
        if (this.audioCtx) return;
        try {
            const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
            if (AudioContextClass) {
                this.audioCtx = new AudioContextClass();
            }
        } catch (e) {
            console.warn('[PomodoroTimer] Failed to initialize AudioContext:', e);
        }
    }

    private async resumeAudioContext() {
        await this.initAudioContext();
        if (this.audioCtx && this.audioCtx.state === 'suspended') {
            try {
                await this.audioCtx.resume();
            } catch (e) {
                console.warn('[PomodoroTimer] Failed to resume AudioContext:', e);
            }
        }
    }

    private async preloadAudioBuffer(resolvedUrl: string): Promise<AudioBuffer | null> {
        if (!resolvedUrl) return null;
        const cacheKey = this.getCacheKey(resolvedUrl);
        if (this.audioBuffers.has(cacheKey)) {
            return this.audioBuffers.get(cacheKey)!;
        }

        try {
            await this.initAudioContext();
            if (!this.audioCtx) return null;

            const response = await fetch(cacheKey);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);

            const arrayBuffer = await response.arrayBuffer();
            const audioBuffer = await new Promise<AudioBuffer>((resolve, reject) => {
                this.audioCtx!.decodeAudioData(arrayBuffer, resolve, reject);
            });

            this.audioBuffers.set(cacheKey, audioBuffer);
            return audioBuffer;
        } catch (e) {
            console.warn('[PomodoroTimer] Failed to preload audio buffer:', resolvedUrl, e);
            return null;
        }
    }

    private async playAudioBuffer(resolvedUrl: string, loop: boolean = false, volume: number = 1, generation = this.audioPlaybackGeneration): Promise<boolean> {
        try {
            await this.resumeAudioContext();
            if (!this.audioCtx || generation !== this.audioPlaybackGeneration || this.isWindowClosed) return false;

            const buffer = await this.preloadAudioBuffer(resolvedUrl);
            if (!buffer || !this.audioCtx || generation !== this.audioPlaybackGeneration || this.isWindowClosed) return false;

            this.stopAudioBuffer(resolvedUrl);

            const source = this.audioCtx.createBufferSource();
            source.buffer = buffer;
            source.loop = loop;

            const gainNode = this.audioCtx.createGain();
            gainNode.gain.value = volume;

            source.connect(gainNode);
            gainNode.connect(this.audioCtx.destination);

            source.start(0);

            const cacheKey = this.getCacheKey(resolvedUrl);
            this.activeSources.set(cacheKey, { source, gainNode });

            if (!loop) {
                source.onended = () => {
                    if (this.activeSources.get(cacheKey)?.source === source) {
                        this.activeSources.delete(cacheKey);
                    }
                };
            }

            return true;
        } catch (e) {
            console.warn('[PomodoroTimer] Failed to play audio buffer:', resolvedUrl, e);
            return false;
        }
    }

    private stopAudioBuffer(resolvedUrl: string) {
        const cacheKey = this.getCacheKey(resolvedUrl);
        const active = this.activeSources.get(cacheKey);
        if (active) {
            try {
                active.source.stop();
            } catch (e) {
                // ignore
            }
            this.activeSources.delete(cacheKey);
        }
    }

    private stopAllAudioBuffers() {
        this.activeSources.forEach(active => {
            try {
                active.source.stop();
            } catch (e) { }
        });
        this.activeSources.clear();
    }

    private setAudioBufferVolume(resolvedUrl: string, volume: number) {
        if (!this.audioCtx) return;
        const cacheKey = this.getCacheKey(resolvedUrl);
        const active = this.activeSources.get(cacheKey);
        if (active) {
            try {
                active.gainNode.gain.setValueAtTime(volume, this.audioCtx.currentTime);
            } catch (e) {
                console.warn('[PomodoroTimer] Failed to set audio buffer volume:', resolvedUrl, e);
            }
        }
    }
}
