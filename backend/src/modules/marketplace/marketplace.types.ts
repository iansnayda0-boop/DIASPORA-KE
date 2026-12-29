export const MARKETPLACE_LISTING_TYPES = ['JOB', 'SERVICE', 'BUSINESS', 'PARTNERSHIP', 'PROPERTY', 'EDUCATION', 'COMMUNITY'] as const;
export type MarketplaceListingType = (typeof MARKETPLACE_LISTING_TYPES)[number];

export const MARKETPLACE_LISTING_STATUSES = ['DRAFT', 'PENDING_APPROVAL', 'ACTIVE', 'PAUSED', 'FILLED', 'CLOSED', 'REJECTED', 'EXPIRED'] as const;
export type MarketplaceListingStatus = (typeof MARKETPLACE_LISTING_STATUSES)[number];

export const MARKETPLACE_INQUIRY_STATUSES = ['OPEN', 'RESPONDED', 'CLOSED'] as const;
export type MarketplaceInquiryStatus = (typeof MARKETPLACE_INQUIRY_STATUSES)[number];

export const MARKETPLACE_APPLICATION_STATUSES = ['SUBMITTED', 'REVIEWING', 'SHORTLISTED', 'ACCEPTED', 'REJECTED', 'WITHDRAWN'] as const;
export type MarketplaceApplicationStatus = (typeof MARKETPLACE_APPLICATION_STATUSES)[number];

export const MARKETPLACE_REPORT_REASONS = ['FRAUD', 'MISLEADING', 'SUSPICIOUS_ADVERTISER', 'INAPPROPRIATE', 'DUPLICATE', 'SCAM_IMPERSONATION'] as const;
export type MarketplaceReportReason = (typeof MARKETPLACE_REPORT_REASONS)[number];

export const MARKETPLACE_REPORT_STATUSES = ['PENDING', 'RESOLVED', 'DISMISSED'] as const;
export type MarketplaceReportStatus = (typeof MARKETPLACE_REPORT_STATUSES)[number];

export interface MarketplaceCategory {
  slug: string;
  name: string;
  description: string;
  icon: string;
  listing_type: MarketplaceListingType;
  parent_slug?: string;
  sort_order: number;
  is_active: boolean;
}

export interface MarketplaceListing {
  id: string;
  owner_id: string;
  business_profile_id?: string;
  title: string;
  description: string;
  category_slug: string;
  subcategory_slug?: string;
  listing_type: MarketplaceListingType;
  employment_type?: string;
  country: string;
  city: string;
  business_name?: string;
  contact_method: string;
  skills: string[];
  price_min?: number;
  price_max?: number;
  currency: string;
  compensation?: string;
  availability?: string;
  expires_at?: string;
  status: MarketplaceListingStatus;
  is_featured: boolean;
  moderation_hidden: boolean;
  moderation_reason?: string;
  rejection_reason?: string;
  published_at?: string;
  view_count: number;
  created_at: string;
  updated_at: string;
  deleted_at?: string;
}

export interface MarketplaceListingImage {
  id: string;
  listing_id: string;
  storage_path: string;
  sort_order: number;
  created_at: string;
}

export interface MarketplaceSavedListing {
  user_id: string;
  listing_id: string;
  created_at: string;
}

export interface MarketplaceInquiry {
  id: string;
  listing_id: string;
  sender_id: string;
  owner_id: string;
  conversation_id?: string;
  message: string;
  contact_detail?: string;
  status: MarketplaceInquiryStatus;
  owner_response?: string;
  responded_at?: string;
  created_at: string;
  updated_at: string;
}

export interface MarketplaceApplication {
  id: string;
  listing_id: string;
  applicant_id: string;
  owner_id: string;
  cover_letter: string;
  resume_path?: string;
  status: MarketplaceApplicationStatus;
  owner_note?: string;
  created_at: string;
  updated_at: string;
}

export interface MarketplaceReport {
  id: string;
  listing_id: string;
  reporter_id: string;
  reason: MarketplaceReportReason;
  details: string;
  status: MarketplaceReportStatus;
  resolution_note?: string;
  reviewed_by?: string;
  reviewed_at?: string;
  created_at: string;
}
