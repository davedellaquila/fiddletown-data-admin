/**
 * Places Feature Component
 *
 * A category view over the same Firestore 'locations' collection the
 * Locations feature manages — Places is how Dave thinks about the
 * records (the Gazette's Places database), Locations is the raw table.
 * This section exists so records can be reviewed and edited by
 * category, starting with Roads (category 'road').
 *
 * Features:
 * - Category filter pills with counts, derived from the live data
 *   (Roads first and selected by default)
 * - Search by name
 * - Full record editing via the shared AutoSaveEditDialog, including
 *   the fields the old Locations form never carried: category,
 *   address, city, coordinates, long description, phone, photo,
 *   distance — and the attribution editor (attribution +
 *   attribution_source, matching the Firestore field names exactly)
 *
 * Data Model:
 * - Same 'locations' collection, same soft deletes (deleted_at)
 * - Saves are field-by-field merge updates (saveDoc): fields this
 *   form doesn't carry (photos, created_at, …) are left untouched
 * - attribution_source is written only for 'source' records — it
 *   names the source where the source isn't already the website link
 *
 * @module Places
 */
import { useEffect, useMemo, useState } from 'react'
import { db } from '../lib/firebaseClient'
import { fetchActiveDocs, saveDoc } from '../../shared/api/firestoreQueries'
import FormField from '../shared/components/FormField'
import AutoSaveEditDialog from '../shared/components/AutoSaveEditDialog'
import { slugify } from '../../shared/utils/slugify'
import type { Location } from '../../shared/types/models'

interface PlacesProps {
  darkMode?: boolean
  sidebarCollapsed?: boolean
}

const numOrNull = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

const strOrNull = (v: string | null | undefined): string | null => {
  const s = (v ?? '').trim()
  return s ? s : null
}

