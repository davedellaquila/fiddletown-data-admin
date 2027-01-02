import { useEffect, useState } from 'react'
import type { Firestore } from 'firebase/firestore'
import type { Functions } from 'firebase/functions'
import ModalDialog from '../shared/components/ModalDialog'
import {
  fetchImageSuggestions,
  fetchVenuePlace,
  type SuggestedImage,
  type VenuePlace,
} from '../../shared/api/eventCandidateQueries'

/**
 * Source-image picker for the candidate panel (Dave's request,
 * 2027-01-01: "need a way to source an image").
 *
 * Gathers options in the standing preference order — (a) the venue's
 * Places record photo, read from Firestore; (b) real images from the
 * event's own listing page; (c) images from the host/venue's own page
 * ((b) and (c) are read server-side by the suggestEventImages function,
 * since the browser cannot read other sites' pages). Dave sees actual
 * thumbnails with each option's source and picks one; picking fills the
 * Image URL field as a draft — nothing saves or publishes from here.
 * When no source yields a usable image, the dialog says so and offers
 * the established generated-illustration fallback as an explicit,
 * clearly labeled option (it copies a ready request for Events Buddy;
 * the illustration itself is made and uploaded through that pipeline,
 * never silently substituted).
 */
interface ImageSourceDialogProps {
  darkMode: boolean
  isOpen: boolean
  onClose: () => void
  onPick: (url: string) => void
  title: string
  venueName: string
  hostOrg: string | null
  listingUrl: string
  db: Firestore | null
  functions: Functions | null
}

function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

function ThumbGrid({
  images,
  darkMode,
  border,
  onPick,
}: {
  images: SuggestedImage[]
  darkMode: boolean
  border: string
  onPick: (url: string) => void
}) {
  const [dead, setDead] = useState<Record<string, boolean>>({})
  const live = images.filter((im) => !dead[im.url])
  if (!live.length) return null
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 10 }}>
      {live.map((im) => (
        <button
          key={im.url}
          type="button"
          onClick={() => onPick(im.url)}
          title={im.url}
          style={{
            padding: 0,
            border: `1px solid ${border}`,
            borderRadius: 10,
            overflow: 'hidden',
            background: darkMode ? '#111827' : '#f9fafb',
            cursor: 'pointer',
            textAlign: 'left',
          }}
        >
          <img
            src={im.url}
            alt=""
            loading="lazy"
            onError={() => setDead((d) => ({ ...d, [im.url]: true }))}
            style={{ width: '100%', height: 92, objectFit: 'cover', display: 'block' }}
          />
          <span style={{ display: 'block', padding: '5px 8px', fontSize: 11.5, opacity: 0.75 }}>
            {im.via}
          </span>
        </button>
      ))}
    </div>
  )
}

