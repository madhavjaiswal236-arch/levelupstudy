import { Capacitor } from '@capacitor/core';

function validateOrigin(raw: string, varName: string): string {
  const url = new URL(raw);
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error(`${varName} must be an HTTPS origin without path or credentials.`);
  }
  return url.origin;
}

// Web defaults to same-origin ('') on single-origin deployments (Vercel/Express),
// or uses VITE_API_ORIGIN when deployed on Cloudflare Pages + separate Cloudflare Worker.
export function getApiBaseUrl(): string {
  const metaEnv = (import.meta as { env?: Record<string, string | undefined> })?.env;
  if (!Capacitor.isNativePlatform()) {
    const webOrigin = metaEnv?.VITE_API_ORIGIN?.trim();
    if (!webOrigin) return '';
    return validateOrigin(webOrigin, 'VITE_API_ORIGIN');
  }
  const configured = metaEnv?.VITE_NATIVE_API_ORIGIN?.trim() || 'https://levelupstudy.vercel.app';
  return validateOrigin(configured, 'VITE_NATIVE_API_ORIGIN');
}
