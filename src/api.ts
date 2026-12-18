/**
 * Copyright (c) 2023 frostime. All rights reserved.
 * https://github.com/frostime/sy-plugin-template-vite
 * 
 * See API Document in [API.md](https://github.com/siyuan-note/siyuan/blob/master/API.md)
 * API 文档见 [API_zh_CN.md](https://github.com/siyuan-note/siyuan/blob/master/API_zh_CN.md)
 */

import { fetchPost, fetchSyncPost, IWebSocketData, openTab, Constants, platformUtils, showMessage } from "siyuan";

import { getFrontend, openMobileFileById } from 'siyuan';
import { getPluginInstance, i18n } from "./pluginInstance";
import { supportsTaskBookmark } from "./utils/taskBookmark";
import { createDocumentWithMarkdown } from "./utils/documentCreation";
export async function request(url: string, data: any, allowMissingBlock = false) {
    // 绑定块可能在后台同步前被删除。关闭宿主的自动提示后，只静默处理明确的块缺失错误。
    const response: IWebSocketData = allowMissingBlock
        ? await fetchSyncPost(url, data, undefined, false)
        : await fetchSyncPost(url, data);
    if (allowMissingBlock && response.code !== 0 && response.msg &&
        !/^(?:block(?: tree)?|tree) not found(?:\s*\[[^\]]*\])?$/i.test(response.msg.trim())) {
        showMessage(response.msg, 7000, "error");
    }
    let res = response.code === 0 ? response.data : null;
    return res;
}

// **************************************** Noteboook ****************************************
export async function refreshSql() {
    return fetchSyncPost('/api/sqlite/flushTransaction');
}

export async function lsNotebooks(): Promise<IReslsNotebooks> {
    let url = '/api/notebook/lsNotebooks';
    return request(url, '');
}


export async function openNotebook(notebook: NotebookId) {
    let url = '/api/notebook/openNotebook';
    return request(url, { notebook: notebook });
}


export async function closeNotebook(notebook: NotebookId) {
    let url = '/api/notebook/closeNotebook';
    return request(url, { notebook: notebook });
}


export async function renameNotebook(notebook: NotebookId, name: string) {
    let url = '/api/notebook/renameNotebook';
    return request(url, { notebook: notebook, name: name });
}


export async function createNotebook(name: string): Promise<Notebook> {
    let url = '/api/notebook/createNotebook';
    return request(url, { name: name });
}


export async function removeNotebook(notebook: NotebookId) {
    let url = '/api/notebook/removeNotebook';
    return request(url, { notebook: notebook });
}


export async function getNotebookConf(notebook: NotebookId): Promise<IResGetNotebookConf> {
    let data = { notebook: notebook };
    let url = '/api/notebook/getNotebookConf';
    return request(url, data);
}


export async function setNotebookConf(notebook: NotebookId, conf: NotebookConf): Promise<NotebookConf> {
    let data = { notebook: notebook, conf: conf };
    let url = '/api/notebook/setNotebookConf';
    return request(url, data);
}


// **************************************** File Tree ****************************************

export async function getDoc(id: BlockId) {
    let data = {
        id: id
    };
    let url = '/api/filetree/getDoc';
    return request(url, data);
}


export async function createDocWithMd(notebook: NotebookId, path: string, markdown: string): Promise<DocumentId> {
    return createDocumentWithMarkdown(notebook, path, markdown);
}

export async function searchDocs(k: string, flashcard: boolean = false): Promise<IResSearchDocs[]> {
    let data = {
        k: k,
        flashcard: flashcard
    };
    let url = '/api/filetree/searchDocs';
    return request(url, data);
}

export async function renameDoc(notebook: NotebookId, path: string, title: string): Promise<DocumentId> {
    let data = {
        doc: notebook,
        path: path,
        title: title
    };
    let url = '/api/filetree/renameDoc';
    return request(url, data);
}

export async function renameDocByID(id: string, title: string): Promise<DocumentId> {
    let data = {
        id: id,
        title: title
    };
    let url = '/api/filetree/renameDocByID';
    return request(url, data);
}


export async function removeDoc(notebook: NotebookId, path: string) {
    let data = {
        notebook: notebook,
        path: path,
    };
    let url = '/api/filetree/removeDoc';
    return request(url, data);
}


export async function moveDocs(fromPaths: string[], toNotebook: NotebookId, toPath: string) {
    let data = {
        fromPaths: fromPaths,
        toNotebook: toNotebook,
        toPath: toPath
    };
    let url = '/api/filetree/moveDocs';
    return request(url, data);
}

export async function moveDocsByID(fromIDs: string[], toID: string) {
    let data = {
        fromIDs: fromIDs,
        toID: toID
    };
    let url = '/api/filetree/moveDocsByID';
    return request(url, data);
}


export async function getHPathByPath(notebook: NotebookId, path: string): Promise<string> {
    let data = {
        notebook: notebook,
        path: path
    };
    let url = '/api/filetree/getHPathByPath';
    return request(url, data);
}


export async function getHPathByID(id: BlockId): Promise<string> {
    let data = {
        id: id
    };
    let url = '/api/filetree/getHPathByID';
    return request(url, data);
}


export async function getIDsByHPath(notebook: NotebookId, path: string): Promise<BlockId[]> {
    let data = {
        notebook: notebook,
        path: path
    };
    let url = '/api/filetree/getIDsByHPath';
    return request(url, data);
}

// **************************************** Asset Files ****************************************

export async function upload(assetsDirPath: string, files: any[]): Promise<IResUpload> {
    let form = new FormData();
    form.append('assetsDirPath', assetsDirPath);
    for (let file of files) {
        form.append('file[]', file);
    }
    let url = '/api/asset/upload';
    return request(url, form);
}

// **************************************** Block ****************************************
type DataType = "markdown" | "dom";
export type TaskListItemMarker = " " | "/" | "-" | "x";

