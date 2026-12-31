/**
 * Shared TypeScript type definitions for data models
 * 
 * This file serves as the SOURCE OF TRUTH for data models.
 * When types change here, Swift models in ios/SSA-Admin/Shared/Models/DataModels.swift
 * must be synchronized. See docs/TYPE_SYNC.md for sync process.
 * 
 * @see docs/TYPE_SYNC.md - Type synchronization guide
 * @see docs/SHARED_LOGIC.md - Business logic contracts
 */

/**
 * Status values for locations, events, and routes
 * 
 * - `draft`: Work in progress, not visible to public
 * - `published`: Live and visible to public
 * - `archived`: No longer active, historical record
 * 
 * @see docs/SHARED_LOGIC.md#status-transitions
 */
export type Status = 'draft' | 'published' | 'archived'

/**
 * Attribution values for Places (locations) records
 *
 * - `dave`: Dave's own work — his description, his knowledge
 * - `source`: drawn from an outside source; `attribution_source` names
 *   it, but only where the source isn't already the record's
 *   `website_url` link
 */
export type Attribution = 'dave' | 'source'

/**
 * Difficulty levels for routes
 * 
 * - `easy`: Suitable for beginners
 * - `moderate`: Requires some experience
 * - `challenging`: Requires advanced skills
 */
export type Difficulty = 'easy' | 'moderate' | 'challenging'

/**
 * Event candidate review status (discovery → triage workflow).
 */
export type EventCandidateStatus =
  | 'new'
  | 'needs_review'
  | 'approved'
  | 'published'
  | 'rejected'
  | 'duplicate'

/**
 * Curator priority for discovered events.
 */
export type CandidatePriority = 'A' | 'B' | 'C' | 'Watch'

/**
 * Location model representing wineries, parks, or other points of interest
 * 
 * @property id - Unique identifier (UUID string)
 * @property name - Display name (required, non-empty)
 * @property slug - URL-friendly identifier (auto-generated from name if not provided)
 * @property region - Geographic region (e.g., "Napa Valley")
 * @property short_description - Brief description for listings
 * @property website_url - Website URL (normalized with https:// if missing)
 * @property category - Places category (e.g., "winery", "food", "sight", "marker", "road")
 * @property address - Street address or road description
 * @property city - City or locality name
 * @property latitude - Latitude in decimal degrees
 * @property longitude - Longitude in decimal degrees
 * @property long_description - Full description for detail views
 * @property phone - Phone number
 * @property photo_url - Primary photo URL
 * @property photo_credit - Credit line for the primary photo
 * @property photos - Additional photo URLs
 * @property distance_miles - Distance in miles where relevant (e.g., road length)
 * @property attribution - 'dave' (Dave's own) or 'source' (outside source); see Attribution
 * @property attribution_source - Short source name; only where the source isn't already website_url
 * @property status - Current status (default: 'draft')
 * @property sort_order - Display order (lower numbers appear first)
 * @property created_by - User ID who created the record
 * @property created_at - ISO 8601 timestamp of creation
 * @property updated_at - ISO 8601 timestamp of last update
 * @property deleted_at - ISO 8601 timestamp of soft delete (null if not deleted)
 *
 * @see docs/SHARED_LOGIC.md#location-validation
 */
export interface Location {
  id: string
  name: string
  slug: string | null
  region: string | null
  short_description: string | null
  website_url: string | null
  category: string | null
  address: string | null
  city: string | null
  latitude: number | null
  longitude: number | null
  long_description: string | null
  phone: string | null
  photo_url: string | null
  photo_credit: string | null
  photos: string[] | null
  distance_miles: number | null
  attribution: Attribution | null
  attribution_source: string | null
  status: Status
  sort_order: number | null
  created_by: string | null
  created_at: string
  updated_at: string
  deleted_at: string | null
}

