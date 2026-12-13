import {
  CreatePropertyDto,
  PropertyStatus,
  PropertyType,
  RuleType,
  SearchPropertiesQueryDto,
  TenantSurveyAnswers,
  UpdatePropertyDto,
} from '@arriendos/api-types';
import { apiRequest } from './api-client';

export interface TenantSurveyResult {
  surveyResponseId: string;
  profileScore: number;
  scoringModelVersion: number;
  completedAt: string;
}

export interface PresignedUploadItem {
  storageRef: string;
  uploadUrl: string;
  publicUrl: string;
  expiresInSeconds: number;
}

export interface PropertyItem {
  id: string;
  landlordId: string;
  zoneId: string | null;
  zone: { id: string; code: string; localityName: string } | null;
  type: PropertyType;
  address: string;
  city: string;
  neighborhood: string;
  price: number;
  bedrooms: number;
  bathrooms: number;
  amenities: string[];
  status: PropertyStatus;
  priceQualityScore: number | null;
  verified: boolean;
  createdAt: string;
  photos: { id: string; storageRef: string; publicUrl?: string; position: number }[];
  rules: { id: string; ruleType: RuleType; value: string }[];
}

export interface PropertySearchItem extends PropertyItem {
  avgStars: number;
  visibilityScore: number;
}

export interface SearchPropertiesResponse {
  items: PropertySearchItem[];
  nextCursor: string | null;
}

export function submitTenantSurvey(
  answers: TenantSurveyAnswers,
): Promise<TenantSurveyResult> {
  return apiRequest<TenantSurveyResult>('/tenant/survey', {
    method: 'POST',
    body: answers,
  });
}

export function requestPropertyUploadUrls(
  files: { contentType: 'image/webp' | 'image/jpeg' | 'image/png'; fileName?: string }[],
): Promise<{ uploads: PresignedUploadItem[] }> {
  return apiRequest<{ uploads: PresignedUploadItem[] }>(
    '/landlord/properties/upload-urls',
    { method: 'POST', body: { files } },
  );
}

export function fetchMyProperties(): Promise<{ items: PropertyItem[] }> {
  return apiRequest<{ items: PropertyItem[] }>('/landlord/properties');
}

export function createProperty(dto: CreatePropertyDto): Promise<PropertyItem> {
  return apiRequest<PropertyItem>('/landlord/properties', {
    method: 'POST',
    body: dto,
  });
}

export function updateProperty(
  id: string,
  dto: UpdatePropertyDto,
): Promise<PropertyItem> {
  return apiRequest<PropertyItem>(`/landlord/properties/${id}`, {
    method: 'PATCH',
    body: dto,
  });
}

export function deactivateProperty(id: string): Promise<PropertyItem> {
  return apiRequest<PropertyItem>(`/landlord/properties/${id}/deactivate`, {
    method: 'POST',
  });
}

export function searchProperties(
  query: Partial<SearchPropertiesQueryDto>,
): Promise<SearchPropertiesResponse> {
  const params = new URLSearchParams();
  if (query.zoneId) params.set('zoneId', String(query.zoneId));
  if (query.minPrice) params.set('minPrice', String(query.minPrice));
  if (query.maxPrice) params.set('maxPrice', String(query.maxPrice));
  if (query.bedrooms !== undefined) params.set('bedrooms', String(query.bedrooms));
  if (query.bathrooms !== undefined) params.set('bathrooms', String(query.bathrooms));
  if (query.type) params.set('type', query.type);
  if (query.cursor) params.set('cursor', query.cursor);
  if (query.limit) params.set('limit', String(query.limit));
  if (query.amenities?.length) {
    query.amenities.forEach((a) => params.append('amenities', a));
  }

  const qs = params.toString();
  return apiRequest<SearchPropertiesResponse>(
    `/properties/search${qs ? `?${qs}` : ''}`,
  );
}