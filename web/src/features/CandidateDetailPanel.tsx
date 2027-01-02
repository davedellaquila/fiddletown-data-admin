import { useState } from 'react'
import type { Firestore } from 'firebase/firestore'
import type { Functions } from 'firebase/functions'
import FormField from '../shared/components/FormField'
import KeywordSelector from '../shared/components/KeywordSelector'
import ModalDialog from '../shared/components/ModalDialog'
import ImageSourceDialog from './ImageSourceDialog'
import { draftShortDescription } from '../../shared/utils/draftShortDescription'
import type { EventCandidate, CandidatePriority } from '../../shared/types/models'
import { CANDIDATE_PRIORITY_VALUES } from '../../shared/types/index'
import {
  getMissingPublishFields,
  publishFieldLabel,
  type PublishFieldKey,
} from '../../shared/utils/candidatePublishFields'
import { generateEventSlug } from '../../shared/utils/eventSlug'

interface CandidateDetailPanelProps {
  darkMode: boolean
  candidate: EventCandidate | null
  draft: EventCandidate | null
  isMobile: boolean
  busy: boolean
  showReject: boolean
  showApproveConfirm: boolean
  showPublishConfirm: boolean
  canPublish: boolean
  keywords: string[]
  existingKeywords: string[]
  keywordsAutoSuggested?: boolean
  /** For the assist tools (image sourcing): the signed-in Firestore and
   *  Functions handles. Either may be null in contexts without them, in
   *  which case the dialog degrades gracefully. */
  db?: Firestore | null
  functions?: Functions | null
  onKeywordsChange: (keywords: string[]) => void
  onDraftChange: (draft: EventCandidate) => void
  onClose: () => void
  onSave: () => void
  onRejectClick: () => void
  onRejectConfirm: () => void
  onRejectCancel: () => void
  onApproveClick: () => void
  onApproveConfirm: () => void
  onApproveCancel: () => void
  onPublishClick: () => void
  onPublishConfirm: () => void
  onPublishCancel: () => void
}

function fieldWarn(missing: PublishFieldKey[], key: PublishFieldKey): boolean {
  return missing.includes(key)
}

function warnLabel(label: string, missing: PublishFieldKey[], key: PublishFieldKey): string {
  return fieldWarn(missing, key) ? `${label} ⚠` : label
}

const PUBLISH_FIELD_HINT = 'Needed before publish'

function normalizeExternalUrl(url: string | null | undefined): string | null {
  const trimmed = url?.trim()
  if (!trimmed) return null
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed
  return `https://${trimmed}`
}

function openExternalUrl(url: string | null | undefined) {
  const normalized = normalizeExternalUrl(url)
  if (!normalized) return
  window.open(normalized, '_blank', 'noopener,noreferrer')
}