export default function Places({ darkMode = false, sidebarCollapsed = false }: PlacesProps) {
  const [rows, setRows] = useState<Location[]>([])
  const [loading, setLoading] = useState(false)
  const [editing, setEditing] = useState<Location | null>(null)
  const [q, setQ] = useState('')
  // Roads is the starting view (Dave's call, Dec 23, 2026)
  const [category, setCategory] = useState<string>('road')

  const load = async () => {
    setLoading(true)
    try {
      const data = await fetchActiveDocs<Location>(db, 'locations', [
        { field: 'sort_order', direction: 'asc' },
        { field: 'name', direction: 'asc' },
      ])
      setRows(data)
    } catch (e: any) {
      alert(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  // Category pills: every category present in the data, with counts.
  // 'road' pinned first (the starting view), the rest alphabetical.
  const categories = useMemo(() => {
    const counts = new Map<string, number>()
    for (const r of rows) {
      const c = (r.category || '').trim()
      if (c) counts.set(c, (counts.get(c) || 0) + 1)
    }
    return [...counts.entries()]
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => (a.value === 'road' ? -1 : b.value === 'road' ? 1 : a.value.localeCompare(b.value)))
  }, [rows])

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return rows.filter((r) => {
      if (category !== 'all' && (r.category || '') !== category) return false
      if (needle && !r.name.toLowerCase().includes(needle)) return false
      return true
    })
  }, [rows, category, q])

  /**
   * Save place (update; new Places records are created in Locations).
   * Field-by-field payload in the Locations save pattern, so fields
   * this form doesn't carry are never disturbed.
   */
  const save = async (options?: { suppressClose?: boolean }) => {
    if (!editing) return
    const attribution = editing.attribution === 'dave' || editing.attribution === 'source'
      ? editing.attribution
      : null
    const payload = {
      name: editing.name,
      slug: editing.slug || (editing.name ? slugify(editing.name) : null),
      category: strOrNull(editing.category),
      region: strOrNull(editing.region),
      city: strOrNull(editing.city),
      address: strOrNull(editing.address),
      website_url: strOrNull(editing.website_url),
      phone: strOrNull(editing.phone),
      short_description: strOrNull(editing.short_description),
      long_description: strOrNull(editing.long_description),
      latitude: numOrNull(editing.latitude),
      longitude: numOrNull(editing.longitude),
      distance_miles: numOrNull(editing.distance_miles),
      photo_url: strOrNull(editing.photo_url),
      photo_credit: strOrNull(editing.photo_credit),
      status: editing.status,
      sort_order: numOrNull(editing.sort_order),
      attribution,
      // The source name only means anything on an outside-source
      // record; Dave's own records carry none.
      attribution_source: attribution === 'source' ? strOrNull(editing.attribution_source) : null,
    }
    try {
      await saveDoc(db, 'locations', editing.id, payload as Record<string, unknown>)
    } catch (e: any) { alert(e.message); return }
    if (!options?.suppressClose) setEditing(null)
    await load()
  }

  const attributionLabel = (r: Location): string => {
    if (r.attribution === 'dave') return "✍️ Dave's own"
    if (r.attribution === 'source') return r.attribution_source ? `📎 ${r.attribution_source}` : '📎 Outside source'
    return '—'
  }

  const categoryOptions = useMemo(() => {
    const values = new Set(categories.map((c) => c.value))
    if (editing?.category) values.add(editing.category)
    return [...values].sort().map((v) => ({ value: v, label: v }))
  }, [categories, editing])

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: '12px', flexWrap: 'wrap' }}>
        <h2 style={{ margin: '0 0 4px' }}>🗺️ Places</h2>
        <span style={{ opacity: 0.75 }}>
          {loading ? 'Loading…' : `${visible.length} of ${rows.length} places`}
        </span>
      </div>
      <p style={{ marginTop: 0, opacity: 0.75, maxWidth: '70ch' }}>
        The Places database by category — the same records as Locations, grouped the way
        they're published. Editing here edits the live record.
      </p>

      {/* Search */}
      <div style={{ margin: '12px 0' }}>
        <input
          type="text"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search places by name…"
          style={{ width: 'min(420px, 100%)', padding: '9px 12px', fontSize: '16px', borderRadius: '8px', border: '1px solid #d1d5db' }}
        />
      </div>

      {/* Category pills */}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '16px' }}>
        {[{ value: 'all', count: rows.length }, ...categories].map((c) => (
          <button
            key={c.value}
            className="btn"
            onClick={() => setCategory(c.value)}
            style={{
              padding: '6px 14px',
              borderRadius: '999px',
              border: '1px solid ' + (category === c.value ? '#3b82f6' : '#d1d5db'),
              background: category === c.value ? '#3b82f6' : (darkMode ? '#374151' : '#ffffff'),
              color: category === c.value ? 'white' : undefined,
              cursor: 'pointer',
            }}
          >
            {c.value === 'all' ? 'All' : c.value} · {c.count}
          </button>
        ))}
      </div>

      {/* Records */}
      <div style={{ display: 'grid', gap: '8px' }}>
        {visible.map((r) => (
          <div
            key={r.id}
            style={{
              display: 'flex', alignItems: 'center', gap: '14px',
              padding: '10px 14px', borderRadius: '10px',
              border: '1px solid ' + (darkMode ? '#4b5563' : '#e5e7eb'),
              background: darkMode ? '#1f2937' : '#ffffff',
            }}
          >
            {r.photo_url
              ? <img src={r.photo_url} alt="" style={{ width: '52px', height: '52px', objectFit: 'cover', borderRadius: '8px', flex: 'none' }} />
              : <div style={{ width: '52px', height: '52px', borderRadius: '8px', flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', background: darkMode ? '#374151' : '#f3f4f6', fontSize: '22px' }}>🗺️</div>}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 600 }}>{r.name}</div>
              <div style={{ opacity: 0.75, fontSize: '14px' }}>
                {[r.category, r.city, r.region].filter(Boolean).join(' · ') || '—'}
                {r.status !== 'published' ? ` · ${r.status}` : ''}
              </div>
            </div>
            <div style={{ fontSize: '14px', whiteSpace: 'nowrap' }}>{attributionLabel(r)}</div>
            <button className="btn" onClick={() => setEditing(r)} style={{ padding: '7px 14px', borderRadius: '8px', cursor: 'pointer' }}>
              ✏️ Edit
            </button>
          </div>
        ))}
        {!loading && visible.length === 0 && (
          <p style={{ opacity: 0.75 }}>
            No places in this view{category !== 'all' ? ` — nothing carries category “${category}”` : ''}{q.trim() ? ` matching “${q.trim()}”` : ''}.
          </p>
        )}
      </div>

      <AutoSaveEditDialog
        key="place-dialog"
        isOpen={editing !== null}
        onClose={() => setEditing(null)}
        title="✏️ Edit Place"
        maxWidth="640px"
        darkMode={darkMode}
        overlayLeftOffsetPx={sidebarCollapsed ? 60 : 220}
        editing={editing}
        rows={visible}
        saveFunction={save}
        setEditing={(item) => setEditing(item as Location | null)}
        itemType="place"
      >
        <div style={{ display: 'grid', gap: '20px' }}>
          {/* Name and Slug */}
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '16px' }}>
            <FormField
              label="Place Name"
              name="name"
              value={editing?.name || ''}
              onChange={(value) => setEditing({ ...editing!, name: value as string })}
              required
              editingId={editing?.id}
              darkMode={darkMode}
            />
            <FormField
              label="Slug"
              name="slug"
              value={editing?.slug || ''}
              onChange={(value) => setEditing({ ...editing!, slug: value as string })}
              editingId={editing?.id}
              darkMode={darkMode}
            />
          </div>

          {/* Category and Status */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
            <FormField
              label="Category"
              name="category"
              value={editing?.category || ''}
              onChange={(value) => setEditing({ ...editing!, category: value as string })}
              type="select"
              options={categoryOptions}
              editingId={editing?.id}
              darkMode={darkMode}
            />
            <FormField
              label="Status"
              name="status"
              value={editing?.status || 'draft'}
              onChange={(value) => setEditing({ ...editing!, status: value as any })}
              type="select"
              options={[
                { value: 'draft', label: '📝 Draft' },
                { value: 'published', label: '✅ Published' },
                { value: 'archived', label: '📦 Archived' }
              ]}
              editingId={editing?.id}
              darkMode={darkMode}
            />
          </div>

          {/* City, Region, Address */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
            <FormField
              label="City"
              name="city"
              value={editing?.city || ''}
              onChange={(value) => setEditing({ ...editing!, city: value as string })}
              editingId={editing?.id}
              darkMode={darkMode}
            />
            <FormField
              label="Region"
              name="region"
              value={editing?.region || ''}
              onChange={(value) => setEditing({ ...editing!, region: value as string })}
              editingId={editing?.id}
              darkMode={darkMode}
            />
          </div>
          <FormField
            label="Address"
            name="address"
            value={editing?.address || ''}
            onChange={(value) => setEditing({ ...editing!, address: value as string })}
            editingId={editing?.id}
            darkMode={darkMode}
          />

          {/* Website and Phone */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
            <FormField
              label="Website URL"
              name="website_url"
              value={editing?.website_url || ''}
              onChange={(value) => setEditing({ ...editing!, website_url: value as string })}
              type="url"
              editingId={editing?.id}
              darkMode={darkMode}
            />
            <FormField
              label="Phone"
              name="phone"
              value={editing?.phone || ''}
              onChange={(value) => setEditing({ ...editing!, phone: value as string })}
              editingId={editing?.id}
              darkMode={darkMode}
            />
          </div>

          <FormField
            label="Short Description"
            name="short_description"
            value={editing?.short_description || ''}
            onChange={(value) => setEditing({ ...editing!, short_description: value as string })}
            type="textarea"
            editingId={editing?.id}
            darkMode={darkMode}
          />
          <FormField
            label="Long Description"
            name="long_description"
            value={editing?.long_description || ''}
            onChange={(value) => setEditing({ ...editing!, long_description: value as string })}
            type="textarea"
            editingId={editing?.id}
            darkMode={darkMode}
          />

          {/* Coordinates and distance */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '16px' }}>
            <FormField
              label="Latitude"
              name="latitude"
              value={editing?.latitude ?? ''}
              onChange={(value) => setEditing({ ...editing!, latitude: value as number })}
              type="number"
              editingId={editing?.id}
              darkMode={darkMode}
            />
            <FormField
              label="Longitude"
              name="longitude"
              value={editing?.longitude ?? ''}
              onChange={(value) => setEditing({ ...editing!, longitude: value as number })}
              type="number"
              editingId={editing?.id}
              darkMode={darkMode}
            />
            <FormField
              label="Distance (miles)"
              name="distance_miles"
              value={editing?.distance_miles ?? ''}
              onChange={(value) => setEditing({ ...editing!, distance_miles: value as number })}
              type="number"
              editingId={editing?.id}
              darkMode={darkMode}
            />
          </div>

          {/* Photo */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
            <FormField
              label="Photo URL"
              name="photo_url"
              value={editing?.photo_url || ''}
              onChange={(value) => setEditing({ ...editing!, photo_url: value as string })}
              type="url"
              editingId={editing?.id}
              darkMode={darkMode}
            />
            <FormField
              label="Photo Credit"
              name="photo_credit"
              value={editing?.photo_credit || ''}
              onChange={(value) => setEditing({ ...editing!, photo_credit: value as string })}
              editingId={editing?.id}
              darkMode={darkMode}
            />
          </div>

          {/* Attribution — matches the Firestore fields exactly:
              attribution is 'dave' or 'source'; attribution_source
              names the source only where it isn't the website link. */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
            <FormField
              label="Attribution"
              name="attribution"
              value={editing?.attribution || ''}
              onChange={(value) => setEditing({ ...editing!, attribution: (value as string) || null as any })}
              type="select"
              options={[
                { value: '', label: '— Not set' },
                { value: 'dave', label: "✍️ Dave's own" },
                { value: 'source', label: '📎 Outside source' }
              ]}
              editingId={editing?.id}
              darkMode={darkMode}
            />
            <FormField
              label="Attribution Source"
              name="attribution_source"
              value={editing?.attribution_source || ''}
              onChange={(value) => setEditing({ ...editing!, attribution_source: value as string })}
              placeholder="Only where the source isn't the website link"
              editingId={editing?.id}
              darkMode={darkMode}
            />
          </div>

          {/* Sort Order */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
            <FormField
              label="Sort Order"
              name="sort_order"
              value={editing?.sort_order ?? 1000}
              onChange={(value) => setEditing({ ...editing!, sort_order: value as number })}
              type="number"
              editingId={editing?.id}
              darkMode={darkMode}
            />
          </div>
        </div>
      </AutoSaveEditDialog>
    </div>
  )
}
