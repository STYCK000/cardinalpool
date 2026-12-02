import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { UserMode, UserProfile } from '../types';
import { ALLOW_PUBLIC_DEMO, isAdminAccount } from '../config/admin';
import { apiRequest, getAuthToken, setAuthToken } from '../services/api';
import {
  getActiveDemoUser,
  hasAdminDemoGrant,
  isDemoMode,
  setAdminDemoGrant,
  setDemoActiveRole,
  setDemoModeEnabled,
} from '../services/demoEngine';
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
  const [user, setUser] = useState<UserProfile | null>(() =>
    isDemoMode() ? getActiveDemoUser() : null
  );
  const [loading, setLoading] = useState(() => !isDemoMode());

  const refreshUser = useCallback(async () => {
    if (isDemoMode()) {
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
    } catch {
      setAuthToken(null);
      setAdminDemoGrant(false);
      disconnectTrackingSocket();
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  const login = async (email: string, password: string) => {
    if (isDemoMode()) {
      setDemoModeEnabled(false);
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
    setDemoModeEnabled(true);
    const demoUser = setDemoActiveRole(initialRole);
    setUser(demoUser);
    setLoading(false);
  };

  const exitDemoMode = () => {
    setDemoModeEnabled(false);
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
    setDemoModeEnabled(false);
    setAuthToken(token);
    setAdminDemoGrant(isAdminAccount(nextUser));
    disconnectTrackingSocket();
    setUser(nextUser);
  };

  const logout = () => {
    setDemoModeEnabled(false);
    setAdminDemoGrant(false);
    setAuthToken(null);
    disconnectTrackingSocket();
    setUser(null);
  };

  const switchMode = async (mode: UserMode) => {
    if (isDemoMode()) {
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