export default function CandidateDetailPanel({
  darkMode,
  candidate,
  draft,
  isMobile,
  busy,
  showReject,
  showApproveConfirm,
  showPublishConfirm,
  canPublish,
  keywords,
  existingKeywords,
  keywordsAutoSuggested = false,
  db = null,
  functions = null,
  onKeywordsChange,
  onDraftChange,
  onClose,
  onSave,
  onRejectClick,
  onRejectConfirm,
  onRejectCancel,
  onApproveClick,
  onApproveConfirm,
  onApproveCancel,
  onPublishClick,
  onPublishConfirm,
  onPublishCancel,
}: CandidateDetailPanelProps) {
  const border = darkMode ? '#374151' : '#e5e7eb'
  const muted = darkMode ? '#9ca3af' : '#6b7280'
  const warnBg = darkMode ? '#78350f' : '#fffbeb'
  const warnBorder = darkMode ? '#d97706' : '#f59e0b'
  const mobileHalfAction = isMobile ? { flex: '1 1 calc(50% - 4px)', justifyContent: 'center' } : undefined
  const mobileFullAction = isMobile ? { flex: '1 1 100%', justifyContent: 'center' } : undefined

  if (!candidate || !draft) {
    return (
      <div style={{ padding: 24, color: muted, flex: 1 }}>
        Select a candidate from the queue to review details.
      </div>
    )
  }

  const missing = getMissingPublishFields(draft)
  const slugPreview = generateEventSlug(draft.title, draft.start_date)
  // The two URL fields (Dave's split, 2027-01-01): Website URL is the
  // reader-facing link that publishes with the event; Source URL is
  // provenance (where the candidate was found) and never publishes.
  // The dialogs' Link line shows the Website URL only. The image
  // sourcing dialog reads the listing wherever it lives, so it gets
  // the website-or-source fallback.
  const websiteUrl = draft.website_url?.trim() ?? ''
  const listingUrl = websiteUrl || draft.source_url
  const imagePreviewUrl = normalizeExternalUrl(draft.image_url)

  // Confirm-dialog content (Dave's quick fixes, 2027-01-01): both
  // confirmation dialogs open by naming the event (title, formatted date,
  // venue), then the consequence line, then labeled metadata — so what's
  // being confirmed is identifiable at a glance. The publish consequence
  // says plainly when the event is past-dated (it lands in Past events).
  const summaryDate = (() => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(draft.start_date ?? '')
    if (!m) return null
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
    return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
  })()
  const venueName = (draft.location ?? '').split(',')[0].trim()
  const todayLocal = (() => {
    const t = new Date()
    return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`
  })()
  const isPastDated = !!draft.start_date && draft.start_date < todayLocal
  const confirmSummary = (
    <p style={{ margin: '0 0 8px', fontSize: 16, fontWeight: 600 }}>
      {draft.title}
      {(summaryDate || venueName) && (
        <span style={{ display: 'block', marginTop: 2, fontSize: 13.5, fontWeight: 400, color: muted }}>
          {[summaryDate, venueName].filter(Boolean).join(' · ')}
        </span>
      )}
    </p>
  )
  const confirmDetails = (
    <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', columnGap: 12, rowGap: 6, fontSize: 13.5, marginTop: 14 }}>
      <span style={{ color: muted }}>Slug</span>
      <code style={{ overflowWrap: 'anywhere' }}>{slugPreview}</code>
      {keywords.length > 0 && (
        <>
          <span style={{ color: muted }}>Keywords</span>
          <span>{keywords.join(', ')}</span>
        </>
      )}
      {websiteUrl && (
        <>
          <span style={{ color: muted }}>Link</span>
          <a href={websiteUrl} target="_blank" rel="noopener noreferrer" style={{ overflowWrap: 'anywhere' }}>{websiteUrl}</a>
        </>
      )}
      {draft.source_url && (
        <>
          <span style={{ color: muted }}>Source</span>
          <a href={draft.source_url} target="_blank" rel="noopener noreferrer" style={{ overflowWrap: 'anywhere' }}>{draft.source_url}</a>
        </>
      )}
    </div>
  )

  const set = <K extends keyof EventCandidate>(key: K, value: EventCandidate[K]) => {
    onDraftChange({ ...draft, [key]: value })
  }

  // Assist tools (Dave's request, 2027-01-01): draft a short description
  // from the long one's own words, and source an image from the venue /
  // listing / host pages. Both only fill the draft — Dave reviews, edits,
  // and saves as usual.
  const [showImageSource, setShowImageSource] = useState(false)
  const assistBtnStyle: React.CSSProperties = {
    padding: '6px 12px',
    borderRadius: 8,
    border: `1px solid ${border}`,
    background: 'transparent',
    color: 'inherit',
    cursor: 'pointer',
    fontSize: 13,
  }
  const hasLongDescription = !!(draft.description ?? '').trim()
  const draftFromDescription = () => {
    const drafted = draftShortDescription(draft.description)
    if (drafted) set('short_description', drafted)
  }

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        minHeight: 0,
        background: darkMode ? '#111827' : '#fff',
        borderLeft: isMobile ? 'none' : `1px solid ${border}`,
      }}
    >
      {isMobile && (
        <div style={{ padding: '12px 16px', borderBottom: `1px solid ${border}`, flexShrink: 0 }}>
          <button type="button" className="btn" onClick={onClose}>
            ← Back to queue
          </button>
        </div>
      )}

      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 16 }}>
        <h2 style={{ margin: '0 0 8px', fontSize: 18 }}>Edit candidate</h2>
        <p style={{ margin: '0 0 16px', color: muted, fontSize: 13 }}>
          Confidence: {draft.extraction_confidence != null ? `${Math.round(Number(draft.extraction_confidence) * 100)}%` : '—'}
        </p>

        {draft.duplicate_event_id && (
          <div role="alert" style={{ marginBottom: 16, padding: 12, borderRadius: 8, background: warnBg, border: `1px solid ${warnBorder}`, fontSize: 14 }}>
            Possible duplicate of {draft.duplicate_event_name ? `"${draft.duplicate_event_name}"` : 'an existing event'}.
          </div>
        )}

        {missing.length > 0 && (
          <div style={{ marginBottom: 16, padding: 12, borderRadius: 8, background: warnBg, border: `1px solid ${warnBorder}`, fontSize: 14 }}>
            <strong>{missing.length} field{missing.length === 1 ? '' : 's'} missing for publish</strong>
            <div style={{ marginTop: 4 }}>Missing for publish: {missing.map((key) => publishFieldLabel(key)).join(', ')}</div>
            <div style={{ marginTop: 4, color: muted }}>Draft can still be created.</div>
          </div>
        )}

        <div style={{ display: 'grid', gap: 12 }}>
          <FormField darkMode={darkMode} editingId={draft.id} label={warnLabel('Title', missing, 'title')} name="title" value={draft.title} onChange={(v) => set('title', String(v))} required warning={fieldWarn(missing, 'title')} warningHint={PUBLISH_FIELD_HINT} />
          <FormField darkMode={darkMode} editingId={draft.id} label="Host organization" name="host_org" value={draft.host_org ?? ''} onChange={(v) => set('host_org', String(v) || null)} />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <FormField darkMode={darkMode} editingId={draft.id} label={warnLabel('Start date', missing, 'start_date')} name="start_date" type="date" value={draft.start_date ?? ''} onChange={(v) => set('start_date', String(v) || null)} warning={fieldWarn(missing, 'start_date')} warningHint={PUBLISH_FIELD_HINT} />
            <FormField darkMode={darkMode} editingId={draft.id} label="End date" name="end_date" type="date" value={draft.end_date ?? ''} onChange={(v) => set('end_date', String(v) || null)} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <FormField darkMode={darkMode} editingId={draft.id} label="Start time" name="start_time" type="text" value={draft.start_time?.slice(0, 5) ?? ''} onChange={(v) => set('start_time', String(v) || null)} placeholder="HH:MM" />
            <FormField darkMode={darkMode} editingId={draft.id} label="End time" name="end_time" type="text" value={draft.end_time?.slice(0, 5) ?? ''} onChange={(v) => set('end_time', String(v) || null)} placeholder="HH:MM" />
          </div>
          <FormField darkMode={darkMode} editingId={draft.id} label={warnLabel('Location', missing, 'location')} name="location" value={draft.location ?? ''} onChange={(v) => set('location', String(v) || null)} warning={fieldWarn(missing, 'location')} warningHint={PUBLISH_FIELD_HINT} />
          <FormField darkMode={darkMode} editingId={draft.id} label={warnLabel('Short description', missing, 'short_description')} name="short_description" type="textarea" value={draft.short_description ?? ''} onChange={(v) => set('short_description', String(v) || null)} minHeight="60px" warning={fieldWarn(missing, 'short_description')} warningHint={PUBLISH_FIELD_HINT} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: -6, flexWrap: 'wrap' }}>
            <button type="button" style={assistBtnStyle} onClick={draftFromDescription} disabled={!hasLongDescription}>
              Draft from description
            </button>
            <span style={{ fontSize: 12, color: muted }}>
              {hasLongDescription
                ? 'Fills this field with the long description’s own opening words — review and edit before saving.'
                : 'Nothing to draft from — the long description is empty.'}
            </span>
          </div>
          <FormField darkMode={darkMode} editingId={draft.id} label="Description" name="description" type="textarea" value={draft.description ?? ''} onChange={(v) => set('description', String(v) || null)} minHeight="100px" />
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: imagePreviewUrl ? 'minmax(0, 1fr) 74px' : '1fr',
              gap: 12,
              alignItems: 'end',
            }}
          >
            <FormField darkMode={darkMode} editingId={draft.id} label={warnLabel('Image URL', missing, 'image_url')} name="image_url" type="url" value={draft.image_url ?? ''} onChange={(v) => set('image_url', String(v) || null)} warning={fieldWarn(missing, 'image_url')} warningHint={PUBLISH_FIELD_HINT} />
            {imagePreviewUrl && (
              <button
                type="button"
                onClick={() => openExternalUrl(draft.image_url)}
                title="Open image in new tab"
                aria-label="Open image preview"
                style={{
                  width: 74,
                  height: 74,
                  padding: 0,
                  borderRadius: 8,
                  border: `1px solid ${border}`,
                  background: darkMode ? '#1f2937' : '#f9fafb',
                  cursor: 'pointer',
                  overflow: 'hidden',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <img
                  src={imagePreviewUrl}
                  alt="Candidate thumbnail"
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    display: 'block',
                  }}
                />
              </button>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: -6, flexWrap: 'wrap' }}>
            <button type="button" style={assistBtnStyle} onClick={() => setShowImageSource(true)}>
              Source image…
            </button>
            <span style={{ fontSize: 12, color: muted }}>
              Venue photo, listing images, or the host's site — pick from thumbnails.
            </span>
          </div>
          <FormField
            darkMode={darkMode}
            editingId={draft.id}
            label={warnLabel('Website URL', missing, 'website_url')}
            name="website_url"
            type="url"
            value={draft.website_url ?? ''}
            onChange={(v) => set('website_url', String(v) || null)}
            warning={fieldWarn(missing, 'website_url')}
            warningHint={PUBLISH_FIELD_HINT}
            endIcon={draft.website_url?.trim() ? '🔗' : undefined}
            endIconTitle="Open URL in new tab"
            onEndIconClick={draft.website_url?.trim() ? () => openExternalUrl(draft.website_url) : undefined}
          />
          <FormField
            darkMode={darkMode}
            editingId={draft.id}
            label="Source URL"
            name="source_url"
            type="url"
            value={draft.source_url ?? ''}
            onChange={(v) => set('source_url', String(v))}
            placeholder="Where this candidate was found — provenance only, never published"
          />
          <KeywordSelector
            label="Keywords"
            value={keywords}
            onChange={onKeywordsChange}
            existingKeywords={existingKeywords}
            darkMode={darkMode}
          />
          {keywordsAutoSuggested && keywords.length > 0 && (
            <p style={{ margin: '-4px 0 0', fontSize: 12, color: muted }}>
              Suggested from title and description — edit before publishing if needed.
            </p>
          )}
          <FormField
            darkMode={darkMode}
            editingId={draft.id}
            label="Priority"
            name="priority"
            type="select"
            value={draft.priority}
            onChange={(v) => set('priority', String(v) as CandidatePriority)}
            options={CANDIDATE_PRIORITY_VALUES.map((p) => ({ value: p, label: p }))}
          />
          <FormField darkMode={darkMode} editingId={draft.id} label="Review notes" name="review_notes" type="textarea" value={draft.review_notes ?? ''} onChange={(v) => set('review_notes', String(v) || null)} minHeight="60px" />
        </div>

        <section style={{ marginTop: 24, paddingTop: 16, borderTop: `1px solid ${border}` }}>
          <h3 style={{ margin: '0 0 12px', fontSize: 15 }}>Source context</h3>
          <dl style={{ margin: 0, fontSize: 13, color: muted, display: 'grid', gap: 8 }}>
            <div><dt style={{ fontWeight: 600, color: darkMode ? '#e5e7eb' : '#374151' }}>Source</dt><dd style={{ margin: '4px 0 0' }}>{draft.source_name ?? '—'}</dd></div>
            <div>
              <dt style={{ fontWeight: 600, color: darkMode ? '#e5e7eb' : '#374151' }}>Source URL</dt>
              <dd style={{ margin: '4px 0 0' }}>
                <a href={draft.source_url} target="_blank" rel="noopener noreferrer">{draft.source_url}</a>
              </dd>
            </div>
            <div><dt style={{ fontWeight: 600, color: darkMode ? '#e5e7eb' : '#374151' }}>Discovered</dt><dd style={{ margin: '4px 0 0' }}>{new Date(draft.discovered_at).toLocaleString()}</dd></div>
            <div><dt style={{ fontWeight: 600, color: darkMode ? '#e5e7eb' : '#374151' }}>Last seen</dt><dd style={{ margin: '4px 0 0' }}>{new Date(draft.last_seen_at).toLocaleString()}</dd></div>
          </dl>
          {draft.raw_text && (
            <pre style={{ marginTop: 12, padding: 12, fontSize: 12, maxHeight: 160, overflow: 'auto', background: darkMode ? '#1f2937' : '#f9fafb', border: `1px solid ${border}`, borderRadius: 8, whiteSpace: 'pre-wrap' }}>
              {draft.raw_text}
            </pre>
          )}
        </section>
      </div>

      <div style={{ padding: isMobile ? '16px 16px max(16px, env(safe-area-inset-bottom))' : 16, flexShrink: 0, borderTop: `1px solid ${border}`, display: 'flex', flexWrap: 'wrap', gap: 8, background: darkMode ? '#1f2937' : '#f9fafb' }}>
        {!showReject ? (
          <>
            <button type="button" className="btn" onClick={onSave} disabled={busy} style={mobileHalfAction}>Save</button>
            <button type="button" className="btn" onClick={onRejectClick} disabled={busy} title="Reject (X)" style={{ ...mobileHalfAction, borderColor: '#dc2626', color: '#dc2626' }}>Reject</button>
            <button type="button" className="btn" onClick={onApproveClick} disabled={busy} title="Approve as Draft (A)" style={{ ...mobileFullAction, marginLeft: isMobile ? 0 : 'auto', background: '#2563eb', color: '#fff', borderColor: '#2563eb' }}>Approve as Draft</button>
            <button
              type="button"
              className="btn"
              onClick={onPublishClick}
              disabled={busy || !canPublish}
              title={canPublish ? 'Create a published event on the public site (P)' : 'Fill all required publish fields first'}
              style={{ ...mobileFullAction, background: canPublish ? '#16a34a' : undefined, color: canPublish ? '#fff' : undefined, borderColor: canPublish ? '#16a34a' : undefined }}
            >
              Approve & Publish
            </button>
          </>
        ) : (
          <>
            <p style={{ width: '100%', margin: 0, fontSize: 14 }}>Reject this candidate? Notes are optional.</p>
            <button type="button" className="btn" onClick={onRejectCancel} disabled={busy} title="Cancel (Esc)" style={mobileHalfAction}>Cancel</button>
            <button type="button" className="btn" onClick={onRejectConfirm} disabled={busy} title="Reject candidate (Enter)" style={{ ...mobileHalfAction, background: '#dc2626', color: '#fff', borderColor: '#dc2626' }}>{busy ? 'Rejecting…' : 'Reject candidate'}</button>
          </>
        )}
      </div>

      <div
        className="candidate-panel-shortcut-legend"
        role="note"
        aria-label="Keyboard shortcuts"
        style={{
          display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center',
          gap: '4px 12px', marginTop: 10, padding: '6px 10px',
          border: `1px solid ${border}`, borderRadius: 8,
          fontSize: 11.5, color: muted,
        }}
      >
        {([
          ['A', 'Draft'],
          ['P', 'Publish'],
          ['X', 'Reject'],
          ['↑↓ / JK', 'Move'],
          ['Enter', 'Confirm'],
          ['Esc', 'Cancel'],
        ] as [string, string][]).map(([keyLabel, action]) => (
          <span key={keyLabel} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <kbd style={{
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 10.5,
              padding: '0 5px', borderRadius: 4, whiteSpace: 'nowrap',
              border: `1px solid ${border}`, background: darkMode ? '#111827' : '#f9fafb',
              color: darkMode ? '#f9fafb' : '#111827',
            }}>{keyLabel}</kbd>
            {action}
          </span>
        ))}
      </div>

      <ImageSourceDialog
        darkMode={darkMode}
        isOpen={showImageSource}
        onClose={() => setShowImageSource(false)}
        onPick={(url) => {
          set('image_url', url)
          setShowImageSource(false)
        }}
        title={draft.title}
        venueName={venueName}
        hostOrg={draft.host_org}
        listingUrl={listingUrl}
        db={db}
        functions={functions}
      />
      <ModalDialog isOpen={showPublishConfirm} onClose={onPublishCancel} title="Approve and Publish" busy={busy}>
        {confirmSummary}
        <p style={{ margin: 0 }}>
          Creates a <strong>published</strong> event — it will appear on the public site immediately.
          {isPastDated && <> Its date has passed, so it will land in <strong>Past events</strong>.</>}
        </p>
        {confirmDetails}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 16 }}>
          <button type="button" className="btn" onClick={onPublishCancel} disabled={busy} title="Cancel (Esc)">Cancel</button>
          <button type="button" className="btn" onClick={onPublishConfirm} disabled={busy} title="Publish event (Enter)" style={{ background: '#16a34a', color: '#fff', borderColor: '#16a34a' }}>{busy ? 'Publishing…' : 'Publish event'}</button>
        </div>
      </ModalDialog>

      <ModalDialog isOpen={showApproveConfirm} onClose={onApproveCancel} title="Approve as Draft" busy={busy}>
        {confirmSummary}
        <p style={{ margin: 0 }}>
          Creates a <strong>draft</strong> event only — it will not appear on the public site until published in Events.
        </p>
        {confirmDetails}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 16 }}>
          <button type="button" className="btn" onClick={onApproveCancel} disabled={busy} title="Cancel (Esc)">Cancel</button>
          <button type="button" className="btn" onClick={onApproveConfirm} disabled={busy} title="Create draft event (Enter)" style={{ background: '#2563eb', color: '#fff', borderColor: '#2563eb' }}>{busy ? 'Creating draft…' : 'Create draft event'}</button>
        </div>
      </ModalDialog>
    </div>
  )
}
