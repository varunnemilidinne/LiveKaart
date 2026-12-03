'use client'

import React, { useState, useRef, useEffect } from 'react'

const CATEGORIES_BY_STORE_TYPE: Record<string, string[]> = {
  bakery:       ['Sweets', 'Mithai', 'Bakery', 'Savories', 'Beverages', 'Gift Boxes', 'Seasonal'],
  halal_butcher:['Lamb', 'Chicken', 'Beef', 'Goat', 'Seafood', 'Marinated', 'Other'],
  restaurant:   ['Starters', 'Mains', 'Bread', 'Desserts', 'Beverages', 'Combos'],
  home_based:   ['Homemade', 'Sweets', 'Savories', 'Pickles', 'Frozen', 'Catering'],
  mobile:       ["Today's Specials", 'Produce', 'Dairy', 'Spices'],
  grocery:      ['Produce', 'Dairy', 'Meat', 'Frozen', 'Bakery', 'Snacks', 'Beverages', 'Spices', 'Rice & Grains', 'Lentils', 'Oils', 'Household', 'Other'],
}
const DEFAULT_CATEGORIES = ['Produce', 'Dairy', 'Meat', 'Frozen', 'Bakery', 'Snacks', 'Beverages', 'Spices', 'Other']

type Store = { id: string; name: string; store_type: string | null }

type Product = {
  _id:         number
  _keep:       boolean
  title:       string
  price:       string
  category:    string
  description: string
  expiry_date: string
}

type Step = 'select' | 'upload' | 'scan' | 'verify' | 'review' | 'done'

const STEPS: { key: Step; label: string }[] = [
  { key: 'select', label: 'Store'   },
  { key: 'upload', label: 'Upload'  },
  { key: 'scan',   label: 'Reading' },
  { key: 'verify', label: 'Verify'  },
  { key: 'review', label: 'Edit'    },
  { key: 'done',   label: 'Done'    },
]

