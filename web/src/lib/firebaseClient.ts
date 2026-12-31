/**
 * Firebase client configuration and initialization.
 *
 * Singleton Firebase app used throughout the admin for Firestore,
 * Authentication, Storage, and Cloud Functions.
 *
 * Environment variables required (web/.env.local, VITE_ prefix for Vite):
 * - VITE_FIREBASE_API_KEY
 * - VITE_FIREBASE_AUTH_DOMAIN
 * - VITE_FIREBASE_PROJECT_ID
 * - VITE_FIREBASE_STORAGE_BUCKET
 * - VITE_FIREBASE_MESSAGING_SENDER_ID
 * - VITE_FIREBASE_APP_ID
 *
 * The API key is public by design (it ships in client bundles); Firestore
 * security rules are what protect the data.
 */
import { initializeApp } from 'firebase/app'
import { getAuth } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'
import { getFunctions } from 'firebase/functions'
import { getStorage } from 'firebase/storage'

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
}

if (!firebaseConfig.apiKey || !firebaseConfig.projectId) {
  console.error('Missing Firebase environment variables!')
  console.error('VITE_FIREBASE_API_KEY:', firebaseConfig.apiKey ? 'Present' : 'Missing')
  console.error('VITE_FIREBASE_PROJECT_ID:', firebaseConfig.projectId)
}

const app = initializeApp(firebaseConfig)

export const auth = getAuth(app)
export const db = getFirestore(app)
// NOTE: the Firebase console reports the default bucket as
// fiddletown-events.firebasestorage.app, but that bucket was never created.
// The real bucket is fiddletown-events-files — always address it explicitly.
export const storage = getStorage(app, 'gs://fiddletown-events-files')
export const functions = getFunctions(app, 'us-west1')

/**
 * Public download URL for a file in fiddletown-events-files.
 * Uses the Firebase Storage REST endpoint (not the raw GCS URL) so the
 * bucket's Firebase Storage rules apply. Public-read paths
 * (event-images/, routes/, widget/) need no download token.
 */
export function storagePublicUrl(path: string): string {
  return `https://firebasestorage.googleapis.com/v0/b/fiddletown-events-files/o/${encodeURIComponent(path)}?alt=media`
}
