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
import { api, errorMessage, type Connection } from "@/lib/api";

type ConnectionState = {
  connection: Connection | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  setConnection: (connection: Connection) => void;
};

const ConnectionContext = createContext<ConnectionState | null>(null);

export function ConnectionProvider({ children }: { children: ReactNode }) {
  const [connection, setConnectionState] = useState<Connection | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const next = await api.getConnection();
      setConnectionState(next);
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  const setConnection = useCallback((next: Connection) => {
    setConnectionState(next);
    setError(null);
  }, []);

  useEffect(() => {
    // Initial load of the connection status shared by every screen.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
  }, [refresh]);

  const value = useMemo(
    () => ({ connection, loading, error, refresh, setConnection }),
    [connection, loading, error, refresh, setConnection],
  );

  return <ConnectionContext.Provider value={value}>{children}</ConnectionContext.Provider>;
}

export function useConnection(): ConnectionState {
  const context = useContext(ConnectionContext);
  if (!context) throw new Error("useConnection must be used inside ConnectionProvider.");
  return context;
}
