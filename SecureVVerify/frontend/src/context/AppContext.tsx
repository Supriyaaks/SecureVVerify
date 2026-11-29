/**
 * Global Application Context for SecureVVerify
 * Handles authenticated user sessions, role-based state, notifications, and backend connectivity.
 */

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import type { UserRole, AuthUser, GatewayAuthResponse, GatewaySessionInfo } from '../types';
import { ApiService } from '../services/api';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  title: string;
  message?: string;
  durationMs?: number;
}

interface AppContextType {
  user: AuthUser | null;
  sessionInfo: GatewaySessionInfo | null;
  role: UserRole;
  isAuthenticated: boolean;
  authLoading: boolean;
  loginWithGateway: (email: string, password: string, portalRole: 'VERIFIER' | 'RTO_ADMIN' | 'RTO_APPROVER') => Promise<AuthUser>;
  login: (email: string, password: string) => Promise<AuthUser>;
  loginWithAdminToken: (token: string) => Promise<AuthUser>;
  refreshSession: () => Promise<void>;
  logout: () => Promise<void>;
  toasts: ToastMessage[];
  showToast: (toast: Omit<ToastMessage, 'id'>) => void;
  removeToast: (id: string) => void;
  refreshTrigger: number;
  triggerRefresh: () => void;
  isBackendOnline: boolean | null;
  isPerson1Online: boolean | null;
  isPerson2Online: boolean | null;
  isPerson3Online: boolean | null;
  isGatewayOnline: boolean | null;
  checkBackendHealth: () => Promise<boolean>;
  theme: 'dark' | 'light';
  setTheme: (theme: 'dark' | 'light') => void;
  toggleTheme: () => void;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

function mapGatewayAuthToUser(res: GatewayAuthResponse): AuthUser {
  return {
    id: res.user.id,
    username: res.user.email,
    email: res.user.email,
    name: res.user.full_name,
    role: res.user.role,
    status: res.user.status,
    createdAt: res.user.created_at,
    approverSlot: res.user.approver_slot ?? null,
    walletAddress: res.user.wallet_address ?? null,
    accessToken: 'cookie-session',
    tokenType: 'HttpOnlyCookie',
    expiresAt: Date.parse(res.session.expires_at) || Date.now() + 3600 * 1000,
  };
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [sessionInfo, setSessionInfo] = useState<GatewaySessionInfo | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [isBackendOnline, setIsBackendOnline] = useState<boolean | null>(null);
  const [isPerson1Online, setIsPerson1Online] = useState<boolean | null>(null);
  const [isPerson2Online, setIsPerson2Online] = useState<boolean | null>(null);
  const [isPerson3Online, setIsPerson3Online] = useState<boolean | null>(null);
  const [isGatewayOnline, setIsGatewayOnline] = useState<boolean | null>(null);
  // Permanent light theme (Dark mode removed completely per requirements)
  const theme: 'dark' | 'light' = 'light';
  const setTheme = useCallback((_newTheme: 'dark' | 'light') => {
    document.documentElement.setAttribute('data-theme', 'light');
    document.documentElement.classList.add('light');
    document.documentElement.classList.remove('dark');
  }, []);

  const toggleTheme = useCallback(() => {
    // No-op: Permanent light theme
  }, []);

  useEffect(() => {
    try {
      localStorage.removeItem('securevverify_theme');
    } catch {
      // Ignore storage errors
    }
    document.documentElement.setAttribute('data-theme', 'light');
    document.documentElement.classList.add('light');
    document.documentElement.classList.remove('dark');
  }, []);

  const role: UserRole = user ? user.role : 'PUBLIC';
  const isAuthenticated = Boolean(user && user.id);

  const showToast = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = `toast-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const newToast: ToastMessage = { ...toast, id };
    setToasts(prev => [...prev, newToast]);

    const duration = toast.durationMs || 4500;
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, duration);
  }, []);

  const removeToast = useCallback((id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  const triggerRefresh = useCallback(() => {
    setRefreshTrigger(prev => prev + 1);
  }, []);

  const checkBackendHealth = useCallback(async (): Promise<boolean> => {
    try {
      const [p2Res, p1Res, p3Res, gwRes] = await Promise.allSettled([
        ApiService.checkHealth(),
        ApiService.checkAnprHealth(),
        ApiService.checkPrivacyHealth(),
        ApiService.checkGatewayHealth()
      ]);
      const p2Online = p2Res.status === 'fulfilled' && (p2Res.value.status === 'healthy' || p2Res.value.status === 'ok');
      const p1Online = p1Res.status === 'fulfilled' && (p1Res.value.status === 'ok' || p1Res.value.status === 'ready');
      const p3Online = p3Res.status === 'fulfilled' && (p3Res.value.status === 'healthy' || p3Res.value.status === 'ok');
      const gwOnline = gwRes.status === 'fulfilled' && gwRes.value.status === 'healthy';
      setIsPerson2Online(p2Online);
      setIsPerson1Online(p1Online);
      setIsPerson3Online(p3Online);
      setIsGatewayOnline(gwOnline);
      const allOnline = p2Online && p1Online && p3Online && gwOnline;
      setIsBackendOnline(allOnline);
      return allOnline;
    } catch {
      setIsPerson2Online(false);
      setIsPerson1Online(false);
      setIsPerson3Online(false);
      setIsGatewayOnline(false);
      setIsBackendOnline(false);
      return false;
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    ApiService.getGatewayMe()
      .then((res) => {
        if (!mounted) return;
        setUser(mapGatewayAuthToUser(res));
        setSessionInfo(res.session);
      })
      .catch(() => {
        if (!mounted) return;
        setUser(null);
        setSessionInfo(null);
      })
      .finally(() => {
        if (mounted) setAuthLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (isAuthenticated) {
      checkBackendHealth();
    }
  }, [isAuthenticated, checkBackendHealth]);

  const loginWithGateway = async (
    email: string,
    password: string,
    portalRole: 'VERIFIER' | 'RTO_ADMIN' | 'RTO_APPROVER'
  ): Promise<AuthUser> => {
    try {
      const res = await ApiService.loginGateway(email, password, portalRole);
      const mapped = mapGatewayAuthToUser(res);
      setUser(mapped);
      setSessionInfo(res.session);
      showToast({
        type: 'success',
        title: 'Signed In Successfully',
        message: `Welcome, ${mapped.name || mapped.email}.`
      });
      return mapped;
    } catch (err: unknown) {
      const msg = (err as Error).message || 'Invalid credentials';
      showToast({
        type: 'error',
        title: 'Authentication Failed',
        message: msg
      });
      throw err;
    }
  };

  const login = async (email: string, password: string): Promise<AuthUser> => {
    return loginWithGateway(email, password, 'VERIFIER');
  };

  const loginWithAdminToken = async (_token: string): Promise<AuthUser> => {
    throw new Error('Direct API key authentication is disabled. Sign in with RTO Admin email and password.');
  };

  const refreshSession = async (): Promise<void> => {
    const res = await ApiService.refreshGatewaySession();
    setUser(mapGatewayAuthToUser(res));
    setSessionInfo(res.session);
  };

  const logout = async () => {
    await ApiService.logoutGateway();
    setUser(null);
    setSessionInfo(null);
    showToast({
      type: 'info',
      title: 'Signed Out',
      message: 'Your session has been invalidated securely.'
    });
  };

  return (
    <AppContext.Provider
      value={{
        user,
        sessionInfo,
        role,
        isAuthenticated,
        authLoading,
        loginWithGateway,
        login,
        loginWithAdminToken,
        refreshSession,
        logout,
        toasts,
        showToast,
        removeToast,
        refreshTrigger,
        triggerRefresh,
        isBackendOnline,
        isPerson1Online,
        isPerson2Online,
        isPerson3Online,
        isGatewayOnline,
        checkBackendHealth,
        theme,
        setTheme,
        toggleTheme
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = (): AppContextType => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
