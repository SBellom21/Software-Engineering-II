import {
  AdminLoginDto,
  AdminMfaVerifyDto,
  DomainErrorCode,
  ModerateUserDto,
  ProblemDetails,
  ReauthorizeGmailDto,
  ReviewVerificationDto,
  UpdateRankingWeightsDto,
  UpdateScoringModelDto,
  VerificationStatus,
  VerificationTarget,
} from '@arriendos/api-types';

const envApiUrl = (
  globalThis as { process?: { env?: Record<string, string | undefined> } }
).process?.env?.EXPO_PUBLIC_API_URL;
const API_BASE_URL = (envApiUrl ?? 'http://localhost:3000/api/v1').replace(/\/$/, '');

// Token de 5 min almacenado EXCLUSIVAMENTE en RAM (nunca en SecureStore/AsyncStorage)
let adminAccessTokenInMemory: string | null = null;

export function setAdminToken(token: string | null) {
  adminAccessTokenInMemory = token;
}

export function getAdminToken(): string | null {
  return adminAccessTokenInMemory;
}

export class AdminProblemError extends Error {
  constructor(public readonly problem: ProblemDetails) {
    super(problem.detail);
    this.name = 'AdminProblemError';
  }
}

async function adminRequest<T>(
  path: string,
  options: { method?: 'GET' | 'POST' | 'PUT'; body?: unknown; auth?: boolean } = {},
): Promise<T> {
  const { method = 'GET', body, auth = true } = options;
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Client-App': 'mobile-admin',
  };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (auth && adminAccessTokenInMemory) {
    headers.Authorization = `Bearer ${adminAccessTokenInMemory}`;
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  const parsed = text ? (JSON.parse(text) as unknown) : null;

  if (!res.ok) {
    const problem: ProblemDetails =
      parsed && typeof parsed === 'object' && 'code' in parsed
        ? (parsed as ProblemDetails)
        : {
            type: 'https://api.arriendosbogota.co/errors/internal_error',
            title: 'Error',
            status: res.status,
            detail: 'Error en operación administrativa.',
            code: DomainErrorCode.INTERNAL_ERROR,
            traceId: '',
            timestamp: new Date().toISOString(),
          };
    throw new AdminProblemError(problem);
  }
  return parsed as T;
}

export interface AdminQueueItem {
  id: string;
  ticketCode: string;
  target: VerificationTarget;
  status: VerificationStatus;
  submittedAt: string;
  requester: { id: string; fullName: string; email: string; role: string };
  property: { id: string; neighborhood: string; address: string } | null;
  documents: {
    id: string;
    fileName: string;
    mimeType: string;
    sha256Hash: string;
    uploadedAt: string;
  }[];
}

export function adminLogin(dto: AdminLoginDto) {
  return adminRequest<{ mfaRequired: true; mfaSessionToken: string; expiresIn: number }>(
    '/admin/auth/login',
    { method: 'POST', body: dto, auth: false },
  );
}

export async function adminVerifyMfa(dto: AdminMfaVerifyDto) {
  const res = await adminRequest<{
    accessToken: string;
    expiresIn: number;
    user: { id: string; fullName: string; email: string };
  }>('/admin/auth/mfa-verify', { method: 'POST', body: dto, auth: false });
  setAdminToken(res.accessToken);
  return res;
}

export function fetchVerificationQueue() {
  return adminRequest<{ items: AdminQueueItem[] }>('/admin/verifications');
}

export function getDocumentSignedUrl(requestId: string, docId: string) {
  return adminRequest<{
    url: string;
    expiresInSeconds: number;
    mimeType: string;
    fileName: string;
  }>(`/admin/verifications/${requestId}/documents/${docId}/url`);
}

export function reviewVerification(requestId: string, dto: ReviewVerificationDto) {
  return adminRequest<{ id: string; status: string }>(
    `/admin/verifications/${requestId}/review`,
    { method: 'POST', body: dto },
  );
}

export interface AdminReportItem {
  id: string;
  reason: string;
  status: string;
  createdAt: string;
  reporter: { id: string; fullName: string; email: string };
  reported: { id: string; fullName: string; email: string; role: string; status: string };
}

export interface RankingWeightsItem {
  id: string | null;
  scoreWeight: number;
  verifiedBonus: number;
  starsWeight: number;
  updatedAt: string | null;
}

export function fetchAdminReports() {
  return adminRequest<{ items: AdminReportItem[] }>('/admin/reports');
}

export function moderateUserAccount(userId: string, dto: ModerateUserDto) {
  return adminRequest<{ userId: string; status: string; reason: string }>(
    `/admin/users/${userId}/moderate`,
    { method: 'POST', body: dto },
  );
}

export function fetchRankingWeights() {
  return adminRequest<RankingWeightsItem>('/admin/ranking-weights');
}

export function updateRankingWeights(dto: UpdateRankingWeightsDto) {
  return adminRequest<RankingWeightsItem>('/admin/ranking-weights', {
    method: 'PUT',
    body: dto,
  });
}

export interface ScoringModelItem {
  id: string;
  target: 'TENANT' | 'PROPERTY';
  version: number;
  weights: Record<string, unknown>;
  updatedAt: string;
}

export function fetchScoringModels() {
  return adminRequest<{ items: ScoringModelItem[] }>('/admin/scoring-models');
}

export function updateScoringModel(
  target: 'TENANT' | 'PROPERTY',
  dto: UpdateScoringModelDto,
) {
  return adminRequest<ScoringModelItem>(`/admin/scoring-models/${target}`, {
    method: 'PUT',
    body: dto,
  });
}

export function reauthorizeGmail(dto: ReauthorizeGmailDto) {
  return adminRequest<{ authorizedAt: string; status: string }>(
    '/admin/integrations/gmail/reauthorize',
    { method: 'POST', body: dto },
  );
}
