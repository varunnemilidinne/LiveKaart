'use client'
import { useState, useEffect, useRef } from 'react'
import Image from 'next/image'
import { supabase } from '../lib/supabase'
import BulkUploadTab from './BulkUploadTab'
import ImageAdjuster from '../components/ImageAdjuster'

const API  = 'https://api.livekaart.com'
const SUPA = 'https://kgyeftgpyjrlsgwndglt.supabase.co/storage/v1/object/public/deal-photos'
const F    = { fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' }

const CATS = [
  { key: 'produce', label: 'Produce' }, { key: 'dairy', label: 'Dairy' },
  { key: 'meat', label: 'Meat' }, { key: 'halal_meat', label: 'Halal Meat' },
  { key: 'frozen', label: 'Frozen' }, { key: 'bakery', label: 'Bakery' },
  { key: 'snacks', label: 'Snacks' }, { key: 'beverages', label: 'Beverages' },
  { key: 'rice_grains', label: 'Rice' }, { key: 'lentils_dal', label: 'Dal' },
  { key: 'spices', label: 'Spices' }, { key: 'pasta_noodles', label: 'Pasta' },
  { key: 'oils_condiments', label: 'Oils' }, { key: 'household', label: 'Household' },
  { key: 'bulk', label: 'Bulk' }, { key: 'other', label: 'Other' },
]

// Deal category key → catalog (products table) category label
const PRODUCT_CAT: Record<string, string> = {
  produce: 'Fresh Produce', dairy: 'Dairy', meat: 'Meat & Seafood', halal_meat: 'Meat & Seafood',
  frozen: 'Frozen', bakery: 'Bread & Bakery', snacks: 'Snacks', beverages: 'Beverages',
  rice_grains: 'Rice & Grains', lentils_dal: 'Dal & Lentils', spices: 'Spices',
  pasta_noodles: 'Other', oils_condiments: 'Oils & Ghee', household: 'Household',
  bulk: 'Other', other: 'Other',
}

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

function expiry(days = 7) {
  const d = new Date(); d.setDate(d.getDate() + days)
  return d.toISOString().split('T')[0]
}

async function api(path: string, token: string, opts: RequestInit = {}) {
  const res = await fetch(`${API}${path}`, { ...opts, headers: { Authorization: `Bearer ${token}`, ...(opts.headers || {}) } })
  if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.detail || res.statusText) }
  if (res.status === 204) return null
  return res.json()
}

type Tab = 'info' | 'products' | 'deals' | 'events' | 'analytics'

