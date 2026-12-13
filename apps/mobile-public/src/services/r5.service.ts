import {
  CreateLeaseDto,
  CreateRatingDto,
  CreateReportDto,
  LeaseStatus,
} from '@arriendos/api-types';
import { apiRequest } from './api-client';

export interface LeaseItem {
  id: string;
  officialRequestId: string;
  tenantId: string;
  propertyId: string;
  startDate: string;
  endDate: string | null;
  status: LeaseStatus;
  tenantConfirmed: boolean;
  landlordConfirmed: boolean;
  property: {
    id: string;
    neighborhood: string;
    address: string;
    landlordId: string;
  };
  tenant: { id: string; fullName: string };
  ratingsCount: number;
}

export interface MyInteractionsResponse {
  likes: { id: string; propertyId: string; createdAt: string }[];
  actions: { id: string; propertyId: string | null; action: string; createdAt: string }[];
}

export function fetchLeases(): Promise<{ items: LeaseItem[] }> {
  return apiRequest<{ items: LeaseItem[] }>('/leases');
}

export function proposeLease(dto: CreateLeaseDto): Promise<LeaseItem> {
  return apiRequest<LeaseItem>('/leases', { method: 'POST', body: dto });
}

export function confirmLease(leaseId: string): Promise<LeaseItem> {
  return apiRequest<LeaseItem>(`/leases/${leaseId}/confirm`, { method: 'POST' });
}

export function endLease(leaseId: string): Promise<LeaseItem> {
  return apiRequest<LeaseItem>(`/leases/${leaseId}/end`, { method: 'POST', body: {} });
}

export function rateLease(leaseId: string, dto: CreateRatingDto) {
  return apiRequest<{ id: string; stars: number }>(`/leases/${leaseId}/ratings`, {
    method: 'POST',
    body: dto,
  });
}

export function fetchMyInteractions(): Promise<MyInteractionsResponse> {
  return apiRequest<MyInteractionsResponse>('/users/me/interactions');
}

export function reportUser(dto: CreateReportDto) {
  return apiRequest<{ id: string; status: string }>('/reports', {
    method: 'POST',
    body: dto,
  });
}
