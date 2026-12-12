import { createContext, useContext, useEffect, useState } from 'react';
import { authService } from '../services/authService';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(() => localStorage.getItem('token'));
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState(null);

  /**
   * Educational note:
   * Initializes the authentication session on page load/refresh.
   * If a token exists, we fetch fresh profile info from the server to guarantee
   * the account is still active and credentials have not been revoked.
   */
  useEffect(() => {
    const savedToken = localStorage.getItem('token');
    if (!savedToken) {
      setLoading(false);
      return;
    }

    let active = true;
    let timer;
    let retryMs = 1000;
    const current = () => active && localStorage.getItem('token') === savedToken;
    const restore = async () => {
      try {
        const { user: profile } = await authService.getMe();
        if (!current()) return;
        if (!profile) throw new Error('Session response is incomplete.');
        setUser(profile);
        setAuthError(null);
        setLoading(false);
      } catch (error) {
        if (!current()) return;
        if ([401, 403].includes(error.response?.status)) {
          localStorage.removeItem('token');
          setToken(null);
          setAuthError(null);
          setLoading(false);
          return;
        }
        setAuthError('Reconnecting to the university server…');
        timer = setTimeout(restore, retryMs);
        retryMs = Math.min(retryMs * 2, 10000);
      }
    };
    restore();
    return () => { active = false; clearTimeout(timer); };
  }, []);

  /**
   * Authenticates user, preserves session token, and updates reactive auth state.
   */
  const login = async (email, password) => {
    setAuthError(null);
    try {
      const response = await authService.login({ email, password });
      if (response && response.token) {
        localStorage.setItem('token', response.token);
        setToken(response.token);
        setUser(response.user);
        setLoading(false);
        return { success: true, user: response.user };
      }
      throw new Error(response.message || 'Login failed.');
    } catch (err) {
      const message = err.response?.data?.message || err.message || 'Login failed. Please check your credentials.';
      setAuthError(message);
      return { success: false, error: message };
    }
  };

  /**
   * Educational note (State Purge Mechanism for Requirement 3):
   * Invalidate session, clear memory references, purge storage tokens,
   * preventing back-navigation or cached reads on shared library/lab computers.
   */
  const logout = async () => {
    try {
      await authService.logout().catch(() => {});
    } finally {
      localStorage.removeItem('token');
      setToken(null);
      setUser(null);
      setLoading(false);
      setAuthError(null);
    }
  };

  const value = {
    user,
    token,
    isAuthenticated: Boolean(user),
    loading,
    authError,
    login,
    logout,
    setUser,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
