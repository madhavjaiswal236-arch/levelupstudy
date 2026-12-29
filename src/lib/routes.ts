export const APP_TAB_IDS = [
  'dashboard',
  'syllabus',
  'habits',
  'quests',
  'store',
  'settings',
  'history',
  'analytics',
  'backlog',
  'profile',
] as const;

export type AppTabId = (typeof APP_TAB_IDS)[number];

const TAB_SET = new Set<string>(APP_TAB_IDS);

export function isValidAppTab(value: string): value is AppTabId {
  return TAB_SET.has(value);
}

export function getTabFromPathname(pathname: string): AppTabId | null {
  const cleaned = String(pathname || '')
    .split(/[?#]/)[0]
    .replace(/\/+$/, '')
    .toLowerCase();
  if (!cleaned || cleaned === '/') return 'dashboard';
  const segment = cleaned.startsWith('/') ? cleaned.slice(1) : cleaned;
  // Backward-compatible alias for legacy /protocols links
  if (segment === 'protocols') return 'habits';
  if (isValidAppTab(segment)) return segment;
  return null;
}

export function getPathForTab(tabId: string): string {
  const safeTab = isValidAppTab(tabId) ? tabId : 'dashboard';
  return safeTab === 'dashboard' ? '/' : `/${safeTab}`;
}

export function canUseHistoryRouting(): boolean {
  if (typeof window === 'undefined') return false;
  const proto = window.location?.protocol;
  return proto === 'http:' || proto === 'https:';
}
