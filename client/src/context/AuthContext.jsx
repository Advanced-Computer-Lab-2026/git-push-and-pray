import { createContext, useContext, useEffect, useState, useCallback } from 'react';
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
  const initAuth = useCallback(async () => {
    const savedToken = localStorage.getItem('token');
    if (!savedToken) {
      setLoading(false);
      return;
    }

    try {
      const data = await authService.getMe();
      if (data && data.user) {
        setUser(data.user);
      } else {
        // Fallback: clear stale token if server returned no user
        localStorage.removeItem('token');
        setToken(null);
        setUser(null);
      }
    } catch (err) {
      // Invalidate invalid/expired session tokens automatically
      localStorage.removeItem('token');
      setToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    initAuth();
  }, [initAuth]);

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
