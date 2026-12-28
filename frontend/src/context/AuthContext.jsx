import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import api from '../services/api';

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(() => {
    try {
      const savedUser = localStorage.getItem('user');
      const token = localStorage.getItem('token');
      if (savedUser && token) {
        return JSON.parse(savedUser);
      }
    } catch {
      localStorage.removeItem('user');
      localStorage.removeItem('token');
    }
    return null;
  });
  const [loading] = useState(false);

  const login = async (email, password) => {
    const response = await api.post('/auth/login', { email, password });
    const { token, refreshToken, ...userData } = response.data;
    localStorage.setItem('token', token);
    if (refreshToken) {
      localStorage.setItem('refreshToken', refreshToken);
    }
    localStorage.setItem('user', JSON.stringify(userData));
    setUser(userData);
    return userData;
  };

  const register = async (registerData, autoLogin = false) => {
    const response = await api.post('/auth/register', registerData);
    if (autoLogin) {
      const { token, refreshToken, ...userData } = response.data;
      localStorage.setItem('token', token);
      if (refreshToken) {
        localStorage.setItem('refreshToken', refreshToken);
      }
      localStorage.setItem('user', JSON.stringify(userData));
      setUser(userData);
      return userData;
    }
    return response.data;
  };

  const logout = async (notifyServer = true) => {
    try {
      if (notifyServer !== false) {
        const refreshToken = localStorage.getItem('refreshToken');
        await api.post('/auth/logout', refreshToken ? { refreshToken } : {});
      }
    } catch {
      // Ignore network errors so local logout always completes cleanly
    } finally {
      localStorage.removeItem('token');
      localStorage.removeItem('refreshToken');
      localStorage.removeItem('user');
      setUser(null);
    }
  };

  const updateUser = useCallback((userData, newToken = null) => {
    if (newToken) {
      localStorage.setItem('token', newToken);
    }
    localStorage.setItem('user', JSON.stringify(userData));
    setUser(userData);
  }, []);

  const refreshProfile = useCallback(async () => {
    const token = localStorage.getItem('token');
    if (!token) return;
    try {
      const res = await api.get('/users/profile');
      if (!res.data) return;
      setUser((prev) => {
        if (!prev) return prev;
        const merged = {
          ...prev,
          id: res.data.id ?? prev.id,
          fullName: res.data.fullName ?? prev.fullName,
          email: res.data.email ?? prev.email,
          phone: res.data.phone ?? null,
          neighborhood: res.data.neighborhood ?? null,
          bio: res.data.bio ?? null,
          avatarUrl: res.data.avatarUrl || null,
          hidePhoneNumber: Boolean(res.data.hidePhoneNumber),
          role: res.data.role ?? prev.role,
        };
        const changed =
          merged.fullName !== prev.fullName ||
          merged.email !== prev.email ||
          merged.phone !== prev.phone ||
          merged.neighborhood !== prev.neighborhood ||
          merged.bio !== prev.bio ||
          (merged.avatarUrl || '') !== (prev.avatarUrl || '') ||
          merged.hidePhoneNumber !== Boolean(prev.hidePhoneNumber);
        if (!changed) return prev;
        localStorage.setItem('user', JSON.stringify(merged));
        return merged;
      });
    } catch {
      // Ignore silent background sync errors
    }
  }, []);

  // Cross-device & cross-tab live profile sync (desktop <-> mobile)
  useEffect(() => {
    const userId = user?.id;
    if (!userId) return undefined;

    const initialTimer = setTimeout(() => {
      refreshProfile();
    }, 300);

    const handleVisibleOrFocus = () => {
      if (document.visibilityState === 'visible') {
        refreshProfile();
      }
    };

    const handleStorage = (e) => {
      if (e.key === 'user') {
        if (!e.newValue) {
          setUser(null);
        } else {
          try {
            setUser(JSON.parse(e.newValue));
          } catch {
            // ignore parse errors
          }
        }
      }
    };

    const intervalId = setInterval(() => {
      if (document.visibilityState === 'visible') {
        refreshProfile();
      }
    }, 12000);

    window.addEventListener('focus', handleVisibleOrFocus);
    document.addEventListener('visibilitychange', handleVisibleOrFocus);
    window.addEventListener('storage', handleStorage);

    return () => {
      clearTimeout(initialTimer);
      clearInterval(intervalId);
      window.removeEventListener('focus', handleVisibleOrFocus);
      document.removeEventListener('visibilitychange', handleVisibleOrFocus);
      window.removeEventListener('storage', handleStorage);
    };
  }, [user?.id, refreshProfile]);

  return (
    <AuthContext.Provider value={{ user, login, register, logout, updateUser, refreshProfile, loading, isAuthenticated: !!user }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
