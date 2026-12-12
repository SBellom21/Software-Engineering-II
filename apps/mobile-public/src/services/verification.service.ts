import {
  CreateVerificationRequestDto,
  DataDeletionRequestDto,
  VerificationStatus,
  VerificationTarget,
} from '@arriendos/api-types';
import { apiRequest } from './api-client';

export interface VerificationRequestItem {
  id: string;
  ticketCode: string;
  target: VerificationTarget;
  propertyId: string | null;
  status: VerificationStatus;
  submittedAt: string;
  reviewedAt: string | null;
  rejectionReason: string | null;
  documentsReceived: number;
  requiredDocuments: string[];
  mailto: {
    to: string;
    subject: string;
    body: string;
    url: string;
  };
}

export interface DataDeletionResponse {
  id: string;
  status: string;
  requestedAt: string;
  deadlineAt: string;
}

export function createVerificationRequest(
  dto: CreateVerificationRequestDto,
): Promise<VerificationRequestItem> {
  return apiRequest<VerificationRequestItem>('/users/me/verification-requests', {
    method: 'POST',
    body: dto,
  });
}

export function listMyVerifications(): Promise<{ items: VerificationRequestItem[] }> {
  return apiRequest<{ items: VerificationRequestItem[] }>('/users/me/verification-requests');
}

export function requestDataDeletion(
  dto: DataDeletionRequestDto,
): Promise<DataDeletionResponse> {
  return apiRequest<DataDeletionResponse>('/users/me/data-deletion', {
    method: 'POST',
    body: dto,
  });
}
