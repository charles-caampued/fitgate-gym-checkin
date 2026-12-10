/**
 * Registers the service worker (public/sw.js) that makes FitGate installable as an app (PWA)
 * and shows an offline page when there is no connection. Service workers only run on HTTPS
 * (the Render URL) or on localhost; anywhere else this quietly does nothing.
 */
export function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const secure = window.isSecureContext;
  if (!secure) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
      // Not fatal: the site works the same without it, just not installable or offline-aware.
    });
  });
}
