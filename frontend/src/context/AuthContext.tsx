import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { UserMode, UserProfile } from '../types';
import { apiRequest, getAuthToken, setAuthToken } from '../services/api';
import { disconnectTrackingSocket } from '../services/socket';

// Set to false before uploading to GitHub / AWS!
const DEV_BYPASS_LOGIN = false;

const MOCK_USER: UserProfile = {
  id: 'dev-local-user',
  email: 'brcdelacruz@mymail.mapua.edu.ph',
  full_name: 'Brian De la Cruz',
  university_role: 'STUDENT',
  department: 'School of Mechanical and Manufacturing Engineering (MME)',
  university_id_number: '2024162263',
  active_mode: 'DRIVER',
  can_drive: true,
  is_admin: true,
  email_verified: true,
  ticket_balance: 205,
  vehicle_make: 'Toyota',
  vehicle_model: 'Rav4',
  vehicle_color: 'Red',
  vehicle_plate_number: 'BRI 8888',
  vehicle_seat_capacity: 4,
};

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  refreshUser: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  setSession: (token: string, user: UserProfile) => void;
  logout: () => void;
  switchMode: (mode: UserMode) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(DEV_BYPASS_LOGIN ? MOCK_USER : null);
  const [loading, setLoading] = useState(!DEV_BYPASS_LOGIN);

  const refreshUser = useCallback(async () => {
    if (DEV_BYPASS_LOGIN) {
      setUser((prev) => prev ?? MOCK_USER);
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
    } catch {
      setAuthToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const login = async (email: string, password: string) => {
    if (DEV_BYPASS_LOGIN) {
      setUser(MOCK_USER);
      return;
    }
    const data = await apiRequest<{ token: string; user: UserProfile }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setAuthToken(data.token);
    setUser(data.user);
  };

  const setSession = (token: string, nextUser: UserProfile) => {
    setAuthToken(token);
    setUser(nextUser);
  };

  const logout = () => {
    setAuthToken(null);
    disconnectTrackingSocket();
    setUser(null);
  };

  const switchMode = async (mode: UserMode) => {
    if (DEV_BYPASS_LOGIN) {
      setUser((prev) => (prev ? { ...prev, active_mode: mode } : MOCK_USER));
      return;
    }
    const data = await apiRequest<{ user: UserProfile }>('/users/mode', {
      method: 'PATCH',
      body: JSON.stringify({ mode }),
    });
    setUser(data.user);
  };

  return (
    <AuthContext.Provider value={{ user, loading, refreshUser, login, setSession, logout, switchMode }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}