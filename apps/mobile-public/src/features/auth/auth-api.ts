import {
  LoginDto,
  PublicRegisterRole,
  RegisterDto,
  SelectRoleDto,
  UserRole,
} from '@arriendos/api-types';
import { apiRequest } from '../../services/api-client';
import {
  clearSessionTokens,
  getRefreshToken,
  saveSessionTokens,
} from '../../services/token-storage';

export interface PublicUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  verified: boolean;
  profileScore: number | null;
}

export interface AuthenticatedResponse {
  status: 'AUTHENTICATED';
  user: PublicUser;
  accessToken: string;
  refreshToken: string;
}

/** RF-01: el correo tiene cuenta de arrendatario y de arrendador; hay que elegir una. */
export interface AccountSelectionResponse {
  status: 'ACCOUNT_SELECTION_REQUIRED';
  selectionToken: string;
  expiresIn: number;
  accounts: { role: PublicRegisterRole; fullName: string }[];
}

async function startSession(response: AuthenticatedResponse): Promise<AuthenticatedResponse> {
  await saveSessionTokens({
    accessToken: response.accessToken,
    refreshToken: response.refreshToken,
  });
  return response;
}

function post<T>(path: string, body: unknown): Promise<T> {
  return apiRequest<T>(path, { method: 'POST', body, auth: false });
}

export async function register(dto: RegisterDto): Promise<AuthenticatedResponse> {
  return startSession(await post<AuthenticatedResponse>('/auth/register', dto));
}

export async function login(
  dto: LoginDto,
): Promise<AuthenticatedResponse | AccountSelectionResponse> {
  const response = await post<AuthenticatedResponse | AccountSelectionResponse>('/auth/login', dto);
  return response.status === 'AUTHENTICATED' ? startSession(response) : response;
}

export async function selectRole(dto: SelectRoleDto): Promise<AuthenticatedResponse> {
  return startSession(await post<AuthenticatedResponse>('/auth/select-role', dto));
}

export function getCurrentUser(): Promise<PublicUser> {
  return apiRequest<PublicUser>('/users/me');
}

/** Cierra la sesión en el celular aunque el servidor no responda. */
export async function logout(): Promise<void> {
  try {
    const refreshToken = await getRefreshToken();
    if (refreshToken) await post<void>('/auth/logout', { refreshToken });
  } catch {
    // Sin conexión: el token expira solo en el servidor.
  } finally {
    await clearSessionTokens();
  }
}
