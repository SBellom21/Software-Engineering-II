import { DomainErrorCode, TenantSurveyAnswers } from '@arriendos/api-types';
import { ApiProblemError, apiRequest } from '../../services/api-client';

export interface SurveyResult {
  surveyResponseId: string;
  profileScore: number;
  scoringModelVersion: number;
  completedAt: string;
}

/** RF-02: el backend calcula el puntaje y actualiza users.profile_score. */
export function submitTenantSurvey(answers: TenantSurveyAnswers): Promise<SurveyResult> {
  return apiRequest<SurveyResult>('/tenant/survey', { method: 'POST', body: answers });
}

export function isSessionExpired(error: unknown): boolean {
  return error instanceof ApiProblemError && error.problem.status === 401;
}

export function getSurveyErrorMessage(error: unknown): string {
  if (!(error instanceof ApiProblemError)) {
    return 'No pudimos conectarnos. Revisa tu internet e inténtalo de nuevo.';
  }
  switch (error.problem.code) {
    case DomainErrorCode.AUTH_UNAUTHENTICATED:
      return 'Tu sesión venció. Inicia sesión de nuevo.';
    case DomainErrorCode.AUTH_FORBIDDEN_ROLE:
      return 'Esta encuesta es solo para perfiles de arrendatario.';
    case DomainErrorCode.BR_21_ACCOUNT_SUSPENDED:
      return 'Tu cuenta está suspendida o bloqueada.';
    case DomainErrorCode.VALIDATION_ERROR:
      return 'Revisa tus respuestas e inténtalo de nuevo.';
    default:
      return 'Algo salió mal. Inténtalo de nuevo en un momento.';
  }
}
