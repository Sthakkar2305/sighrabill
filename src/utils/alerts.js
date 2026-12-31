const PREF_KEY = 'kitepos_order_alerts_enabled';

export function getAlertsPreference() {
  try {
    return window.localStorage.getItem(PREF_KEY) === '1';
  } catch {
    return false;
  }
}

export function setAlertsPreference(enabled) {
  try {
    window.localStorage.setItem(PREF_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage errors
  }
}

/**
 * Lightweight zero-asset Web Audio chime for incoming live orders.
 */
export function playNewOrderChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.setValueAtTime(880, now + 0.12);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.14, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.36);

    osc.onended = () => {
      ctx.close().catch(() => {});
    };
  } catch {
    // Browser autoplay policies may block audio prior to user gesture
  }
}

export async function requestBrowserNotificationPermission() {
  if (typeof Notification === 'undefined') return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  try {
    return await Notification.requestPermission();
  } catch {
    return 'denied';
  }
}

export function showNewOrderNotification({ tokenNumber, totalFormatted, source }) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') {
    return;
  }
  try {
    const title = `New ${source === 'COUNTER' ? 'Counter' : 'QR'} Order #${tokenNumber}`;
    new Notification(title, {
      body: totalFormatted ? `Total: ${totalFormatted}` : 'Tap to view in live queue.',
      icon: '/icons/icon-192.png',
      tag: `order-${tokenNumber}`,
    });
  } catch {
    // Ignore environments that disallow `new Notification`
  }
}
