export interface TenantLikeRecord {
  id: string;
  propertyId: string;
  createdAt: string;
  status?: string;
  decidedAt?: string | null;
}

export interface TenantInteractionHistoryView {
  id: string;
  propertyId: string;
  createdAt: string;
}

/** RNF-12: El inquilino nunca ve status ni decidedAt de sus likes (privacidad de rechazos). */
export function sanitizeLikesForTenant(likes: TenantLikeRecord[]): TenantInteractionHistoryView[] {
  return likes.map((like) => ({
    id: like.id,
    propertyId: like.propertyId,
    createdAt: like.createdAt,
  }));
}
