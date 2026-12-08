import {
    LoginDto,
    PublicRegisterRole,
    RegisterDto,
    SelectRoleDto,
} from '@arriendos/api-types';
import { apiRequest } from './api-client';
import {
    clearSessionTokens,
    getRefreshToken,
    saveSessionTokens,
} from './token-storage';


export interface PublicUser {
  id: string;
  email: string;
  fullName: string;
  role: PublicRegisterRole;
  verified: boolean;
  profileScore: number | null;
}

export interface AuthenticatedResponse {
  status: 'AUTHENTICATED';
  user: PublicUser;
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
}

export interface AccountSelectionResponse {
  status: 'ACCOUNT_SELECTION_REQUIRED';
  selectionToken: string;
  expiresIn: number;
  accounts: { role: PublicRegisterRole; fullName: string }[];
}

export type LoginResponse = AuthenticatedResponse | AccountSelectionResponse;

export async function registerUser(dto: RegisterDto): Promise<AuthenticatedResponse> {
  const res = await apiRequest<AuthenticatedResponse>('/auth/register', {
    method: 'POST',
    body: dto,
    auth: false,
  });
  await saveSessionTokens({
    accessToken: res.accessToken,
    refreshToken: res.refreshToken,
  });
  return res;
}

export async function loginUser(dto: LoginDto): Promise<LoginResponse> {
  const res = await apiRequest<LoginResponse>('/auth/login', {
    method: 'POST',
    body: dto,
    auth: false,
  });
  if (res.status === 'AUTHENTICATED') {
    await saveSessionTokens({
      accessToken: res.accessToken,
      refreshToken: res.refreshToken,
    });
  }
  return res;
}

export async function selectLoginRole(
  dto: SelectRoleDto,
): Promise<AuthenticatedResponse> {
  const res = await apiRequest<AuthenticatedResponse>('/auth/select-role', {
    method: 'POST',
    body: dto,
    auth: false,
  });
  await saveSessionTokens({
    accessToken: res.accessToken,
    refreshToken: res.refreshToken,
  });
  return res;
}

export async function fetchCurrentUser(): Promise<PublicUser> {
  return apiRequest<PublicUser>('/users/me');
}

export async function logoutUser(): Promise<void> {
  const refreshToken = await getRefreshToken();
  if (refreshToken) {
    await apiRequest<void>('/auth/logout', {
      method: 'POST',
      body: { refreshToken },
      auth: false,
    }).catch(() => undefined);
  }
  await clearSessionTokens();
}