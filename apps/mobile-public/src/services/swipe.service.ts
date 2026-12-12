import { LikeDecisionDto, SwipeDto } from '@arriendos/api-types';
import { apiRequest } from './api-client';
import { PropertySearchItem } from './properties.service';

export interface SwipeFeedResponse {
  items: PropertySearchItem[];
  nextCursor: string | null;
}

export interface SwipeResult {
  status: 'RECORDED';
  direction: 'LEFT' | 'RIGHT';
  likeId?: string;
}

export interface LandlordLikeItem {
  likeId: string;
  createdAt: string;
  visibilityScore: number;
  tenant: {
    id: string;
    fullName: string;
    verified: boolean;
    profileScore: number | null;
    avgStars: number | null;
    ratingsCount: number;
  };
}

export interface LandlordLikesResponse {
  property: { id: string; neighborhood: string; address: string };
  items: LandlordLikeItem[];
}

export type DecisionResult =
  | { likeId: string; decision: 'REJECTED' }
  | { likeId: string; decision: 'ACCEPTED'; matchId: string; officialRequestId: string };

export function fetchSwipeFeed(cursor?: string): Promise<SwipeFeedResponse> {
  const qs = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
  return apiRequest<SwipeFeedResponse>(`/properties/swipe-feed${qs}`);
}

export function sendSwipe(propertyId: string, dto: SwipeDto): Promise<SwipeResult> {
  return apiRequest<SwipeResult>(`/properties/${propertyId}/swipe`, {
    method: 'POST',
    body: dto,
  });
}

export function fetchPropertyLikes(propertyId: string): Promise<LandlordLikesResponse> {
  return apiRequest<LandlordLikesResponse>(`/landlord/properties/${propertyId}/likes`);
}

export function decideLike(likeId: string, dto: LikeDecisionDto): Promise<DecisionResult> {
  return apiRequest<DecisionResult>(`/landlord/likes/${likeId}/decision`, {
    method: 'POST',
    body: dto,
  });
}
