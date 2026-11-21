/**
 * 最近使用应用记录：打开应用时按时间倒序记录在本地，
 * 供应用中心「最近使用」分区展示，不参与后端同步。
 */
const RECENT_KEY = 'daos.recentApps';
const RECENT_LIMIT = 8;

interface RecentEntry {
  id: string;
  at: number;
}

function readEntries(): RecentEntry[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is RecentEntry => {
        const entry = item as Partial<RecentEntry>;
        return typeof entry?.id === 'string' && typeof entry?.at === 'number';
      })
      .slice(0, RECENT_LIMIT);
  } catch {
    return [];
  }
}

function writeEntries(entries: RecentEntry[]) {
  localStorage.setItem(RECENT_KEY, JSON.stringify(entries.slice(0, RECENT_LIMIT)));
}

/** 打开应用时调用：把应用置顶到最近使用列表。 */
export function touchRecentApp(appId: string) {
  const entries = readEntries().filter((entry) => entry.id !== appId);
  entries.unshift({ id: appId, at: Date.now() });
  writeEntries(entries);
}

/** 返回最近使用的应用 id 列表，按打开时间倒序。 */
export function listRecentAppIds(): string[] {
  return readEntries().map((entry) => entry.id);
}

/** 删除应用时同步清掉本地记录。 */
export function removeRecentApp(appId: string) {
  writeEntries(readEntries().filter((entry) => entry.id !== appId));
}
