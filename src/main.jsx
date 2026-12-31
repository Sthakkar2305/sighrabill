import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

// Automatically recover once if an open tab requests a lazy chunk replaced by a new deploy
const PRELOAD_RELOAD_KEY = 'vite_preload_reloaded_once';
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  try {
    if (window.sessionStorage.getItem(PRELOAD_RELOAD_KEY) === '1') return;
    window.sessionStorage.setItem(PRELOAD_RELOAD_KEY, '1');
  } catch {
    // Proceed with reload even if sessionStorage is blocked
  }
  const clearAndReload = async () => {
    try {
      if ('caches' in window) {
        const names = await window.caches.keys();
        await Promise.all(names.map((name) => window.caches.delete(name)));
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((reg) => reg.unregister()));
      }
    } catch {
      // Ignore cache cleanup errors
    }
    window.location.reload();
  };
  clearAndReload();
});

// Clear the one-time guard after a healthy boot
window.setTimeout(() => {
  try {
    window.sessionStorage.removeItem(PRELOAD_RELOAD_KEY);
  } catch {
    // Ignore storage errors
  }
}, 5000);

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
);