export async function insertBlock(
    dataType: DataType, data: string,
    nextID?: BlockId, previousID?: BlockId, parentID?: BlockId
): Promise<IResdoOperations[]> {
    let payload = {
        dataType: dataType,
        data: data,
        nextID: nextID,
        previousID: previousID,
        parentID: parentID
    }
    let url = '/api/block/insertBlock';
    return request(url, payload);
}


export async function prependBlock(dataType: DataType, data: string, parentID: BlockId | DocumentId): Promise<IResdoOperations[]> {
    let payload = {
        dataType: dataType,
        data: data,
        parentID: parentID
    }
    let url = '/api/block/prependBlock';
    return request(url, payload);
}


export async function appendBlock(dataType: DataType, data: string, parentID: BlockId | DocumentId): Promise<IResdoOperations[]> {
    let payload = {
        dataType: dataType,
        data: data,
        parentID: parentID
    }
    let url = '/api/block/appendBlock';
    return request(url, payload);
}


export async function updateBlock(dataType: DataType, data: string, id: BlockId): Promise<IResdoOperations[]> {
    let payload = {
        dataType: dataType,
        data: data,
        id: id
    }
    let url = '/api/block/updateBlock';
    return request(url, payload);
}


export async function deleteBlock(id: BlockId): Promise<IResdoOperations[]> {
    let data = {
        id: id
    }
    let url = '/api/block/deleteBlock';
    return request(url, data);
}


export async function moveBlock(id: BlockId, previousID?: PreviousID, parentID?: ParentID): Promise<IResdoOperations[]> {
    let data = {
        id: id,
        previousID: previousID,
        parentID: parentID
    }
    let url = '/api/block/moveBlock';
    return request(url, data);
}


export async function foldBlock(id: BlockId) {
    let data = {
        id: id
    }
    let url = '/api/block/foldBlock';
    return request(url, data);
}


export async function unfoldBlock(id: BlockId) {
    let data = {
        id: id
    }
    let url = '/api/block/unfoldBlock';
    return request(url, data);
}


export async function getBlockKramdown(id: BlockId, mode: string = 'md'): Promise<IResGetBlockKramdown> {
    let data = {
        id: id,
        mode: mode
    }
    let url = '/api/block/getBlockKramdown';
    return (await request(url, data, true)) || { id, kramdown: "" };
}
export async function getBlockDOM(id: BlockId) {
    let data = {
        id: id
    }
    let url = '/api/block/getBlockDOM';
    return request(url, data);
}

export async function getHeadingChildrenDOM(id: BlockId) {
    let data = {
        id: id
    }
    let url = '/api/block/getHeadingChildrenDOM';
    return request(url, data);
}

export async function getChildBlocks(id: BlockId): Promise<IResGetChildBlock[]> {
    let data = {
        id: id
    }
    let url = '/api/block/getChildBlocks';
    return request(url, data);
}

export async function transferBlockRef(fromID: BlockId, toID: BlockId, refIDs: BlockId[]) {
    let data = {
        fromID: fromID,
        toID: toID,
        refIDs: refIDs
    }
    let url = '/api/block/transferBlockRef';
    return request(url, data);
}

export async function batchUpdateTaskListItemMarker(items: Array<{ id: BlockId; marker: TaskListItemMarker }>) {
    let data = {
        items: items
    };
    let url = '/api/block/batchUpdateTaskListItemMarker';
    return request(url, data);
}

// **************************************** Attributes ****************************************
export async function setBlockAttrs(id: BlockId, attrs: { [key: string]: string }) {
    if (!id || typeof id !== 'string' || !/^\d{14}-[a-zA-Z0-9]{7}$/.test(id)) {
        return null;
    }
    let data = {
        id: id,
        attrs: attrs
    }
    let url = '/api/attr/setBlockAttrs';
    return request(url, data, true);
}


export async function getBlockAttrs(id: BlockId): Promise<{ [key: string]: string }> {
    if (!id || typeof id !== 'string' || !/^\d{14}-[a-zA-Z0-9]{7}$/.test(id)) {
        return {};
    }
    let data = {
        id: id
    }
    let url = '/api/attr/getBlockAttrs';
    return (await request(url, data, true)) || {};
}

// **************************************** Block Project IDs Helpers ****************************************
/**
 * 解析块属性 custom-task-projectId 为数组（去重 & 去空格）
 * @param id block id
 */
export async function getBlockProjectIds(id: BlockId): Promise<string[]> {
    try {
        const attrs = await getBlockAttrs(id);
        if (!attrs || typeof attrs !== 'object') return [];
        const raw = attrs['custom-task-projectId'] || '';
        if (!raw) return [];
        return Array.from(new Set(raw.split(',').map(s => s.trim()).filter(s => s)));
    } catch (error) {
        console.warn('getBlockProjectIds failed:', error);
        return [];
    }
}

/**
 * 将数组写入块属性 custom-task-projectId（以逗号分隔），如果为空数组则清空属性
 */
export async function setBlockProjectIds(id: BlockId, projectIds: string[]): Promise<any> {
    try {
        const csv = projectIds && projectIds.length > 0 ? projectIds.join(',') : '';
        return await setBlockAttrs(id, { 'custom-task-projectId': csv });
    } catch (error) {
        console.warn('setBlockProjectIds failed:', error);
        throw error;
    }
}

/**
 * 将单个 projectId 添加到块的 custom-task-projectId 属性中（去重）
 */
export async function addBlockProjectId(id: BlockId, projectId: string): Promise<any> {
    if (!projectId) return;
    try {
        const ids = await getBlockProjectIds(id);
        if (!ids.includes(projectId)) {
            ids.push(projectId);
            return await setBlockProjectIds(id, ids);
        }
    } catch (error) {
        console.warn('addBlockProjectId failed:', error);
        throw error;
    }
}

/**
 * 从块的 custom-task-projectId 中移除一个 projectId，如果最后为空数组则清空属性
 */
export async function removeBlockProjectId(id: BlockId, projectId: string): Promise<any> {
    try {
        const ids = await getBlockProjectIds(id);
        const filtered = ids.filter(p => p !== projectId);
        return await setBlockProjectIds(id, filtered);
    } catch (error) {
        console.warn('removeBlockProjectId failed:', error);
        throw error;
    }
}

