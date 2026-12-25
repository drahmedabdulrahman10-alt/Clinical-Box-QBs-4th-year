import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ACTIVE_EXAM_SESSION_KEY } from './utils/storage.ts';
import './index.css';

declare global {
  interface Window {
    __cbApplyPWAUpdate?: () => Promise<void>;
    __cbPWAUpdateReady?: boolean;
  }
}

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.data && event.data.type === 'CB_PING_CAPABLE' && event.ports?.[0]) {
      event.ports[0].postMessage({ type: 'CB_PROMPT_CAPABLE' });
    }
  });

  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      window.__cbPWAUpdateReady = true;
      window.dispatchEvent(new CustomEvent('cb-pwa-update-available'));
    },
    onOfflineReady() {
      window.dispatchEvent(new CustomEvent('cb-pwa-offline-ready'));
    },
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      const checkForUpdate = () => {
        if (navigator.onLine === false) return;
        try {
          if (window.sessionStorage?.getItem(ACTIVE_EXAM_SESSION_KEY)) return;
        } catch {
          // Ignore sessionStorage errors
        }
        void registration.update().catch(() => {});
      };
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          checkForUpdate();
        }
      });
      window.addEventListener('online', checkForUpdate);
    },
  });

  window.__cbApplyPWAUpdate = async () => {
    let reloaded = false;
    const triggerReload = () => {
      if (reloaded) return;
      reloaded = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener('controllerchange', triggerReload, { once: true });
    const fallbackTimer = window.setTimeout(triggerReload, 1500);
    try {
      await updateSW(true);
    } catch {
      window.clearTimeout(fallbackTimer);
      triggerReload();
    }
  };
}

createRoot(document.getElementById('root')!).render(<App />);
