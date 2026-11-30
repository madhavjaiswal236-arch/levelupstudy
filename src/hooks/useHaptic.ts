import { useCallback } from 'react';
import { vibrate, HAPTIC_PATTERNS } from '../lib/haptics';

export const useHaptic = () => {
  const triggerHaptic = useCallback((pattern: number | readonly number[] = HAPTIC_PATTERNS.TAP) => {
    vibrate(pattern);
  }, []);

  const hapticLight = useCallback(() => triggerHaptic(HAPTIC_PATTERNS.TAP), [triggerHaptic]);
  const hapticMedium = useCallback(() => triggerHaptic(HAPTIC_PATTERNS.DOUBLE_TAP), [triggerHaptic]);
  const hapticHeavy = useCallback(() => triggerHaptic(HAPTIC_PATTERNS.THUD), [triggerHaptic]);
  const hapticSuccess = useCallback(() => triggerHaptic(HAPTIC_PATTERNS.SUCCESS), [triggerHaptic]);
  const hapticLevelUp = useCallback(() => triggerHaptic(HAPTIC_PATTERNS.HEARTBEAT), [triggerHaptic]);

  return {
    triggerHaptic,
    hapticLight,
    hapticMedium,
    hapticHeavy,
    hapticSuccess,
    hapticLevelUp,
  };
};

