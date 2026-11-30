import { useEffect } from 'react';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import { SplashScreen } from '@capacitor/splash-screen';
import { PushNotifications } from '@capacitor/push-notifications';
import { vibrate, HAPTIC_PATTERNS } from '../lib/haptics';

export const useCapacitorSetup = () => {
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    // Configure Status Bar
    StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
    StatusBar.setBackgroundColor({ color: '#0a0f16' }).catch(() => {});

    // Hide Splash Screen after React has loaded
    const splashTimer = setTimeout(() => {
      SplashScreen.hide().catch(() => {});
    }, 1000);

    let isMounted = true;
    const listenerHandles: Array<{ remove: () => Promise<void> | void }> = [];

    const registerListener = async <T,>(
      eventName: 'registration' | 'registrationError' | 'pushNotificationReceived' | 'pushNotificationActionPerformed',
      callback: (payload: T) => void
    ) => {
      try {
        const handle = await (PushNotifications as any).addListener(eventName, callback);
        if (isMounted) {
          listenerHandles.push(handle);
        } else {
          handle?.remove?.();
        }
      } catch {
        // Ignore if push plugin unavailable on platform
      }
    };

    const setupPush = async () => {
      await registerListener('registration', (token: { value?: string }) => {
        // Device FCM token registered cleanly (never log raw token to console)
        if (token?.value && typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('levelup-push-registered', { detail: { registered: true } }));
        }
      });

      await registerListener('registrationError', (err: any) => {
        console.warn('Push notification registration error:', err?.error || 'unknown');
      });

      await registerListener('pushNotificationReceived', () => {
        vibrate(HAPTIC_PATTERNS.SUCCESS);
      });

      await registerListener('pushNotificationActionPerformed', () => {
        // Foreground focus handled by OS deep link
      });

      try {
        const permStatus = await PushNotifications.requestPermissions();
        if (isMounted && permStatus.receive === 'granted') {
          await PushNotifications.register();
        }
      } catch (e) {
        console.warn('Push notification registration failed:', e);
      }
    };

    setupPush();

    return () => {
      isMounted = false;
      clearTimeout(splashTimer);
      listenerHandles.forEach((h) => {
        try {
          h.remove();
        } catch {}
      });
    };
  }, []);
};