// **************************************** Block Reminder IDs Helpers ****************************************
/**
 * 解析块属性 custom-bind-reminders 为数组（去重 & 去空格）
 * @param id block id
 */
export async function getBlockReminderIds(id: BlockId): Promise<string[]> {
    try {
        const attrs = await getBlockAttrs(id);
        if (!attrs || typeof attrs !== 'object') return [];
        const raw = attrs['custom-bind-reminders'] || '';
        if (!raw) return [];
        return Array.from(new Set(raw.split(',').map(s => s.trim()).filter(s => s)));
    } catch (error) {
        console.warn('getBlockReminderIds failed:', error);
        return [];
    }
}

/**
 * 将数组写入块属性 custom-bind-reminders（以逗号分隔），如果为空数组则清空属性
 */
export async function setBlockReminderIds(id: BlockId, reminderIds: string[]): Promise<any> {
    try {
        const csv = reminderIds && reminderIds.length > 0 ? reminderIds.join(',') : '';
        return await setBlockAttrs(id, { 'custom-bind-reminders': csv });
    } catch (error) {
        console.warn('setBlockReminderIds failed:', error);
        throw error;
    }
}

/**
 * 将单个 reminderId 添加到块的 custom-bind-reminders 属性中（去重）
 */
export async function addBlockReminderId(id: BlockId, reminderId: string): Promise<any> {
    if (!reminderId) return;
    try {
        const ids = await getBlockReminderIds(id);
        if (!ids.includes(reminderId)) {
            ids.push(reminderId);
            return await setBlockReminderIds(id, ids);
        }
    } catch (error) {
        console.warn('addBlockReminderId failed:', error);
        throw error;
    }
}

/**
 * 从块的 custom-bind-reminders 中移除一个 reminderId，如果最后为空数组则清空属性
 */
export async function removeBlockReminderId(id: BlockId, reminderId: string): Promise<any> {
    try {
        const ids = await getBlockReminderIds(id);
        const filtered = ids.filter(r => r !== reminderId);
        return await setBlockReminderIds(id, filtered);
    } catch (error) {
        console.warn('removeBlockReminderId failed:', error);
        throw error;
    }
}

// **************************************** SQL ****************************************

export async function sql(sql: string): Promise<any[]> {
    let sqldata = {
        stmt: sql,
    };
    let url = '/api/query/sql';
    return request(url, sqldata);
}

export async function getHeadingDeleteTransaction(blockId: string): Promise<any> {
    let data = { id: blockId };
    let url = '/api/block/getHeadingDeleteTransaction';
    return request(url, data);
}

const blockIdPattern = /^\d{14}-[a-zA-Z0-9]{7}$/;

export async function getBlockByID(blockId: string): Promise<Block> {
    if (typeof blockId !== 'string' || !blockIdPattern.test(blockId)) return null;
    const data = await sql(`select * from blocks where id ='${blockId}'`);
    return data?.[0];
}

// 搜索结果可能截断长文本，仅供提醒预览和绑定使用。
const reminderBlockTypes: Record<string, string> = {
    NodeDocument: 'd', NodeParagraph: 'p', NodeHeading: 'h', NodeList: 'l', NodeListItem: 'i',
    NodeCodeBlock: 'c', NodeMathBlock: 'm', NodeTable: 't', NodeBlockquote: 'b', NodeSuperBlock: 's',
    NodeHTMLBlock: 'html', NodeBlockQueryEmbed: 'query_embed', NodeAttributeView: 'av',
    NodeIFrame: 'iframe', NodeWidget: 'widget', NodeThematicBreak: 'tb', NodeVideo: 'video',
    NodeAudio: 'audio', NodeCustomBlock: 'custom', NodeCallout: 'callout', NodeTabs: 'tabs',
    NodeTabItem: 'tab', NodeMindmap: 'mindmap', NodeMindmapItem: 'mindmap_item',
};

