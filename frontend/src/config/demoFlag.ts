import { ALLOW_PUBLIC_DEMO } from './admin';

export const DEMO_MODE_KEY = 'cardiride_demo_mode_v1';
export const DEMO_ADMIN_GRANT_KEY = 'cardiride_demo_admin_grant_v1';

const flagListeners = new Set<() => void>();

export function subscribeDemoFlag(fn: () => void): () => void {
  flagListeners.add(fn);
  return () => flagListeners.delete(fn);
}

export function notifyDemoFlagListeners(): void {
  for (const fn of Array.from(flagListeners)) fn();
}

export function hasAdminDemoGrant(): boolean {
  try {
    return localStorage.getItem(DEMO_ADMIN_GRANT_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setAdminDemoGrant(granted: boolean): void {
  try {
    if (granted) {
      localStorage.setItem(DEMO_ADMIN_GRANT_KEY, 'true');
    } else {
      localStorage.removeItem(DEMO_ADMIN_GRANT_KEY);
    }
  } catch {
    // ignore storage errors
  }
  notifyDemoFlagListeners();
}

export function isDemoMode(): boolean {
  try {
    const raw = localStorage.getItem(DEMO_MODE_KEY);
    if (raw === 'false') return false;
    if (raw === 'true') {
      return ALLOW_PUBLIC_DEMO || hasAdminDemoGrant();
    }
    return (
      ALLOW_PUBLIC_DEMO &&
      import.meta.env.VITE_AUTO_DEMO === 'true' &&
      !localStorage.getItem('cardiride_token')
    );
  } catch {
    return false;
  }
}

export function setDemoFlag(enabled: boolean): void {
  try {
    localStorage.setItem(DEMO_MODE_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
  notifyDemoFlagListeners();
}
