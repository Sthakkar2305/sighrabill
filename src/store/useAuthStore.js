import { create } from 'zustand';
import { env } from '../config/env';
import { apiRequest } from '../lib/api';

const LOCK_STORAGE_KEY = 'kitepos_counter_locked';

function readStoredLock() {
  try {
    return window.sessionStorage.getItem(LOCK_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeStoredLock(locked) {
  try {
    if (locked) window.sessionStorage.setItem(LOCK_STORAGE_KEY, '1');
    else window.sessionStorage.removeItem(LOCK_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export const useAuthStore = create((set, get) => ({
  user: null,
  shopContext: null,
  loading: false,
  initialized: false,
  authError: null,
  dbConfigured: true,
  counterLocked: readStoredLock(),

  fetchShopContext: async () => {
    const data = await apiRequest(
      `/api/auth/me?slug=${encodeURIComponent(env.shopSlug)}`
    );
    const hasPin = Boolean(data.shopContext?.has_counter_pin);
    if (!hasPin && get().counterLocked) writeStoredLock(false);

    set({
      user: data.user,
      shopContext: data.shopContext,
      counterLocked: hasPin ? get().counterLocked : false,
      authError: null,
    });
    return data.shopContext;
  },

  initialize: () => {
    let mounted = true;

    const bootstrap = async () => {
      set({ loading: true });
      try {
        // Lightweight session check; if 401 simply show signed-out state
        const data = await apiRequest(
          `/api/auth/me?slug=${encodeURIComponent(env.shopSlug)}`
        );
        if (!mounted) return;
        const hasPin = Boolean(data.shopContext?.has_counter_pin);
        if (!hasPin) writeStoredLock(false);
        set({
          user: data.user,
          shopContext: data.shopContext,
          counterLocked: hasPin ? readStoredLock() : false,
          authError: null,
          dbConfigured: true,
        });
      } catch (err) {
        if (!mounted) return;
        if (err.status === 503) {
          set({ dbConfigured: false, user: null, shopContext: null });
        } else {
          set({ user: null, shopContext: null, authError: null });
        }
      } finally {
        if (mounted) {
          set({ loading: false, initialized: true });
        }
      }
    };

    bootstrap();

    return () => {
      mounted = false;
    };
  },

  signIn: async (email, password) => {
    set({ loading: true, authError: null });
    try {
      const data = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: {
          email: email.trim(),
          password,
          shopSlug: env.shopSlug,
        },
      });
      writeStoredLock(false);
      set({
        user: data.user,
        shopContext: data.shopContext,
        counterLocked: false,
        initialized: true,
        dbConfigured: true,
        authError: null,
      });
      return data.user;
    } catch (err) {
      const message = err?.message || 'Sign in failed.';
      set({ authError: message });
      throw new Error(message);
    } finally {
      set({ loading: false });
    }
  },

  signOut: async () => {
    writeStoredLock(false);
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Clear local state regardless
    }
    set({
      user: null,
      shopContext: null,
      counterLocked: false,
      authError: null,
    });
  },

  setShopContext: (next) => set({ shopContext: next }),

  lockCounter: () => {
    if (!get().shopContext?.has_counter_pin) return;
    writeStoredLock(true);
    set({ counterLocked: true });
  },

  unlockCounter: async (pin) => {
    const res = await apiRequest('/api/admin/pin/verify', {
      method: 'POST',
      body: { pin },
    });
    if (!res?.valid) return false;
    writeStoredLock(false);
    set({ counterLocked: false });
    return true;
  },

  isAdminRole: () => {
    const role = get().shopContext?.role;
    return role === 'super_admin' || role === 'owner' || role === 'admin';
  },

  isSuperAdminRole: () => {
    return get().shopContext?.role === 'super_admin';
  },
}));