export async function getReminderBlockByID(blockId: string) {
    if (typeof blockId !== 'string' || !blockIdPattern.test(blockId)) return null;
    const block = await getBlockByID(blockId);
    if (block) return block;

    // 普通 SQL 查不到独立的加密索引。块树可以定位已解锁的笔记本。
    const info = await fetchSyncPost('/api/block/getBlockInfo', { id: blockId }, undefined, false);
    if (info.code !== 0 || !info.data?.box || !info.data.rootID) return null;
    const { box, rootID, rootTitle } = info.data;
    const result = await request('/api/search/fullTextSearchBlock', {
        notebook: box, method: 2, page: 1, pageSize: 1, groupBy: 0,
        query: `select * from blocks where id = '${blockId}'`,
    });
    const hit = result?.blocks?.[0];
    if (hit?.id !== blockId || hit.box !== box || hit.rootID !== rootID) return null;

    const entities: Record<string, string> = {
        '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&#34;': '"',
    };
    const decode = (text: string) => (text || '').replace(/&(?:amp|lt|gt|quot|#39|#34);/g, key => entities[key]);
    return {
        id: blockId, box, root_id: rootID, type: reminderBlockTypes[hit.type] || hit.type,
        content: blockId === rootID ? rootTitle : decode(hit.content),
        fcontent: decode(hit.fcontent), markdown: hit.markdown,
    };
}

export async function openBlock(blockId: string) {
    // 检测块是否存在
    const block = await getReminderBlockByID(blockId);
    if (!block) {
        throw new Error('块不存在');
    }
    // 判断是否是移动端
    const isMobile = getFrontend().endsWith('mobile');
    if (isMobile) {
        // 如果是mobile，直接打开块
        openMobileFileById(window.siyuan.ws.app, blockId);
        return;
    }
    // 判断块的类型
    const isDoc = block.type === 'd';
    if (isDoc) {
        openTab({
            app: window.siyuan.ws.app,
            doc: {
                id: blockId,
                action: ["cb-get-focus", "cb-get-scroll"]
            },
            keepCursor: false,
            removeCurrentTab: false,
            openNewTab: true
        });
    } else {
        openTab({
            app: window.siyuan.ws.app,
            doc: {
                id: blockId,
                action: ["cb-get-focus", "cb-get-context", "cb-get-hl"]
            },
            keepCursor: false,
            removeCurrentTab: false,
            openNewTab: true
        });

    }
}

// **************************************** Template ****************************************

export async function render(id: DocumentId, path: string): Promise<IResGetTemplates> {
    let data = {
        id: id,
        path: path
    }
    let url = '/api/template/render';
    return request(url, data);
}


export async function renderSprig(template: string): Promise<string> {
    let url = '/api/template/renderSprig';
    return request(url, { template: template });
}


// **************************************** File ****************************************



export async function getFile(path: string): Promise<any> {
    let data = {
        path: path
    }
    let url = '/api/file/getFile';
    return new Promise((resolve, _) => {
        fetchPost(url, data, (content: any) => {
            resolve(content)
        });
    });
}


/**
 * fetchPost will secretly convert data into json, this func merely return Blob
 * @param endpoint 
 * @returns 
 */
export const getFileBlob = async (path: string): Promise<Blob | null> => {
    const endpoint = '/api/file/getFile'
    let response = await fetch(endpoint, {
        method: 'POST',
        body: JSON.stringify({
            path: path
        })
    });
    if (!response.ok) {
        return null;
    }
    let data = await response.blob();
    return data;
}

export const getFileStat = async (path: string): Promise<{ mtime: number } | null> => {
    // Extract directory and filename from path
    const lastSlashIndex = path.lastIndexOf('/');
    if (lastSlashIndex === -1) {
        return null; // Invalid path
    }
    const dir = path.substring(0, lastSlashIndex);
    const filename = path.substring(lastSlashIndex + 1);

    try {
        const dirData = await readDir(dir);
        if (!dirData || !Array.isArray(dirData)) {
            return null;
        }
        const fileEntry = dirData.find(entry => entry.name === filename);
        if (!fileEntry || fileEntry.isDir) {
            return null;
        }
        // updated is in seconds, convert to milliseconds
        return { mtime: fileEntry.updated * 1000 };
    } catch (error) {
        console.warn('getFileStat failed:', error);
        return null;
    }
}


export async function putFile(path: string, isDir: boolean, file: any, app?: string) {
    let form = new FormData();
    form.append('path', path);
    form.append('isDir', isDir.toString());
    form.append('file', file);
    if (app) form.append('app', app);
    let url = '/api/file/putFile';
    return request(url, form);
}

export async function removeFile(path: string) {
    let data = {
        path: path // "/data/20210808180117-6v0mkxr/20200923234011-ieuun1p.sy"
    }
    let url = '/api/file/removeFile';
    return request(url, data);
}



/** 严格读取仅将不存在的目录视为空，其他错误保留给调用方处理。 */
export async function readDir(path: string, strict = false): Promise<Array<IResReadDir & { updated: number }>> {
    let data = {
        path: path
    }
    let url = '/api/file/readDir';
    if (strict) {
        const response = await fetchSyncPost(url, data);
        if (response?.code === 404) return [];
        if (response?.code !== 0 || !Array.isArray(response.data)) {
            throw new Error(`读取目录失败 (${path}): ${response?.msg || '无效的目录响应'}`);
        }
        return response.data;
    }
    return request(url, data);
}


// **************************************** Export ****************************************

export async function exportMdContent(id: DocumentId, yfm: boolean = false, fillCSSVar: boolean = false, refMode: number = 2, embedMode: number = 0, adjustHeadingLevel: boolean = true, imgTag: boolean = false): Promise<IResExportMdContent> {
    let data = {
        id: id,
        yfm: yfm,
        fillCSSVar: fillCSSVar, // true： 导出具体的css值，false：导出变量
        refMode: refMode, // 2：锚文本块链, 3：仅锚文本, 4：块引转脚注+锚点哈希
        embedMode: embedMode, //0：使用原始文本，1：使用 Blockquote
        adjustHeadingLevel: adjustHeadingLevel,
        imgTag: imgTag,
        preserveTaskMarkers: true, // 保留任务列表标记
    }
    let url = '/api/export/exportMdContent';
    return request(url, data);
}

export async function exportResources(paths: string[], name: string): Promise<IResExportResources> {
    let data = {
        paths: paths,
        name: name
    }
    let url = '/api/export/exportResources';
    return request(url, data);
}

// **************************************** Convert ****************************************

export type PandocArgs = string;
export async function pandoc(args: PandocArgs[]) {
    let data = {
        args: args
    }
    let url = '/api/convert/pandoc';
    return request(url, data);
}

// **************************************** Notification ****************************************

// /api/notification/pushMsg
// {
//     "msg": "test",
//     "timeout": 7000
//   }
export async function pushMsg(msg: string, timeout: number = 7000) {
    let payload = {
        msg: msg,
        timeout: timeout
    };
    let url = "/api/notification/pushMsg";
    return request(url, payload);
}

export async function pushErrMsg(msg: string, timeout: number = 7000) {
    let payload = {
        msg: msg,
        timeout: timeout
    };
    let url = "/api/notification/pushErrMsg";
    return request(url, payload);
}

/**
 * 判断当前是否在移动端（手机、平板）应用环境
 * 使用 platformUtils 提供的接口进行检测，若不可用则返回 false
 */
export function isInMobileApp(): boolean {
    const isInHarmony = () => {
        return window.siyuan.config.system.container === "harmony" && window.JSHarmony;
    };
    try {
        if (platformUtils.isInAndroid() || isInHarmony() || platformUtils.isInIOS()) {
            return true;
        }
    } catch (e) {
        // ignore
    }
    return false;
}


export async function sendNotification(
    title: string,
    body: string,
    // 支持三种形式：
    // - 数字（秒）：延迟秒数
    // - Date 对象：具体的日期时间
    // - 字符串：ISO 8601 格式时间
    //   * 本地时间: "2026-03-12T11:50:00"（无时区后缀，表示本地时区）
    //   * UTC 时间: "2026-03-12T11:50:00Z"（带 Z 后缀，表示 UTC 时区）
    whenOrDelay: number | string | Date = 0,
    timeoutType: 'default' | 'never' = 'default'
): Promise<number> {
    let delayInSeconds = 0;

    if (typeof whenOrDelay === 'number') {
        delayInSeconds = Math.max(0, Math.floor(whenOrDelay));
    } else if (whenOrDelay instanceof Date) {
        const diffMs = whenOrDelay.getTime() - Date.now();
        delayInSeconds = Math.max(0, Math.ceil(diffMs / 1000));
    } else if (typeof whenOrDelay === 'string') {
        const t = Date.parse(whenOrDelay);
        console.log(`sendNotification: parsing time string "${whenOrDelay}", parsed timestamp=${t}, Date.now()=${Date.now()}`);
        if (isNaN(t)) {
            console.warn('sendNotification: invalid time string, sending immediately');
            delayInSeconds = 0;
        } else {
            const diffMs = t - Date.now();
            delayInSeconds = Math.max(0, Math.ceil(diffMs / 1000));
            console.log(`sendNotification: diffMs=${diffMs}, delayInSeconds=${delayInSeconds}`);
            if (delayInSeconds === 0 && diffMs < 0) {
                console.warn(`sendNotification: time "${whenOrDelay}" is in the past, sending immediately`);
            }
        }
    }
    return platformUtils.sendNotification({
        channel: i18n('name'),
        title: title,
        body: body,
        delayInSeconds: delayInSeconds,
        timeoutType: timeoutType,
    });
}

/**
 * 取消指定 ID 的通知
 * @param id 通知 ID（由 sendNotification 返回）
 */
export function cancelNotification(id: number | undefined | null): boolean {
    if (id === undefined || id === null) return true;
    try {
        platformUtils.cancelNotification(id);
        return true;
    } catch (error) {
        console.warn("Failed to cancel notification:", error);
        return false;
    }
}

// **************************************** Network ****************************************
export async function forwardProxy(
    url: string, method: string = 'GET', payload: any = {},
    headers: any[] = [], timeout: number = 7000, contentType: string = "text/html"
): Promise<IResForwardProxy> {
    let data = {
        url: url,
        method: method,
        timeout: timeout,
        contentType: contentType,
        headers: headers,
        payload: payload
    }
    let url1 = '/api/network/forwardProxy';
    return request(url1, data);
}


// **************************************** System ****************************************

export async function bootProgress(): Promise<IResBootProgress> {
    return request('/api/system/bootProgress', {});
}

export async function version(): Promise<string> {
    return request('/api/system/version', {});
}

export async function currentTime(): Promise<number> {
    return request('/api/system/currentTime', {});
}

// **************************************** Reminder API ****************************************



// **************************************** Notification Record API ****************************************

// 检查某个习惯在特定日期是否已提醒
export async function hasHabitNotified(habitId: string, date: string, time?: string): Promise<boolean> {
    try {
        const plugin = getPluginInstance();
        if (!plugin) return false;
        const habitData = await plugin.loadHabitData();
        if (!habitData || typeof habitData !== 'object') return false;

        const habit = habitData[habitId];
        if (!habit || typeof habit !== 'object') return false;

        const hasNotify = habit.hasNotify || {};
        const entry = hasNotify[date];
        // Backward compatible: entry may be boolean
        if (!entry) return false;
        if (typeof entry === 'boolean') {
            // If time omitted, fallback to boolean; if time provided, return the boolean (we don't know per-time)
            return entry === true;
        }
        // entry is an object mapping time -> boolean
        if (time) {
            return !!entry[time];
        }
        // If time not provided, return true if any time was notified
        return Object.values(entry).some(v => !!v);
    } catch (error) {
        console.warn("Failed to check habit notification records:", error);
        return false;
    }
}

// 标记某个习惯在特定日期已提醒
export async function markHabitNotified(habitId: string, date: string, time?: string): Promise<void> {
    try {
        const plugin = getPluginInstance();
        if (!plugin) return;
        const habitData = await plugin.loadHabitData();
        if (!habitData || typeof habitData !== 'object') {
            console.warn("Habit data is missing; cannot mark notification");
            return;
        }

        const habit = habitData[habitId];
        if (!habit || typeof habit !== 'object') {
            console.warn("Habit not found; cannot mark notification:", habitId);
            return;
        }

        // 确保 hasNotify 对象存在
        if (!habit.hasNotify) {
            habit.hasNotify = {};
        }

        if (time) {
            // Ensure nested object for date
            if (typeof habit.hasNotify[date] !== 'object') {
                // handle legacy boolean -> convert to object mapping
                const prev = habit.hasNotify[date];
                habit.hasNotify[date] = {} as any;
                if (prev === true) {
                    // mark default key '' as true to preserve information
                    (habit.hasNotify[date] as any)['__all__'] = true;
                }
            }
            (habit.hasNotify[date] as any)[time] = true;
        } else {
            // Backward compatible: mark date as true
            habit.hasNotify[date] = true;
        }

        // 写回习惯数据
        await plugin.saveHabitData(habitData);
    } catch (error) {
        console.error("Failed to mark habit notification record:", error);
    }
}

function formatDate(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0'); // 月份从0开始，需+1
    const day = String(date.getDate()).padStart(2, '0');
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');

    return `${year}-${month}-${day} ${hours}:${minutes}`;
}

export async function isTaskListLikeBlock(blockId: string): Promise<boolean> {
    try {
        const result = await sql(`SELECT type, subtype FROM blocks WHERE id = '${blockId}'`);
        if (result && result.length > 0) {
            const block = result[0];
            // 必须是列表项且 subtype 为 't'（任务列表项）
            // batchUpdateTaskListItemMarker 只接受任务列表项 (type='i', subtype='t')，传入普通无序/有序列表项或容器会报错 "block is not a task list item"
            if (block.type === 'i') {
                return block.subtype === 't';
            }
            return false;
        }

        // 兜底：按 kramdown 内容识别（仅当 SQL 无结果时使用）
        const kramdown = (await getBlockKramdown(blockId)).kramdown || '';
        if (!kramdown) return false;
        return /^\s*[-*+]\s*(?:\{:[^}]*\}\s*)?\[(?: |x|X)\]/m.test(kramdown)
            || /^\s*[-*+]\s*\[(?: |x|X)\](?:\s*\{:[^}]*\})?/m.test(kramdown);
    } catch (error) {
        console.warn("Failed to detect task list block:", error);
        return false;
    }
}

