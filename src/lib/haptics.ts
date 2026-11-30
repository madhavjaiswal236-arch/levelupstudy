import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { Capacitor } from '@capacitor/core';

export const HAPTIC_PATTERNS = {
  // Light tap for standard buttons, tabs, toggles
  TAP: 50,
  // Double tap for confirmations, small achievements
  DOUBLE_TAP: [60, 100, 60] as readonly number[],
  // Success pattern for level ups, task completions, streak milestones
  SUCCESS: [100, 100, 100, 100, 200] as readonly number[],
  // Warning/Error for mistakes, timer ending, failure
  WARNING: [200, 100, 200] as readonly number[],
  // Heavy thud for deleting, resetting
  THUD: 200,
  // Addictive heartbeat pattern for entering "Deep Focus" or big boss battles
  HEARTBEAT: [100, 100, 100, 800, 100, 100, 100] as readonly number[],
  // XP Gain tick
  TICK: 30,
};

export function patternsEqual(a: number | readonly number[], b: number | readonly number[]): boolean {
  if (typeof a === 'number' && typeof b === 'number') {
    return a === b;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((v, idx) => v === b[idx]);
  }
  return false;
}

export type NativeHapticAction =
  | { kind: 'impact'; style: ImpactStyle }
  | { kind: 'notification'; type: NotificationType }
  | { kind: 'vibrate'; duration: number };

export function resolveNativeHapticAction(pattern: number | readonly number[]): NativeHapticAction {
  if (patternsEqual(pattern, HAPTIC_PATTERNS.TAP) || patternsEqual(pattern, HAPTIC_PATTERNS.TICK)) {
    return { kind: 'impact', style: ImpactStyle.Light };
  }
  if (patternsEqual(pattern, HAPTIC_PATTERNS.DOUBLE_TAP)) {
    return { kind: 'impact', style: ImpactStyle.Medium };
  }
  if (patternsEqual(pattern, HAPTIC_PATTERNS.SUCCESS)) {
    return { kind: 'notification', type: NotificationType.Success };
  }
  if (patternsEqual(pattern, HAPTIC_PATTERNS.WARNING)) {
    return { kind: 'notification', type: NotificationType.Warning };
  }
  if (patternsEqual(pattern, HAPTIC_PATTERNS.HEARTBEAT)) {
    return { kind: 'impact', style: ImpactStyle.Heavy };
  }
  if (patternsEqual(pattern, HAPTIC_PATTERNS.THUD)) {
    return { kind: 'vibrate', duration: 200 };
  }
  // Heuristic fallback for custom numeric durations or arrays
  if (typeof pattern === 'number') {
    if (pattern >= 180) return { kind: 'impact', style: ImpactStyle.Heavy };
    if (pattern >= 90) return { kind: 'impact', style: ImpactStyle.Medium };
    return { kind: 'impact', style: ImpactStyle.Light };
  }
  const total = pattern.reduce((acc, v) => acc + (Number.isFinite(v) ? v : 0), 0);
  if (total >= 500) return { kind: 'notification', type: NotificationType.Success };
  if (total >= 200) return { kind: 'impact', style: ImpactStyle.Medium };
  return { kind: 'impact', style: ImpactStyle.Light };
}

export const vibrate = async (pattern: number | readonly number[], intensityMultiplier: number = 1.0) => {
  if (Capacitor.isNativePlatform()) {
    try {
      const action = resolveNativeHapticAction(pattern);
      if (action.kind === 'impact') {
        await Haptics.impact({ style: action.style });
      } else if (action.kind === 'notification') {
        await Haptics.notification({ type: action.type });
      } else {
        await Haptics.vibrate({ duration: action.duration });
      }
    } catch {}
    return;
  }

  if (typeof window !== 'undefined' && 'vibrate' in navigator) {
    try {
      const safeMultiplier = Number.isFinite(intensityMultiplier) && intensityMultiplier > 0 ? intensityMultiplier : 1.0;
      if (Array.isArray(pattern)) {
        navigator.vibrate(pattern.map((p) => Math.max(10, Math.round(p * safeMultiplier))));
      } else {
        navigator.vibrate(Math.max(10, Math.round((pattern as number) * safeMultiplier)));
      }
    } catch {}
  }
};

