/**
 * Shared Firebase auth session — works in dev and production.
 *
 * Replaces useSupabaseSession.ts. Restores persisted sessions automatically
 * (Firebase persists to IndexedDB/localStorage). Handles the email-link
 * redirect on /auth/callback.
 */
import { useEffect, useState } from 'react'
import { isSignInWithEmailLink, onAuthStateChanged, type User } from 'firebase/auth'
import { auth } from '../lib/firebaseClient'
import { completeEmailLinkSignInFromUrl } from '../lib/firebaseAuth'
import { ensureDevAuthenticated } from '../lib/devAuth'

type Listener = (user: User | null) => void
type ErrorListener = (message: string | null) => void

let cachedUser: User | null | undefined
let cachedAuthError: string | null = null
let authReady = false
const listeners = new Set<Listener>()
const errorListeners = new Set<ErrorListener>()

function notify(user: User | null) {
  cachedUser = user
  listeners.forEach((fn) => fn(user))
}

function notifyAuthError(message: string | null) {
  cachedAuthError = message
  errorListeners.forEach((fn) => fn(message))
}

function clearAuthCallbackUrl() {
  window.history.replaceState(window.history.state, '', `${window.location.origin}/`)
}

async function completeAuthCallbackFromUrl(): Promise<User | null> {
  if (typeof window === 'undefined') return null

  const href = window.location.href
  if (!isSignInWithEmailLink(auth, href)) return null

  try {
    await completeEmailLinkSignInFromUrl(href)
    notifyAuthError(null)
    clearAuthCallbackUrl()
    return auth.currentUser
  } catch (e: any) {
    notifyAuthError(e?.message ?? 'Could not complete sign-in from this link.')
    clearAuthCallbackUrl()
    return null
  }
}

function ensureAuthListener() {
  if (authReady) return
  authReady = true

  void (async () => {
    const callbackUser = await completeAuthCallbackFromUrl()
    if (callbackUser) {
      notify(callbackUser)
      return
    }
    await ensureDevAuthenticated()
    notify(auth.currentUser)
  })()

  onAuthStateChanged(auth, (user) => {
    notify(user)
  })
}

/** Force-read the current user and notify all subscribers. */
export async function refreshFirebaseSession(): Promise<User | null> {
  ensureAuthListener()
  await auth.authStateReady()
  notify(auth.currentUser)
  return auth.currentUser
}

export function useFirebaseSession() {
  const [user, setUser] = useState<User | null | undefined>(cachedUser)
  const [authError, setAuthError] = useState<string | null>(cachedAuthError)
  const loading = user === undefined

  useEffect(() => {
    ensureAuthListener()

    const onChange: Listener = (next) => setUser(next)
    const onError: ErrorListener = (next) => setAuthError(next)
    listeners.add(onChange)
    errorListeners.add(onError)

    if (cachedUser !== undefined) {
      onChange(cachedUser)
    }
    onError(cachedAuthError)

    return () => {
      listeners.delete(onChange)
      errorListeners.delete(onError)
    }
  }, [])

  return {
    session: user ?? null,
    loading,
    isAuthenticated: !!user,
    authError,
  }
}
