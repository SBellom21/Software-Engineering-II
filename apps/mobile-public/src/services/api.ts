import {
  AuthTokensSchema,
  MeResponseSchema,
  RegisterResponseSchema,
  type AuthTokens,
  type LoginDto,
  type MeResponse,
  type RegisterDto,
  type RegisterResponse,
} from '@arriendos/api-types';
import { API_URL } from '../config';
import { ApiError } from './errors';
import {
  clearSession,
  getAccessToken,
  getRefreshToken,
  setAccessToken,
  setRefreshToken,
} from './token-storage';

type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

interface RequestOptions {
  method?: HttpMethod;
  body?: unknown;
  /** `false` para peticiones sin Authorization (login, register). */
  auth?: boolean;
}

/** Parsea la respuesta con un esquema de @arriendos/api-types (sin zod propio). */
interface ResponseParser<T> {
  parse(data: unknown): T;
}

const JSON_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json',
  Accept: 'application/problem+json, application/json',
};

/**
 * Refresh de un solo vuelo: el refresh rota el token, así que dos llamadas en
 * paralelo reutilizarían uno ya revocado (401). Todas las peticiones
 * concurrentes comparten la misma promesa, incluidas las de React StrictMode.
 */
let refreshInFlight: Promise<AuthTokens> | null = null;
let unauthorizedHandler: (() => void) | null = null;

/** El AuthProvider registra aquí el cierre de sesión ante un fallo de refresh. */
export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

function notifyUnauthorized(): void {
  unauthorizedHandler?.();
}

async function readProblem(response: Response): Promise<ApiError> {
  try {
    const body = (await response.json()) as { code?: unknown };
    if (typeof body?.code === 'string') {
      return new ApiError(response.status, body.code);
    }
  } catch {
    // Respuesta sin cuerpo Problem Details: se usa el código genérico.
  }
  return new ApiError(response.status, response.status === 401 ? 'AUTH_REQUIRED' : 'INTERNAL_ERROR');
}

function parseWith<T>(parser: ResponseParser<T>, data: unknown): T {
  try {
    return parser.parse(data);
  } catch {
    throw new ApiError(500, 'INTERNAL_ERROR');
  }
}

async function send(path: string, options: RequestOptions): Promise<Response> {
  const headers: Record<string, string> = { ...JSON_HEADERS };
  const token = getAccessToken();
  if (options.auth !== false && token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return fetch(`${API_URL}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
}

async function rotateTokens(): Promise<AuthTokens> {
  const refreshToken = await getRefreshToken();
  if (!refreshToken) {
    await clearSession();
    notifyUnauthorized();
    throw new ApiError(401, 'AUTH_REQUIRED');
  }

  let response: Response;
  try {
    response = await fetch(`${API_URL}/auth/refresh`, {
      method: 'POST',
      headers: JSON_HEADERS,
      body: JSON.stringify({ refreshToken }),
    });
  } catch {
    throw new ApiError(0, 'INTERNAL_ERROR');
  }

  if (!response.ok) {
    const problem = await readProblem(response);
    await clearSession();
    notifyUnauthorized();
    throw problem;
  }

  const tokens = parseWith(AuthTokensSchema, (await response.json()) as unknown);
  setAccessToken(tokens.accessToken);
  await setRefreshToken(tokens.refreshToken);
  return tokens;
}

/** Refresca el par de tokens. Un solo vuelo compartido entre llamadas concurrentes. */
export function refreshSession(): Promise<AuthTokens> {
  if (!refreshInFlight) {
    refreshInFlight = rotateTokens().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

/**
 * Petición genérica. En 401 hace un único refresh (compartido) y reintenta una
 * vez; si vuelve a fallar, cierra la sesión y avisa al AuthProvider.
 */
export async function request<T>(
  path: string,
  options: RequestOptions = {},
  parser?: ResponseParser<T>,
): Promise<T> {
  let response = await send(path, options);

  if (response.status === 401 && options.auth !== false) {
    await refreshSession();
    response = await send(path, options);
    if (response.status === 401) {
      await clearSession();
      notifyUnauthorized();
      throw await readProblem(response);
    }
  }

  if (!response.ok) {
    throw await readProblem(response);
  }

  const data = (await response.json()) as unknown;
  return parser ? parseWith(parser, data) : (data as T);
}

/** POST /auth/login: emite el par de tokens y lo guarda. */
export async function loginRequest(dto: LoginDto): Promise<AuthTokens> {
  const tokens = await request<AuthTokens>(
    '/auth/login',
    { method: 'POST', body: dto, auth: false },
    AuthTokensSchema,
  );
  setAccessToken(tokens.accessToken);
  await setRefreshToken(tokens.refreshToken);
  return tokens;
}

/** POST /auth/register: no emite tokens; después hay que iniciar sesión. */
export function registerRequest(dto: RegisterDto): Promise<RegisterResponse> {
  return request<RegisterResponse>(
    '/auth/register',
    { method: 'POST', body: dto, auth: false },
    RegisterResponseSchema,
  );
}

/** GET /users/me: perfil del autenticado; profileScore null = sin cuestionario (BR-19). */
export function meRequest(): Promise<MeResponse> {
  return request<MeResponse>('/users/me', {}, MeResponseSchema);
}

/**
 * POST /auth/logout: revoca el refresh token en el servidor ANTES de borrar
 * lo local. Opaca e idempotente (el servidor responde 204 siempre). Si el
 * access venció se renueva una vez y se reintenta; cualquier fallo de red se
 * propaga para que quien llama cierre la sesión local igual.
 */
export async function logoutRequest(): Promise<void> {
  if (!(await getRefreshToken())) {
    return;
  }

  const attempt = async (): Promise<number> => {
    const refreshToken = await getRefreshToken();
    if (!refreshToken) {
      return 204;
    }
    const headers = { ...JSON_HEADERS };
    const accessToken = getAccessToken();
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }
    const response = await fetch(`${API_URL}/auth/logout`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ refreshToken }),
    });
    return response.status;
  };

  const status = await attempt();
  if (status === 401) {
    // Access vencido: se renueva el par y se reintenta con el refresh vigente.
    await refreshSession();
    await attempt();
  }
}

/**
 * Al arrancar: si hay refresh token guardado, rota la sesión. Devuelve `false`
 * si no había nada guardado; lanza si el refresh falla.
 */
export async function restoreSession(): Promise<boolean> {
  const hasRefreshToken = await getRefreshToken();
  if (!hasRefreshToken) {
    return false;
  }
  await refreshSession();
  return getAccessToken() !== null;
}