function normalizeReminderKanbanStatus(status: any): string {
    if (typeof status !== "string") return "";
    return status.trim().toLowerCase();
}

function getTaskListMarkerByReminders(reminders: any[], syncDoingAndAbandoned: boolean = true): TaskListItemMarker {
    if (!Array.isArray(reminders) || reminders.length === 0) {
        return " ";
    }

    if (reminders.every((reminder: any) => reminder?.completed)) {
        return "x";
    }

    if (!syncDoingAndAbandoned) return " ";

    const incompleteReminders = reminders.filter((reminder: any) => reminder && !reminder.completed);
    if (incompleteReminders.some((reminder: any) => normalizeReminderKanbanStatus(reminder?.kanbanStatus) === "doing")) {
        return "/";
    }

    if (incompleteReminders.some((reminder: any) => {
        const status = normalizeReminderKanbanStatus(reminder?.kanbanStatus);
        return status === "abort" || status === "abandoned";
    })) {
        return "-";
    }

    return " ";
}

async function syncTaskListBlockCompletion(blockId: string, reminders: any[], syncDoingAndAbandoned: boolean = true): Promise<void> {
    const isTaskList = await isTaskListLikeBlock(blockId);
    if (isTaskList) {
        try {
            await batchUpdateTaskListItemMarker([{
                id: blockId,
                marker: getTaskListMarkerByReminders(reminders, syncDoingAndAbandoned)
            }]);
        } catch (err) {
            console.warn("Failed to sync task list block marker:", blockId, err);
        }
        return;
    }

    // 绑定块是列表容器（type='l'）时，如果只有一个任务列表项子块，同步其勾选状态
    const block = await getReminderBlockByID(blockId);
    if (block && block.type === 'l') {
        const children = await getChildBlocks(blockId);
        if (children && children.length === 1) {
            const child = children[0];
            if (child && child.id && await isTaskListLikeBlock(child.id)) {
                try {
                    await batchUpdateTaskListItemMarker([{
                        id: child.id,
                        marker: getTaskListMarkerByReminders(reminders, syncDoingAndAbandoned)
                    }]);
                } catch (err) {
                    console.warn("Failed to sync subtask list block marker:", child.id, err);
                }
            }
        }
    }
}
/**
 * 批量恢复绑定任务的任务列表状态：根据提醒的 kanbanStatus 重新同步标记
 */
