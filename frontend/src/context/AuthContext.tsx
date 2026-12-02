import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { UserMode, UserProfile } from '../types';
import { ALLOW_PUBLIC_DEMO, isAdminAccount } from '../config/admin';
import {
  hasAdminDemoGrant,
  isDemoMode,
  setAdminDemoGrant,
  setDemoFlag,
} from '../config/demoFlag';
import {
  ApiError,
  apiRequest,
  getAuthToken,
  registerUnauthorizedHandler,
  setAuthToken,
} from '../services/api';
import { disconnectTrackingSocket } from '../services/socket';

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  canToggleDemo: boolean;
  refreshUser: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  enterDemoMode: (initialRole?: UserMode) => void;
  exitDemoMode: () => void;
  toggleDemoMode: (enabled: boolean) => void;
  setSession: (token: string, user: UserProfile) => void;
  logout: () => void;
  switchMode: (mode: UserMode) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const clearAuthSession = useCallback(() => {
    setAuthToken(null);
    setAdminDemoGrant(false);
    disconnectTrackingSocket();
    setUser(null);
  }, []);

  const refreshUser = useCallback(async () => {
    if (isDemoMode()) {
      const { getActiveDemoUser } = await import('../services/demoEngine');
      setUser(getActiveDemoUser());
      setLoading(false);
      return;
    }

    const token = getAuthToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }

    try {
      const data = await apiRequest<{ user: UserProfile }>('/auth/me');
      setUser(data.user);
      setAdminDemoGrant(isAdminAccount(data.user));
    } catch (err) {
      // ONLY clear the session on genuine auth rejection (401 or unverified 403).
      // Never log drivers/riders out mid-trip on brief network drops, tunnels, or 5xx restarts!
      if (
        err instanceof ApiError &&
        (err.status === 401 || (err.status === 403 && err.code === 'EMAIL_NOT_VERIFIED'))
      ) {
        clearAuthSession();
      }
    } finally {
      setLoading(false);
    }
  }, [clearAuthSession]);

  useEffect(() => {
    registerUnauthorizedHandler(() => {
      if (!isDemoMode()) {
        clearAuthSession();
      }
    });
    return () => registerUnauthorizedHandler(null);
  }, [clearAuthSession]);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  const login = async (email: string, password: string) => {
    if (isDemoMode()) {
      setDemoFlag(false);
    }
    const data = await apiRequest<{ token: string; user: UserProfile }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setAuthToken(data.token);
    setAdminDemoGrant(isAdminAccount(data.user));
    disconnectTrackingSocket();
    setUser(data.user);
  };

  const enterDemoMode = (initialRole: UserMode = 'DRIVER') => {
    if (!ALLOW_PUBLIC_DEMO && !isAdminAccount(user) && !hasAdminDemoGrant()) {
      return;
    }
    if (isAdminAccount(user)) {
      setAdminDemoGrant(true);
    }
    disconnectTrackingSocket();
    setDemoFlag(true);
    setLoading(true);
    void import('../services/demoEngine').then(({ setDemoModeEnabled, setDemoActiveRole }) => {
      setDemoModeEnabled(true);
      const demoUser = setDemoActiveRole(initialRole);
      setUser(demoUser);
      setLoading(false);
    });
  };

  const exitDemoMode = () => {
    setDemoFlag(false);
    void import('../services/demoEngine').then(({ setDemoModeEnabled }) => {
      setDemoModeEnabled(false);
    });
    disconnectTrackingSocket();
    const token = getAuthToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    void refreshUser();
  };

  const toggleDemoMode = (enabled: boolean) => {
    if (enabled) {
      enterDemoMode(user?.active_mode ?? 'DRIVER');
    } else {
      exitDemoMode();
    }
  };

  const setSession = (token: string, nextUser: UserProfile) => {
    setDemoFlag(false);
    setAuthToken(token);
    setAdminDemoGrant(isAdminAccount(nextUser));
    disconnectTrackingSocket();
    setUser(nextUser);
  };

  const logout = () => {
    if (isDemoMode()) {
      setDemoFlag(false);
      void import('../services/demoEngine').then(({ setDemoModeEnabled }) => {
        setDemoModeEnabled(false);
      });
    }
    clearAuthSession();
  };

  const switchMode = async (mode: UserMode) => {
    if (isDemoMode()) {
      const { setDemoActiveRole } = await import('../services/demoEngine');
      const nextDemoUser = setDemoActiveRole(mode);
      setUser(nextDemoUser);
      return;
    }
    const data = await apiRequest<{ user: UserProfile }>('/users/mode', {
      method: 'PATCH',
      body: JSON.stringify({ mode }),
    });
    setUser(data.user);
  };

  const canToggleDemo = Boolean(
    isAdminAccount(user) || hasAdminDemoGrant() || ALLOW_PUBLIC_DEMO
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        canToggleDemo,
        refreshUser,
        login,
        enterDemoMode,
        exitDemoMode,
        toggleDemoMode,
        setSession,
        logout,
        switchMode,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
