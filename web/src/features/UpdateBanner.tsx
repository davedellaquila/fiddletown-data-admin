import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Self-update check for the SSA Admin (Dave's request, 2027-01-01) — the
 * fleet's database pages have done this all along; the admin lacked it,
 * which is why a fresh deploy could look broken from a cached tab
 * (hosting serves the JS assets with max-age=3600).
 *
 * Mechanism: vite.config.ts stamps every build with a UTC stamp
 * (YYYYMMDDHHmm), baked into this bundle as __BUILD_STAMP__ and into the
 * served HTML as <meta name="build-stamp">. The check fetches the page's
 * own URL with cache:'no-store', reads the served stamp, and compares:
 * a NEWER served stamp means a newer build is deployed.
 *
 * Checks run on mount, on window focus, when the tab becomes visible
 * again, and every 5 minutes. On a newer build the banner appears —
 * "A new version is available" with a Reload button. It NEVER reloads
 * on its own (Dave may be mid-edit; the banner simply waits, even while
 * an edit is in progress). A per-session guard remembers which stamp
 * the user already reloaded for, so CDN lag can't nag in a loop.
 */
export const BUILD_STAMP = __BUILD_STAMP__

const CHECK_INTERVAL_MS = 5 * 60 * 1000
const RELOADED_FOR_KEY = 'ssaAdmin.reloadedFor'

async function fetchServedStamp(): Promise<string | null> {
  try {
    const res = await fetch(window.location.pathname, { cache: 'no-store' })
    if (!res.ok) return null
    const html = await res.text()
    const m = html.match(/name="build-stamp"\s+content="(\d{12})"/)
    return m ? m[1] : null
  } catch {
    return null
  }
}

export default function UpdateBanner() {
  const [newerStamp, setNewerStamp] = useState<string | null>(null)
  const [dismissedFor, setDismissedFor] = useState<string | null>(null)
  const checkingRef = useRef(false)

  const check = useCallback(async () => {
    if (checkingRef.current) return
    checkingRef.current = true
    try {
      const served = await fetchServedStamp()
      if (!served) return
      if (served <= BUILD_STAMP) {
        setNewerStamp(null)
        return
      }
      if (sessionStorage.getItem(RELOADED_FOR_KEY) === served) return
      setNewerStamp(served)
    } finally {
      checkingRef.current = false
    }
  }, [])

  useEffect(() => {
    void check()
    const onFocus = () => void check()
    const onVisible = () => {
      if (document.visibilityState === 'visible') void check()
    }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisible)
    const id = window.setInterval(() => void check(), CHECK_INTERVAL_MS)
    return () => {
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVisible)
      window.clearInterval(id)
    }
  }, [check])

  if (!newerStamp || dismissedFor === newerStamp) return null

  return (
    <div
      role="status"
      style={{
        position: 'fixed',
        left: '50%',
        bottom: 20,
        transform: 'translateX(-50%)',
        zIndex: 2000,
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        maxWidth: 'calc(100vw - 24px)',
        padding: '10px 10px 10px 16px',
        borderRadius: 999,
        background: '#1f2937',
        color: '#f9fafb',
        boxShadow: '0 10px 30px rgba(0,0,0,.35)',
        fontSize: 14,
      }}
    >
      <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
        A new version is available
      </span>
      <button
        type="button"
        onClick={() => {
          sessionStorage.setItem(RELOADED_FOR_KEY, newerStamp)
          window.location.reload()
        }}
        style={{
          border: 'none',
          borderRadius: 999,
          padding: '8px 16px',
          minHeight: 38,
          background: '#3b82f6',
          color: '#fff',
          fontSize: 14,
          fontWeight: 700,
          cursor: 'pointer',
          whiteSpace: 'nowrap',
        }}
      >
        Reload
      </button>
      <button
        type="button"
        aria-label="Dismiss update notice"
        onClick={() => setDismissedFor(newerStamp)}
        style={{
          border: 'none',
          borderRadius: 999,
          width: 32,
          height: 32,
          background: 'transparent',
          color: '#d1d5db',
          fontSize: 16,
          cursor: 'pointer',
          flexShrink: 0,
        }}
      >
        ✕
      </button>
    </div>
  )
}