export default function BulkUploadPage() {
  const [step, setStep]             = useState<Step>('select')
  const [stores, setStores]         = useState<Store[]>([])
  const [storesLoading, setStoresLoading] = useState(true)
  const [selectedStoreId, setSelectedStoreId] = useState('')
  const [selectedStore, setSelectedStore]     = useState<Store | null>(null)
  const [fileName, setFileName]     = useState('')
  const [products, setProducts]     = useState<Product[]>([])
  const [categories, setCategories] = useState<string[]>(DEFAULT_CATEGORIES)
  const [error, setError]           = useState('')
  const [publishing, setPublishing] = useState(false)
  const [published, setPublished]   = useState(0)
  const fileRef = useRef<HTMLInputElement>(null)

  const authHeader = () => ({
    Authorization: `Bearer ${typeof window !== 'undefined' ? (localStorage.getItem('lk_admin_token') ?? '') : ''}`,
  })

  useEffect(() => {
    fetch('/api/admin/stores', { headers: authHeader() })
      .then(r => r.json())
      .then((data: any[]) => {
        if (Array.isArray(data)) {
          setStores(data.map(s => ({ id: s.id, name: s.name, store_type: s.store_type ?? null })))
        }
      })
      .catch(() => {})
      .finally(() => setStoresLoading(false))
  }, [])

  const pickStore = (skipStore = false) => {
    if (skipStore) {
      setSelectedStore(null)
      setCategories(DEFAULT_CATEGORIES)
    } else {
      const store = stores.find(s => s.id === selectedStoreId) ?? null
      setSelectedStore(store)
      const cats = store?.store_type ? (CATEGORIES_BY_STORE_TYPE[store.store_type] ?? DEFAULT_CATEGORIES) : DEFAULT_CATEGORIES
      setCategories(cats)
    }
    setStep('upload')
  }

  const handleFile = async (file: File) => {
    setError('')
    setFileName(file.name)
    setStep('scan')

    try {
      const form = new FormData()
      form.append('file', file)
      if (selectedStore?.store_type) form.append('store_type', selectedStore.store_type)

      const res = await fetch('/api/admin/parse-file', {
        method: 'POST',
        headers: authHeader(),
        body: form,
      })

      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || 'AI parsing failed')
      }

      const data = await res.json()
      if (data.categories) setCategories(data.categories)
      setProducts((data.products ?? []) as Product[])
      setStep('verify')
    } catch (e: any) {
      setError(e.message || 'Parsing failed')
      setStep('upload')
    }
  }

  const update = (id: number, field: keyof Product, val: string | boolean) =>
    setProducts(prev => prev.map(p => p._id === id ? { ...p, [field]: val } : p))

  const keepCount = products.filter(p => p._keep).length

  const publish = async () => {
    setPublishing(true)
    setError('')
    const kept = products.filter(p => p._keep && p.title.trim())

    try {
      const res = await fetch('/api/admin/deals-bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeader() },
        body: JSON.stringify({
          business_id: selectedStore?.id ?? null,
          deals: kept.map(p => ({
            title:       p.title.trim(),
            price:       p.price ? parseFloat(p.price) : null,
            category:    p.category,
            description: p.description || null,
            expiry_date: p.expiry_date || null,
          })),
        }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || 'Publish failed')
      }
      const data = await res.json()
      setPublished(data.created)
      setStep('done')
    } catch (e: any) {
      setError(e.message || 'Publish failed')
    } finally {
      setPublishing(false)
    }
  }

  const reset = () => {
    setStep('select')
    setProducts([])
    setFileName('')
    setError('')
    setPublished(0)
    setSelectedStoreId('')
    setSelectedStore(null)
    setCategories(DEFAULT_CATEGORIES)
  }

  const backToUpload = () => {
    setProducts([])
    setFileName('')
    setError('')
    setStep('upload')
  }

  return (
    <div style={{ padding: '32px', maxWidth: 1100, margin: '0 auto' }}>
      <h1 style={{ fontSize: 24, fontWeight: 700, color: '#f0e6d6', marginBottom: 4 }}>
        Bulk Upload
      </h1>
      <p style={{ color: '#8b6e58', fontSize: 14, marginBottom: 28 }}>
        Upload any file — PDF menu, product photo, price list — AI extracts every product — verify then publish
      </p>

      <StepBar step={step} />

      {error && (
        <div style={{ background: 'rgba(107,26,50,0.25)', border: '1px solid rgba(107,26,50,0.6)', borderRadius: 10, padding: '12px 16px', marginBottom: 20, color: '#fca5a5', fontSize: 14 }}>
          {error}
        </div>
      )}

      {step === 'select' && (
        <div style={{ background: '#1a0a0f', borderRadius: 16, border: '1px solid #3d1a28', padding: '36px 32px', maxWidth: 460 }}>
          <div style={{ fontSize: 16, fontWeight: 600, color: '#f0e6d6', marginBottom: 20 }}>
            Which store is this upload for?
          </div>
          {storesLoading ? (
            <div style={{ color: '#5c3d2e', fontSize: 13 }}>Loading stores...</div>
          ) : (
            <>
              <select
                value={selectedStoreId}
                onChange={e => setSelectedStoreId(e.target.value)}
                style={{ ...INPUT, width: '100%', padding: '10px 12px', fontSize: 14, marginBottom: 20 }}
              >
                <option value="">Select a store...</option>
                {stores.map(s => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
              <div style={{ display: 'flex', gap: 10 }}>
                <button
                  onClick={() => pickStore(false)}
                  disabled={!selectedStoreId}
                  style={{ ...BTN_PRIMARY, opacity: selectedStoreId ? 1 : 0.4, cursor: selectedStoreId ? 'pointer' : 'not-allowed' }}
                >
                  Continue
                </button>
                <button onClick={() => pickStore(true)} style={BTN_GHOST}>
                  Skip
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {step === 'upload' && (
        <div>
          {selectedStore && (
            <div style={{ marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ color: '#8b6e58', fontSize: 13 }}>Store:</span>
              <span style={{ color: '#f0e6d6', fontWeight: 600, fontSize: 13 }}>{selectedStore.name}</span>
              <button onClick={() => setStep('select')} style={{ ...BTN_GHOST, padding: '2px 10px', fontSize: 11, borderRadius: 5 }}>
                Change
              </button>
            </div>
          )}
          <div
            onClick={() => fileRef.current?.click()}
            onDragOver={e => e.preventDefault()}
            onDrop={e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) handleFile(f) }}
            style={{ border: '2px dashed #3d1a28', borderRadius: 16, padding: '60px 32px', textAlign: 'center', cursor: 'pointer', background: '#1a0a0f', transition: 'border-color 0.2s' }}
            onMouseEnter={e => (e.currentTarget.style.borderColor = '#FF6B35')}
            onMouseLeave={e => (e.currentTarget.style.borderColor = '#3d1a28')}
          >
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 16 }}>
              <svg width="48" height="48" fill="none" stroke="#5c3d2e" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
                <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/>
                <polyline points="17 8 12 3 7 8"/>
                <line x1="12" y1="3" x2="12" y2="15"/>
              </svg>
            </div>
            <div style={{ fontSize: 18, fontWeight: 600, color: '#f0e6d6', marginBottom: 8 }}>
              Drop any file here
            </div>
            <div style={{ fontSize: 13, color: '#5c3d2e', marginBottom: 16 }}>
              PDF menu, product photo, price list, or any document
            </div>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 8, marginBottom: 24, flexWrap: 'wrap' }}>
              {['PDF', 'JPG / PNG', 'CSV', 'Any file'].map(t => (
                <span key={t} style={{ background: '#200d14', color: '#8b6e58', border: '1px solid #3d1a28', borderRadius: 4, padding: '2px 10px', fontSize: 11, fontWeight: 600 }}>
                  {t}
                </span>
              ))}
            </div>
            <div style={{ display: 'inline-block', background: '#FF6B35', color: '#fff', padding: '10px 28px', borderRadius: 8, fontWeight: 600, fontSize: 14 }}>
              Choose File
            </div>
            <input ref={fileRef} type="file" accept="*" style={{ display: 'none' }}
              onChange={e => { const f = e.target.files?.[0]; if (f) handleFile(f) }} />
          </div>
        </div>
      )}

      {step === 'scan' && (
        <div style={{ textAlign: 'center', padding: '60px 32px', background: '#1a0a0f', borderRadius: 16, border: '1px solid #3d1a28' }}>
          <div style={{ fontSize: 16, fontWeight: 600, color: '#f0e6d6', marginBottom: 6 }}>
            Reading {fileName}...
          </div>
          <div style={{ color: '#5c3d2e', fontSize: 13, marginBottom: 28 }}>
            AI is extracting all products — this takes 15–30 seconds
          </div>
          <div style={{ display: 'flex', justifyContent: 'center', gap: 6 }}>
            {[0, 1, 2].map(i => (
              <div key={i} style={{ width: 10, height: 10, borderRadius: '50%', background: '#FF6B35', animation: `bounce 1.2s ease-in-out ${i * 0.2}s infinite` }} />
            ))}
          </div>
          <style>{`@keyframes bounce{0%,60%,100%{transform:translateY(0)}30%{transform:translateY(-10px)}}`}</style>
        </div>
      )}

      {step === 'verify' && (
        <div style={{ background: '#1a0a0f', border: '1px solid #3d1a28', borderRadius: 16, overflow: 'hidden' }}>
          <div style={{ padding: '20px 24px', borderBottom: '1px solid #3d1a28' }}>
            <div style={{ fontSize: 16, fontWeight: 700, color: '#f0e6d6', marginBottom: 4 }}>
              AI found {products.length} product{products.length !== 1 ? 's' : ''} in {fileName}
            </div>
            <div style={{ fontSize: 13, color: '#8b6e58' }}>
              Read-only preview. Confirm this looks right before editing.
            </div>
          </div>

          {products.length > 0 ? (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ background: '#120508' }}>
                    <th style={{ ...TH, textAlign: 'left', minWidth: 200 }}>Product</th>
                    <th style={TH}>Price</th>
                    <th style={TH}>Category</th>
                    <th style={{ ...TH, textAlign: 'left', minWidth: 160 }}>Description</th>
                  </tr>
                </thead>
                <tbody>
                  {products.map(p => (
                    <tr key={p._id} style={{ borderBottom: '1px solid #1a0a0f' }}>
                      <td style={{ ...TD, color: '#f0e6d6', fontWeight: 500 }}>{p.title || '—'}</td>
                      <td style={{ ...TD, textAlign: 'center', color: p.price ? '#f0e6d6' : '#3d1a28' }}>
                        {p.price ? `$${p.price}` : '—'}
                      </td>
                      <td style={{ ...TD, textAlign: 'center' }}>
                        <span style={{ background: '#200d14', color: '#8b6e58', border: '1px solid #3d1a28', borderRadius: 4, padding: '2px 8px', fontSize: 11, whiteSpace: 'nowrap' }}>
                          {p.category}
                        </span>
                      </td>
                      <td style={{ ...TD, color: '#8b6e58' }}>
                        {p.description || <span style={{ color: '#3d1a28' }}>—</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div style={{ padding: '40px', textAlign: 'center', color: '#5c3d2e', fontSize: 14 }}>
              No products were extracted. Try uploading a clearer image or different file.
            </div>
          )}

          <div style={{ padding: '20px 24px', borderTop: '1px solid #3d1a28', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
            <div style={{ fontSize: 14, fontWeight: 600, color: '#f0e6d6' }}>
              Does this extraction look correct?
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <button onClick={backToUpload} style={BTN_GHOST}>No, try again</button>
              <button
                onClick={() => setStep('review')}
                disabled={products.length === 0}
                style={{ ...BTN_PRIMARY, opacity: products.length > 0 ? 1 : 0.4, cursor: products.length > 0 ? 'pointer' : 'not-allowed' }}
              >
                Yes, proceed to edit
              </button>
            </div>
          </div>
        </div>
      )}

      {step === 'review' && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
            <div>
              <span style={{ fontWeight: 700, fontSize: 16, color: '#f0e6d6' }}>{products.length} products</span>
              <span style={{ color: '#8b6e58', fontSize: 14, marginLeft: 8 }}>— {keepCount} selected</span>
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <button onClick={backToUpload} style={BTN_GHOST}>Start over</button>
              <button
                onClick={publish}
                disabled={publishing || keepCount === 0}
                style={{ ...BTN_PRIMARY, opacity: keepCount > 0 && !publishing ? 1 : 0.4, cursor: keepCount > 0 && !publishing ? 'pointer' : 'not-allowed' }}
              >
                {publishing ? 'Publishing...' : `Publish ${keepCount}`}
              </button>
            </div>
          </div>

          <div style={{ background: 'rgba(107,26,50,0.12)', border: '1px solid rgba(107,26,50,0.35)', borderRadius: 10, padding: '10px 16px', marginBottom: 16, fontSize: 13, color: '#c084a0' }}>
            Edit any details. Uncheck rows to skip. Then hit Publish.
          </div>

          <div style={{ overflowX: 'auto', borderRadius: 12, border: '1px solid #3d1a28', background: '#1a0a0f' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ background: '#120508', borderBottom: '1px solid #3d1a28' }}>
                  <th style={TH}>Keep</th>
                  <th style={{ ...TH, textAlign: 'left', minWidth: 220 }}>Product Title</th>
                  <th style={TH}>Price ($)</th>
                  <th style={TH}>Category</th>
                  <th style={TH}>Expiry</th>
                  <th style={{ ...TH, textAlign: 'left', minWidth: 180 }}>Description</th>
                  <th style={TH}></th>
                </tr>
              </thead>
              <tbody>
                {products.map(p => (
                  <tr key={p._id} style={{ borderBottom: '1px solid #200d14', background: p._keep ? '#1a0a0f' : '#120508', opacity: p._keep ? 1 : 0.45 }}>
                    <td style={{ ...TD, textAlign: 'center' }}>
                      <input type="checkbox" checked={p._keep} onChange={e => update(p._id, '_keep', e.target.checked)}
                        style={{ width: 16, height: 16, accentColor: '#FF6B35', cursor: 'pointer' }} />
                    </td>
                    <td style={TD}>
                      <input value={p.title} onChange={e => update(p._id, 'title', e.target.value)} disabled={!p._keep}
                        style={{ ...INPUT, width: '100%', minWidth: 200, fontWeight: 600 }} />
                    </td>
                    <td style={{ ...TD, textAlign: 'center' }}>
                      <input value={p.price} onChange={e => update(p._id, 'price', e.target.value)} disabled={!p._keep}
                        placeholder="—" style={{ ...INPUT, width: 80, textAlign: 'center' }} />
                    </td>
                    <td style={{ ...TD, textAlign: 'center' }}>
                      <select value={p.category} onChange={e => update(p._id, 'category', e.target.value)} disabled={!p._keep}
                        style={{ ...INPUT, width: 140 }}>
                        {categories.map(c => <option key={c} value={c}>{c}</option>)}
                      </select>
                    </td>
                    <td style={{ ...TD, textAlign: 'center' }}>
                      <input type="date" value={p.expiry_date} onChange={e => update(p._id, 'expiry_date', e.target.value)}
                        disabled={!p._keep} style={{ ...INPUT, width: 130 }} />
                    </td>
                    <td style={TD}>
                      <input value={p.description} onChange={e => update(p._id, 'description', e.target.value)}
                        disabled={!p._keep} placeholder="optional" style={{ ...INPUT, width: '100%', minWidth: 160 }} />
                    </td>
                    <td style={{ ...TD, textAlign: 'center' }}>
                      {p._keep ? (
                        <button onClick={() => update(p._id, '_keep', false)} style={ICON_BTN} title="Remove">
                          <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" viewBox="0 0 24 24">
                            <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                          </svg>
                        </button>
                      ) : (
                        <button onClick={() => update(p._id, '_keep', true)} style={{ ...ICON_BTN, color: '#4ade80' }} title="Restore">
                          <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
                            <path d="M3 12a9 9 0 109-9M3 3v5h5"/>
                          </svg>
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end' }}>
            <button
              onClick={publish}
              disabled={publishing || keepCount === 0}
              style={{ ...BTN_PRIMARY, padding: '12px 32px', fontSize: 15, opacity: keepCount > 0 && !publishing ? 1 : 0.4, cursor: keepCount > 0 && !publishing ? 'pointer' : 'not-allowed' }}
            >
              {publishing ? 'Publishing...' : `Publish ${keepCount} products now`}
            </button>
          </div>
        </>
      )}

      {step === 'done' && (
        <div style={{ textAlign: 'center', padding: '60px 32px', background: '#1a0a0f', borderRadius: 16, border: '1px solid #3d1a28' }}>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 20 }}>
            <div style={{ width: 56, height: 56, borderRadius: '50%', background: 'rgba(61,78,42,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <svg width="28" height="28" fill="none" stroke="#4ade80" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
                <polyline points="20 6 9 17 4 12"/>
              </svg>
            </div>
          </div>
          <div style={{ fontSize: 22, fontWeight: 700, color: '#f0e6d6', marginBottom: 8 }}>
            {published} product{published !== 1 ? 's' : ''} published
          </div>
          {selectedStore && (
            <div style={{ color: '#8b6e58', fontSize: 14, marginBottom: 4 }}>
              Added to {selectedStore.name}
            </div>
          )}
          <div style={{ color: '#5c3d2e', fontSize: 13, marginBottom: 36 }}>
            Live immediately. Customers will see them in the app.
          </div>
          <button onClick={reset} style={{ ...BTN_PRIMARY, padding: '12px 32px', fontSize: 15 }}>
            Upload another file
          </button>
        </div>
      )}
    </div>
  )
}

function StepBar({ step }: { step: Step }) {
  const activeIdx = STEPS.findIndex(s => s.key === step)
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', marginBottom: 32 }}>
      {STEPS.map((s, i) => (
        <React.Fragment key={s.key}>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5 }}>
            <div style={{
              width: 28, height: 28, borderRadius: '50%',
              background: i < activeIdx ? '#22c55e' : i === activeIdx ? '#FF6B35' : '#200d14',
              border: `2px solid ${i < activeIdx ? '#22c55e' : i === activeIdx ? '#FF6B35' : '#3d1a28'}`,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 11, fontWeight: 700,
              color: i <= activeIdx ? '#fff' : '#5c3d2e',
              transition: 'all 0.3s',
            }}>
              {i < activeIdx ? (
                <svg width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
                  <polyline points="20 6 9 17 4 12"/>
                </svg>
              ) : i + 1}
            </div>
            <span style={{ fontSize: 10, fontWeight: i === activeIdx ? 600 : 400, color: i === activeIdx ? '#f0e6d6' : '#5c3d2e', whiteSpace: 'nowrap' }}>
              {s.label}
            </span>
          </div>
          {i < STEPS.length - 1 && (
            <div style={{ flex: 1, height: 2, background: i < activeIdx ? '#22c55e' : '#3d1a28', minWidth: 16, margin: '13px 4px 0', transition: 'background 0.3s' }} />
          )}
        </React.Fragment>
      ))}
    </div>
  )
}

const TH: React.CSSProperties = {
  padding: '10px 12px', fontWeight: 600, color: '#8b6e58', fontSize: 12, textAlign: 'center', whiteSpace: 'nowrap',
}
const TD: React.CSSProperties = {
  padding: '8px 12px', verticalAlign: 'middle',
}
const INPUT: React.CSSProperties = {
  border: '1px solid #3d1a28', borderRadius: 6, padding: '5px 8px',
  fontSize: 13, color: '#f0e6d6', background: '#120508', outline: 'none',
}
const BTN_PRIMARY: React.CSSProperties = {
  padding: '9px 22px', borderRadius: 8, border: 'none',
  background: '#FF6B35', color: '#fff', fontWeight: 700, fontSize: 14, cursor: 'pointer',
}
const BTN_GHOST: React.CSSProperties = {
  padding: '9px 18px', borderRadius: 8, border: '1px solid #3d1a28',
  background: 'transparent', color: '#8b6e58', fontWeight: 600, fontSize: 13, cursor: 'pointer',
}
const ICON_BTN: React.CSSProperties = {
  background: 'none', border: 'none', cursor: 'pointer', color: '#5c3d2e',
  fontSize: 14, fontWeight: 700, padding: '2px 6px', display: 'inline-flex', alignItems: 'center',
}
