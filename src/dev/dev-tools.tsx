import React, { useSyncExternalStore } from 'react';

/**
 * Development tools: mock (test) data and UI demo screens.
 *
 * Everything in `src/dev/` exists to test the UI without a backend. It is
 * only available in development builds:
 *
 * - `DEV_TOOLS_ENABLED` is `__DEV__`, which Metro replaces with `false` in
 *   release bundles.
 * - Mock modules are loaded with `require()` inside `if (__DEV__)` blocks,
 *   so release bundles do not include them at all. The check must be the
 *   literal `__DEV__` (not an imported constant) for Metro to strip it.
 * - Mock mode is always off at start-up and can only be switched on from
 *   the dev toggle, which is not rendered in release builds.
 *
 * Production code must never import from `src/dev/` at module scope, other
 * than this file.
 */
export const DEV_TOOLS_ENABLED: boolean = __DEV__;

let mockDataEnabled = false;
const listeners = new Set<() => void>();

export const mockMode = {
  /** True only in a development build with mock data switched on. */
  get enabled(): boolean {
    return DEV_TOOLS_ENABLED && mockDataEnabled;
  },

  set(enabled: boolean): void {
    const next = DEV_TOOLS_ENABLED && enabled;
    if (next === mockDataEnabled) return;
    mockDataEnabled = next;
    listeners.forEach((listener) => listener());
  },

  toggle(): void {
    this.set(!mockDataEnabled);
  },

  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

/**
 * React hook returning whether mock data is on. Always false in release builds.
 */
export function useMockMode(): boolean {
  return useSyncExternalStore(
    mockMode.subscribe,
    () => mockMode.enabled,
    () => false
  );
}

interface DevMockToggleProps {
  /** Opens the UI components demo screen (dev builds only). */
  onOpenDemo?: () => void;
}

/**
 * Development-only control for switching mock data on and off.
 * Renders nothing, and bundles nothing, in release builds.
 */
export function DevMockToggle(props: DevMockToggleProps) {
  if (__DEV__) {
    const { DevMockToggleImpl } =
      require('./dev-mock-toggle') as typeof import('./dev-mock-toggle');
    return <DevMockToggleImpl {...props} />;
  }
  return null;
}

/**
 * Development-only button on the login screen: enter the app with mock data
 * and no server. Renders nothing, and bundles nothing, in release builds.
 */
export function DevMockSignIn() {
  if (__DEV__) {
    const { DevMockSignInImpl } =
      require('./dev-mock-toggle') as typeof import('./dev-mock-toggle');
    return <DevMockSignInImpl />;
  }
  return null;
}