/**
 * Event model representing scheduled events
 * 
 * @property id - Unique identifier (number, optional for new events)
 * @property name - Event name (required, non-empty)
 * @property slug - URL-friendly identifier (auto-generated from name if not provided)
 * @property description - Full event description
 * @property host_org - Hosting organization name
 * @property start_date - ISO date string (YYYY-MM-DD) for event start
 * @property end_date - ISO date string (YYYY-MM-DD) for event end (must be >= start_date)
 * @property start_time - Time string (HH:MM) for event start
 * @property end_time - Time string (HH:MM) for event end
 * @property location - Location name or address
 * @property short_description - Brief listing description (publish validation in M2)
 * @property recurrence - Recurrence pattern (e.g., "weekly", "monthly")
 * @property website_url - Event website URL (normalized with https:// if missing)
 * @property image_url - Event image URL
 * @property ocr_text - Raw OCR text from event image processing
 * @property status - Current status (default: 'draft')
 * @property sort_order - Display order (lower numbers appear first)
 * @property created_by - User ID who created the record
 * @property created_at - ISO 8601 timestamp of creation
 * @property updated_at - ISO 8601 timestamp of last update
 * @property deleted_at - ISO 8601 timestamp of soft delete (null if not deleted)
 * @property keywords - Array of keyword strings for filtering
 * @property is_signature_event - Whether this event is a signature event (default: false)
 * 
 * @see docs/SHARED_LOGIC.md#event-validation
 */
export interface EventRow {
  id?: string
  name: string
  slug?: string | null
  description?: string | null
  host_org?: string | null
  start_date?: string | null
  end_date?: string | null
  start_time?: string | null
  end_time?: string | null
  location?: string | null
  short_description?: string | null
  recurrence?: string | null
  website_url?: string | null
  image_url?: string | null
  ocr_text?: string | null
  status?: string | null
  sort_order?: number | null
  created_by?: string | null
  created_at?: string
  updated_at?: string
  deleted_at?: string | null
  keywords?: string[]
  is_signature_event?: boolean | null
}

/**
 * Discovered event candidate awaiting curator review.
 * @see docs/features/event-candidate-review.md
 */
export interface EventCandidate {
  id: string
  source_id?: string | null
  source_name?: string | null
  source_url: string
  candidate_key: string
  title: string
  host_org?: string | null
  start_date?: string | null
  end_date?: string | null
  start_time?: string | null
  end_time?: string | null
  location?: string | null
  short_description?: string | null
  description?: string | null
  image_url?: string | null
  website_url?: string | null
  raw_text?: string | null
  extraction_confidence?: number | null
  priority: CandidatePriority
  status: EventCandidateStatus
  duplicate_event_id?: string | null
  reviewed_at?: string | null
  review_notes?: string | null
  discovered_at: string
  last_seen_at: string
  created_at: string
  updated_at: string
  /** Joined from events when duplicate_event_id is set */
  duplicate_event_name?: string | null
}

/**
 * Route model representing hiking or walking routes
 * 
 * @property id - Unique identifier (UUID string)
 * @property name - Route name (required, non-empty)
 * @property slug - URL-friendly identifier (auto-generated from name if not provided)
 * @property gpx_url - URL to GPX file for route
 * @property duration_minutes - Estimated duration in minutes (positive integer)
 * @property start_point - Starting point description
 * @property end_point - Ending point description
 * @property difficulty - Route difficulty level
 * @property notes - Additional route notes
 * @property status - Current status (default: 'draft')
 * @property sort_order - Display order (lower numbers appear first)
 * @property created_by - User ID who created the record
 * @property created_at - ISO 8601 timestamp of creation
 * @property updated_at - ISO 8601 timestamp of last update
 * @property deleted_at - ISO 8601 timestamp of soft delete (null if not deleted)
 * 
 * @see docs/SHARED_LOGIC.md#route-validation
 */
export interface RouteRow {
  id: string
  name: string
  slug: string | null
  gpx_url: string | null
  duration_minutes: number | null
  start_point: string | null
  end_point: string | null
  difficulty: Difficulty | null
  notes: string | null
  status: Status
  sort_order: number | null
  created_by: string | null
  created_at: string
  updated_at: string
  deleted_at: string | null
}




