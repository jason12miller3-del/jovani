import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { apiRequest, setAuthToken } from '../lib/api';
import type { NotificationItem, User, UserRole } from '../types';

export interface WsEvent {
  type: string;
  conversationId?: number;
  message?: unknown;
  notification?: NotificationItem;
  readerId?: number;
  error?: string;
}

interface AuthContextValue {
  user: User | null;
  token: string | null;
  wsConnected: boolean;
  notifications: NotificationItem[];
  unreadNotificationCount: number;
  login: (email: string, password: string) => Promise<User>;
  register: (payload: {
    name: string;
    email: string;
    password: string;
    role: 'SELLER' | 'BUYER';
    phone?: string;
    company?: string;
    location?: string;
  }) => Promise<User>;
  claimAdmin: (payload: {
    name: string;
    email: string;
    password: string;
  }) => Promise<User>;
  logout: () => void;
  updateUserLocal: (u: User) => void;
  refreshNotifications: () => Promise<void>;
  markNotificationRead: (id: number) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  sendWsMessage: (payload: Record<string, unknown>) => boolean;
  subscribeWs: (listener: (event: WsEvent) => void) => () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const listenersRef = useRef<Set<(event: WsEvent) => void>>(new Set());
  const reconnectTimerRef = useRef<number | null>(null);

  const subscribeWs = useCallback((listener: (event: WsEvent) => void) => {
    listenersRef.current.add(listener);
    return () => {
      listenersRef.current.delete(listener);
    };
  }, []);

  const refreshNotifications = useCallback(async () => {
    if (!token) {
      setNotifications([]);
      return;
    }
    try {
      const res = await apiRequest<{ notifications: NotificationItem[] }>(
        '/api/notifications'
      );
      setNotifications(res.notifications);
    } catch {
      // ignore transient error
    }
  }, [token]);

  useEffect(() => {
    if (!token || !user) {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setWsConnected(false);
      setNotifications([]);
      return;
    }

    let cancelled = false;

    const connect = () => {
      if (cancelled) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws?token=${encodeURIComponent(
        token
      )}`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!cancelled) setWsConnected(true);
      };

      ws.onmessage = (evt) => {
        try {
          const parsed = JSON.parse(evt.data) as WsEvent;
          if (parsed.type === 'notification:new' && parsed.notification) {
            const incoming = parsed.notification;
            setNotifications((prev) =>
              prev.some((n) => n.id === incoming.id) ? prev : [incoming, ...prev]
            );
          }
          for (const listener of listenersRef.current) {
            listener(parsed);
          }
        } catch {
          // ignore malformed event
        }
      };

      ws.onclose = () => {
        if (!cancelled) {
          setWsConnected(false);
          reconnectTimerRef.current = window.setTimeout(connect, 2500);
        }
      };
    };

    connect();
    void refreshNotifications();

    return () => {
      cancelled = true;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [token, user, refreshNotifications]);

  const applySession = useCallback((nextToken: string, nextUser: User) => {
    setAuthToken(nextToken);
    setToken(nextToken);
    setUser(nextUser);
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await apiRequest<{ token: string; user: User }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      applySession(res.token, res.user);
      return res.user;
    },
    [applySession]
  );

  const register = useCallback(
    async (payload: {
      name: string;
      email: string;
      password: string;
      role: 'SELLER' | 'BUYER';
      phone?: string;
      company?: string;
      location?: string;
    }) => {
      const res = await apiRequest<{ token: string; user: User }>(
        '/api/auth/register',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );
      applySession(res.token, res.user);
      return res.user;
    },
    [applySession]
  );

  const claimAdmin = useCallback(
    async (payload: { name: string; email: string; password: string }) => {
      const res = await apiRequest<{ token: string; user: User }>(
        '/api/auth/admin-claim',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );
      applySession(res.token, res.user);
      return res.user;
    },
    [applySession]
  );

  const logout = useCallback(() => {
    setAuthToken(null);
    setToken(null);
    setUser(null);
    setNotifications([]);
  }, []);

  const markNotificationRead = useCallback(async (id: number) => {
    await apiRequest(`/api/notifications/${id}/read`, { method: 'PATCH' });
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, is_read: 1 } : n))
    );
  }, []);

  const markAllNotificationsRead = useCallback(async () => {
    await apiRequest('/api/notifications/read-all', { method: 'POST' });
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
  }, []);

  const sendWsMessage = useCallback((payload: Record<string, unknown>) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }, []);

  const unreadNotificationCount = notifications.filter((n) => !n.is_read).length;

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        wsConnected,
        notifications,
        unreadNotificationCount,
        login,
        register,
        claimAdmin,
        logout,
        updateUserLocal: setUser,
        refreshNotifications,
        markNotificationRead,
        markAllNotificationsRead,
        sendWsMessage,
        subscribeWs,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}

export function getRoleLabel(role: UserRole): string {
  if (role === 'ADMIN') return 'Principal Broker';
  if (role === 'SELLER') return 'Consignor / Seller';
  return 'Private Buyer';
}
