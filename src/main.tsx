import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';
import { isSensitiveStorageKey } from './lib/sync/backupSchema';

// Early relay if Google redirects an OAuth popup directly back to root origin (?code=...&state=lu_oauth_...)
if (typeof window !== 'undefined' && !Capacitor.isNativePlatform()) {
  try {
    const sp = new URLSearchParams(window.location.search);
    const returnedState = sp.get('state') || '';
    if (returnedState.startsWith('lu_oauth_') && (sp.has('code') || sp.has('error'))) {
      const payload = {
        type: 'GOOGLE_AUTH_CALLBACK',
        code: sp.get('code') || '',
        error: sp.get('error') || '',
        state: returnedState,
        redirectUri: window.location.origin,
      };
      let handedOff = false;
      if (window.opener && window.opener !== window) {
        try {
          window.opener.postMessage(payload, window.location.origin);
          handedOff = true;
        } catch (e) {}
      }
      try {
        const bc = new BroadcastChannel('levelup_google_auth');
        bc.postMessage(payload);
        bc.close();
        if (window.opener && window.opener !== window) handedOff = true;
      } catch (e) {}
      if (handedOff) {
        setTimeout(() => {
          try { window.close(); } catch (e) {}
        }, 150);
      }
    }
  } catch (e) {}
}

// Register Service Worker for robust offline caching in web/PWA mode (production only)
if (import.meta.env.PROD && typeof window !== 'undefined' && 'serviceWorker' in navigator && !Capacitor.isNativePlatform()) {
  try {
    registerSW({
      immediate: true,
      onNeedRefresh() {
        console.log('LevelUp PWA update available');
      },
      onOfflineReady() {
        console.log('LevelUp PWA cached for complete offline support');
      },
    });
  } catch (e) {
    // Service worker registration skipped in dev preview
  }
}

async function initStorage() {
  if (Capacitor.isNativePlatform()) {
    try {
      const keysResult = await Preferences.keys();
      for (const key of keysResult.keys) {
        // Never hydrate or mirror sensitive auth/OAuth keys into WebView localStorage (FORT-006)
        if (isSensitiveStorageKey(key)) continue;
        const { value } = await Preferences.get({ key });
        if (value !== null) {
          localStorage.setItem(key, value);
        }
      }

      // Proxy localStorage to sync non-sensitive app state back to Preferences
      const originalSetItem = localStorage.setItem.bind(localStorage);
      const originalRemoveItem = localStorage.removeItem.bind(localStorage);
      const originalClear = localStorage.clear.bind(localStorage);

      localStorage.setItem = function(key, value) {
        originalSetItem(key, value);
        if (!isSensitiveStorageKey(key)) {
          Preferences.set({ key, value });
        }
      };

      localStorage.removeItem = function(key) {
        originalRemoveItem(key);
        if (!isSensitiveStorageKey(key)) {
          Preferences.remove({ key });
        }
      };

      localStorage.clear = function() {
        originalClear();
        Preferences.clear();
      };
    } catch (e) {
      console.error("Storage sync failed", e);
    }
  }
}

const renderApp = () => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
};

if (Capacitor.isNativePlatform()) {
  initStorage().then(renderApp);
} else {
  renderApp();
}
