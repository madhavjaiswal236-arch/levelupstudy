import { describe, expect, it } from 'vitest';
import { getPathForTab, getTabFromPathname, isValidAppTab } from './routes';

describe('URL routing helpers', () => {
  it('maps root and valid tab paths cleanly', () => {
    expect(getTabFromPathname('/')).toBe('dashboard');
    expect(getTabFromPathname('')).toBe('dashboard');
    expect(getTabFromPathname('/dashboard')).toBe('dashboard');
    expect(getTabFromPathname('/backlog/')).toBe('backlog');
    expect(getTabFromPathname('/Analytics?foo=1')).toBe('analytics');
    expect(getTabFromPathname('/settings#ai')).toBe('settings');
    expect(getTabFromPathname('/habits')).toBe('habits');
    expect(getTabFromPathname('/protocols')).toBe('habits');
  });

  it('returns null for unknown, removed, or public static paths', () => {
    expect(getTabFromPathname('/home')).toBeNull();
    expect(getTabFromPathname('/privacy')).toBeNull();
    expect(getTabFromPathname('/rivals')).toBeNull();
    expect(getTabFromPathname('/unknown-tab')).toBeNull();
  });

  it('formats canonical paths and validates tab IDs', () => {
    expect(getPathForTab('dashboard')).toBe('/');
    expect(getPathForTab('syllabus')).toBe('/syllabus');
    expect(getPathForTab('habits')).toBe('/habits');
    expect(getPathForTab('backlog')).toBe('/backlog');
    expect(getPathForTab('invalid')).toBe('/');
    expect(isValidAppTab('quests')).toBe(true);
    expect(isValidAppTab('habits')).toBe(true);
    expect(isValidAppTab('rivals')).toBe(false);
    expect(isValidAppTab('admin')).toBe(false);
  });
});
