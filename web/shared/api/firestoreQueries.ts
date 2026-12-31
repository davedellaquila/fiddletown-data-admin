/**
 * Shared Firestore query utilities.
 *
 * Counterpart to the old supabaseQueries.ts. Common query patterns used
 * across features — soft-delete filtering, ordering, status updates.
 * Takes the Firestore instance as a parameter (like the Supabase client
 * before it) so web/shared stays independent of web/src.
 *
 * Conventions (match the Supabase schema):
 * - snake_case field names, ISO-8601 timestamp strings
 * - soft delete via `deleted_at: null | ISO string`
 * - document IDs are the Supabase UUIDs (preserved by the migration)
 */

import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
  type Firestore,
  type OrderByDirection,
  type QueryConstraint,
} from 'firebase/firestore'

export type SortSpec = { field: string; direction: OrderByDirection }

/** Fetch non-deleted docs from a collection with ordering. */
export async function fetchActiveDocs<T>(
  db: Firestore,
  collectionName: string,
  sorts: SortSpec[] = [{ field: 'sort_order', direction: 'asc' }]
): Promise<(T & { id: string })[]> {
  const constraints: QueryConstraint[] = [where('deleted_at', '==', null)]
  for (const s of sorts) constraints.push(orderBy(s.field, s.direction))
  const snap = await getDocs(query(collection(db, collectionName), ...constraints))
  return snap.docs.map((d) => ({ ...(d.data() as T), id: d.id }))
}

/** Soft delete: set deleted_at. Never physically deletes. */
export async function softDeleteDoc(db: Firestore, collectionName: string, id: string): Promise<void> {
  const now = new Date().toISOString()
  await updateDoc(doc(db, collectionName, id), { deleted_at: now, updated_at: now })
}

/** Update the status field of a doc. */
export async function updateDocStatus(
  db: Firestore,
  collectionName: string,
  id: string,
  status: string
): Promise<void> {
  await updateDoc(doc(db, collectionName, id), {
    status,
    updated_at: new Date().toISOString(),
  })
}

/**
 * Insert (id undefined) or merge-update a doc. Stamps updated_at;
 * sets created_at on insert.
 */
export async function saveDoc<T extends Record<string, unknown>>(
  db: Firestore,
  collectionName: string,
  id: string | undefined,
  data: T
): Promise<string> {
  const now = new Date().toISOString()
  // Firestore rejects undefined values — strip them.
  const clean = Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined))
  if (id) {
    await setDoc(doc(db, collectionName, id), { ...clean, updated_at: now }, { merge: true })
    return id
  }
  const ref = await addDoc(collection(db, collectionName), {
    ...clean,
    created_at: now,
    updated_at: now,
  })
  return ref.id
}

/** Get a single doc by ID, or null. */
export async function getDocById<T>(
  db: Firestore,
  collectionName: string,
  id: string
): Promise<(T & { id: string }) | null> {
  const snap = await getDoc(doc(db, collectionName, id))
  if (!snap.exists()) return null
  return { ...(snap.data() as T), id: snap.id }
}
