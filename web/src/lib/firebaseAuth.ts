/**
 * Firebase email-link ("magic link") authentication.
 *
 * Drop-in replacement for the old Supabase magicLinkAuth.ts — same exported
 * function names and result shapes so the sign-in UI barely changes.
 *
 * Flow:
 *   1. sendMagicLinkEmail(email) → Firebase emails a sign-in link.
 *   2. Clicking the link (or pasting it) lands on getAuthRedirectUrl();
 *      useFirebaseSession completes sign-in there via signInWithEmailLink.
 *
 * Note: Firebase email links need the address they were sent to, so we stash
 * it in localStorage ('firebaseEmailForSignIn' / legacy 'lastEmail').
 */
import {
  isSignInWithEmailLink,
  sendSignInLinkToEmail,
  signInWithEmailLink,
} from 'firebase/auth'
import { auth } from './firebaseClient'

const MAGIC_LINK_COOLDOWN_MS = 120_000
const LAST_MAGIC_LINK_ATTEMPT_KEY = 'lastMagicLinkAttemptAt'
export const EMAIL_FOR_SIGN_IN_KEY = 'firebaseEmailForSignIn'

export function getAuthRedirectUrl(): string {
  if (typeof window !== 'undefined') return `${window.location.origin}/auth/callback`
  return 'http://localhost:5173/auth/callback'
}

export function getMagicLinkCooldownSeconds(now = Date.now()): number {
  if (typeof window === 'undefined') return 0
  const lastAttempt = Number(localStorage.getItem(LAST_MAGIC_LINK_ATTEMPT_KEY) || 0)
  if (!Number.isFinite(lastAttempt) || lastAttempt <= 0) return 0
  const remainingMs = lastAttempt + MAGIC_LINK_COOLDOWN_MS - now
  return Math.max(0, Math.ceil(remainingMs / 1000))
}

function recordMagicLinkAttempt() {
  if (typeof window === 'undefined') return
  localStorage.setItem(LAST_MAGIC_LINK_ATTEMPT_KEY, String(Date.now()))
}

function formatMagicLinkError(message: string): string {
  if (/quota|too many requests|too-many-requests/i.test(message)) {
    return 'Firebase rate-limited the sign-in email. Wait a couple of minutes and try again.'
  }
  if (/unauthorized-domain/i.test(message)) {
    return 'This domain is not authorized for sign-in. Add it under Firebase console → Authentication → Settings → Authorized domains.'
  }
  return message || 'Failed to send magic link'
}

export function isMagicLinkRateLimitMessage(message: string | null): boolean {
  if (!message) return false
  return /already requested|try again in|wait (about )?(60 seconds|a couple of minutes)|rate-?limited/i.test(message)
}

export type MagicLinkResult =
  | { ok: true }
  | { ok: false; message: string }

function failure(message: string): Extract<MagicLinkResult, { ok: false }> {
  return { ok: false, message }
}

export async function sendMagicLinkEmail(email: string): Promise<MagicLinkResult> {
  const trimmed = email.trim()

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return failure('Please enter a valid email address')
  }

  try {
    await sendSignInLinkToEmail(auth, trimmed, {
      url: getAuthRedirectUrl(),
      handleCodeInApp: true,
    })
  } catch (e: any) {
    return failure(formatMagicLinkError(e?.message ?? ''))
  }

  recordMagicLinkAttempt()
  localStorage.setItem('lastEmail', trimmed)
  localStorage.setItem(EMAIL_FOR_SIGN_IN_KEY, trimmed)
  return { ok: true as const }
}

/** Pull a Firebase email sign-in link out of pasted text (full URL or raw). */
export function extractSignInLink(input: string): string | null {
  const value = input.trim()
  if (!value) return null
  const match = value.match(/https?:\/\/[^\s"'<>]+/)
  const url = match ? match[0] : value
  try {
    if (isSignInWithEmailLink(auth, url)) return url
  } catch {
    // fall through
  }
  return null
}

/**
 * Complete sign-in from a pasted magic link. Navigates to the link; the
 * /auth/callback handler in useFirebaseSession finishes the sign-in.
 */
export async function completeMagicLinkSignIn(
  input: string,
  email?: string
): Promise<MagicLinkResult> {
  const url = extractSignInLink(input)
  if (!url) {
    return failure(
      'Could not read a sign-in link. Right-click the email button → Copy Link, then paste the full URL.'
    )
  }

  const resolvedEmail = (email ?? '').trim()
    || localStorage.getItem(EMAIL_FOR_SIGN_IN_KEY)
    || localStorage.getItem('lastEmail')
  if (!resolvedEmail) {
    return failure('Type the email address you requested the link with, then try again.')
  }

  localStorage.setItem(EMAIL_FOR_SIGN_IN_KEY, resolvedEmail)
  localStorage.setItem('lastEmail', resolvedEmail)
  window.location.assign(url)
  return { ok: true as const }
}

/** Finish an email-link sign-in when landing on the redirect URL. Returns the email used. */
export async function completeEmailLinkSignInFromUrl(url: string): Promise<string> {
  const email = localStorage.getItem(EMAIL_FOR_SIGN_IN_KEY)
    || localStorage.getItem('lastEmail')
  if (!email) {
    throw new Error(
      'This sign-in link needs the email address it was sent to. ' +
      'Type it in the form below, then open the link again.'
    )
  }
  await signInWithEmailLink(auth, email, url)
  return email
}

/**
 * For "paste link into address bar" flows: the pasted Firebase link is already
 * directly navigable, so just return it.
 */
export function buildMagicLinkVerifyUrl(input: string): string | null {
  return extractSignInLink(input)
}
