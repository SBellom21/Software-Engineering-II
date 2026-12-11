import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { type UserRole, type LoginDto, type RegisterDto, type RegisterResponse } from '@arriendos/api-types';
import {
  loginRequest,
  logoutRequest,
  registerRequest,
  restoreSession,
  setUnauthorizedHandler,
} from './api';
import { ApiError } from './errors';
import { decodeAccessToken } from './jwt';
import { clearSession, getAccessToken } from './token-storage';

/** `loading` = restaurando sesión guardada; no se debe pintar ninguna pantalla. */
export type AuthStatus = 'loading' | 'authenticated' | 'anonymous';

export interface AuthUser {
  id: string;
  role: UserRole;
}

interface AuthContextValue {
  status: AuthStatus;
  user: AuthUser | null;
  login: (dto: LoginDto) => Promise<void>;
  register: (dto: RegisterDto) => Promise<RegisterResponse>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function sessionFromToken(): AuthUser | null {
  const token = getAccessToken();
  if (!token) {
    return null;
  }
  const claims = decodeAccessToken(token);
  return claims ? { id: claims.sub, role: claims.role } : null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<AuthUser | null>(null);

  useEffect(() => {
    let cancelled = false;

    const endSession = () => {
      if (!cancelled) {
        setUser(null);
        setStatus('anonymous');
      }
    };
    setUnauthorizedHandler(endSession);

    void (async () => {
      try {
        const restored = await restoreSession();
        if (cancelled) {
          return;
        }
        const session = restored ? sessionFromToken() : null;
        setUser(session);
        setStatus(session ? 'authenticated' : 'anonymous');
      } catch {
        endSession();
      }
    })();

    return () => {
      cancelled = true;
      setUnauthorizedHandler(null);
    };
  }, []);

  const login = useCallback(async (dto: LoginDto) => {
    const tokens = await loginRequest(dto);
    const session = decodeAccessToken(tokens.accessToken);
    if (!session) {
      await clearSession();
      throw new ApiError(401, 'AUTH_TOKEN_INVALID');
    }
    setUser({ id: session.sub, role: session.role });
    setStatus('authenticated');
  }, []);

  const register = useCallback((dto: RegisterDto) => registerRequest(dto), []);

  const logout = useCallback(async () => {
    try {
      // Antes de borrar lo local: revoca el refresh en el servidor (204 opaco).
      await logoutRequest();
    } catch {
      // Sin red o fallo del servidor: la sesión local se cierra igual.
    }
    await clearSession();
    setUser(null);
    setStatus('anonymous');
  }, []);

  const value = useMemo(
    () => ({ status, user, login, register, logout }),
    [status, user, login, register, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth debe usarse dentro de <AuthProvider>.');
  }
  return context;
}
