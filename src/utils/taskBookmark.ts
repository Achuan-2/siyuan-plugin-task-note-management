type NotebookInfo = { id: string; encrypted?: boolean };
type RequestData = (url: string, data: object) => Promise<any>;

export async function supportsTaskBookmark(
    blockId: string,
    request: RequestData,
    box?: string,
    notebooks?: NotebookInfo[],
): Promise<boolean> {
    const known = notebooks?.find(item => item.id === box);
    if (known) return !known.encrypted;

    const list: NotebookInfo[] | undefined = (await request('/api/notebook/lsNotebooks', {}))?.notebooks;
    if (!list?.length) return false;
    if (!list.some(item => item.encrypted)) return true;

    const boxId = box || (await request('/api/block/getBlockInfo', { id: blockId }))?.box;
    const notebook = list.find(item => item.id === boxId);
    // 加密笔记本连空书签也会拒绝，无法确认归属时优先保证任务属性写入。
    return !!notebook && !notebook.encrypted;
}