export default function ImageSourceDialog(props: ImageSourceDialogProps) {
  const { darkMode, isOpen, onClose, onPick, title, venueName, hostOrg, listingUrl, db, functions } = props
  const [loading, setLoading] = useState(false)
  const [place, setPlace] = useState<VenuePlace | null>(null)
  const [placeDone, setPlaceDone] = useState(false)
  const [listing, setListing] = useState<SuggestedImage[]>([])
  const [host, setHost] = useState<SuggestedImage[]>([])
  const [listingError, setListingError] = useState(false)
  const [fnError, setFnError] = useState(false)
  const [copied, setCopied] = useState(false)

  const border = darkMode ? '#374151' : '#e5e7eb'
  const muted = darkMode ? '#9ca3af' : '#6b7280'

  useEffect(() => {
    if (!isOpen) return
    let cancelled = false
    setLoading(true)
    setPlace(null)
    setPlaceDone(false)
    setListing([])
    setHost([])
    setListingError(false)
    setFnError(false)
    setCopied(false)
    ;(async () => {
      let foundPlace: VenuePlace | null = null
      if (db) {
        try {
          foundPlace = await fetchVenuePlace(db, [venueName, hostOrg ?? ''])
        } catch {
          foundPlace = null
        }
      }
      if (cancelled) return
      setPlace(foundPlace)
      setPlaceDone(true)
      if (functions && listingUrl) {
        let hostUrl = foundPlace?.websiteUrl ?? ''
        if (!hostUrl) {
          try {
            hostUrl = new URL(listingUrl).origin
          } catch {
            hostUrl = ''
          }
        }
        try {
          const res = await fetchImageSuggestions(functions, listingUrl, hostUrl)
          if (cancelled) return
          setListing(res.listing)
          setHost(res.host)
          setListingError(res.listingError)
        } catch {
          if (!cancelled) setFnError(true)
        }
      }
      if (!cancelled) setLoading(false)
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen])

  const hasAny = !!place?.photoUrl || listing.length > 0 || host.length > 0

  const copyGenerationRequest = async () => {
    const text = `Please generate an event illustration for "${title}" at ${venueName} in the established Gazette style (painterly, no text or logos), upload it to the event-images bucket, and send me the URL to paste into the candidate's Image URL field.`
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  return (
    <ModalDialog isOpen={isOpen} onClose={onClose} title="Source an image" busy={false}>
      <div style={{ maxHeight: '72vh', overflowY: 'auto', paddingRight: 2 }}>
        <p style={{ margin: '0 0 4px', fontSize: 15, fontWeight: 600 }}>{title}</p>
        <p style={{ margin: '0 0 14px', fontSize: 13, color: muted }}>
          Options in the usual order — the venue's own photo first, then the listing page, then the
          host's site. Picking one fills the Image URL field; it doesn't save.
        </p>

        {loading && <p style={{ fontSize: 13.5, color: muted }}>Gathering images…</p>}

        {placeDone && place?.photoUrl && (
          <div style={{ marginBottom: 16 }}>
            <p style={{ margin: '0 0 6px', fontSize: 13, fontWeight: 600 }}>
              Venue photo — Places record
            </p>
            <ThumbGrid
              darkMode={darkMode}
              border={border}
              onPick={onPick}
              images={[{ url: place.photoUrl, via: place.photoCredit || `Photo of ${place.name}` }]}
            />
          </div>
        )}
        {placeDone && !place?.photoUrl && (
          <p style={{ fontSize: 13, color: muted, margin: '0 0 12px' }}>
            No Places photo for this venue{place ? ` (${place.name} has none on record)` : ' (no matching record)'}.
          </p>
        )}

        {listing.length > 0 && (
          <div style={{ marginBottom: 16 }}>
            <p style={{ margin: '0 0 6px', fontSize: 13, fontWeight: 600 }}>
              From the event listing — {domainOf(listingUrl)}
            </p>
            <ThumbGrid darkMode={darkMode} border={border} onPick={onPick} images={listing} />
          </div>
        )}
        {listingError && (
          <p style={{ fontSize: 13, color: muted, margin: '0 0 12px' }}>
            The listing page couldn't be read — it may be blocking automated reads.
          </p>
        )}

        {host.length > 0 && (
          <div style={{ marginBottom: 16 }}>
            <p style={{ margin: '0 0 6px', fontSize: 13, fontWeight: 600 }}>
              From the host's site — {domainOf(place?.websiteUrl ?? listingUrl)}
            </p>
            <ThumbGrid darkMode={darkMode} border={border} onPick={onPick} images={host} />
          </div>
        )}

        {fnError && (
          <p style={{ fontSize: 13, color: muted, margin: '0 0 12px' }}>
            The listing reader isn't available right now (its server function may not be deployed
            yet) — the Places photo above still works.
          </p>
        )}

        {!loading && !hasAny && (
          <p style={{ fontSize: 13.5, margin: '0 0 12px' }}>
            No usable images found in any of the three sources.
          </p>
        )}

        <div
          style={{
            border: `1px dashed ${border}`,
            borderRadius: 10,
            padding: '10px 12px',
            marginTop: 4,
          }}
        >
          <p style={{ margin: '0 0 4px', fontSize: 13, fontWeight: 600 }}>
            Generated illustration — the fallback
          </p>
          <p style={{ margin: '0 0 8px', fontSize: 12.5, color: muted }}>
            When no real photo can be sourced, the established route is a generated illustration in
            the Gazette style, made and uploaded by Events Buddy — never substituted silently.
          </p>
          <button
            type="button"
            onClick={copyGenerationRequest}
            style={{
              padding: '6px 12px',
              borderRadius: 8,
              border: `1px solid ${border}`,
              background: 'transparent',
              color: 'inherit',
              cursor: 'pointer',
              fontSize: 13,
            }}
          >
            {copied ? 'Request copied ✓' : 'Copy the request for Events Buddy'}
          </button>
          {copied && (
            <span style={{ fontSize: 12.5, color: muted, marginLeft: 8 }}>
              Paste it to Events Buddy or Astro; paste the returned URL into Image URL.
            </span>
          )}
        </div>
      </div>
    </ModalDialog>
  )
}
