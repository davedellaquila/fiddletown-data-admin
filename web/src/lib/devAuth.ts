/**
 * Dev-only automatic Firebase sign-in (no magic link).
 * Requires VITE_DEV_AUTH_EMAIL + VITE_DEV_AUTH_PASSWORD in web/.env.local.
 * The account must exist as an Email/Password user in Firebase Authentication.
 * @see docs/DEVELOPMENT_AUTH.md
 */
import { signInWithEmailAndPassword } from 'firebase/auth'
import { auth } from './firebaseClient'
import { IS_DEVELOPMENT_MODE } from './devMode'

let devSignInPromise: Promise<boolean> | null = null
let lastDevAuthError: string | null = null

export function isDevPasswordAuthConfigured(): boolean {
  if (!IS_DEVELOPMENT_MODE) return false
  const email = import.meta.env.VITE_DEV_AUTH_EMAIL
  const password = import.meta.env.VITE_DEV_AUTH_PASSWORD
  return Boolean(email?.trim() && password)
}

export function getDevAuthError(): string | null {
  return lastDevAuthError
}

/**
 * In dev mode, sign in with email/password from env when no session exists.
 * Returns true if a session is available after this call.
 */
export async function ensureDevAuthenticated(): Promise<boolean> {
  if (!IS_DEVELOPMENT_MODE || !isDevPasswordAuthConfigured()) {
    return false
  }

  await auth.authStateReady()
  if (auth.currentUser) {
    lastDevAuthError = null
    return true
  }

  if (!devSignInPromise) {
    devSignInPromise = (async () => {
      const email = (import.meta.env.VITE_DEV_AUTH_EMAIL as string).trim()
      const password = import.meta.env.VITE_DEV_AUTH_PASSWORD as string

      try {
        await signInWithEmailAndPassword(auth, email, password)
      } catch (e: any) {
        lastDevAuthError = e?.message ?? 'Dev sign-in failed'
        console.error('[dev auth] Auto sign-in failed:', lastDevAuthError)
        return false
      }

      lastDevAuthError = null
      console.info('[dev auth] Signed in automatically as', email)
      return true
    })().finally(() => {
      devSignInPromise = null
    })
  }

  return devSignInPromise
}
