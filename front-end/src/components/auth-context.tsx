"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { api, ApiError } from "@/lib/api";
import {
  clearSession,
  getStoredUser,
  getToken,
  saveSession,
  saveUser,
  UNAUTHORIZED_EVENT,
  type User,
} from "@/lib/session";

/** Why there is no user: never signed in, signed out on purpose, or the token was rejected. */
export type SignedOutReason = "anonymous" | "signed_out" | "expired";

type AuthState = {
  user: User | null;
  loading: boolean;
  reason: SignedOutReason;
  login: (email: string, password: string) => Promise<User>;
  logout: () => void;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [reason, setReason] = useState<SignedOutReason>("anonymous");

  useEffect(() => {
    // Restore the session from localStorage and validate the token with the API.
    let cancelled = false;
    const token = getToken();
    if (!token) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setLoading(false);
      return;
    }
    setUser(getStoredUser());
    api
      .me()
      .then(({ user: current }) => {
        if (cancelled) return;
        saveUser(current);
        setUser(current);
      })
      .catch((err) => {
        if (cancelled) return;
        // A 401 already cleared the session. On network errors keep the stored
        // user so the app can still render and report the API as unreachable.
        if (err instanceof ApiError && err.status === 401) {
          setUser(null);
          setReason("expired");
        } else if (!getStoredUser()) {
          clearSession();
          setUser(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    function onUnauthorized() {
      setUser(null);
      setReason("expired");
    }
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const { accessToken, user: signedIn } = await api.login(email, password);
    saveSession(accessToken, signedIn);
    setUser(signedIn);
    setReason("anonymous");
    return signedIn;
  }, []);

  const logout = useCallback(() => {
    clearSession();
    setUser(null);
    setReason("signed_out");
  }, []);

  const value = useMemo(
    () => ({ user, loading, reason, login, logout }),
    [user, loading, reason, login, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider.");
  return context;
}
