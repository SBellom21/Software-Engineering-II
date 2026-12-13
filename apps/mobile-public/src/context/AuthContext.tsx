import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  fetchCurrentUser,
  logoutUser,
  PublicUser,
} from '../services/auth.service';
import { clearSessionTokens, getAccessToken } from '../services/token-storage';

interface AuthContextValue {
  user: PublicUser | null;
  isLoading: boolean;
  setUser: (user: PublicUser | null) => void;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}

interface AuthContextValue {
  user: PublicUser | null;
  isLoading: boolean;
  setUser: (user: PublicUser | null) => void;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const refreshProfile = async () => {
    try {
      const me = await fetchCurrentUser();
      setUser(me);
    } catch {
      await clearSessionTokens();
      setUser(null);
    }
  };

  useEffect(() => {
    (async () => {
      const token = await getAccessToken();
      if (token) {
        await refreshProfile();
      }
      setIsLoading(false);
    })();
  }, []);

  const signOut = async () => {
    await logoutUser();
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{ user, isLoading, setUser, refreshProfile, signOut }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth debe usarse dentro de AuthProvider');
  }
  return ctx;
}