export default function StorePortal() {
  const [token,   setToken]   = useState<string | null>(null)
  const [session, setSession] = useState<any>(null)
  const [stores,  setStores]  = useState<any[]>([])
  const [store,   setStore]   = useState<any>(null)
  const [deals,   setDeals]   = useState<any[]>([])
  const [catalogCount, setCatalogCount] = useState(0)
  const [tab,     setTab]     = useState<Tab>('products')
  const [loading, setLoading] = useState(true)
  const [err,     setErr]     = useState('')

  useEffect(() => {
    if (!store?.id || !token) return
    fetch('/api/business/products', { headers: { Authorization: `Bearer ${token}`, 'X-Store-Id': store.id } })
      .then(r => r.ok ? r.json() : [])
      .then(d => setCatalogCount(Array.isArray(d) ? d.length : 0))
      .catch(() => setCatalogCount(0))
  }, [store?.id, token])

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session: s } }) => {
      if (!s) { window.location.href = '/login'; return }
      if (s.user.user_metadata?.role !== 'owner') { window.location.href = '/'; return }
      setToken(s.access_token); setSession(s)
    })
  }, [])

  useEffect(() => {
    if (!token) return
    fetch('/api/business/mine', { headers: { Authorization: `Bearer ${token}` } })
      .then(r => { if (!r.ok) throw new Error('Store not found'); return r.json() })
      .then((data: any[]) => {
        setStores(data)
        if (data.length === 1) {
          setStore(data[0])
          api(`/deals?business_id=${data[0].id}`, token).then(setDeals).catch(() => {})
        }
        setLoading(false)
      })
      .catch(e => { setErr(e.message); setLoading(false) })
  }, [token])

  const selectStore = (biz: any) => {
    setStore(biz); setDeals([]); setTab('products')
    api(`/deals?business_id=${biz.id}`, token!).then(setDeals).catch(() => {})
  }

  const reload = () => {
    if (!store || !token) return
    api(`/deals?business_id=${store.id}`, token).then(setDeals).catch(() => {})
  }
  const del = async (id: string) => {
    if (!confirm('Delete this deal?')) return
    await api(`/deals/${id}`, token!, { method: 'DELETE' })
    reload()
  }

  if (loading) return <Spinner msg="Loading your store..." />
  if (err) return <NoStorePage session={session} />
  if (!store) return <StorePickerScreen stores={stores} session={session} onSelect={selectStore} />

  const ownerEvents = deals.filter((d: any) => d.category === 'event')
  const activeDeals = deals.filter((d: any) => d.category !== 'event')
  const active  = activeDeals.filter((d: any) => d.status === 'approved').length
  const pending = activeDeals.filter((d: any) => d.status !== 'approved').length

  const TABS: { key: Tab; label: string }[] = [
    { key: 'info',      label: 'Info' },
    { key: 'products',  label: `Products (${catalogCount})` },
    { key: 'deals',     label: `Deals (${activeDeals.length})` },
    { key: 'events',    label: `Events (${ownerEvents.length})` },
    { key: 'analytics', label: 'Analytics' },
  ]

  return (
    <div style={{ minHeight: '100vh', background: '#fdfaf6', overflowX: 'hidden', ...F }}>
      <style>{`
        .lk-pt-email { max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        @media (max-width: 700px) {
          .lk-pt-header { flex-wrap: wrap !important; gap: 8px !important; padding: 10px 14px !important; }
          .lk-pt-email { max-width: 110px; }
          .lk-pt-stats { grid-template-columns: repeat(2, 1fr) !important; }
          .lk-pt-tabs { overflow-x: auto !important; -webkit-overflow-scrolling: touch; scrollbar-width: none; }
          .lk-pt-tabs::-webkit-scrollbar { display: none; }
          .lk-pt-tabs button { flex: 0 0 auto !important; padding: 9px 14px !important; }
          .lk-pt-row { flex-wrap: wrap !important; row-gap: 8px !important; }
          .lk-pt-rowright { flex-wrap: wrap !important; justify-content: flex-end; row-gap: 6px !important; }
          .lk-pt-main { padding: 18px 12px !important; }
        }
      `}</style>
      {/* Header */}
      <header className="lk-pt-header" style={{ background: '#fff', borderBottom: '1px solid #e8d9c3', padding: '12px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', position: 'sticky', top: 0, zIndex: 50 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <a href="/" style={{ display: 'flex', alignItems: 'center', gap: 6, textDecoration: 'none' }}>
            <Image src="/beetroot-icon.png" alt="LiveKaart" width={26} height={26} style={{ objectFit: 'contain' }} />
            <span style={{ fontWeight: 800, fontSize: '1rem', color: '#2c1810', letterSpacing: '-0.03em' }}>LiveKaart</span>
          </a>
          <span style={{ color: '#e8d9c3', margin: '0 4px' }}>·</span>
          <span style={{ fontWeight: 700, fontSize: '0.95rem', color: '#6b1a32' }}>{store?.name}</span>
          {store?.verified && <span style={{ fontSize: '0.7rem', background: '#dcfce7', color: '#16a34a', padding: '2px 8px', borderRadius: 9999, fontWeight: 700 }}>Verified</span>}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span className="lk-pt-email" style={{ fontSize: '0.8rem', color: '#8b6e58' }}>{session?.user?.email}</span>
          <a href="/?shop=1"
            style={{ padding: '5px 14px', borderRadius: 9999, background: '#6b1a32', color: '#f0e6d6', textDecoration: 'none', fontSize: '0.8rem', fontWeight: 700 }}>
            Shop on LiveKaart
          </a>
          {stores.length > 1 && (
            <button onClick={() => setStore(null)}
              style={{ padding: '5px 14px', borderRadius: 9999, border: '1.5px solid #6b1a32', background: 'transparent', cursor: 'pointer', fontSize: '0.78rem', color: '#6b1a32', fontWeight: 700 }}>
              Switch Store
            </button>
          )}
          <button onClick={() => { supabase.auth.signOut(); window.location.href = '/' }}
            style={{ padding: '5px 14px', borderRadius: 9999, border: '1.5px solid #e8d9c3', background: 'transparent', cursor: 'pointer', fontSize: '0.8rem', color: '#8b6e58', fontWeight: 600 }}>
            Sign out
          </button>
        </div>
      </header>

      <div className="lk-pt-main" style={{ maxWidth: 920, margin: '0 auto', padding: '28px 20px' }}>
        {/* Store title + stats */}
        <div style={{ marginBottom: 24 }}>
          <h1 style={{ fontWeight: 900, fontSize: '1.7rem', color: '#2c1810', marginBottom: 3 }}>{store?.name}</h1>
          {store?.address && <p style={{ color: '#8b6e58', fontSize: '0.88rem' }}>{store.address}{store.city ? `, ${store.city}` : ''}</p>}
        </div>
        <div className="lk-pt-stats" style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 12, marginBottom: 28 }}>
          {[
            { label: 'Live Deals',  value: active,       color: '#16a34a' },
            { label: 'Pending',     value: pending,      color: '#d97706' },
            { label: 'Products',    value: catalogCount, color: '#2563eb' },
            { label: 'Total Posts', value: deals.length, color: '#6b1a32' },
          ].map(s => (
            <div key={s.label} style={{ background: '#fff', borderRadius: 14, padding: '18px 20px', border: '1px solid #e8d9c3', textAlign: 'center' }}>
              <div style={{ fontSize: '1.8rem', fontWeight: 900, color: s.color }}>{s.value}</div>
              <div style={{ fontSize: '0.75rem', color: '#8b6e58', marginTop: 3, fontWeight: 600 }}>{s.label}</div>
            </div>
          ))}
        </div>

        {/* Tabs */}
        <div className="lk-pt-tabs" style={{ display: 'flex', gap: 3, marginBottom: 24, background: '#f0e6d6', borderRadius: 14, padding: 4 }}>
          {TABS.map(t => (
            <button key={t.key} onClick={() => setTab(t.key)}
              style={{ flex: 1, padding: '9px 6px', borderRadius: 10, border: 'none', cursor: 'pointer', fontWeight: 700, fontSize: '0.82rem', whiteSpace: 'nowrap',
                background: tab === t.key ? '#6b1a32' : 'transparent',
                color:      tab === t.key ? '#f0e6d6' : '#8b6e58' }}>
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'info'      && <StoreInfoTab token={token!} store={store} session={session} onSaved={s => setStore(s)} />}
        {tab === 'products'  && <ProductsAdminTab token={token!} storeId={store.id} storeName={store?.name ?? ''} onCatalogCount={setCatalogCount} />}
        {tab === 'deals'     && <DealsSection items={activeDeals} token={token!} storeId={store.id} onDelete={del} onRefresh={reload} />}
        {tab === 'events'    && <OwnerEventsTab events={ownerEvents} token={token!} storeId={store.id} onDelete={del} onRefresh={reload} />}
        {tab === 'analytics' && <OwnerAnalyticsTab deals={deals} />}
      </div>
    </div>
  )
}

// A "product" is a deal with expiry > 180 days from now
function isProduct(d: any) {
  if (!d.expiry_date) return false
  return (new Date(d.expiry_date).getTime() - Date.now()) > 180 * 86400000
}

// ── Products tab with price scan ─────────────────────────────────────────────
type ScanRow = {
  extracted_name: string; new_price: number
  matched_product_id: string | null; matched_product_name: string | null
  current_price: number | null; category: string | null; match_confidence: number
  apply: boolean; edited_price: string
}

function ProductsAdminTab({ token, storeId, storeName, onCatalogCount }: { token: string; storeId: string; storeName: string; onCatalogCount?: (n: number) => void }) {
  const [importing,    setImporting]    = useState(false)
  const [reloadKey,    setReloadKey]    = useState(0)
  const [scanModal,    setScanModal]    = useState(false)
  const [scanLoading,  setScanLoading]  = useState(false)
  const [scanErr,      setScanErr]      = useState('')
  const [scanRows,     setScanRows]     = useState<ScanRow[]>([])
  const [scanApplying, setScanApplying] = useState(false)
  const [scanMsg,      setScanMsg]      = useState('')
  const scanFileRef = useRef<HTMLInputElement>(null)

  const runScan = async (file: File) => {
    setScanLoading(true); setScanErr(''); setScanRows([]); setScanMsg('')
    try {
      const reader = new FileReader()
      const base64 = await new Promise<string>((resolve, reject) => {
        reader.onload = e => resolve((e.target?.result as string).split(',')[1])
        reader.onerror = reject
        reader.readAsDataURL(file)
      })
      const res = await fetch('/api/business/price-scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'X-Store-Id': storeId },
        body: JSON.stringify({ image_base64: base64, image_type: file.type }),
      })
      const data = await res.json()
      if (!res.ok) { setScanErr(data.error || 'Scan failed'); return }
      setScanRows(data.results.map((r: any) => ({
        ...r, apply: !!r.matched_product_id, edited_price: r.new_price.toFixed(2),
      })))
    } catch (e: any) {
      setScanErr(e.message || 'Scan failed')
    } finally {
      setScanLoading(false)
    }
  }

  const applyScan = async () => {
    const toApply = scanRows.filter(r => r.apply && r.matched_product_id)
    if (!toApply.length) return
    setScanApplying(true); setScanMsg('')
    let ok = 0
    for (const row of toApply) {
      const res = await fetch(`/api/business/products/${row.matched_product_id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'X-Store-Id': storeId },
        body: JSON.stringify({ price: parseFloat(row.edited_price) }),
      })
      if (res.ok) ok++
    }
    setScanMsg(`Updated ${ok} of ${toApply.length} products`)
    setScanApplying(false)
    setReloadKey(k => k + 1)
  }

  if (importing) {
    return (
      <div>
        <button onClick={() => { setImporting(false); setReloadKey(k => k + 1) }}
          style={{ marginBottom: 16, background: 'none', border: 'none', cursor: 'pointer', color: '#6b1a32', fontWeight: 700, fontSize: '0.88rem' }}>
          &larr; Back to Products
        </button>
        <BulkUploadTab token={token} storeId={storeId} storeName={storeName} />
      </div>
    )
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, gap: 10, flexWrap: 'wrap' }}>
        <h2 style={{ fontWeight: 800, fontSize: '1.1rem', color: '#2c1810', margin: 0 }}>Products</h2>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button onClick={() => { setScanModal(true); setScanRows([]); setScanErr(''); setScanMsg('') }}
            style={{ padding: '8px 16px', borderRadius: 9999, border: '1.5px solid #9f1239', background: 'rgba(159,18,57,0.08)', color: '#9f1239', fontWeight: 700, fontSize: '0.82rem', cursor: 'pointer' }}>
            Update Prices from Photo
          </button>
          <button onClick={() => setImporting(true)}
            style={{ padding: '8px 16px', borderRadius: 9999, border: '1.5px solid #16a34a', background: 'rgba(22,163,74,0.08)', color: '#16a34a', fontWeight: 700, fontSize: '0.82rem', cursor: 'pointer' }}>
            Import Catalog
          </button>
        </div>
        <input ref={scanFileRef} type="file" accept="image/*" style={{ display: 'none' }}
          onChange={e => { if (e.target.files?.[0]) runScan(e.target.files[0]); e.target.value = '' }} />
      </div>

      <CatalogSection token={token} storeId={storeId} onCount={onCatalogCount} reloadKey={reloadKey} />

      {scanModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 60, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}
          onClick={() => { if (!scanApplying) setScanModal(false) }}>
          <div style={{ background: '#fff', border: '1px solid #e8d9c3', borderRadius: 18, padding: 28, width: '100%', maxWidth: 680, maxHeight: '90vh', overflowY: 'auto' }}
            onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
              <h2 style={{ fontWeight: 800, fontSize: '1.05rem', color: '#2c1810', margin: 0 }}>Update Prices from Photo</h2>
              <button onClick={() => setScanModal(false)} style={{ background: 'none', border: 'none', color: '#8b6e58', cursor: 'pointer', fontSize: '1.2rem', lineHeight: 1 }}>x</button>
            </div>

            {scanRows.length === 0 && (
              <div onClick={() => scanFileRef.current?.click()}
                style={{ border: '2px dashed #e8d9c3', borderRadius: 12, padding: '36px 20px', textAlign: 'center', cursor: scanLoading ? 'default' : 'pointer', background: '#fdfaf6' }}>
                {scanLoading ? (
                  <div style={{ color: '#8b6e58', fontSize: '0.9rem' }}>Reading prices from image...</div>
                ) : (
                  <>
                    <svg width="32" height="32" fill="none" stroke="#9f1239" strokeWidth="1.5" viewBox="0 0 24 24" style={{ margin: '0 auto 10px' }}>
                      <path d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" strokeLinecap="round" strokeLinejoin="round"/>
                      <circle cx="12" cy="13" r="3" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                    <div style={{ color: '#9f1239', fontWeight: 700, fontSize: '0.9rem', marginBottom: 4 }}>Click to upload a price board photo</div>
                    <div style={{ color: '#8b6e58', fontSize: '0.78rem' }}>Claude will read the prices and match them to your products</div>
                  </>
                )}
              </div>
            )}

            {scanErr && (
              <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, padding: '10px 14px', color: '#dc2626', fontSize: '0.82rem', marginTop: 12 }}>
                {scanErr}
                <button onClick={() => { setScanErr(''); setScanRows([]) }} style={{ marginLeft: 12, background: 'none', border: 'none', color: '#dc2626', cursor: 'pointer', textDecoration: 'underline', fontSize: '0.78rem' }}>Try again</button>
              </div>
            )}

            {scanRows.length > 0 && (
              <>
                <div style={{ marginBottom: 12, color: '#8b6e58', fontSize: '0.8rem' }}>
                  {scanRows.filter(r => r.matched_product_id).length} matched &bull; {scanRows.filter(r => !r.matched_product_id).length} unmatched
                  <span style={{ marginLeft: 12, color: '#b0967a', fontSize: '0.76rem' }}>Check the boxes and edit prices before applying.</span>
                </div>
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                    <thead>
                      <tr style={{ borderBottom: '2px solid #e8d9c3' }}>
                        <th style={{ textAlign: 'left', padding: '6px 8px', color: '#8b6e58', fontWeight: 600, width: 32 }}></th>
                        <th style={{ textAlign: 'left', padding: '6px 8px', color: '#8b6e58', fontWeight: 600 }}>Detected</th>
                        <th style={{ textAlign: 'left', padding: '6px 8px', color: '#8b6e58', fontWeight: 600 }}>Matched Product</th>
                        <th style={{ textAlign: 'right', padding: '6px 8px', color: '#8b6e58', fontWeight: 600 }}>Current</th>
                        <th style={{ textAlign: 'right', padding: '6px 8px', color: '#8b6e58', fontWeight: 600 }}>New Price</th>
                      </tr>
                    </thead>
                    <tbody>
                      {scanRows.map((row, i) => {
                        const isMatch = !!row.matched_product_id
                        const diff = isMatch && row.current_price != null ? parseFloat(row.edited_price) - row.current_price : 0
                        const rowBg = !isMatch ? 'transparent' : diff < -0.001 ? '#fff1f2' : diff > 0.001 ? '#fffbeb' : 'transparent'
                        const diffLabel = !isMatch ? null : diff < -0.001 ? `- $${Math.abs(diff).toFixed(2)}` : diff > 0.001 ? `+ $${diff.toFixed(2)}` : null
                        return (
                          <tr key={i} style={{ background: rowBg, borderBottom: '1px solid #f0e6d6' }}>
                            <td style={{ padding: '7px 8px' }}>
                              <input type="checkbox" checked={row.apply && isMatch} disabled={!isMatch}
                                onChange={e => setScanRows(rows => rows.map((r, j) => j === i ? { ...r, apply: e.target.checked } : r))} />
                            </td>
                            <td style={{ padding: '7px 8px', color: '#2c1810' }}>{row.extracted_name}</td>
                            <td style={{ padding: '7px 8px' }}>
                              {isMatch ? (
                                <span style={{ color: '#2c1810' }}>{row.matched_product_name}
                                  <span style={{ marginLeft: 6, color: '#b0967a', fontSize: '0.72rem' }}>{row.match_confidence}%</span>
                                </span>
                              ) : (
                                <span style={{ color: '#d9c9b5', fontStyle: 'italic' }}>no match</span>
                              )}
                            </td>
                            <td style={{ padding: '7px 8px', textAlign: 'right', color: '#8b6e58' }}>
                              {row.current_price != null ? `$${row.current_price.toFixed(2)}` : '—'}
                            </td>
                            <td style={{ padding: '7px 8px', textAlign: 'right' }}>
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 6 }}>
                                {diffLabel && <span style={{ fontSize: '0.7rem', color: diff < 0 ? '#dc2626' : '#d97706' }}>{diffLabel}</span>}
                                <input type="number" step="0.01" min="0" value={row.edited_price}
                                  onChange={e => setScanRows(rows => rows.map((r, j) => j === i ? { ...r, edited_price: e.target.value } : r))}
                                  style={{ width: 72, padding: '4px 8px', background: '#fdfaf6', border: '1px solid #e8d9c3', borderRadius: 6, color: '#2c1810', fontSize: '0.82rem', textAlign: 'right' }} />
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>

                {scanMsg && (
                  <div style={{ marginTop: 12, background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 8, padding: '9px 14px', color: '#16a34a', fontSize: '0.82rem' }}>
                    {scanMsg}
                  </div>
                )}

                <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 18 }}>
                  <button onClick={() => { setScanRows([]); setScanMsg('') }}
                    style={{ padding: '9px 18px', borderRadius: 9999, border: '1.5px solid #e8d9c3', background: 'transparent', cursor: 'pointer', fontWeight: 600, fontSize: '0.82rem', color: '#8b6e58' }}>
                    Scan Different Photo
                  </button>
                  <button onClick={applyScan}
                    disabled={scanApplying || !scanRows.some(r => r.apply && r.matched_product_id)}
                    style={{ padding: '9px 18px', borderRadius: 9999, border: 'none', background: '#9f1239', color: '#fff', fontWeight: 700, fontSize: '0.82rem', cursor: 'pointer', opacity: (scanApplying || !scanRows.some(r => r.apply && r.matched_product_id)) ? 0.5 : 1 }}>
                    {scanApplying ? 'Applying...' : `Apply ${scanRows.filter(r => r.apply && r.matched_product_id).length} Changes`}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

// ── Store catalog (products table — what shoppers see on the store page) ─────
function CatalogSection({ token, storeId, onCount, reloadKey = 0 }: { token: string; storeId: string; onCount?: (n: number) => void; reloadKey?: number }) {
  const [items,   setItems]   = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState<any>(null)
  const [adding,  setAdding]  = useState(false)
  const [catFilter, setCatFilter] = useState('')
  const [saving,  setSaving]  = useState(false)
  const [editErr, setEditErr] = useState('')

  const authHeaders = { Authorization: `Bearer ${token}`, 'X-Store-Id': storeId }

  const load = () => {
    setLoading(true)
    fetch('/api/business/products', { headers: authHeaders })
      .then(r => r.ok ? r.json() : [])
      .then(d => {
        const list = Array.isArray(d) ? d : []
        setItems(list)
        onCount?.(list.length)
      })
      .catch(() => setItems([]))
      .finally(() => setLoading(false))
  }
  useEffect(load, [storeId, reloadKey])

  const del = async (id: string) => {
    if (!confirm('Remove this item from your catalog?')) return
    await fetch(`/api/business/products/${id}`, { method: 'DELETE', headers: authHeaders })
    load()
  }

  const saveEdit = async () => {
    if (!editing) return
    if (!editing.id && (!editing.name.trim() || editing.price === '')) { setEditErr('Name and price are required'); return }
    setSaving(true); setEditErr('')
    try {
      const payload = {
        name: editing.name,
        price: editing.price === '' ? null : parseFloat(editing.price),
        unit: editing.unit || null,
        category: editing.category || 'Other',
        in_stock: editing.in_stock,
        brand: editing.brand || null,
      }
      const res = editing.id
        ? await fetch(`/api/business/products/${editing.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', ...authHeaders },
            body: JSON.stringify(payload),
          })
        : await fetch('/api/business/products', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...authHeaders },
            body: JSON.stringify(payload),
          })
      if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.error || res.statusText) }
      setEditing(null); load()
    } catch (e: any) { setEditErr(e.message || 'Save failed') }
    finally { setSaving(false) }
  }

  const categories = Array.from(new Set(items.map(p => p.category || 'Other'))).sort()
  const catOptions = Array.from(new Set([...Object.values(PRODUCT_CAT), ...categories])).sort()
  const visible = catFilter ? items.filter(p => (p.category || 'Other') === catFilter) : items
  const grouped = (catFilter ? [catFilter] : categories)
    .map(c => ({ category: c, rows: visible.filter(p => (p.category || 'Other') === c) }))
    .filter(g => g.rows.length)

  const openAdd = () => {
    setEditErr('')
    setEditing({ id: null, name: '', price: '', unit: '', brand: '', category: catFilter || catOptions[0] || 'Other', in_stock: true })
  }

  return (
    <div style={{ marginBottom: 28 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, gap: 10, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <h2 style={{ fontWeight: 700, color: '#2c1810', fontSize: '0.95rem', margin: 0 }}>{items.length} products</h2>
          <select value={catFilter} onChange={e => setCatFilter(e.target.value)}
            style={{ padding: '5px 10px', borderRadius: 9, border: '1.5px solid #e8d9c3', background: '#fff', fontSize: '0.8rem', color: '#6b1a32', fontWeight: 600 }}>
            <option value="">All categories</option>
            {categories.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={load} style={{ padding: '5px 14px', borderRadius: 9999, border: '1.5px solid #e8d9c3', background: '#fff', cursor: 'pointer', fontSize: '0.78rem', color: '#6b1a32', fontWeight: 600 }}>Refresh</button>
          <button onClick={openAdd} style={{ padding: '5px 16px', borderRadius: 9999, border: 'none', background: '#6b1a32', cursor: 'pointer', fontSize: '0.78rem', color: '#f0e6d6', fontWeight: 700 }}>+ Add Product</button>
        </div>
      </div>
      {loading ? (
        <div style={{ textAlign: 'center', padding: '30px 0', color: '#8b6e58', fontSize: '0.85rem' }}>Loading catalog...</div>
      ) : !items.length ? (
        <div style={{ textAlign: 'center', padding: '30px 0', color: '#8b6e58' }}>
          <p style={{ fontWeight: 600, maxWidth: 360, margin: '0 auto', lineHeight: 1.5, fontSize: '0.85rem' }}>
            No catalog items yet. These are the everyday items shoppers see on your store page — add one, or use Import Catalog to bulk-import a price list.
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {grouped.map(g => (
            <div key={g.category} style={{ background: '#fff', borderRadius: 14, border: '1px solid #e8d9c3', overflow: 'hidden' }}>
              <div style={{ padding: '12px 18px', background: '#fdfaf6', borderBottom: '1px solid #f0e6d6', display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontWeight: 800, fontSize: '0.8rem', color: '#2c1810', letterSpacing: '0.06em', textTransform: 'uppercase' }}>{g.category}</span>
                <span style={{ fontSize: '0.75rem', color: '#b0967a' }}>({g.rows.length})</span>
              </div>
              {g.rows.map((p, i) => (
                <div key={p.id} className="lk-pt-row" style={{ padding: '13px 18px', display: 'flex', alignItems: 'center', gap: 12, borderTop: i > 0 ? '1px solid #f7f0e6' : 'none' }}>
                  {p.photo_url && <img src={p.photo_url} alt={p.name} style={{ width: 44, height: 44, borderRadius: 8, objectFit: 'cover', flexShrink: 0 }} />}
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 700, color: '#2c1810', fontSize: '0.92rem' }}>{p.name}</div>
                    {p.brand && <div style={{ fontSize: '0.76rem', color: '#8b6e58', marginTop: 2 }}>{p.brand}</div>}
                  </div>
                  <div className="lk-pt-rowright" style={{ display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0 }}>
                    {p.unit && <span style={{ fontSize: '0.78rem', color: '#8b6e58' }}>{p.unit}</span>}
                    <span style={{ fontWeight: 800, color: '#6b1a32', minWidth: 56, textAlign: 'right' }}>{p.price != null ? `$${Number(p.price).toFixed(2)}` : '—'}</span>
                    <span style={{ fontSize: '0.72rem', fontWeight: 700, padding: '3px 10px', borderRadius: 9999, background: p.in_stock === false ? '#fef3c7' : '#dcfce7', color: p.in_stock === false ? '#d97706' : '#16a34a' }}>
                      {p.in_stock === false ? 'Out of stock' : 'In stock'}
                    </span>
                    <button onClick={() => { setEditErr(''); setEditing({ id: p.id, name: p.name, price: p.price != null ? String(p.price) : '', unit: p.unit ?? '', brand: p.brand ?? '', category: p.category ?? '', in_stock: p.in_stock !== false }) }}
                      style={{ padding: '5px 12px', borderRadius: 9999, border: '1.5px solid #e8d9c3', background: '#fff', cursor: 'pointer', fontSize: '0.78rem', color: '#6b1a32', fontWeight: 600 }}>
                      Edit
                    </button>
                    <button onClick={() => del(p.id)}
                      style={{ padding: '5px 12px', borderRadius: 9999, border: '1.5px solid #fee2e2', background: '#fff', cursor: 'pointer', fontSize: '0.78rem', color: '#ef4444', fontWeight: 600 }}>
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}

      {editing && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }} onClick={() => setEditing(null)}>
          <div style={{ background: '#fff', borderRadius: 18, padding: 28, width: '100%', maxWidth: 480, maxHeight: '90vh', overflowY: 'auto', ...F }} onClick={e => e.stopPropagation()}>
            <div style={{ fontWeight: 700, fontSize: '1.05rem', color: '#2c1810', marginBottom: 20 }}>{editing.id ? 'Edit Product' : 'Add Product'}</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <label style={{ fontSize: '0.8rem', fontWeight: 600, color: '#5a3e2b' }}>Name *
                <input value={editing.name} placeholder="e.g. Basmati Rice 10lb" onChange={e => setEditing((p: any) => ({ ...p, name: e.target.value }))}
                  style={{ display: 'block', width: '100%', marginTop: 5, padding: '9px 12px', border: '1.5px solid #e8d9c3', borderRadius: 9, fontSize: '0.9rem', outline: 'none', boxSizing: 'border-box' }} />
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <label style={{ fontSize: '0.8rem', fontWeight: 600, color: '#5a3e2b' }}>Price ($) *
                  <input type="number" step="0.01" min="0" value={editing.price} onChange={e => setEditing((p: any) => ({ ...p, price: e.target.value }))}
                    style={{ display: 'block', width: '100%', marginTop: 5, padding: '9px 12px', border: '1.5px solid #e8d9c3', borderRadius: 9, fontSize: '0.9rem', outline: 'none', boxSizing: 'border-box' }} />
                </label>
                <label style={{ fontSize: '0.8rem', fontWeight: 600, color: '#5a3e2b' }}>Unit
                  <input value={editing.unit} placeholder="e.g. 4 lb" onChange={e => setEditing((p: any) => ({ ...p, unit: e.target.value }))}
                    style={{ display: 'block', width: '100%', marginTop: 5, padding: '9px 12px', border: '1.5px solid #e8d9c3', borderRadius: 9, fontSize: '0.9rem', outline: 'none', boxSizing: 'border-box' }} />
                </label>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <label style={{ fontSize: '0.8rem', fontWeight: 600, color: '#5a3e2b' }}>Category
                  <select value={editing.category} onChange={e => setEditing((p: any) => ({ ...p, category: e.target.value }))}
                    style={{ display: 'block', width: '100%', marginTop: 5, padding: '9px 12px', border: '1.5px solid #e8d9c3', borderRadius: 9, fontSize: '0.9rem', outline: 'none', boxSizing: 'border-box', background: '#fff' }}>
                    {!catOptions.includes(editing.category) && editing.category && <option value={editing.category}>{editing.category}</option>}
                    {catOptions.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </label>
                <label style={{ fontSize: '0.8rem', fontWeight: 600, color: '#5a3e2b' }}>Brand
                  <input value={editing.brand ?? ''} placeholder="e.g. Laxmi" onChange={e => setEditing((p: any) => ({ ...p, brand: e.target.value }))}
                    style={{ display: 'block', width: '100%', marginTop: 5, padding: '9px 12px', border: '1.5px solid #e8d9c3', borderRadius: 9, fontSize: '0.9rem', outline: 'none', boxSizing: 'border-box' }} />
                </label>
              </div>
              <label style={{ fontSize: '0.85rem', fontWeight: 600, color: '#5a3e2b', display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                <input type="checkbox" checked={editing.in_stock} onChange={e => setEditing((p: any) => ({ ...p, in_stock: e.target.checked }))} />
                In stock
              </label>
              {editErr && <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, padding: '9px 12px', color: '#dc2626', fontSize: '0.8rem' }}>{editErr}</div>}
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 4 }}>
                <button onClick={() => setEditing(null)} disabled={saving}
                  style={{ padding: '9px 18px', borderRadius: 9999, border: '1.5px solid #e8d9c3', background: 'transparent', cursor: 'pointer', fontWeight: 600, fontSize: '0.82rem', color: '#8b6e58' }}>
                  Cancel
                </button>
                <button onClick={saveEdit} disabled={saving}
                  style={{ padding: '9px 18px', borderRadius: 9999, border: 'none', background: '#6b1a32', color: '#f0e6d6', fontWeight: 700, fontSize: '0.82rem', cursor: 'pointer', opacity: saving ? 0.6 : 1 }}>
                  {saving ? 'Saving...' : 'Save'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ── Deals tab: list + posting lives here ─────────────────────────────────────
function DealsSection({ items, token, storeId, onDelete, onRefresh }: { items: any[]; token: string; storeId: string; onDelete: (id: string) => void; onRefresh: () => void }) {
  const [mode, setMode] = useState<'list' | 'add' | 'flyer'>('list')

  const back = (
    <button onClick={() => setMode('list')}
      style={{ marginBottom: 16, background: 'none', border: 'none', cursor: 'pointer', color: '#6b1a32', fontWeight: 700, fontSize: '0.88rem' }}>
      &larr; Back to Deals
    </button>
  )

  if (mode === 'add') {
    return <div>{back}<DealForm token={token} storeId={storeId} expiryDays={7} label="Deal" onDone={() => { setMode('list'); onRefresh() }} /></div>
  }
  if (mode === 'flyer') {
    return <div>{back}<FlyerForm token={token} storeId={storeId} onDone={(n) => { alert(`${n} deals published!`); setMode('list'); onRefresh() }} /></div>
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, gap: 10, flexWrap: 'wrap' }}>
        <h2 style={{ fontWeight: 800, fontSize: '1.1rem', color: '#2c1810', margin: 0 }}>Deals</h2>
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={() => setMode('flyer')}
            style={{ padding: '8px 16px', borderRadius: 9999, border: '1.5px solid #9f1239', background: 'rgba(159,18,57,0.08)', color: '#9f1239', fontWeight: 700, fontSize: '0.82rem', cursor: 'pointer' }}>
            Scan Flyer
          </button>
          <button onClick={() => setMode('add')}
            style={{ padding: '8px 16px', borderRadius: 9999, border: 'none', background: '#6b1a32', color: '#f0e6d6', fontWeight: 700, fontSize: '0.82rem', cursor: 'pointer' }}>
            + Add Deal
          </button>
        </div>
      </div>
      <DealsTab items={items} token={token} onDelete={onDelete} onRefresh={onRefresh} label="Deals" emptyMsg="No deals yet. Add one or scan a flyer — sale prices bring shoppers in." />
    </div>
  )
}

// ── Deals / Products list ─────────────────────────────────────────────────────
function DealsTab({ items, token, onDelete, onRefresh, label, emptyMsg }: { items: any[]; token: string; onDelete: (id: string) => void; onRefresh: () => void; label: string; emptyMsg: string }) {
  const [editing, setEditing] = useState<any>(null)
  const [saving,  setSaving]  = useState(false)
  const [editErr, setEditErr] = useState('')

  const openEdit = (d: any) => {
    setEditErr('')
    setEditing({ id: d.id, title: d.title, price: d.price != null ? String(d.price) : '', category: d.category ?? '', description: d.description ?? '', expiry_date: d.expiry_date ? d.expiry_date.split('T')[0] : '' })
  }

  const saveEdit = async () => {
    if (!editing) return
    setSaving(true); setEditErr('')
    try {
      const form = new FormData()
      if (editing.title)       form.append('title',       editing.title)
      if (editing.price)       form.append('price',       editing.price)
      if (editing.category)    form.append('category',    editing.category)
      if (editing.description) form.append('description', editing.description)
      if (editing.expiry_date) form.append('expiry_date', editing.expiry_date)
      const res = await fetch(`${API}/deals/${editing.id}`, { method: 'PATCH', headers: { Authorization: `Bearer ${token}` }, body: form })
      if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.detail || res.statusText) }
      setEditing(null); onRefresh()
    } catch (e: any) { setEditErr(e.message || 'Save failed') }
    finally { setSaving(false) }
  }

  if (!items.length) return (
    <div style={{ textAlign: 'center', padding: '60px 0', color: '#8b6e58' }}>
      <p style={{ fontWeight: 600, maxWidth: 320, margin: '0 auto', lineHeight: 1.5 }}>{emptyMsg}</p>
    </div>
  )
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
        <h2 style={{ fontWeight: 700, color: '#2c1810', fontSize: '0.95rem' }}>{label} ({items.length})</h2>
        <button onClick={onRefresh} style={{ padding: '5px 14px', borderRadius: 9999, border: '1.5px solid #e8d9c3', background: '#fff', cursor: 'pointer', fontSize: '0.78rem', color: '#6b1a32', fontWeight: 600 }}>Refresh</button>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {items.map(d => (
          <div key={d.id} className="lk-pt-row" style={{ background: '#fff', borderRadius: 12, padding: '14px 18px', border: '1px solid #e8d9c3', display: 'flex', alignItems: 'center', gap: 12 }}>
            {d.photo_url && <img src={d.photo_url} alt={d.title} style={{ width: 52, height: 52, borderRadius: 8, objectFit: 'cover', flexShrink: 0 }} />}
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 700, color: '#2c1810', fontSize: '0.92rem', marginBottom: 4 }}>{d.title}</div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                {d.price != null && <span style={{ fontWeight: 800, color: '#6b1a32' }}>${Number(d.price).toFixed(2)}</span>}
                <span style={{ fontSize: '0.75rem', color: '#8b6e58', background: '#f0e6d6', padding: '2px 8px', borderRadius: 9999 }}>{d.category}</span>
                <span style={{ fontSize: '0.75rem', fontWeight: 700, color: d.status === 'approved' ? '#16a34a' : '#d97706' }}>
                  {d.status === 'approved' ? '● Live' : '○ Pending'}
                </span>
                <span style={{ fontSize: '0.72rem', color: '#bbb' }}>Exp: {new Date(d.expiry_date).toLocaleDateString()}</span>
              </div>
              {d.description && <p style={{ fontSize: '0.78rem', color: '#8b6e58', marginTop: 4, lineHeight: 1.4 }}>{d.description}</p>}
            </div>
            <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
              <button onClick={() => openEdit(d)}
                style={{ padding: '5px 12px', borderRadius: 9999, border: '1.5px solid #e8d9c3', background: '#fff', cursor: 'pointer', fontSize: '0.78rem', color: '#6b1a32', fontWeight: 600 }}>
                Edit
              </button>
              <button onClick={() => onDelete(d.id)}
                style={{ padding: '5px 12px', borderRadius: 9999, border: '1.5px solid #fee2e2', background: '#fff', cursor: 'pointer', fontSize: '0.78rem', color: '#ef4444', fontWeight: 600 }}>
                Delete
              </button>
            </div>
          </div>
        ))}
      </div>

      {editing && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }} onClick={() => setEditing(null)}>
          <div style={{ background: '#fff', borderRadius: 18, padding: 28, width: '100%', maxWidth: 480, maxHeight: '90vh', overflowY: 'auto', ...F }} onClick={e => e.stopPropagation()}>
            <div style={{ fontWeight: 700, fontSize: '1.05rem', color: '#2c1810', marginBottom: 20 }}>Edit Deal</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <label style={{ fontSize: '0.8rem', fontWeight: 600, color: '#5a3e2b' }}>Title
                <input value={editing.title} onChange={e => setEditing((p: any) => ({ ...p, title: e.target.value }))}
                  style={{ display: 'block', width: '100%', marginTop: 5, padding: '9px 12px', border: '1.5px solid #e8d9c3', borderRadius: 9, fontSize: '0.9rem', outline: 'none', boxSizing: 'border-box' }} />
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <label style={{ fontSize: '0.8rem', fontWeight: 600, color: '#5a3e2b' }}>Price ($)
                  <input type="number" step="0.01" value={editing.price} onChange={e => setEditing((p: any) => ({ ...p, price: e.target.value }))}
                    placeholder="0.00" style={{ display: 'block', width: '100%', marginTop: 5, padding: '9px 12px', border: '1.5px solid #e8d9c3', borderRadius: 9, fontSize: '0.9rem', outline: 'none', boxSizing: 'border-box' }} />
                </label>
                <label style={{ fontSize: '0.8rem', fontWeight: 600, color: '#5a3e2b' }}>Category
                  <select value={editing.category} onChange={e => setEditing((p: any) => ({ ...p, category: e.target.value }))}
                    style={{ display: 'block', width: '100%', marginTop: 5, padding: '9px 12px', border: '1.5px solid #e8d9c3', borderRadius: 9, fontSize: '0.9rem', outline: 'none', boxSizing: 'border-box', background: '#fff' }}>
                    {CATS.map(c => <option key={c.key} value={c.key}>{c.label}</option>)}
                  </select>
                </label>
              </div>
              <label style={{ fontSize: '0.8rem', fontWeight: 600, color: '#5a3e2b' }}>Expiry Date
                <input type="date" value={editing.expiry_date} onChange={e => setEditing((p: any) => ({ ...p, expiry_date: e.target.value }))}
                  style={{ display: 'block', width: '100%', marginTop: 5, padding: '9px 12px', border: '1.5px solid #e8d9c3', borderRadius: 9, fontSize: '0.9rem', outline: 'none', boxSizing: 'border-box' }} />
              </label>
              <label style={{ fontSize: '0.8rem', fontWeight: 600, color: '#5a3e2b' }}>Description
                <textarea value={editing.description} onChange={e => setEditing((p: any) => ({ ...p, description: e.target.value }))}
                  rows={3} placeholder="Optional"
                  style={{ display: 'block', width: '100%', marginTop: 5, padding: '9px 12px', border: '1.5px solid #e8d9c3', borderRadius: 9, fontSize: '0.9rem', outline: 'none', resize: 'vertical', boxSizing: 'border-box' }} />
              </label>
            </div>
            {editErr && <div style={{ marginTop: 12, padding: '9px 12px', background: '#fef2f2', border: '1px solid #fee2e2', borderRadius: 8, color: '#ef4444', fontSize: '0.8rem' }}>{editErr}</div>}
            <div style={{ display: 'flex', gap: 10, marginTop: 20 }}>
              <button onClick={() => setEditing(null)} style={{ flex: 1, padding: '11px', borderRadius: 10, border: '1.5px solid #e8d9c3', background: '#fff', color: '#8b6e58', fontWeight: 600, cursor: 'pointer', fontSize: '0.88rem' }}>Cancel</button>
              <button onClick={saveEdit} disabled={saving} style={{ flex: 2, padding: '11px', borderRadius: 10, border: 'none', background: '#6b1a32', color: '#fff', fontWeight: 700, cursor: saving ? 'not-allowed' : 'pointer', fontSize: '0.9rem', opacity: saving ? 0.7 : 1 }}>
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ── Post tab (deal + product + event + flyer) ─────────────────────────────────
function PostTab({ token, storeId, onDone }: { token: string; storeId: string; onDone: (tab: string) => void }) {
  const [mode, setMode] = useState<'deal'|'product'|'seasonal'|'event'|'flyer'>('deal')

  return (
    <div>
      {/* Sub-mode selector */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 10, marginBottom: 24 }}>
        {([
          { key: 'deal',     label: 'Weekly Deal',     desc: 'Sale price, expires soon' },
          { key: 'product',  label: 'Regular Product', desc: 'Always in stock price' },
          { key: 'seasonal', label: 'Seasonal Item',   desc: 'Mangoes, Diwali sweets, holiday items (~3 months)' },
          { key: 'event',    label: 'Store Event',     desc: 'Weekend sale, holiday special' },
          { key: 'flyer',    label: 'Scan Flyer',      desc: 'AI reads your whole flyer' },
        ] as const).map(m => (
          <button key={m.key} onClick={() => setMode(m.key)}
            style={{ padding: '14px 16px', borderRadius: 12, border: `2px solid ${mode === m.key ? '#6b1a32' : '#e8d9c3'}`, background: mode === m.key ? '#fff3ee' : '#fff', cursor: 'pointer', textAlign: 'left', transition: 'all 0.15s', width: '100%' }}>
            <div style={{ fontWeight: 700, fontSize: '0.88rem', color: '#2c1810', marginBottom: 3 }}>{m.label}</div>
            <div style={{ fontSize: '0.75rem', color: '#8b6e58', lineHeight: 1.4 }}>{m.desc}</div>
          </button>
        ))}
      </div>

      {mode === 'deal'     && <DealForm    token={token} storeId={storeId} expiryDays={7}   label="Weekly Deal"     onDone={() => onDone('deals')}    />}
      {mode === 'product'  && <DealForm    token={token} storeId={storeId} expiryDays={365} label="Regular Product" onDone={() => onDone('products')} isProduct />}
      {mode === 'seasonal' && <DealForm    token={token} storeId={storeId} expiryDays={90}  label="Seasonal Item"   onDone={() => onDone('deals')}    isSeasonal />}
      {mode === 'event'    && <EventForm   token={token} storeId={storeId} onDone={() => onDone('deals')} />}
      {mode === 'flyer'    && <FlyerForm   token={token} storeId={storeId} onDone={(n) => { alert(`${n} deals published!`); onDone('deals') }} />}
    </div>
  )
}

// ── Deal / Product form ───────────────────────────────────────────────────────
function DealForm({ token, storeId, expiryDays, label, onDone, isProduct, isSeasonal }: { token: string; storeId: string; expiryDays: number; label: string; onDone: () => void; isProduct?: boolean; isSeasonal?: boolean }) {
  const [title, setTitle] = useState(''); const [price, setPrice] = useState(''); const [cat, setCat] = useState('produce')
  const [exp, setExp] = useState(expiry(expiryDays)); const [desc, setDesc] = useState(''); const [saving, setSaving] = useState(false); const [msg, setMsg] = useState('')
  const [goLiveAt, setGoLiveAt] = useState('')
  const [photoFile,    setPhotoFile]    = useState<File | null>(null)
  const [photoPreview, setPhotoPreview] = useState<string | null>(null)
  const [adjustSrc,    setAdjustSrc]    = useState<string | null>(null)
  const photoRef = useRef<HTMLInputElement>(null)

  const pickPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    if (!f) return
    setAdjustSrc(URL.createObjectURL(f))
    e.target.value = ''
  }

  const submit = async () => {
    if (!title.trim()) { setMsg('Enter a name'); return }
    setSaving(true); setMsg('')
    try {
      if (isProduct) {
        // Regular products live in the store catalog (what shoppers browse);
        // the API syncs them into search automatically.
        let photo_url: string | null = null
        if (photoFile) {
          const path = `product-photos/${storeId}/${Date.now()}.jpg`
          const { error: upErr } = await supabase.storage.from('deal-photos').upload(path, photoFile, { contentType: 'image/jpeg' })
          if (!upErr) photo_url = supabase.storage.from('deal-photos').getPublicUrl(path).data.publicUrl
        }
        const res = await fetch('/api/business/products', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'X-Store-Id': storeId },
          body: JSON.stringify({
            name: title.trim(),
            category: PRODUCT_CAT[cat] ?? 'Other',
            price: price ? parseFloat(price) : null,
            description: desc || null,
            photo_url,
          }),
        })
        if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.error || 'Save failed') }
      } else {
        const form = new FormData()
        form.append('title', title.trim()); form.append('category', cat); form.append('expiry_date', exp)
        form.append('business_id', storeId)
        if (price)     form.append('price', price)
        if (desc)      form.append('description', desc)
        if (goLiveAt)  form.append('go_live_at', new Date(goLiveAt).toISOString())
        if (photoFile) form.append('photo', photoFile)
        await fetch(`${API}/deals`, { method: 'POST', body: form, headers: { Authorization: `Bearer ${token}` } })
      }
      setMsg(`${label} posted!`); setTitle(''); setPrice(''); setDesc(''); setPhotoFile(null); setPhotoPreview(null)
      setTimeout(onDone, 700)
    } catch (e: any) { setMsg(e.message || 'Error') } finally { setSaving(false) }
  }

  return (
    <>
      {adjustSrc && (
        <ImageAdjuster
          imageSrc={adjustSrc}
          aspect={1}
          allowFull
          onDone={(blob, url) => {
            setPhotoFile(new File([blob], 'photo.jpg', { type: 'image/jpeg' }))
            setPhotoPreview(url)
            setAdjustSrc(null)
          }}
          onCancel={() => setAdjustSrc(null)}
        />
      )}
      <div style={{ background: '#fff', borderRadius: 16, padding: 28, border: '1px solid #e8d9c3', maxWidth: 640, width: '100%', margin: '0 auto' }}>
        <h2 style={{ fontWeight: 800, fontSize: '1.1rem', color: '#2c1810', marginBottom: 20 }}>Post {label}</h2>
        {isProduct  && <div style={{ background: '#eff6ff', borderRadius: 10, padding: '10px 14px', marginBottom: 16, fontSize: '0.82rem', color: '#1d4ed8', fontWeight: 600 }}>Regular products stay listed for 1 year. Use this for items you always carry in stock.</div>}
        {isSeasonal && <div style={{ background: '#f0fdf4', borderRadius: 10, padding: '10px 14px', marginBottom: 16, fontSize: '0.82rem', color: '#3d4e2a', fontWeight: 600 }}>Seasonal items expire in ~3 months. Perfect for mangoes, Diwali sweets, holiday specials, or any limited-season product.</div>}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <Field label={isProduct ? 'Product Name *' : 'Item Name *'}><input value={title} onChange={e => setTitle(e.target.value)} placeholder={isProduct ? 'e.g. Basmati Rice 20lb' : 'e.g. Basmati Rice 20lb — $9.99'} style={IN} /></Field>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Field label="Price ($)"><input value={price} onChange={e => setPrice(e.target.value)} placeholder="9.99" type="number" style={IN} /></Field>
            <Field label={isProduct ? 'Update Date' : 'Expires'}><input value={exp} onChange={e => setExp(e.target.value)} type="date" style={IN} /></Field>
          </div>
          {!isProduct && (
            <Field label="Schedule — Go Live Date (optional)">
              <input value={goLiveAt} onChange={e => setGoLiveAt(e.target.value)} type="datetime-local"
                min={new Date().toISOString().slice(0,16)} style={IN} />
              {goLiveAt && <p style={{ fontSize: '0.72rem', color: '#8b6e58', marginTop: 4 }}>Deal will be hidden until {new Date(goLiveAt).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}.</p>}
            </Field>
          )}
          <Field label="Description"><textarea value={desc} onChange={e => setDesc(e.target.value)} placeholder="Extra details..." style={{ ...IN, height: 70, resize: 'none' }} /></Field>
          <Field label="Category">
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {CATS.map(c => <button key={c.key} onClick={() => setCat(c.key)}
                style={{ padding: '5px 12px', borderRadius: 9999, border: 'none', cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600, background: cat === c.key ? '#6b1a32' : '#f0e6d6', color: cat === c.key ? '#f0e6d6' : '#6b1a32' }}>{c.label}</button>)}
            </div>
          </Field>

          {/* Photo upload */}
          <Field label="Item Photo (optional)">
            <input ref={photoRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={pickPhoto} />
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              {photoPreview ? (
                <div style={{ position: 'relative', width: 80, height: 80, borderRadius: 10, overflow: 'hidden', border: '1px solid #e8d9c3', flexShrink: 0 }}>
                  <img src={photoPreview} alt="preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  <button onClick={() => { setPhotoFile(null); setPhotoPreview(null) }}
                    style={{ position: 'absolute', top: 2, right: 2, width: 18, height: 18, borderRadius: '50%', background: 'rgba(0,0,0,0.55)', border: 'none', cursor: 'pointer', color: '#fff', fontSize: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', lineHeight: 1 }}>
                    x
                  </button>
                </div>
              ) : (
                <div onClick={() => photoRef.current?.click()} style={{ width: 80, height: 80, borderRadius: 10, border: '1.5px dashed #d9c9b5', background: '#fdfaf6', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, cursor: 'pointer' }}>
                  <svg width="24" height="24" fill="none" stroke="#b09880" strokeWidth="1.5" viewBox="0 0 24 24"><path d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" strokeLinecap="round" strokeLinejoin="round"/><path d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" strokeLinecap="round" strokeLinejoin="round"/></svg>
                </div>
              )}
              <div>
                <button onClick={() => photoRef.current?.click()}
                  style={{ padding: '8px 16px', borderRadius: 9, border: '1.5px solid #6b1a32', background: '#fff', color: '#6b1a32', fontWeight: 700, fontSize: '0.82rem', cursor: 'pointer', display: 'block', marginBottom: 5 }}>
                  {photoPreview ? 'Change photo' : 'Add photo'}
                </button>
                <p style={{ fontSize: '0.72rem', color: '#8b6e58', margin: 0 }}>Tap to pick. Drag, zoom, and crop after selecting.</p>
              </div>
            </div>
          </Field>

          {msg && <p style={{ fontSize: '0.85rem', color: msg.includes('!') ? '#16a34a' : '#ef4444', fontWeight: 600 }}>{msg}</p>}
          <Btn label={saving ? 'Posting...' : `Post ${label}`} onClick={submit} disabled={saving} />
        </div>
      </div>
    </>
  )
}

// ── Owner Events tab ─────────────────────────────────────────────────────────
function OwnerEventsTab({ events, token, storeId, onDelete, onRefresh }: { events: any[]; token: string; storeId: string; onDelete: (id: string) => void; onRefresh: () => void }) {
  const [posting, setPosting] = useState(false)

  const parseDate = (ev: any) => {
    const m = (ev.description ?? '').match(/^(\d{4}-\d{2}-\d{2})/)
    if (m) return new Date(m[1]).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
    return ev.expiry_date ?? ''
  }

  if (posting) {
    return (
      <div>
        <button onClick={() => setPosting(false)}
          style={{ marginBottom: 16, background: 'none', border: 'none', cursor: 'pointer', color: '#6b1a32', fontWeight: 700, fontSize: '0.88rem' }}>
          &larr; Back to Events
        </button>
        <EventForm token={token} storeId={storeId} onDone={() => { setPosting(false); onRefresh() }} />
      </div>
    )
  }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
        <div>
          <h2 style={{ fontWeight: 800, fontSize: '1.1rem', color: '#2c1810', margin: 0 }}>Store Events</h2>
          <p style={{ color: '#8b6e58', fontSize: '0.82rem', margin: '4px 0 0' }}>Events, sales, and specials hosted at your store</p>
        </div>
        <button onClick={() => setPosting(true)}
          style={{ background: '#6b1a32', color: '#fff', border: 'none', borderRadius: 10, padding: '10px 18px', fontWeight: 700, fontSize: '0.85rem', cursor: 'pointer' }}>
          + Post Event
        </button>
      </div>

      {events.length === 0 ? (
        <div style={{ background: '#fff', borderRadius: 16, padding: 40, border: '1px solid #e8d9c3', textAlign: 'center' }}>
          <p style={{ fontWeight: 800, fontSize: '1rem', color: '#2c1810', margin: '0 0 6px' }}>No events posted yet</p>
          <p style={{ color: '#8b6e58', fontSize: '0.85rem', margin: '0 0 20px' }}>Post weekend sales, holiday specials, tastings, or community events.</p>
          <button onClick={() => setPosting(true)}
            style={{ background: '#6b1a32', color: '#fff', border: 'none', borderRadius: 10, padding: '10px 20px', fontWeight: 700, fontSize: '0.85rem', cursor: 'pointer' }}>
            Post Your First Event
          </button>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {events.map(ev => (
            <div key={ev.id} style={{ background: '#fff', borderRadius: 14, padding: '16px 18px', border: '1px solid #e8d9c3', display: 'flex', alignItems: 'center', gap: 14 }}>
              {ev.photo_url
                ? <img src={ev.photo_url} alt="" style={{ width: 56, height: 56, borderRadius: 10, objectFit: 'cover', flexShrink: 0 }} />
                : <div style={{ width: 56, height: 56, borderRadius: 10, background: '#f0e6d6', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <svg width="22" height="22" fill="none" stroke="#6b1a32" strokeWidth="1.5" viewBox="0 0 24 24"><path d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" strokeLinecap="round" strokeLinejoin="round"/></svg>
                  </div>
              }
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ fontWeight: 700, fontSize: '0.92rem', color: '#2c1810', margin: '0 0 3px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{ev.title}</p>
                <p style={{ fontSize: '0.78rem', color: '#8b6e58', margin: 0 }}>{parseDate(ev)}</p>
              </div>
              <span style={{ fontSize: 11, padding: '3px 9px', borderRadius: 9999, fontWeight: 700, flexShrink: 0,
                background: ev.status === 'approved' ? 'rgba(22,163,74,0.1)' : 'rgba(217,119,6,0.1)',
                color: ev.status === 'approved' ? '#16a34a' : '#d97706' }}>
                {ev.status}
              </span>
              <button onClick={() => onDelete(ev.id)}
                style={{ padding: '6px 12px', background: 'rgba(220,38,38,0.08)', border: '1px solid rgba(220,38,38,0.2)', borderRadius: 8, color: '#dc2626', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer', flexShrink: 0 }}>
                Delete
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ── Event form ────────────────────────────────────────────────────────────────
function EventForm({ token, storeId, onDone }: { token: string; storeId: string; onDone: () => void }) {
  const today = new Date().toISOString().split('T')[0]
  const [title,     setTitle]     = useState('')
  const [desc,      setDesc]      = useState('')
  const [startDate, setStartDate] = useState(today)
  const [startTime, setStartTime] = useState('10:00')
  const [endDate,   setEndDate]   = useState(today)
  const [endTime,   setEndTime]   = useState('21:00')
  const [photoFile,    setPhotoFile]    = useState<File | null>(null)
  const [photoPreview, setPhotoPreview] = useState<string | null>(null)
  const [adjustSrc,    setAdjustSrc]    = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [msg,    setMsg]    = useState('')
  const photoRef = useRef<HTMLInputElement>(null)

  const pickPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; if (!f) return
    setAdjustSrc(URL.createObjectURL(f)); e.target.value = ''
  }

  const submit = async () => {
    if (!title.trim()) { setMsg('Enter an event name'); return }
    if (endDate < startDate) { setMsg('End date must be after start date'); return }
    setSaving(true); setMsg('')
    try {
      const timeline = `${startDate} ${startTime} – ${endDate} ${endTime}`
      const fullDesc = desc.trim() ? `${timeline}\n${desc.trim()}` : timeline
      const form = new FormData()
      form.append('title', title.trim())
      form.append('category', 'event')
      form.append('expiry_date', endDate)
      form.append('description', fullDesc)
      form.append('business_id', storeId)
      if (photoFile) form.append('photo', photoFile)
      await fetch(`${API}/deals`, { method: 'POST', body: form, headers: { Authorization: `Bearer ${token}` } })
      setMsg('Event posted!'); setTimeout(onDone, 700)
    } catch (e: any) { setMsg(e.message || 'Error') } finally { setSaving(false) }
  }

  return (
    <>
      {adjustSrc && (
        <ImageAdjuster
          imageSrc={adjustSrc}
          aspect={4/3}
          onDone={(blob, url) => {
            setPhotoFile(new File([blob], 'event.jpg', { type: 'image/jpeg' }))
            setPhotoPreview(url)
            setAdjustSrc(null)
          }}
          onCancel={() => setAdjustSrc(null)}
        />
      )}
      <div style={{ background: '#fff', borderRadius: 16, padding: 28, border: '1px solid #e8d9c3', maxWidth: 640, width: '100%', margin: '0 auto' }}>
        <h2 style={{ fontWeight: 800, fontSize: '1.1rem', color: '#2c1810', marginBottom: 6 }}>Post Store Event</h2>
        <p style={{ color: '#8b6e58', fontSize: '0.85rem', marginBottom: 20 }}>Weekend sales, holiday specials, community events.</p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <Field label="Event Name *">
            <input value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Weekend Mango Festival, Eid Sale" style={IN} />
          </Field>

          {/* Start */}
          <div>
            <p style={{ fontSize: '0.82rem', fontWeight: 700, color: '#2c1810', marginBottom: 8 }}>Start</p>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <Field label="Date"><input value={startDate} onChange={e => { setStartDate(e.target.value); if (endDate < e.target.value) setEndDate(e.target.value) }} type="date" style={IN} /></Field>
              <Field label="Time"><input value={startTime} onChange={e => setStartTime(e.target.value)} type="time" style={IN} /></Field>
            </div>
          </div>

          {/* End */}
          <div>
            <p style={{ fontSize: '0.82rem', fontWeight: 700, color: '#2c1810', marginBottom: 8 }}>End</p>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <Field label="Date"><input value={endDate} onChange={e => setEndDate(e.target.value)} type="date" min={startDate} style={IN} /></Field>
              <Field label="Time"><input value={endTime} onChange={e => setEndTime(e.target.value)} type="time" style={IN} /></Field>
            </div>
          </div>

          <Field label="Details (optional)">
            <textarea value={desc} onChange={e => setDesc(e.target.value)} placeholder="What's happening? Any deals, entry fee, or conditions?" style={{ ...IN, height: 80, resize: 'none' }} />
          </Field>

          {/* Photo */}
          <Field label="Event Photo (optional)">
            <input ref={photoRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={pickPhoto} />
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              {photoPreview ? (
                <div style={{ position: 'relative', width: 80, height: 80, borderRadius: 10, overflow: 'hidden', border: '1px solid #e8d9c3', flexShrink: 0 }}>
                  <img src={photoPreview} alt="preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  <button onClick={() => { setPhotoFile(null); setPhotoPreview(null) }}
                    style={{ position: 'absolute', top: 2, right: 2, width: 18, height: 18, borderRadius: '50%', background: 'rgba(0,0,0,0.55)', border: 'none', cursor: 'pointer', color: '#fff', fontSize: 12, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>x</button>
                </div>
              ) : (
                <div onClick={() => photoRef.current?.click()} style={{ width: 80, height: 80, borderRadius: 10, border: '1.5px dashed #d9c9b5', background: '#fdfaf6', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, cursor: 'pointer' }}>
                  <svg width="24" height="24" fill="none" stroke="#b09880" strokeWidth="1.5" viewBox="0 0 24 24"><path d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" strokeLinecap="round" strokeLinejoin="round"/><path d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" strokeLinecap="round" strokeLinejoin="round"/></svg>
                </div>
              )}
              <button onClick={() => photoRef.current?.click()}
                style={{ padding: '8px 16px', borderRadius: 9, border: '1.5px solid #6b1a32', background: '#fff', color: '#6b1a32', fontWeight: 700, fontSize: '0.82rem', cursor: 'pointer' }}>
                {photoPreview ? 'Change photo' : 'Add photo'}
              </button>
            </div>
          </Field>

          {msg && <p style={{ fontSize: '0.85rem', color: msg.includes('!') ? '#16a34a' : '#ef4444', fontWeight: 600 }}>{msg}</p>}
          <Btn label={saving ? 'Posting...' : 'Post Event'} onClick={submit} disabled={saving} />
        </div>
      </div>
    </>
  )
}

// ── Flyer scanner ─────────────────────────────────────────────────────────────
function FlyerForm({ token, storeId, onDone }: { token: string; storeId: string; onDone: (n: number) => void }) {
  const [step, setStep]     = useState<'pick'|'scanning'|'review'>('pick')
  const [items, setItems]   = useState<any[]>([])
  const [saving, setSaving] = useState(false)
  const [prev, setPrev]     = useState<string|null>(null)
  const ref = useRef<HTMLInputElement>(null)

  const scan = async (file: File) => {
    setPrev(URL.createObjectURL(file)); setStep('scanning')
    try {
      const form = new FormData(); form.append('file', file)
      const res = await fetch(`${API}/deals/parse-photo`, { method: 'POST', body: form, headers: { Authorization: `Bearer ${token}` } })
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail || 'Scan failed')
      setItems((Array.isArray(data) ? data : data.deals || []).map((p: any, i: number) => ({ ...p, _key: String(i), expiry_date: expiry(7), _keep: true })))
      setStep('review')
    } catch (e: any) { alert(e.message || 'Scan failed'); setStep('pick') }
  }

  const publish = async () => {
    const kept = items.filter(i => i._keep && i.title?.trim())
    if (!kept.length) { alert('Select at least one'); return }
    setSaving(true)
    try {
      const res = await fetch(`${API}/deals/batch-upsert?business_id=${storeId}`, {
        method: 'POST', body: JSON.stringify(kept.map(i => ({ title: i.title.trim(), price: i.price ?? null, category: i.category || 'other', description: i.description ?? null, expiry_date: i.expiry_date }))),
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      })
      const data = await res.json()
      setStep('pick'); setItems([]); setPrev(null); onDone(data.created || kept.length)
    } catch (e: any) { alert(e.message || 'Error') } finally { setSaving(false) }
  }

  if (step === 'pick') return (
    <div>
      <div onClick={() => ref.current?.click()}
        style={{ background: '#fff', borderRadius: 16, padding: 48, border: '2px dashed #e8d9c3', textAlign: 'center', cursor: 'pointer' }}>
        <div style={{ fontSize: '3rem', marginBottom: 14 }}>📷</div>
        <p style={{ fontWeight: 700, color: '#2c1810', marginBottom: 4 }}>Upload your store flyer or price sheet</p>
        <p style={{ fontSize: '0.85rem', color: '#8b6e58', marginBottom: 16 }}>AI reads every price and creates deals automatically</p>
        <Btn label="Choose Photo" onClick={() => ref.current?.click()} />
      </div>
      <input ref={ref} type="file" accept="image/*" style={{ display: 'none' }} onChange={e => { if (e.target.files?.[0]) scan(e.target.files[0]) }} />
    </div>
  )

  if (step === 'scanning') return (
    <div style={{ textAlign: 'center', padding: '60px 0' }}>
      {prev && <img src={prev} alt="flyer" style={{ width: 200, borderRadius: 12, marginBottom: 20, objectFit: 'cover' }} />}
      <Spinner msg="AI is reading every deal... (10–20 sec)" />
    </div>
  )

  return (
    <div>
      <div style={{ background: '#fff3ee', borderRadius: 12, padding: '12px 16px', marginBottom: 14, fontSize: '0.85rem', color: '#6b1a32', fontWeight: 600 }}>
        {items.length} deals found — uncheck any you don't want.
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
        {items.map(item => (
          <div key={item._key} onClick={() => setItems(p => p.map(i => i._key === item._key ? { ...i, _keep: !i._keep } : i))}
            style={{ background: '#fff', borderRadius: 12, padding: '12px 16px', border: `1.5px solid ${item._keep ? '#6b1a32' : '#e8d9c3'}`, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 12, opacity: item._keep ? 1 : 0.45 }}>
            <div style={{ width: 20, height: 20, borderRadius: 5, border: `2px solid ${item._keep ? '#6b1a32' : '#e8d9c3'}`, background: item._keep ? '#6b1a32' : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              {item._keep && <svg width="11" height="11" fill="none" stroke="#fff" strokeWidth="2.5" viewBox="0 0 24 24"><path d="M20 6L9 17l-5-5" strokeLinecap="round" /></svg>}
            </div>
            <div style={{ flex: 1 }}>
              <span style={{ fontWeight: 700, color: '#2c1810', fontSize: '0.9rem' }}>{item.title}</span>
              {item.price != null && <span style={{ marginLeft: 10, fontWeight: 800, color: '#6b1a32' }}>${Number(item.price).toFixed(2)}</span>}
              <span style={{ marginLeft: 8, fontSize: '0.75rem', color: '#8b6e58', background: '#f0e6d6', padding: '2px 8px', borderRadius: 9999 }}>{item.category}</span>
            </div>
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 10 }}>
        <button onClick={() => { setStep('pick'); setItems([]); setPrev(null) }} style={{ flex: 1, padding: '12px 0', borderRadius: 12, border: '1.5px solid #e8d9c3', background: '#fff', cursor: 'pointer', fontWeight: 700, color: '#8b6e58' }}>Start Over</button>
        <Btn label={saving ? 'Publishing...' : `Publish ${items.filter(i => i._keep).length} Deals`} onClick={publish} disabled={saving} style={{ flex: 2 }} />
      </div>
    </div>
  )
}

// ── Photos / Gallery ──────────────────────────────────────────────────────────
function PhotosTab({ token, store }: { token: string; store: any }) {
  const [photos,     setPhotos]     = useState<{ url: string; path: string }[]>([])
  const [uploading,  setUploading]  = useState(false)
  const [err,        setErr]        = useState('')
  const [adjustSrc,  setAdjustSrc]  = useState<string | null>(null)
  const ref = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!store?.id) return
    fetch(`/api/business/store-photo?store_id=${store.id}`, {
      headers: { Authorization: `Bearer ${token}` },
    }).then(r => r.ok ? r.json() : { photos: [] }).then(d => {
      if (d.photos) setPhotos(d.photos)
    })
  }, [store?.id])

  const upload = async (file: File) => {
    setUploading(true); setErr('')
    const form = new FormData(); form.append('file', file)
    const res = await fetch('/api/business/store-photo', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'X-Store-Id': store.id },
      body: form,
    })
    const data = await res.json()
    if (!res.ok) { setErr(data.error || 'Upload failed'); setUploading(false); return }
    setPhotos(p => [...p, { url: data.url, path: data.path }])
    setUploading(false)
  }

  const remove = async (photo: { url: string; path: string }) => {
    if (!confirm('Delete photo?')) return
    await fetch('/api/business/store-photo', {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'X-Store-Id': store.id },
      body: JSON.stringify({ path: photo.path }),
    })
    setPhotos(p => p.filter(x => x.path !== photo.path))
  }

  return (
    <>
      {adjustSrc && (
        <ImageAdjuster
          imageSrc={adjustSrc}
          aspect={4 / 3}
          allowFull
          onDone={(blob, _url) => {
            setAdjustSrc(null)
            upload(new File([blob], 'photo.jpg', { type: 'image/jpeg' }))
          }}
          onCancel={() => setAdjustSrc(null)}
        />
      )}
      <div>
        {/* Info banner */}
        <div style={{ background: '#fdf4e7', border: '1px solid #e8d9c3', borderRadius: 12, padding: '12px 16px', marginBottom: 18, display: 'flex', gap: 12, alignItems: 'flex-start' }}>
          <div style={{ flex: 1 }}>
            <p style={{ fontWeight: 700, color: '#2c1810', fontSize: '0.88rem', margin: '0 0 3px' }}>Store Photo Gallery</p>
            <p style={{ color: '#8b6e58', fontSize: '0.8rem', margin: 0 }}>
              These photos show on your public store page that shoppers see when they tap your store. Upload photos of your shelves, products, specials, and anything that helps customers know what to expect.
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 14 }}>
          <button onClick={() => ref.current?.click()} disabled={uploading}
            style={{ padding: '10px 22px', borderRadius: 12, border: 'none', background: '#6b1a32', color: '#f0e6d6', cursor: uploading ? 'not-allowed' : 'pointer', fontWeight: 700, fontSize: '0.85rem', opacity: uploading ? 0.7 : 1 }}>
            {uploading ? 'Uploading...' : '+ Upload Photo'}
          </button>
          <input ref={ref} type="file" accept="image/*" style={{ display: 'none' }}
            onChange={e => { const f = e.target.files?.[0]; if (f) { setAdjustSrc(URL.createObjectURL(f)); e.target.value = '' } }} />
        </div>

        {err && <p style={{ color: '#ef4444', fontSize: '0.85rem', marginBottom: 12, fontWeight: 600 }}>{err}</p>}

        {!photos.length ? (
          <div onClick={() => ref.current?.click()} style={{ borderRadius: 16, border: '2px dashed #e8d9c3', padding: '50px 20px', textAlign: 'center', cursor: 'pointer', background: '#fff' }}>
            <p style={{ fontWeight: 700, color: '#2c1810', marginBottom: 4 }}>No photos yet</p>
            <p style={{ fontSize: '0.85rem', color: '#8b6e58', margin: '0 0 16px' }}>Tap to upload your first photo</p>
            <span style={{ display: 'inline-block', padding: '10px 24px', borderRadius: 10, background: '#6b1a32', color: '#f0e6d6', fontSize: '0.85rem', fontWeight: 700 }}>+ Upload Photo</span>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 12 }}>
            {photos.map(photo => (
              <div key={photo.path} style={{ position: 'relative', borderRadius: 12, overflow: 'hidden', aspectRatio: '1', background: '#f0e6d6' }}>
                <img src={photo.url} alt="Store photo" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                <button onClick={() => remove(photo)}
                  style={{ position: 'absolute', top: 6, right: 6, width: 28, height: 28, borderRadius: '50%', background: 'rgba(0,0,0,0.65)', border: 'none', cursor: 'pointer', color: '#fff', fontSize: 15, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700 }}>
                  x
                </button>
              </div>
            ))}
            <div onClick={() => ref.current?.click()}
              style={{ borderRadius: 12, border: '2px dashed #e8d9c3', aspectRatio: '1', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', background: '#fff', flexDirection: 'column', gap: 6 }}>
              <span style={{ fontSize: '1.6rem', color: '#8b6e58', lineHeight: 1 }}>+</span>
              <span style={{ fontSize: '0.78rem', color: '#8b6e58', fontWeight: 600 }}>Add Photo</span>
            </div>
          </div>
        )}
      </div>
    </>
  )
}

// ── Store Info / Settings ─────────────────────────────────────────────────────
function StoreInfoTab({ token, store, session, onSaved }: { token: string; store: any; session: any; onSaved: (s: any) => void }) {
  const meta = session?.user?.user_metadata || {}
  const [name,    setName]    = useState(store?.name    || '')
  const [address, setAddress] = useState(store?.address || '')
  const [city,    setCity]    = useState(store?.city    || '')
  const [phone,   setPhone]   = useState(meta.store_phone   || '')
  const [website, setWebsite] = useState(meta.store_website || '')
  const [desc,    setDesc]    = useState(meta.store_desc    || '')
  const [hours,   setHours]   = useState<Record<string, { open: string; close: string; closed: boolean }>>(
    meta.store_hours || Object.fromEntries(DAYS.map(d => [d, { open: '9:00 AM', close: '9:00 PM', closed: false }]))
  )
  const [logoUrl,       setLogoUrl]       = useState(store?.logo_url || '')
  const [logoAdjustSrc, setLogoAdjustSrc] = useState<string | null>(null)
  const [logoUploading, setLogoUploading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [msg,    setMsg]    = useState('')
  const logoInputRef = useRef<HTMLInputElement>(null)

  const uploadLogo = async (file: File) => {
    if (!store?.id) return
    setLogoUploading(true)
    try {
      const ext  = file.name.split('.').pop() || 'jpg'
      const path = `store-logos/${store.id}/logo.${ext}`
      const { error } = await supabase.storage.from('deal-photos').upload(path, file, { upsert: true, contentType: file.type })
      if (error) throw error
      const { data: { publicUrl } } = supabase.storage.from('deal-photos').getPublicUrl(path)
      // Save logo_url to business record
      const biz = await api('/businesses/mine', token, {
        method: 'PATCH', body: JSON.stringify({ name, address, city, logo_url: publicUrl }),
        headers: { 'Content-Type': 'application/json' },
      })
      setLogoUrl(publicUrl)
      onSaved(biz)
      setMsg('Logo uploaded!')
    } catch (e: any) { setMsg(e.message || 'Upload failed') } finally { setLogoUploading(false) }
  }

  const save = async () => {
    setSaving(true); setMsg('')
    try {
      // Auto-geocode address so distance shows correctly on the homepage
      let lat: number | undefined
      let lng: number | undefined
      const fullAddress = [address.trim(), city.trim()].filter(Boolean).join(', ')
      if (fullAddress) {
        try {
          const geoResp = await fetch(
            `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(fullAddress + ', USA')}`,
            { headers: { 'User-Agent': 'LiveKaart/1.0' } }
          )
          const geoData = await geoResp.json()
          if (geoData.length > 0) {
            lat = parseFloat(geoData[0].lat)
            lng = parseFloat(geoData[0].lon)
          }
        } catch {} // geocoding failure is non-fatal
      }

      const patchData: Record<string, unknown> = { name, address, city }
      if (lat !== undefined) { patchData.latitude = lat; patchData.longitude = lng }

      const biz = await api('/businesses/mine', token, {
        method: 'PATCH', body: JSON.stringify(patchData),
        headers: { 'Content-Type': 'application/json' },
      })
      await supabase.auth.updateUser({ data: { store_phone: phone, store_website: website, store_desc: desc, store_hours: hours } })
      onSaved(biz); setMsg('Store info saved!')
    } catch (e: any) { setMsg(e.message || 'Error saving') } finally { setSaving(false) }
  }

  return (
    <>
      {logoAdjustSrc && (
        <ImageAdjuster
          imageSrc={logoAdjustSrc}
          aspect={1}
          allowFull
          onDone={(blob, _url) => {
            setLogoAdjustSrc(null)
            uploadLogo(new File([blob], 'logo.jpg', { type: 'image/jpeg' }))
          }}
          onCancel={() => setLogoAdjustSrc(null)}
        />
      )}
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, maxWidth: 620 }}>

      {/* Logo upload */}
      <Section title="Store Logo">
        <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
          {/* Preview */}
          <div style={{ width: 88, height: 88, borderRadius: 18, border: '2px solid #e8d9c3', background: '#fdfaf6', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', flexShrink: 0 }}>
            {logoUrl
              ? <img src={logoUrl} alt="Store logo" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              : <span style={{ fontSize: '2rem', color: '#d9c9b5' }}>?</span>
            }
          </div>
          <div>
            <p style={{ fontSize: '0.85rem', color: '#2c1810', fontWeight: 700, marginBottom: 6 }}>
              {logoUrl ? 'Your logo is live on the store listing' : 'No logo uploaded yet'}
            </p>
            <p style={{ fontSize: '0.75rem', color: '#8b6e58', marginBottom: 12, lineHeight: 1.5 }}>
              Upload your store logo. It appears on the LiveKaart store listing for shoppers to recognize you.
            </p>
            <input
              ref={logoInputRef}
              type="file"
              accept="image/*"
              style={{ display: 'none' }}
              onChange={e => { const f = e.target.files?.[0]; if (f) { setLogoAdjustSrc(URL.createObjectURL(f)); e.target.value = '' } }}
            />
            <button
              onClick={() => logoInputRef.current?.click()}
              disabled={logoUploading}
              style={{ padding: '9px 20px', borderRadius: 10, border: '1.5px solid #6b1a32', background: logoUploading ? '#f0e6d6' : '#6b1a32', color: logoUploading ? '#6b1a32' : '#f0e6d6', fontWeight: 700, fontSize: '0.85rem', cursor: logoUploading ? 'not-allowed' : 'pointer' }}>
              {logoUploading ? 'Uploading...' : logoUrl ? 'Change Logo' : 'Upload Logo'}
            </button>
          </div>
        </div>
      </Section>

      {/* Basic info */}
      <Section title="Store Details">
        <Field label="Store Name *"><input value={name} onChange={e => setName(e.target.value)} style={IN} /></Field>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Field label="Address"><input value={address} onChange={e => setAddress(e.target.value)} placeholder="123 Main St" style={IN} /></Field>
          <Field label="City"><input value={city} onChange={e => setCity(e.target.value)} placeholder="Herndon, VA" style={IN} /></Field>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Field label="Phone"><input value={phone} onChange={e => setPhone(e.target.value)} placeholder="(703) 555-0100" style={IN} /></Field>
          <Field label="Website"><input value={website} onChange={e => setWebsite(e.target.value)} placeholder="www.yourstore.com" style={IN} /></Field>
        </div>
        <Field label="About Your Store">
          <textarea value={desc} onChange={e => setDesc(e.target.value)} placeholder="Tell shoppers what makes your store special..." style={{ ...IN, height: 80, resize: 'none' }} />
        </Field>
      </Section>

      {/* Store hours */}
      <Section title="Store Hours">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {DAYS.map(day => (
            <div key={day} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ width: 90, fontSize: '0.85rem', fontWeight: 700, color: '#2c1810', flexShrink: 0 }}>{day}</div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                <input type="checkbox" checked={hours[day]?.closed || false}
                  onChange={e => setHours(h => ({ ...h, [day]: { ...h[day], closed: e.target.checked } }))} />
                <span style={{ fontSize: '0.8rem', color: '#8b6e58' }}>Closed</span>
              </label>
              {!hours[day]?.closed && (
                <>
                  <input value={hours[day]?.open || ''} onChange={e => setHours(h => ({ ...h, [day]: { ...h[day], open: e.target.value } }))}
                    placeholder="9:00 AM" style={{ ...IN, width: 90, padding: '6px 10px', fontSize: '0.82rem' }} />
                  <span style={{ color: '#8b6e58', fontSize: '0.82rem' }}>to</span>
                  <input value={hours[day]?.close || ''} onChange={e => setHours(h => ({ ...h, [day]: { ...h[day], close: e.target.value } }))}
                    placeholder="9:00 PM" style={{ ...IN, width: 90, padding: '6px 10px', fontSize: '0.82rem' }} />
                </>
              )}
            </div>
          ))}
        </div>
      </Section>

      {msg && <p style={{ fontSize: '0.88rem', color: msg.includes('!') ? '#16a34a' : '#ef4444', fontWeight: 600 }}>{msg}</p>}
      <Btn label={saving ? 'Saving...' : 'Save All Changes'} onClick={save} disabled={saving} />
    </div>
    </>
  )
}

// ── Store location picker (multi-store owners) ────────────────────────────────
function StorePickerScreen({ stores, session, onSelect }: { stores: any[]; session: any; onSelect: (biz: any) => void }) {
  return (
    <div style={{ minHeight: '100vh', background: '#fdfaf6', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 24, ...F }}>
      <div style={{ width: '100%', maxWidth: 560 }}>
        <div style={{ textAlign: 'center', marginBottom: 32 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginBottom: 20 }}>
            <Image src="/beetroot-icon.png" alt="LiveKaart" width={28} height={28} style={{ objectFit: 'contain' }} />
            <span style={{ fontWeight: 800, fontSize: '1.1rem', color: '#2c1810', letterSpacing: '-0.03em' }}>LiveKaart</span>
          </div>
          <h1 style={{ fontWeight: 900, fontSize: '1.5rem', color: '#2c1810', marginBottom: 6 }}>Select a location</h1>
          <p style={{ color: '#8b6e58', fontSize: '0.88rem' }}>You manage {stores.length} stores. Pick one to continue.</p>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {stores.map(biz => (
            <button key={biz.id} onClick={() => onSelect(biz)}
              style={{ background: '#fff', border: '1.5px solid #e8d9c3', borderRadius: 16, padding: '20px 24px', cursor: 'pointer', textAlign: 'left', display: 'flex', alignItems: 'center', gap: 16, transition: 'border-color 0.15s' }}
              onMouseEnter={e => (e.currentTarget.style.borderColor = '#6b1a32')}
              onMouseLeave={e => (e.currentTarget.style.borderColor = '#e8d9c3')}>
              {biz.logo_url ? (
                <img src={biz.logo_url} alt={biz.name} style={{ width: 52, height: 52, borderRadius: 12, objectFit: 'cover', flexShrink: 0, border: '1px solid #e8d9c3' }} />
              ) : (
                <div style={{ width: 52, height: 52, borderRadius: 12, background: '#f0e6d6', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <svg width="22" height="22" fill="none" stroke="#6b1a32" strokeWidth="1.8" viewBox="0 0 24 24" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>
                  </svg>
                </div>
              )}
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 800, fontSize: '1rem', color: '#2c1810', marginBottom: 3 }}>{biz.name}</div>
                <div style={{ fontSize: '0.82rem', color: '#8b6e58' }}>
                  {[biz.address, biz.city].filter(Boolean).join(', ') || 'No address set'}
                </div>
                {biz.verified && (
                  <span style={{ fontSize: '0.7rem', background: '#dcfce7', color: '#16a34a', padding: '2px 8px', borderRadius: 9999, fontWeight: 700, display: 'inline-block', marginTop: 4 }}>Verified</span>
                )}
              </div>
              <svg width="18" height="18" fill="none" stroke="#d9c9b5" strokeWidth="2" viewBox="0 0 24 24" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                <path d="M9 18l6-6-6-6"/>
              </svg>
            </button>
          ))}
        </div>

        <div style={{ textAlign: 'center', marginTop: 28 }}>
          <button onClick={() => { supabase.auth.signOut(); window.location.href = '/' }}
            style={{ fontSize: '0.82rem', color: '#8b6e58', background: 'none', border: 'none', cursor: 'pointer', fontWeight: 600 }}>
            Sign out
          </button>
        </div>
      </div>
    </div>
  )
}

// ── No store yet ─────────────────────────────────────────────────────────────
function NoStorePage({ session }: { session: any }) {
  const email = session?.user?.email ?? ''
  const [sent,    setSent]    = useState(false)
  const [sending, setSending] = useState(false)

  const requestAccess = async () => {
    setSending(true)
    try {
      await fetch('/api/account/request-store-access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, name: session?.user?.user_metadata?.name ?? '' }),
      })
    } catch {}
    setSent(true)
    setSending(false)
  }

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: '#fdfaf6', padding: 24, ...F }}>
      <div style={{ background: '#fff', border: '1px solid #e8d9c3', borderRadius: 20, padding: '44px 40px', maxWidth: 440, width: '100%', textAlign: 'center', boxShadow: '0 4px 24px rgba(107,26,50,0.06)' }}>
        {/* Icon */}
        <div style={{ width: 56, height: 56, borderRadius: 16, background: '#fff3ee', border: '1.5px solid #f0c8b4', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px' }}>
          <svg width="26" height="26" fill="none" stroke="#6b1a32" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
            <path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>
          </svg>
        </div>

        <h1 style={{ fontWeight: 800, fontSize: '1.25rem', color: '#2c1810', marginBottom: 10 }}>Your store is not set up yet</h1>
        <p style={{ color: '#8b6e58', fontSize: '0.88rem', lineHeight: 1.6, marginBottom: 6 }}>
          LiveKaart will link your store to this account once it's approved.
        </p>

        {/* Email pill */}
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#f0e6d6', borderRadius: 9999, padding: '5px 14px', marginBottom: 28 }}>
          <svg width="12" height="12" fill="none" stroke="#6b1a32" strokeWidth="2" viewBox="0 0 24 24"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" strokeLinecap="round" strokeLinejoin="round"/><polyline points="22,6 12,13 2,6" strokeLinecap="round" strokeLinejoin="round"/></svg>
          <span style={{ fontSize: '0.82rem', color: '#6b1a32', fontWeight: 700 }}>{email}</span>
        </div>

        {sent ? (
          <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 12, padding: '14px 18px', marginBottom: 20 }}>
            <p style={{ color: '#16a34a', fontWeight: 700, fontSize: '0.88rem', marginBottom: 2 }}>Request sent!</p>
            <p style={{ color: '#4ade80', fontSize: '0.8rem' }}>We'll email you at {email} once your store is ready.</p>
          </div>
        ) : (
          <button onClick={requestAccess} disabled={sending}
            style={{ width: '100%', padding: '13px 0', borderRadius: 12, border: 'none', background: sending ? '#e8d9c3' : '#6b1a32', color: sending ? '#8b6e58' : '#f0e6d6', fontWeight: 700, fontSize: '0.95rem', cursor: sending ? 'not-allowed' : 'pointer', marginBottom: 12 }}>
            {sending ? 'Sending request...' : 'Request store access'}
          </button>
        )}

        <button onClick={() => { supabase.auth.signOut(); window.location.href = '/' }}
          style={{ width: '100%', padding: '11px 0', borderRadius: 12, border: '1.5px solid #e8d9c3', background: 'transparent', color: '#8b6e58', fontWeight: 600, fontSize: '0.88rem', cursor: 'pointer' }}>
          Sign out
        </button>
      </div>
    </div>
  )
}

// ── Owner Analytics ───────────────────────────────────────────────────────────
function OwnerAnalyticsTab({ deals }: { deals: any[] }) {
  const activeDeals  = deals.filter(d => d.status === 'approved' && !isProduct(d))
  const pendingDeals = deals.filter(d => d.status === 'pending' && !isProduct(d))
  const products     = deals.filter(isProduct)
  const expired      = deals.filter(d => d.expiry_date && new Date(d.expiry_date) < new Date() && !isProduct(d))

  // Category breakdown
  const catMap: Record<string, number> = {}
  for (const d of deals) if (d.category) catMap[d.category] = (catMap[d.category] ?? 0) + 1
  const topCats = Object.entries(catMap).sort((a, b) => b[1] - a[1]).slice(0, 6)
  const maxCat  = Math.max(...topCats.map(c => c[1]), 1)

  // Deals posted in last 4 weeks
  const weekCounts = [0, 0, 0, 0]
  const now = Date.now()
  for (const d of deals) {
    const age = (now - new Date(d.created_at).getTime()) / (7 * 24 * 60 * 60 * 1000)
    const bucket = Math.floor(age)
    if (bucket >= 0 && bucket < 4) weekCounts[bucket]++
  }
  const weekLabels = ['3w ago', '2w ago', 'Last week', 'This week']
  const maxW = Math.max(...weekCounts, 1)

  const statBox = (label: string, value: number, color: string) => (
    <div style={{ background: '#fff', borderRadius: 14, padding: '18px 20px', border: '1px solid #e8d9c3', textAlign: 'center' }}>
      <div style={{ fontSize: '1.8rem', fontWeight: 900, color }}>{value}</div>
      <div style={{ fontSize: '0.75rem', color: '#8b6e58', marginTop: 3, fontWeight: 600 }}>{label}</div>
    </div>
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {/* Stat row */}
      <div className="lk-pt-stats" style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 12 }}>
        {statBox('Live Deals',     activeDeals.length,  '#16a34a')}
        {statBox('Pending Review', pendingDeals.length, '#d97706')}
        {statBox('Products',       products.length,     '#2563eb')}
        {statBox('Expired',        expired.length,      '#8b6e58')}
      </div>

      {/* Weekly activity */}
      <div style={{ background: '#fff', borderRadius: 16, padding: 24, border: '1px solid #e8d9c3' }}>
        <h3 style={{ fontWeight: 800, color: '#2c1810', fontSize: '0.95rem', marginBottom: 16 }}>Posts per week</h3>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10, height: 80 }}>
          {weekCounts.map((v, i) => (
            <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#6b1a32' }}>{v || ''}</span>
              <div style={{ width: '100%', background: i === 3 ? '#6b1a32' : '#f0e6d6', borderRadius: '4px 4px 0 0', height: Math.max(4, (v / maxW) * 60) }} />
              <span style={{ fontSize: '0.68rem', color: '#8b6e58', whiteSpace: 'nowrap' }}>{weekLabels[i]}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Category breakdown */}
      <div style={{ background: '#fff', borderRadius: 16, padding: 24, border: '1px solid #e8d9c3' }}>
        <h3 style={{ fontWeight: 800, color: '#2c1810', fontSize: '0.95rem', marginBottom: 16 }}>Top categories</h3>
        {topCats.length === 0 && <p style={{ color: '#8b6e58', fontSize: '0.85rem' }}>No deals posted yet.</p>}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {topCats.map(([cat, count]) => (
            <div key={cat}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                <span style={{ fontSize: '0.82rem', fontWeight: 600, color: '#2c1810', textTransform: 'capitalize' }}>{cat.replace(/_/g, ' ')}</span>
                <span style={{ fontSize: '0.78rem', color: '#8b6e58' }}>{count} item{count !== 1 ? 's' : ''}</span>
              </div>
              <div style={{ height: 5, background: '#f0e6d6', borderRadius: 9999 }}>
                <div style={{ height: '100%', width: `${Math.round((count / maxCat) * 100)}%`, background: '#6b1a32', borderRadius: 9999 }} />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Recent deals */}
      <div style={{ background: '#fff', borderRadius: 16, padding: 24, border: '1px solid #e8d9c3' }}>
        <h3 style={{ fontWeight: 800, color: '#2c1810', fontSize: '0.95rem', marginBottom: 16 }}>Recent posts</h3>
        {deals.slice(0, 5).length === 0 && <p style={{ color: '#8b6e58', fontSize: '0.85rem' }}>Nothing posted yet.</p>}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {deals.slice(0, 5).map(d => (
            <div key={d.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 0', borderBottom: '1px solid #f0e6d6' }}>
              <div>
                <span style={{ fontWeight: 600, color: '#2c1810', fontSize: '0.88rem' }}>{d.title}</span>
                <span style={{ marginLeft: 8, fontSize: '0.72rem', color: '#8b6e58', background: '#f0e6d6', padding: '2px 7px', borderRadius: 9999 }}>{d.category}</span>
              </div>
              <span style={{ fontSize: '0.72rem', fontWeight: 700, color: d.status === 'approved' ? '#16a34a' : '#d97706', flexShrink: 0 }}>
                {d.status === 'approved' ? 'Live' : 'Pending'}
              </span>
            </div>
          ))}
        </div>
        <p style={{ color: '#b09880', fontSize: '0.72rem', marginTop: 16 }}>Views and engagement metrics coming soon.</p>
      </div>
    </div>
  )
}

// ── Shared helpers ────────────────────────────────────────────────────────────
function Spinner({ msg }: { msg: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 60, gap: 14 }}>
      <div style={{ width: 36, height: 36, border: '3px solid #6b1a32', borderTopColor: 'transparent', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
      <p style={{ color: '#8b6e58', fontSize: '0.88rem' }}>{msg}</p>
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ background: '#fff', borderRadius: 16, padding: 24, border: '1px solid #e8d9c3' }}>
      <h3 style={{ fontWeight: 800, color: '#2c1810', fontSize: '0.95rem', marginBottom: 16 }}>{title}</h3>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>{children}</div>
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label style={{ fontSize: '0.72rem', fontWeight: 700, color: '#8b6e58', textTransform: 'uppercase', letterSpacing: '0.05em', display: 'block', marginBottom: 5 }}>{label}</label>
      {children}
    </div>
  )
}

function Btn({ label, onClick, disabled, style }: { label: string; onClick: () => void; disabled?: boolean; style?: any }) {
  return (
    <button onClick={onClick} disabled={disabled}
      style={{ padding: '12px 24px', borderRadius: 12, border: 'none', background: disabled ? '#e8d9c3' : '#6b1a32', color: '#f0e6d6', cursor: disabled ? 'not-allowed' : 'pointer', fontWeight: 700, fontSize: '0.92rem', width: '100%', ...style }}>
      {label}
    </button>
  )
}

const IN: any = { width: '100%', padding: '10px 14px', borderRadius: 10, border: '1.5px solid #e8d9c3', background: '#fdfaf6', fontSize: '0.88rem', color: '#2c1810', outline: 'none', boxSizing: 'border-box' as const }