export async function restoreTaskListMarkers(): Promise<number> {
    try {
        const plugin = getPluginInstance();
        const reminderData = await plugin.loadReminderData();

        const rows = await sql(
            `SELECT block_id FROM attributes WHERE name = 'custom-bind-reminders' AND value != '' Limit 99999`
        );
        if (!rows || rows.length === 0) return 0;

        const blockIds = rows.map((r: any) => r.block_id);
        const idList = blockIds.map((id: string) => `'${id}'`).join(',');
        const taskBlocks = await sql(
            `SELECT id FROM blocks WHERE id IN (${idList}) AND type = 'i' AND subtype = 't' Limit 99999`
        );
        if (!taskBlocks || taskBlocks.length === 0) return 0;

        const allReminders = Object.values(reminderData) as any[];
        const items: Array<{ id: string; marker: TaskListItemMarker }> = [];

        for (const block of taskBlocks) {
            const blockId = block.id;
            const reminders = allReminders.filter((r: any) => r && r.blockId === blockId);
            if (reminders.length === 0) continue;

            const marker = getTaskListMarkerByReminders(reminders, true);
            if (marker !== " ") {
                items.push({ id: blockId, marker });
            }
        }

        if (items.length > 0) {
            await batchUpdateTaskListItemMarker(items);
        }
        return items.length;
    } catch (err) {
        console.warn("Failed to restore task list state:", err);
        return 0;
    }
}

/**
 * 批量重置绑定任务的任务列表状态：将进行中(/)和放弃(-)的标记重置为空( )
 */
export async function resetDoingAndAbandonedTaskListMarkers(): Promise<number> {
    try {
        const rows = await sql(
            `SELECT block_id FROM attributes WHERE name = 'custom-bind-reminders' AND value != '' Limit 99999`
        );
        if (!rows || rows.length === 0) return 0;

        const blockIds = rows.map((r: any) => r.block_id);

        // 批量查询哪些是任务列表项，并获取内容检查标记
        const idList = blockIds.map((id: string) => `'${id}'`).join(',');
        const taskBlocks = await sql(
            `SELECT id, markdown FROM blocks WHERE id IN (${idList}) AND type = 'i' AND subtype = 't' Limit 99999`
        );
        if (!taskBlocks || taskBlocks.length === 0) return 0;

        const items: Array<{ id: string; marker: TaskListItemMarker }> = [];
        for (const block of taskBlocks) {
            const markdown = block.markdown || '';
            // 匹配 [/] 或 [-] 标记
            if (markdown.includes('[/]') || markdown.includes('[-]')) {
                items.push({ id: block.id, marker: " " });
            }
        }

        if (items.length > 0) {
            await batchUpdateTaskListItemMarker(items);
        }
        return items.length;
    } catch (err) {
        console.warn("Failed to reset in-progress/abandoned task list state:", err);
        return 0;
    }
}

/**
 * 检查并更新块的提醒书签状态
 * @param blockId 块ID
 * @param plugin 插件实例
 */
