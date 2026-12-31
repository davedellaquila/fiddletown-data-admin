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
