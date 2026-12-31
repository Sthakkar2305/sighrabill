import { create } from 'zustand';

/**
 * Lightweight UI-only state store.
 * Domain state (auth, orders, menu, cart) lives in dedicated stores added in Phases 2+.
 */
export const useUIStore = create((set) => ({
  sidebarCollapsed: false,
  mobileMenuOpen: false,
  toggleSidebar: () =>
    set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
  setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),
  setMobileMenuOpen: (open) => set({ mobileMenuOpen: open }),
}));
