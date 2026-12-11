import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  type UserRole,
  type LoginDto,
  type RegisterDto,
  type RegisterResponse,
} from '@arriendos/api-types';
import {
  loginRequest,
  logoutRequest,
  meRequest,
  registerRequest,
  restoreSession,
  setUnauthorizedHandler,
} from './api';
import { ApiError } from './errors';
import { decodeAccessToken, type AccessTokenClaims } from './jwt';
import { clearSession, getAccessToken } from './token-storage';

/** `loading` = restaurando sesión guardada; no se debe pintar ninguna pantalla. */
export type AuthStatus = 'loading' | 'authenticated' | 'anonymous';

export interface AuthUser {
  id: string;
  role: UserRole;
  /** Nombre del perfil (GET /users/me); null si la llamada falló. */
  fullName: string | null;
  /** BR-19: null = el inquilino todavía no responde el cuestionario. */
  profileScore: number | null;
  /** false = el perfil no se pudo leer; no se usa para el filtro del cuestionario. */
  profileReady: boolean;
}

interface AuthContextValue {
  status: AuthStatus;
  user: AuthUser | null;
  login: (dto: LoginDto) => Promise<void>;
  register: (dto: RegisterDto) => Promise<RegisterResponse>;
  logout: () => Promise<void>;
  /** Vuelve a leer GET /users/me (p. ej. tras enviar el cuestionario). Lanza si falla. */
  refreshProfile: (fallbackScore?: number) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function sessionFromToken(): AccessTokenClaims | null {
  const token = getAccessToken();
  if (!token) {
    return null;
  }
  return decodeAccessToken(token);
}

/**
 * Perfil del usuario. Si GET /users/me falla (red caída) la sesión se mantiene
 * con datos parciales: profileReady en false avisa de que no hay puntaje confiable.
 */
async function loadProfile(claims: AccessTokenClaims): Promise<AuthUser> {
  try {
    const profile = await meRequest();
    return {
      id: profile.id,
      role: profile.role,
      fullName: profile.fullName,
      profileScore: profile.profileScore,
      profileReady: true,
    };
  } catch {
    return {
      id: claims.sub,
      role: claims.role,
      fullName: null,
      profileScore: null,
      profileReady: false,
    };
  }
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
        const claims = restored ? sessionFromToken() : null;
        const session = claims ? await loadProfile(claims) : null;
        if (cancelled) {
          return;
        }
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
    const claims = decodeAccessToken(tokens.accessToken);
    if (!claims) {
      await clearSession();
      throw new ApiError(401, 'AUTH_TOKEN_INVALID');
    }
    setUser(await loadProfile(claims));
    setStatus('authenticated');
  }, []);

  const register = useCallback((dto: RegisterDto) => registerRequest(dto), []);

  /**
   * Vuelve a leer GET /users/me. `fallbackScore` se aplica si la llamada
   * falla (p. ej. red caída tras enviar el cuestionario): evita que el filtro
   * BR-19 vuelva a enviar al inquilino a contestarlo.
   */
  const refreshProfile = useCallback(
    async (fallbackScore?: number) => {
      const claims = sessionFromToken();
      if (!claims) {
        throw new ApiError(401, 'AUTH_REQUIRED');
      }
      try {
        const profile = await meRequest();
        setUser({
          id: profile.id,
          role: profile.role,
          fullName: profile.fullName,
          profileScore: profile.profileScore,
          profileReady: true,
        });
      } catch (error) {
        if (fallbackScore === undefined) {
          throw error;
        }
        setUser((current) =>
          current
            ? { ...current, profileScore: fallbackScore, profileReady: true }
            : current,
        );
      }
    },
    [],
  );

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
    () => ({ status, user, login, register, logout, refreshProfile }),
    [status, user, login, register, logout, refreshProfile],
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
