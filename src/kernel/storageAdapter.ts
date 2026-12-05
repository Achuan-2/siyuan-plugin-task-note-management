import type { IStorage, IDataObject } from "siyuan/kernel";
import { REMINDER_DATA_FILE } from "./constants";

export interface KernelStorage {
    loadData(path: string, strict?: boolean): Promise<any>;
    saveData(path: string, data: any): Promise<void>;
    removeData(path: string, strict?: boolean): Promise<void>;
    readDir(dir: string, strict?: boolean): Promise<Array<{ name: string; isDir: boolean; isSymlink: boolean; updated: number }>>;
}

/** Go 的文件系统错误随平台和系统语言变化；首次使用时父目录也可能尚未创建。 */
function isMissingStoragePath(error: any): boolean {
    if (error?.code === 'ENOENT') return true;
    const message = String(error?.message || error);
    return /not exist|no such file|cannot find the (?:file|path)|系统找不到指定的(?:文件|路径)/i.test(message);
}

export function createKernelStorage(): KernelStorage {
    const storage = (globalThis as any).siyuan.storage as IStorage;

    return {
        async loadData(path: string, strict: boolean = false): Promise<any> {
            try {
                const obj: IDataObject = await storage.get(path);
                const text = await obj.text();
                if (!text || text.trim() === "") {
                    if (path === REMINDER_DATA_FILE) throw new Error("reminder.json is empty");
                    return null;
                }
                return JSON.parse(text);
            } catch (error: any) {
                if (isMissingStoragePath(error)) {
                    return null;
                }
                // 提醒和严格读取的后台状态出错时终止操作，避免覆盖或丢失去重记录。
                if (strict || path === REMINDER_DATA_FILE) throw error;
                console.warn(`[kernel] loadData failed for ${path}:`, error);
                return null;
            }
        },

        async saveData(path: string, data: any): Promise<void> {
            await storage.put(path, JSON.stringify(data ?? null));
        },

        async removeData(path: string, strict = false): Promise<void> {
            try {
                await storage.remove(path);
            } catch (error: any) {
                if (strict) throw error;
                console.warn(`[kernel] removeData failed for ${path}:`, error);
            }
        },

        async readDir(dir: string, strict = false): Promise<Array<{ name: string; isDir: boolean; isSymlink: boolean; updated: number }>> {
            try {
                const entries = await storage.list(dir);
                return entries.map((e) => ({
                    name: e.name,
                    isDir: e.isDir,
                    isSymlink: e.isSymlink,
                    updated: e.updated,
                }));
            } catch (error: any) {
                if (isMissingStoragePath(error)) return [];
                if (strict) throw error;
                console.warn(`[kernel] readDir failed for ${dir}:`, error);
                return [];
            }
        },
    };
}
