import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../services/api';

const AuthContext = createContext(null);

const DEMO_USER = {
  email: 'demo@rrtradingjournal.com',
  quotex_trader_id: 'DEMO-ACCOUNT',
  timezone: 'Asia/Kolkata',
  verified: true,
  role: 'trader',
  is_active: true,
  isDemo: true,
};

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isDemo, setIsDemo] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [authError, setAuthError] = useState('');
  const [clerk, setClerk] = useState(null);

  useEffect(() => {
    let active = true;
    let removeListener = null;

    async function initialize() {
      try {
        const auth = await window.TradingJournalAuth;
        if (!active) return;

        const clerkInstance = auth.clerk;
        setClerk(clerkInstance);

        let profileRequest = 0;

        const syncSession = async (resources = {}) => {
          const session = resources.session ?? clerkInstance.session;
          const clerkUser = resources.user ?? clerkInstance.user;

          if (!session || !clerkUser) {
            profileRequest++;
            setToken(null);
            setUser(null);
            setIsAuthenticated(false);
            setNeedsOnboarding(false);
            setAuthError('');
            setLoading(false);
            return;
          }

          const requestId = ++profileRequest;

          setToken(session.id || 'clerk-session');
          setIsAuthenticated(true);
          setAuthError('');

          try {
            const profile = await api.me();

            if (!active || requestId !== profileRequest) return;

            setUser(profile);
            setNeedsOnboarding(false);
          } catch (error) {
            if (!active || requestId !== profileRequest) return;

            if (error.status === 404 && error.message === 'profile_not_created') {
              setUser({
                email: clerkUser.primaryEmailAddress?.emailAddress || '',
              });
              setNeedsOnboarding(true);
            } else {
              setAuthError(error.message);
              setUser(null);
              setNeedsOnboarding(false);
            }
          } finally {
            if (active && requestId === profileRequest) {
              setLoading(false);
            }
          }
        };

        if (typeof clerkInstance.addListener === 'function') {
          removeListener = clerkInstance.addListener(syncSession);
        }

        await syncSession();
      } catch (error) {
        if (active) {
          setAuthError(error.message || 'Unable to initialize authentication.');
          setLoading(false);
        }
      }
    }

    initialize();

    return () => {
      active = false;
      if (typeof removeListener === 'function') removeListener();
    };
  }, []);

  const enterDemo = () => {
    setUser(DEMO_USER);
    setIsDemo(true);
    setIsAuthenticated(true);
    setNeedsOnboarding(false);
    setAuthError('');
    setToken('demo');
    setLoading(false);
  };

  const logout = async () => {
    if (isDemo) {
      setUser(null);
      setIsDemo(false);
      setIsAuthenticated(false);
      setToken(null);
      return;
    }

    if (clerk) {
      await clerk.signOut();
    }
  };

  const refreshUser = async () => {
    if (isDemo) return;
    const profile = await api.me();
    setUser(profile);
    setNeedsOnboarding(false);
    return profile;
  };

  const value = useMemo(() => ({
    token,
    user,
    loading,
    isDemo,
    isAuthenticated,
    needsOnboarding,
    authError,
    login: undefined,
    signup: undefined,
    enterDemo,
    logout,
    refreshUser,
  }), [
    token,
    user,
    loading,
    isDemo,
    isAuthenticated,
    needsOnboarding,
    authError,
    clerk,
  ]);

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
