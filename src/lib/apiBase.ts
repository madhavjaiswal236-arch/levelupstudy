import { Capacitor } from '@capacitor/core';

// Web OAuth must stay on the cookie's origin. Never forward tokens to arbitrary URLs.
export function getApiBaseUrl(): string {
  if (!Capacitor.isNativePlatform()) return '';
  const configured = import.meta.env?.VITE_NATIVE_API_ORIGIN || 'https://levelupstudy.vercel.app';
  const url = new URL(configured);
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('VITE_NATIVE_API_ORIGIN must be an HTTPS origin without path or credentials.');
  }
  return url.origin;
}
