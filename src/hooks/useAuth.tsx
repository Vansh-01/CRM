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
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { Cafe, MemberRole, Membership } from '../types/domain';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  membership: Membership | null;
  cafe: Cafe | null;
  role: MemberRole | null;
  isPlatformAdmin: boolean;
  loading: boolean;
  error: string | null;
  refreshContext: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [membership, setMembership] = useState<Membership | null>(null);
  const [cafe, setCafe] = useState<Cafe | null>(null);
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loadedUserId, setLoadedUserId] = useState<string | null>(null);
  const requestIdRef = useRef(0);

  const loadAccountContext = useCallback(async (activeSession: Session | null) => {
    const requestId = ++requestIdRef.current;

    if (!activeSession?.user) {
      setLoadedUserId(null);
      setMembership(null);
      setCafe(null);
      setIsPlatformAdmin(false);
      setError(null);
      setLoading(false);
      return;
    }

    const userId = activeSession.user.id;
    setLoading(true);
    setError(null);

    try {
      // Automatically bind any valid pending staff invite matching the verified email.
      // Safe no-op if there is no pending invite.
      await supabase.rpc('accept_pending_invite');

      const [{ data: adminRow, error: adminErr }, { data: memRow, error: memErr }] = await Promise.all([
        supabase
          .from('platform_admins')
          .select('user_id')
          .eq('user_id', userId)
          .maybeSingle(),
        supabase
          .from('memberships')
          .select('id, user_id, cafe_id, role, created_at')
          .eq('user_id', userId)
          .order('created_at', { ascending: true })
          .limit(1)
          .maybeSingle(),
      ]);

      if (requestId !== requestIdRef.current) return;
      if (adminErr) throw adminErr;
      if (memErr) throw memErr;

      if (memRow) {
        const typedMembership = memRow as Membership;
        const { data: cafeRow, error: cafeErr } = await supabase
          .from('cafes')
          .select('id, name, slug, logo_url, address, status, plan, trial_ends_at, renews_at, created_at, updated_at')
          .eq('id', typedMembership.cafe_id)
          .maybeSingle();

        if (requestId !== requestIdRef.current) return;
        if (cafeErr) throw cafeErr;
        setMembership(typedMembership);
        setCafe((cafeRow as Cafe | null) ?? null);
      } else {
        setMembership(null);
        setCafe(null);
      }

      setIsPlatformAdmin(Boolean(adminRow));
      setLoadedUserId(userId);
    } catch (err) {
      if (requestId !== requestIdRef.current) return;
      setLoadedUserId(userId);
      setError(err instanceof Error ? err.message : 'Could not load your account.');
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    let active = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      setSession(nextSession);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const userId = session?.user?.id ?? null;

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    void loadAccountContext(session);
    // Re-load role & cafe strictly when the signed-in user identity changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, loadAccountContext]);

  const refreshContext = useCallback(async () => {
    await loadAccountContext(session);
  }, [loadAccountContext, session]);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setSession(null);
    setLoadedUserId(null);
    setMembership(null);
    setCafe(null);
    setIsPlatformAdmin(false);
  }, []);

  const effectiveLoading = loading || (userId !== null && loadedUserId !== userId);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      membership,
      cafe,
      role: membership?.role ?? null,
      isPlatformAdmin,
      loading: effectiveLoading,
      error,
      refreshContext,
      signOut,
    }),
    [session, membership, cafe, isPlatformAdmin, effectiveLoading, error, refreshContext, signOut]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside <AuthProvider>.');
  }
  return ctx;
}
