import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';

import { supabase } from '../config/supabase';
import { unregisterPushNotifications } from '../utils/registerForPush';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  // While a password reset is in progress, the correct code signs the user
  // in, but the app must stay on the "New password" step. During that time
  // login events are ignored here, so the navigator does not open the app.
  const recoveringRef = useRef(false);
  const mountedRef = useRef(true);

  async function applySession(newSession) {
    if (!mountedRef.current) return;

    setSession(newSession);
    setUser(newSession?.user ?? null);

    if (newSession?.user) {
      await loadProfile(newSession.user.id);
    } else {
      setProfile(null);
    }
  }

  useEffect(() => {
    mountedRef.current = true;

    async function loadSession() {
      try {
        const {
          data: { session },
          error,
        } = await supabase.auth.getSession();

        if (error) {
          console.log('GET SESSION ERROR:', error.message);
        }

        await applySession(session);
      } catch (error) {
        console.log('LOAD SESSION ERROR:', error);
        await applySession(null);
      } finally {
        if (mountedRef.current) {
          setLoading(false);
        }
      }
    }

    loadSession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, newSession) => {
      if (!mountedRef.current) return;

      // Password reset in progress: don't open the app yet.
      // (SIGNED_OUT still goes through, so a cancelled reset clears the session.)
      if (
        (recoveringRef.current || event === 'PASSWORD_RECOVERY') &&
        event !== 'SIGNED_OUT'
      ) {
        return;
      }

      await applySession(newSession);
      setLoading(false);
    });

    return () => {
      mountedRef.current = false;
      subscription.unsubscribe();
    };
  }, []);

  async function loadProfile(userId) {
    if (!userId) {
      setProfile(null);
      return;
    }

    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      if (error) {
        console.log('PROFILE ERROR:', error.message);
        setProfile(null);
        return;
      }

      setProfile(data ?? null);
    } catch (error) {
      console.log('LOAD PROFILE ERROR:', error);
      setProfile(null);
    }
  }

  async function signOut() {
    // While still logged in: stop this account's alerts going to this phone.
    // If it fails (e.g. no internet), logout still continues.
    await unregisterPushNotifications();

    // 'local' = log out only this phone. The same account stays logged in
    // (and keeps getting alerts) on the user's other phones.
    const { error } = await supabase.auth.signOut({ scope: 'local' });

    if (error) {
      console.log('SIGN OUT ERROR:', error.message);
    }
  }

  // ---------------------------------------------------------
  // Password reset (used by ForgotPasswordScreen)
  // ---------------------------------------------------------

  // Call just before checking the reset code.
  function beginRecovery() {
    recoveringRef.current = true;
  }

  // keepSession: true  -> new password saved, open the app signed in
  // keepSession: false -> reset cancelled or failed, make sure nobody stays signed in
  async function endRecovery({ keepSession }) {
    recoveringRef.current = false;

    if (keepSession) {
      const {
        data: { session: current },
      } = await supabase.auth.getSession();
      await applySession(current);
    } else {
      const { error } = await supabase.auth.signOut({ scope: 'local' });
      if (error) console.log('RECOVERY SIGN OUT ERROR:', error.message);
      await applySession(null);
    }
  }

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        profile,
        loading,
        signOut,
        refreshProfile: () => loadProfile(session?.user?.id),
        beginRecovery,
        endRecovery,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}