/** 等待本机思源已开始的同步结束，避免用同步前的文件提交任务编辑。 */
export class TaskSyncGate {
    private generation = 0;
    private active?: { done: Promise<void>; finish: () => void };

    constructor(private readonly waitMs = 15000) {}

    onSyncing(code: number): void {
        if (code === 0 && !this.active) {
            this.generation++;
            let finish!: () => void;
            const done = new Promise<void>(resolve => { finish = resolve; });
            this.active = { done, finish };
        } else if (code === 1 || code === 2) {
            this.generation++;
            this.release();
        }
    }

    release(): void {
        this.active?.finish();
        this.active = undefined;
    }

    async read<T>(readFile: () => Promise<T>): Promise<T> {
        const deadline = Date.now() + this.waitMs;
        for (;;) {
            while (this.active) {
                const remaining = deadline - Date.now();
                if (remaining <= 0) throw new TaskSyncBusy();
                let timeout: ReturnType<typeof setTimeout> | undefined;
                try {
                    await Promise.race([
                        this.active.done,
                        new Promise<never>((_, reject) => {
                            timeout = setTimeout(() => reject(new TaskSyncBusy()), remaining);
                        }),
                    ]);
                } finally {
                    clearTimeout(timeout);
                }
            }
            const generation = this.generation;
            try {
                const value = await readFile();
                // 如果在读取期间收到了新的同步通知，这次读取不能用于保存。
                if (generation === this.generation) return value;
            } catch (error) {
                if (generation === this.generation) throw error;
            }
            if (Date.now() >= deadline) throw new TaskSyncBusy();
        }
    }
}

export class TaskSyncBusy extends Error {
    constructor() {
        super('SiYuan is still syncing. Try saving the task again after sync finishes.');
    }
}
