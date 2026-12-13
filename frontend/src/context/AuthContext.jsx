import { createContext, useContext, useEffect, useState } from 'react';
import { api, getToken, setToken } from '../lib/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem('tp_user');
    return saved ? JSON.parse(saved) : null;
  });
  const [loading, setLoading] = useState(!!getToken());

  useEffect(() => {
    const token = getToken();
    if (!token) {
      setLoading(false);
      return;
    }
    api
      .me()
      .then((u) => {
        setUser(u);
        localStorage.setItem('tp_user', JSON.stringify(u));
      })
      .catch(() => {
        setToken(null);
        localStorage.removeItem('tp_user');
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  // Keep online presence alive every 30s while signed in
  useEffect(() => {
    if (!user) return;
    const timer = setInterval(() => {
      if (getToken()) api.me().catch(() => {});
    }, 30000);
    return () => clearInterval(timer);
  }, [user]);

  const login = async (email, password) => {
    const res = await api.login(email, password);
    setToken(res.access_token);
    const u = { email, role: res.role };
    setUser(u);
    localStorage.setItem('tp_user', JSON.stringify(u));
    return u;
  };

  const register = async (payload) => {
    return api.register(payload);
  };

  const logout = () => {
    setToken(null);
    localStorage.removeItem('tp_user');
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, isAdmin: user?.role === 'ADMIN' }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