export async function updateBindBlockAtrrs(blockId: string, plugin: any, providedReminderData?: any): Promise<void> {
    if (!blockId || typeof blockId !== 'string' || !/^\d{14}-[a-zA-Z0-9]{7}$/.test(blockId)) {
        return;
    }
    try {
        // 不修改任务的绑定信息：块可能被移入回收站，恢复后应能继续同步。
        const block = await getReminderBlockByID(blockId);
        if (!block) return;
        let reminderData = providedReminderData || plugin?.reminderDataCache || await plugin.loadReminderData();
        if (!providedReminderData && typeof plugin?.loadSubscriptionData === 'function') {
            const { loadSubscriptions, loadSubscriptionTasks } = await import('./utils/icsSubscription');
            const { subscriptions } = await loadSubscriptions(plugin);
            const didaSubscriptions = Object.values(subscriptions || {}).filter(sub => sub?.enabled && sub.type === 'dida');
            if (didaSubscriptions.length > 0) {
                const didaTasks = await Promise.all(didaSubscriptions.map(sub => loadSubscriptionTasks(plugin, sub.id)));
                reminderData = { ...reminderData };
                for (const tasks of didaTasks) {
                    for (const [id, task] of Object.entries(tasks) as [string, any][]) {
                        if (task && !task.manualDelete) reminderData[id] = task;
                    }
                }
            }
        }

        // 查找该块的所有提醒
        const directBlockReminders = Object.values(reminderData).filter((reminder: any) =>
            reminder && reminder.blockId === blockId
        );
        const instanceBlockReminders = (Object.values(reminderData) as any[]).flatMap((reminder: any) => {
            const instances = reminder?.repeat?.instances;
            if (!reminder || !instances || typeof instances !== 'object') {
                return [];
            }

            const excludeDates = reminder.repeat?.excludeDates || [];
            return Object.entries(instances as Record<string, any>)
                .filter(([instanceDate, state]: [string, any]) => state?.blockId === blockId && !excludeDates.includes(instanceDate) && !state?.deleted)
                .map(([instanceDate, state]: [string, any]) => {
                    const isCompleted = !!state?.completed;
                    return {
                        ...reminder,
                        ...state,
                        id: `${reminder.id}_${instanceDate}`,
                        originalId: reminder.id,
                        isRepeatInstance: true,
                        completed: isCompleted,
                        completedTime: isCompleted ? state?.completedTime : undefined,
                        projectId: state.projectId !== undefined ? state.projectId : reminder.projectId
                    };
                });
        });
        const blockReminders = [...directBlockReminders, ...instanceBlockReminders];

        const canBookmark = await supportsTaskBookmark(blockId, request, block.box, window.siyuan.notebooks);
        const attrs: { [key: string]: string } = {};

        // 如果没有提醒，清理所有相关属性（保留块自己的番茄）
        if (blockReminders.length === 0) {
            try {
                const cleanupAttrs: { [key: string]: string } = {
                    ...(canBookmark ? { bookmark: "" } : {}),
                    'custom-bind-reminders': '',
                    'custom-task-projectId': ''
                };

                try {
                    const { PomodoroRecordManager } = await import("./components/dataManager/pomodoroRecord");
                    const pomodoroManager = PomodoroRecordManager.getInstance(plugin);
                    if (pomodoroManager) {
                        await pomodoroManager.initialize();
                        const ownCount = pomodoroManager.getRepeatingEventTotalPomodoroCount(blockId);
                        const ownMinutes = pomodoroManager.getRepeatingEventTotalFocusTime(blockId);
                        cleanupAttrs['custom-task-pomodoro-count'] = ownCount > 0 ? String(ownCount) : '';
                        cleanupAttrs['custom-task-pomodoro-minutes'] = ownMinutes > 0 ? String(ownMinutes) : '';
                    }
                } catch (pomoErr) {
                    console.warn("Failed to clear block attributes and calculate own pomodoros:", blockId, pomoErr);
                }

                await setBlockAttrs(blockId, cleanupAttrs);
                return;
            } catch (err) {
                console.warn('clean up block attributes failed for', blockId, err);
                return;
            }
        }

        // ----- 1. 计算 bookmark 和 custom-task-done -----
        // 已放弃任务保留绑定关系，但不参与书签状态计算。
        const bookmarkReminders = blockReminders.filter((reminder: any) => reminder.kanbanStatus !== 'abandoned');
        const hasIncompleteReminders = bookmarkReminders.some((reminder: any) => !reminder.completed);
        const allCompleted = bookmarkReminders.length > 0 && bookmarkReminders.every((reminder: any) => reminder.completed);

        if (canBookmark) {
            attrs.bookmark = allCompleted ? '✅' : hasIncompleteReminders ? '⏰' : '';
        }
        if (allCompleted) {
            attrs['custom-task-done'] = formatDate(new Date());
        }

        // ----- 2. 计算 custom-bind-reminders -----
        const reminderIds = blockReminders.map((r: any) => r.id).filter(id => id);
        if (reminderIds.length > 0) {
            attrs['custom-bind-reminders'] = reminderIds.join(',');
        } else {
            attrs['custom-bind-reminders'] = '';
        }

        // ----- 3. 计算 custom-task-projectId -----
        const projectIds = Array.from(new Set(blockReminders.map((r: any) => r.projectId).filter(id => id)));
        attrs['custom-task-projectId'] = projectIds.length > 0 ? projectIds.join(',') : '';

        // ----- 4. 计算 custom-task-pomodoro-count 和 custom-task-pomodoro-minutes -----
        try {
            const { PomodoroRecordManager } = await import("./components/dataManager/pomodoroRecord");
            const pomodoroManager = PomodoroRecordManager.getInstance(plugin);
            if (pomodoroManager) {
                await pomodoroManager.initialize();

                // 块自己的番茄
                let totalPomoCount = pomodoroManager.getRepeatingEventTotalPomodoroCount(blockId);
                let totalPomoMinutes = pomodoroManager.getRepeatingEventTotalFocusTime(blockId);

                // 加上当前仍绑定在该块上的所有任务的番茄（含子任务，最多2层深度）
                const processedTaskSeries = new Set<string>();

                // 只有后缀是 YYYY-MM-DD 时才去掉（重复任务实例），其他情况保留完整 ID
                const getSeriesBaseId = (id: string): string => {
                    const m = id.match(/^(.+)_(\d{4}-\d{2}-\d{2})$/);
                    return m ? m[1] : id;
                };

                // 预建 parentId -> [childId] 索引（基于 reminder 的 parentId 字段）
                const childrenByParentId = new Map<string, string[]>();
                for (const rem of Object.values(reminderData) as any[]) {
                    if (!rem || !rem.parentId || !rem.id) continue;
                    const parentBase = getSeriesBaseId(String(rem.parentId));
                    if (!childrenByParentId.has(parentBase)) childrenByParentId.set(parentBase, []);
                    childrenByParentId.get(parentBase)!.push(rem.id);
                }

                // 辅助：收集一批任务 ID 的番茄，并递归收集其子任务（深度限制 maxDepth）
                const collectPomodoroForIds = (ids: string[], depth: number) => {
                    if (depth > 2) return;
                    for (const id of ids) {
                        if (!id) continue;
                        const baseId = getSeriesBaseId(id);
                        if (processedTaskSeries.has(baseId)) continue;
                        processedTaskSeries.add(baseId);
                        // 使用 getRepeatingEventTotalPomodoroCount 可同时覆盖非重复和重复任务的全部实例
                        totalPomoCount += pomodoroManager.getRepeatingEventTotalPomodoroCount(baseId);
                        totalPomoMinutes += pomodoroManager.getRepeatingEventTotalFocusTime(baseId);
                        // 通过 parentId 索引递归子任务
                        const childIds = childrenByParentId.get(baseId);
                        if (childIds?.length) {
                            collectPomodoroForIds(childIds, depth + 1);
                        }
                    }
                };

                for (const r of blockReminders) {
                    const seriesId = r.originalId || getSeriesBaseId(r.id || '');
                    if (!seriesId) continue;
                    collectPomodoroForIds([seriesId], 0);
                }

                attrs['custom-task-pomodoro-count'] = totalPomoCount > 0 ? String(totalPomoCount) : '';
                attrs['custom-task-pomodoro-minutes'] = totalPomoMinutes > 0 ? String(totalPomoMinutes) : '';
            }
        } catch (pomoErr) {
            console.warn("Failed to calculate/update block pomodoro attributes:", blockId, pomoErr);
        }

        // 一次性更新所有属性
        await setBlockAttrs(blockId, attrs);

        // 刷新编辑器中的 Protyle DOM 任务按钮与面包屑
        if (plugin && plugin.taskNoteDOM && typeof plugin.taskNoteDOM.addBreadcrumbButtonsToExistingProtyles === 'function') {
            try {
                plugin.taskNoteDOM.addBreadcrumbButtonsToExistingProtyles();
            } catch (domErr) {
                // ignore
            }
        }

        // 统一在 API 层同步任务列表块勾选状态，避免各面板重复实现
        try {
            const syncDoingAndAbandoned = plugin.settings?.enableTaskListStatusSync !== false;
            await syncTaskListBlockCompletion(blockId, blockReminders as any[], syncDoingAndAbandoned);
        } catch (syncErr) {
            console.warn("Failed to sync task list block check state:", blockId, syncErr);
        }

    } catch (error) {
        console.error("Failed to update block reminder bookmark:", error);
    }
}

