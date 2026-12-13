import {
  CreateOfficialRequestDto,
  NotificationType,
  OfficialRequestOrigin,
  OfficialRequestSentBy,
  PropertyType,
  SendMessageDto,
} from '@arriendos/api-types';
import { apiRequest } from './api-client';

export interface OfficialRequestItem {
  id: string;
  tenantId: string;
  propertyId: string;
  origin: OfficialRequestOrigin;
  sentBy: OfficialRequestSentBy;
  status: string;
  rulesConfirmed: boolean;
  createdAt: string;
}

export interface LandlordInboxItem {
  id: string;
  origin: OfficialRequestOrigin;
  sentBy: OfficialRequestSentBy;
  status: string;
  rulesConfirmed: boolean;
  createdAt: string;
  visibilityScore: number;
  property: {
    id: string;
    type: PropertyType;
    neighborhood: string;
    address: string;
  };
  tenant: {
    id: string;
    fullName: string;
    verified: boolean;
    profileScore: number | null;
    avgStars: number | null;
    ratingsCount: number;
  };
}

export interface ChatMessageItem {
  id: string;
  officialRequestId: string;
  senderId: string;
  clientMsgId: string | null;
  body: string;
  showDisclaimer: boolean;
  sentAt: string;
}

export interface MessagesResponse {
  showDisclaimer: boolean;
  nextCursor: string | null;
  items: ChatMessageItem[];
}

export interface NotificationItem {
  id: string;
  type: NotificationType;
  content: string;
  isRead: boolean;
  createdAt: string;
}

export function createOfficialRequest(
  dto: CreateOfficialRequestDto,
): Promise<OfficialRequestItem> {
  return apiRequest<OfficialRequestItem>('/official-requests', {
    method: 'POST',
    body: dto,
  });
}

export function fetchLandlordInbox(
  propertyId?: string,
): Promise<{ total: number; items: LandlordInboxItem[] }> {
  const qs = propertyId ? `?propertyId=${encodeURIComponent(propertyId)}` : '';
  return apiRequest<{ total: number; items: LandlordInboxItem[] }>(
    `/landlord/official-requests${qs}`,
  );
}

export function fetchMessages(officialRequestId: string): Promise<MessagesResponse> {
  return apiRequest<MessagesResponse>(`/official-requests/${officialRequestId}/messages`);
}

export function sendMessageRest(
  officialRequestId: string,
  dto: SendMessageDto,
): Promise<ChatMessageItem> {
  return apiRequest<ChatMessageItem>(`/official-requests/${officialRequestId}/messages`, {
    method: 'POST',
    body: dto,
  });
}

export function fetchNotifications(): Promise<{ items: NotificationItem[] }> {
  return apiRequest<{ items: NotificationItem[] }>('/users/me/notifications');
}

export function markNotificationRead(id: string): Promise<{ id: string; isRead: boolean }> {
  return apiRequest<{ id: string; isRead: boolean }>(
    `/users/me/notifications/${id}/read`,
    { method: 'PATCH' },
  );
}

export interface TenantRequestItem {
  id: string;
  origin: OfficialRequestOrigin;
  sentBy: OfficialRequestSentBy;
  status: string;
  createdAt: string;
  property: {
    id: string;
    type: PropertyType;
    neighborhood: string;
    address: string;
    price: number;
    landlordName: string;
  };
}

export function fetchTenantRequests(): Promise<{ items: TenantRequestItem[] }> {
  return apiRequest<{ items: TenantRequestItem[] }>('/tenant/official-requests');
}