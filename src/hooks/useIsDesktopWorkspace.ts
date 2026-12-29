import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';

const DESKTOP_MEDIA_QUERY = '(min-width: 1024px)';

function evaluateIsDesktopWorkspace(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (Capacitor.isNativePlatform()) return false;
  } catch {
    // Fallback cleanly if Capacitor bridge is unavailable
  }
  if (typeof window.matchMedia === 'function') {
    return window.matchMedia(DESKTOP_MEDIA_QUERY).matches;
  }
  return window.innerWidth >= 1024;
}

/**
 * Gates Life OS 2027 exclusively to desktop web viewports (>= 1024px).
 * Always returns false on mobile screens and native Android/iOS Capacitor builds.
 */
export function useIsDesktopWorkspace(): boolean {
  const [isDesktop, setIsDesktop] = useState<boolean>(evaluateIsDesktopWorkspace);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let isNative = false;
    try {
      isNative = Capacitor.isNativePlatform();
    } catch {
      isNative = false;
    }
    if (isNative) {
      setIsDesktop(false);
      return;
    }

    const mq = typeof window.matchMedia === 'function' ? window.matchMedia(DESKTOP_MEDIA_QUERY) : null;
    const update = () => setIsDesktop(mq ? mq.matches : window.innerWidth >= 1024);
    update();

    if (mq?.addEventListener) {
      mq.addEventListener('change', update);
      return () => mq.removeEventListener('change', update);
    }
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  return isDesktop;
}