/**
 * 更新块的里程碑绑定属性
 * @param blockId 块ID
 * @param projectId 项目ID
 * @param milestoneIds 里程碑ID数组
 */
export async function updateMilestoneBindBlockAttrs(blockId: string, projectId: string, milestoneIds: string[]): Promise<void> {
    if (!blockId) return;
    try {
        // 获取现有属性，避免覆盖已存在的 custom-task-projectid（可能来自任务绑定）
        const existingAttrs = await getBlockAttrs(blockId);
        const existingProjectIds = existingAttrs['custom-task-projectid'] || '';

        const attrs: { [key: string]: string } = {};

        // 只设置 custom-bind-milestones 属性
        attrs['custom-bind-milestones'] = milestoneIds && milestoneIds.length > 0 ? milestoneIds.join(',') : '';

        // 如果块上还没有 custom-task-projectid，并且有里程碑绑定，则设置项目ID
        // 如果已经有 custom-task-projectid（来自任务），则保留不变
        if (!existingProjectIds && milestoneIds && milestoneIds.length > 0) {
            attrs['custom-task-projectid'] = projectId;
        }
        // 如果里程碑被清空，但块上有 custom-task-projectid，检查是否还有任务绑定
        else if ((!milestoneIds || milestoneIds.length === 0) && existingProjectIds) {
            // 检查是否还有任务绑定（custom-bind-reminders）
            const hasTaskBinding = existingAttrs['custom-bind-reminders'];
            if (!hasTaskBinding) {
                // 如果既没有里程碑也没有任务绑定，清空项目ID
                attrs['custom-task-projectid'] = '';
            }
            // 如果还有任务绑定，保留项目ID不变（不设置attrs，保持原值）
        }

        await setBlockAttrs(blockId, attrs);
    } catch (error) {
        console.error("Failed to update milestone block attributes:", error);
    }
}










// **************************************** ICS Cloud Upload ****************************************

export async function uploadCloud(paths?: string[], silent: boolean = false): Promise<string | null> {
    try {
        // 支持两种调用方式：传入 blockId（旧用法）或传入 paths（资源路径数组）
        const payload: any = {};
        if (Array.isArray(paths) && paths.length > 0) {
            payload.paths = paths; // 需要assets前缀
        }
        if (silent) {
            payload.ignorePushMsg = true;
        }

        await fetchPost('/api/asset/uploadCloudByAssetsPaths', payload);
        return null;
    } catch (error) {
        console.error("Failed to upload ICS to cloud:", error);
        return null;
    }
}

