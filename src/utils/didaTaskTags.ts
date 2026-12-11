export interface DidaTag {
    name: string;
    label?: string;
    color?: string;
}

export interface DidaProjectTag {
    id: string;
    name: string;
    color: string;
    didaName?: string;
}

const didaTagPrefix = 'dida_tag_';
const defaultTagColor = '#3498db';

export function didaTagKey(name: string): string {
    return name.trim().toLowerCase();
}

export function normalizeDidaTagNames(value: unknown): string[] {
    const names = new Map<string, string>();
    if (Array.isArray(value)) {
        for (const name of value) {
            if (typeof name === 'string' && name.trim()) names.set(didaTagKey(name), name.trim());
        }
    }
    return [...names.values()];
}

export function sameDidaTagNames(a: string[], b: string[]): boolean {
    const keys = new Set(a.map(didaTagKey));
    return keys.size === b.length && b.every(name => keys.has(didaTagKey(name)));
}

export function mergeDidaProjectTags(existing: Array<DidaProjectTag | string>, remote: DidaTag[]): DidaProjectTag[] {
    const tags = existing.filter(entry => typeof entry === 'string' || typeof entry?.name === 'string').map((entry, index) => {
        const tag: Partial<DidaProjectTag> & { name: string } = typeof entry === 'string' ? { name: entry } : entry;
        if (tag.id) return { ...tag } as DidaProjectTag;
        return { ...tag, id: `dida_legacy_tag_${index}`, color: tag.color || defaultTagColor };
    });
    const byName = new Map(tags.map(tag => [didaTagKey(tag.name), tag]));
    const byDidaName = new Map(tags.filter(tag => tag.didaName).map(tag => [didaTagKey(tag.didaName!), tag]));
    for (const remoteTag of remote) {
        const key = didaTagKey(remoteTag.name);
        const label = typeof remoteTag.label === 'string' ? remoteTag.label.trim() : '';
        const matchingName = (label ? byName.get(didaTagKey(label)) : undefined) || byName.get(key);
        const original = byDidaName.get(key) || (matchingName?.didaName ? undefined : matchingName);
        const candidateColor = typeof remoteTag.color === 'string' ? remoteTag.color.trim() : '';
        const color = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(candidateColor) ? candidateColor : undefined;
        if (original) {
            // Keep the ID and styling of an existing local project tag.
            original.didaName = remoteTag.name;
            if (original.id.startsWith(didaTagPrefix)) {
                original.name = label || original.name;
                original.color = color || original.color;
            }
            byDidaName.set(key, original);
        } else {
            tags.push({ id: `${didaTagPrefix}${encodeURIComponent(key)}`, name: label || remoteTag.name,
                color: color || defaultTagColor, didaName: remoteTag.name });
        }
    }
    return tags;
}

export function getDidaTagAssignments(task: any, names: string[], projectTags: DidaProjectTag[]) {
    const idsByName = new Map<string, string>();
    for (const tag of projectTags) {
        if (!tag?.id || typeof tag.name !== 'string') continue;
        const key = didaTagKey(tag.didaName || tag.name);
        if (tag.didaName || !idsByName.has(key)) idsByName.set(key, tag.id);
    }
    const namesToAssign = new Set(names.map(didaTagKey));
    const didaTagIds = [...idsByName].filter(([name]) => namesToAssign.has(name)).map(([, id]) => id);
    const priorDidaIds = new Set(task?.didaTagIds || []);
    const localIds = (task?.tagIds || []).filter((id: string) => !priorDidaIds.has(id));
    return { tagIds: [...new Set<string>([...localIds, ...didaTagIds])], didaTagIds };
}

/** Apply the user's additions and removals to a newer task snapshot. */
export function mergeDidaTaskTagIds(original: string[], requested: string[], latest: string[]): string[] {
    const before = new Set(original);
    const selected = new Set(requested);
    const kept = latest.filter(id => !before.has(id) || selected.has(id));
    const added = requested.filter(id => !before.has(id));
    return [...new Set([...kept, ...added])];
}

export function getDidaTagsForTagIds(projectTags: DidaProjectTag[], ids: string[]): DidaTag[] {
    const selected = new Set(ids);
    return projectTags.filter(tag => selected.has(tag.id) && (tag.didaName || tag.name).trim()).map(tag => ({
        name: tag.didaName || tag.name,
        label: tag.name,
        color: tag.color,
    }));
}
