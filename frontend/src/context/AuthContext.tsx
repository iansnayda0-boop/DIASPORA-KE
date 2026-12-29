import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { apiRequest } from '../services/api';
import { isSupabaseConfigured, supabase } from '../services/supabase';
import type { AuthMeView, OwnProfile } from '../types';
import * as authService from '../features/auth/services/authService';
import { getMyProfile } from '../features/profiles/services/profileService';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  /** Server view of the user and profile summary. Null when signed out. */
  me: AuthMeView | null;
  /** The signed-in member's own profile, with a short-lived avatar URL. */
  profile: OwnProfile | null;
  /** True until the first session check finishes. */
  initialising: boolean;
  profileLoading: boolean;
  error: string | null;
  isAuthenticated: boolean;
  emailVerified: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshAccount: () => Promise<void>;
  /** Replace the cached profile after an edit, without another request. */
  setProfile: (profile: OwnProfile) => void;
  clearError: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [me, setMe] = useState<AuthMeView | null>(null);
  const [profile, setProfileState] = useState<OwnProfile | null>(null);
  const [initialising, setInitialising] = useState(true);
  const [profileLoading, setProfileLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Remember which user the account data was loaded for, so a token refresh
  // does not trigger another pair of requests.
  const loadedFor = useRef<string | null>(null);
  // Stops a second load while the first one is still running (React StrictMode
  // runs effects twice in development).
  const loadingFor = useRef<string | null>(null);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setInitialising(false);
      return;
    }

    let active = true;

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        setSession(data.session);
        setInitialising(false);
      })
      .catch(() => {
        if (!active) return;
        setError('Could not restore your session. Please log in again.');
        setInitialising(false);
      });

    const { data: subscription } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      setSession(nextSession);
      setInitialising(false);
      if (!nextSession) {
        loadedFor.current = null;
        loadingFor.current = null;
        setMe(null);
        setProfileState(null);
      }
    });

    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, []);

  const userId = session?.user?.id ?? null;

  const loadAccount = useCallback(async (expectedUserId: string) => {
    setProfileLoading(true);
    try {
      const meView = await apiRequest<AuthMeView>('/auth/me', { auth: true });
      let ownProfile: OwnProfile | null = null;
      try {
        ownProfile = await getMyProfile();
        setError(null);
      } catch (caught) {
        const message =
          caught instanceof Error ? caught.message : 'Could not load your profile.';
        setError(message);
      }
      loadedFor.current = expectedUserId;
      setMe(meView);
      setProfileState(ownProfile);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Could not load your account.';
      setError(message);
    } finally {
      setProfileLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!userId) {
      setMe(null);
      setProfileState(null);
      loadedFor.current = null;
      return;
    }
    if (loadedFor.current === userId || loadingFor.current === userId) return;
    loadingFor.current = userId;
    void loadAccount(userId).finally(() => {
      if (loadingFor.current === userId) loadingFor.current = null;
    });
  }, [userId, loadAccount]);

  const refreshAccount = useCallback(async () => {
    if (!userId) return;
    loadedFor.current = null;
    loadingFor.current = userId;
    try {
      await loadAccount(userId);
    } finally {
      loadingFor.current = null;
    }
  }, [userId, loadAccount]);

  const signIn = useCallback(async (email: string, password: string) => {
    setError(null);
    await authService.signInWithEmail(email, password);
  }, []);

  const signOut = useCallback(async () => {
    setError(null);
    try {
      await authService.signOut();
    } finally {
      // Local state is cleared even when the server could not be reached, so
      // the member always leaves the signed-in view.
      loadedFor.current = null;
      loadingFor.current = null;
      setMe(null);
      setProfileState(null);
      setSession(null);
    }
  }, []);

  const setProfile = useCallback((next: OwnProfile) => setProfileState(next), []);
  const clearError = useCallback(() => setError(null), []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      me,
      profile,
      initialising,
      profileLoading,
      error,
      isAuthenticated: Boolean(session?.user),
      // The server view is the source of truth once it has loaded.
      emailVerified:
        me?.user.emailVerified ??
        Boolean(session?.user?.email_confirmed_at ?? session?.user?.confirmed_at),
      signIn,
      signOut,
      refreshAccount,
      setProfile,
      clearError,
    }),
    [
      session,
      me,
      profile,
      initialising,
      profileLoading,
      error,
      signIn,
      signOut,
      refreshAccount,
      setProfile,
      clearError,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used inside <AuthProvider>');
  }
  return context;
}
