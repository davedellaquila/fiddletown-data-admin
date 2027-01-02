/**
 * Firestore queries for event candidate triage.
 * Approve flows call the Cloud Functions (ports of the old plpgsql RPCs).
 */

import { httpsCallable, type Functions } from 'firebase/functions'
import {
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  updateDoc,
  where,
  type Firestore,
} from 'firebase/firestore'
import type { EventCandidate, EventCandidateStatus } from '../types/models'
import { normalizeCandidateDescriptions } from '../utils/normalizeCandidateText'

export async function fetchEventCandidates(
  db: Firestore,
  statuses?: EventCandidateStatus[]
): Promise<EventCandidate[]> {
  const constraints = []
  if (statuses?.length) constraints.push(where('status', 'in', statuses))
  const snap = await getDocs(query(collection(db, 'eventCandidates'), ...constraints))

  const rows: EventCandidate[] = []
  for (const d of snap.docs) {
    const data = d.data() as Omit<EventCandidate, 'id' | 'duplicate_event_name'>
    let duplicate_event_name: string | null = null
    if (data.duplicate_event_id) {
      const dupSnap = await getDoc(doc(db, 'events', data.duplicate_event_id))
      if (dupSnap.exists()) duplicate_event_name = (dupSnap.data().name as string) ?? null
    }
    rows.push(normalizeCandidateDescriptions({
      ...data,
      id: d.id,
      duplicate_event_name,
    } as EventCandidate))
  }
  return rows
}

/**
 * Slim published-event projection for candidate tier classification
 * (shared/utils/candidateTiers). Same deleted_at filter the Events section
 * uses (no composite index needed); status is filtered client-side.
 */
export async function fetchPublishedEventSignals(
  db: Firestore
): Promise<{ name: string; location: string | null; host_org: string | null }[]> {
  const snap = await getDocs(
    query(collection(db, 'events'), where('deleted_at', '==', null))
  )
  const rows: { name: string; location: string | null; host_org: string | null }[] = []
  for (const d of snap.docs) {
    const data = d.data()
    if (data.status !== 'published') continue
    rows.push({
      name: (data.name as string) ?? '',
      location: (data.location as string) ?? null,
      host_org: (data.host_org as string) ?? null,
    })
  }
  return rows
}

/** Names of live Places (locations) records — the tracked-venue list. */
export async function fetchTrackedVenueNames(db: Firestore): Promise<string[]> {
  const snap = await getDocs(
    query(collection(db, 'locations'), where('deleted_at', '==', null))
  )
  const names: string[] = []
  for (const d of snap.docs) {
    const data = d.data()
    if (data.status && data.status !== 'published') continue
    const name = data.name as string
    if (name) names.push(name)
  }
  return names
}

export async function fetchEventSources(db: Firestore) {
  const snap = await getDocs(
    query(collection(db, 'eventSources'), where('active', '==', true), orderBy('name'))
  )
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as { name: string; active: boolean }) }))
}

export type CandidateUpdatePayload = Pick<
  EventCandidate,
  | 'title'
  | 'host_org'
  | 'start_date'
  | 'end_date'
  | 'start_time'
  | 'end_time'
  | 'location'
  | 'short_description'
  | 'description'
  | 'image_url'
  | 'website_url'
  | 'priority'
  | 'review_notes'
>

export async function updateEventCandidate(
  db: Firestore,
  id: string,
  payload: CandidateUpdatePayload
): Promise<void> {
  await updateDoc(doc(db, 'eventCandidates', id), {
    ...payload,
    updated_at: new Date().toISOString(),
  })
}

export async function rejectEventCandidate(
  db: Firestore,
  id: string,
  reviewNotes: string | null
): Promise<void> {
  const now = new Date().toISOString()
  await updateDoc(doc(db, 'eventCandidates', id), {
    status: 'rejected',
    reviewed_at: now,
    review_notes: reviewNotes,
    updated_at: now,
  })
}

export async function approveEventCandidateAsDraft(
  functions: Functions,
  candidateId: string
): Promise<string> {
  const fn = httpsCallable<{ candidateId: string }, { eventId: string }>(
    functions,
    'approveCandidateAsDraft'
  )
  const { data } = await fn({ candidateId })
  return data.eventId
}

export async function approveEventCandidateAndPublish(
  functions: Functions,
  candidateId: string,
  keywordNames: string[]
): Promise<string> {
  const normalized = [...new Set(keywordNames.map((k) => k.trim().toLowerCase()).filter(Boolean))]
  const fn = httpsCallable<{ candidateId: string; keywordNames: string[] }, { eventId: string }>(
    functions,
    'approveCandidateAndPublish'
  )
  const { data } = await fn({ candidateId, keywordNames: normalized })
  return data.eventId
}

export async function fetchEventById(db: Firestore, eventId: string) {
  const snap = await getDoc(doc(db, 'events', eventId))
  if (!snap.exists()) return null
  const d = snap.data()
  return { id: snap.id, name: d.name as string, slug: d.slug as string, status: d.status as string }
}

export async function verifyCandidateStatus(
  db: Firestore,
  candidateId: string,
  expectedStatus: EventCandidateStatus
) {
  const snap = await getDoc(doc(db, 'eventCandidates', candidateId))
  return snap.exists() && (snap.data().status as string) === expectedStatus
}

/** The venue's Places record, for the image-sourcing dialog: its photo
 *  (first choice in Dave's standing preference order) and its own website
 *  (the host page the sourcing function reads). Matches by record name,
 *  then by the record's aliases. Deleted records never match. */
export interface VenuePlace {
  name: string
  slug: string
  photoUrl: string | null
  photoCredit: string | null
  websiteUrl: string | null
}

export async function fetchVenuePlace(
  db: Firestore,
  venueNames: string[]
): Promise<VenuePlace | null> {
  const names = [...new Set(venueNames.map((n) => (n || '').trim()).filter(Boolean))]
  const toPlace = (d: Record<string, unknown>): VenuePlace => ({
    name: String(d.name ?? ''),
    slug: String(d.slug ?? ''),
    photoUrl: (d.photo_url as string) || null,
    photoCredit: (d.photo_credit as string) || null,
    websiteUrl: (d.website_url as string) || null,
  })
  for (const name of names) {
    const byName = await getDocs(query(collection(db, 'locations'), where('name', '==', name)))
    for (const docSnap of byName.docs) {
      const d = docSnap.data()
      if (d.deleted_at === null && d.status === 'published') return toPlace(d)
    }
    const byAlias = await getDocs(
      query(collection(db, 'locations'), where('aliases', 'array-contains', name))
    )
    for (const docSnap of byAlias.docs) {
      const d = docSnap.data()
      if (d.deleted_at === null && d.status === 'published') return toPlace(d)
    }
  }
  return null
}

export interface SuggestedImage {
  url: string
  via: string
}

export interface ImageSuggestions {
  listing: SuggestedImage[]
  host: SuggestedImage[]
  listingError: boolean
  hostError: boolean
}

/** Ask the suggestEventImages function to read the listing page and the
 *  host's page and return the image URLs it finds there. */
export async function fetchImageSuggestions(
  functions: Functions,
  listingUrl: string,
  hostUrl: string
): Promise<ImageSuggestions> {
  const fn = httpsCallable<
    { listingUrl: string; hostUrl: string },
    ImageSuggestions
  >(functions, 'suggestEventImages')
  const { data } = await fn({ listingUrl, hostUrl })
  return data
}
