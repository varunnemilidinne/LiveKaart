'use client'
import React, { useState, useRef } from 'react'

type Product = {
  _id: number; _keep: boolean
  title: string; price: string
  category: string; brand?: string; unit?: string; description: string; expiry_date: string
}
type Step = 'upload' | 'scan' | 'verify' | 'review' | 'done'

const STEPS: { key: Step; label: string }[] = [
  { key: 'upload', label: 'Upload'  },
  { key: 'scan',   label: 'Reading' },
  { key: 'verify', label: 'Verify'  },
  { key: 'review', label: 'Edit'    },
  { key: 'done',   label: 'Done'    },
]

const TH: React.CSSProperties = { padding: '10px 12px', fontWeight: 600, color: '#8b6e58', fontSize: 12, textAlign: 'center', whiteSpace: 'nowrap' }
const TD: React.CSSProperties = { padding: '8px 12px', verticalAlign: 'middle' }
const INP: React.CSSProperties = { border: '1px solid #e8d9c3', borderRadius: 6, padding: '5px 8px', fontSize: 13, color: '#2c1810', background: '#fff', outline: 'none' }
const BTN_P: React.CSSProperties = { padding: '9px 22px', borderRadius: 8, border: 'none', background: '#6b1a32', color: '#f0e6d6', fontWeight: 700, fontSize: 14, cursor: 'pointer' }
const BTN_G: React.CSSProperties = { padding: '9px 18px', borderRadius: 8, border: '1px solid #e8d9c3', background: 'transparent', color: '#8b6e58', fontWeight: 600, fontSize: 13, cursor: 'pointer' }

function StepBar({ step }: { step: Step }) {
  const activeIdx = STEPS.findIndex(s => s.key === step)
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', marginBottom: 28 }}>
      {STEPS.map((s, i) => (
        <React.Fragment key={s.key}>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5 }}>
            <div style={{
              width: 28, height: 28, borderRadius: '50%',
              background: i < activeIdx ? '#22c55e' : i === activeIdx ? '#6b1a32' : '#e8d9c3',
              border: `2px solid ${i < activeIdx ? '#22c55e' : i === activeIdx ? '#6b1a32' : '#e8d9c3'}`,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 11, fontWeight: 700, color: i <= activeIdx ? '#fff' : '#8b6e58',
            }}>
              {i < activeIdx
                ? <svg width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>
                : i + 1}
            </div>
            <span style={{ fontSize: 10, fontWeight: i === activeIdx ? 600 : 400, color: i === activeIdx ? '#2c1810' : '#8b6e58', whiteSpace: 'nowrap' }}>
              {s.label}
            </span>
          </div>
          {i < STEPS.length - 1 && (
            <div style={{ flex: 1, height: 2, background: i < activeIdx ? '#22c55e' : '#e8d9c3', minWidth: 16, margin: '13px 4px 0', transition: 'background 0.3s' }} />
          )}
        </React.Fragment>
      ))}
    </div>
  )
}

export default function BulkUploadTab({ token, storeId, storeName }: { token: string; storeId: string; storeName: string }) {
  const [step,       setStep]       = useState<Step>('upload')
  const [fileName,   setFileName]   = useState('')
  const [products,   setProducts]   = useState<Product[]>([])
  const [categories, setCategories] = useState<string[]>(['Other'])
  const [error,      setError]      = useState('')
  const [publishing, setPublishing] = useState(false)
  const [published,  setPublished]  = useState(0)
  const fileRef = useRef<HTMLInputElement>(null)

  const authH = () => ({
    Authorization: `Bearer ${token}`,
    'X-Store-Id': storeId,
  })

  const handleFile = async (file: File) => {
    setError(''); setFileName(file.name); setStep('scan')
    try {
      const form = new FormData()
      form.append('file', file)
      const res = await fetch('/api/business/parse-file', { method: 'POST', headers: authH(), body: form })
      if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.error || 'AI parsing failed') }
      const data = await res.json()
      if (data.categories) setCategories(data.categories)
      setProducts(data.products ?? [])
      setStep('verify')
    } catch (e: any) {
      setError(e.message || 'Parsing failed'); setStep('upload')
    }
  }

  const update = (id: number, field: keyof Product, val: string | boolean) =>
    setProducts(prev => prev.map(p => p._id === id ? { ...p, [field]: val } : p))

  const keepCount = products.filter(p => p._keep).length

  const publish = async () => {
    setPublishing(true); setError('')
    const kept = products.filter(p => p._keep && p.title.trim())
    try {
      // Publish into the store catalog (what shoppers browse) — the API
      // upserts by name+category and syncs each item into search/deals.
      const res = await fetch('/api/business/products/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authH() },
        body: JSON.stringify({
          items: kept.map(p => ({
            name:        p.title.trim(),
            price:       p.price ? parseFloat(p.price) : null,
            category:    p.category,
            brand:       p.brand || null,
            unit:        p.unit || null,
            description: p.description || null,
          })),
        }),
      })
      if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.error || 'Publish failed') }
      const data = await res.json()
      setPublished(data.upserted); setStep('done')
    } catch (e: any) {
      setError(e.message || 'Publish failed')
    } finally {
      setPublishing(false)
    }
  }

  const reset = () => { setStep('upload'); setProducts([]); setFileName(''); setError(''); setPublished(0) }
  const backToUpload = () => { setProducts([]); setFileName(''); setError(''); setStep('upload') }

  return (
    <div>
      <div style={{ marginBottom: 20 }}>
        <h2 style={{ fontWeight: 700, fontSize: '1.1rem', color: '#2c1810', marginBottom: 4 }}>Bulk Upload</h2>
        <p style={{ color: '#8b6e58', fontSize: '0.85rem' }}>
          Upload a photo, PDF menu, or price list — AI reads it and extracts all products for <strong>{storeName}</strong>
        </p>
      </div>

      <StepBar step={step} />

      {error && (
        <div style={{ background: '#fff0f0', border: '1px solid #fca5a5', borderRadius: 10, padding: '12px 16px', marginBottom: 20, color: '#dc2626', fontSize: 14 }}>
          {error}
        </div>
      )}

      {step === 'upload' && (
        <div
          onClick={() => fileRef.current?.click()}
          onDragOver={e => e.preventDefault()}
          onDrop={e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) handleFile(f) }}
          style={{ border: '2px dashed #e8d9c3', borderRadius: 16, padding: '52px 32px', textAlign: 'center', cursor: 'pointer', background: '#fff', transition: 'border-color 0.2s' }}
          onMouseEnter={e => (e.currentTarget.style.borderColor = '#6b1a32')}
          onMouseLeave={e => (e.currentTarget.style.borderColor = '#e8d9c3')}
        >
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 16 }}>
            <svg width="44" height="44" fill="none" stroke="#c9a89a" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
              <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/>
              <polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>
            </svg>
          </div>
          <div style={{ fontSize: 17, fontWeight: 700, color: '#2c1810', marginBottom: 6 }}>
            Drop your file here or click to browse
          </div>
          <div style={{ fontSize: 13, color: '#8b6e58', marginBottom: 18 }}>
            Product photo, PDF price list, menu, or any document
          </div>
          <div style={{ display: 'flex', justifyContent: 'center', gap: 8, marginBottom: 22, flexWrap: 'wrap' }}>
            {['Photo (JPG/PNG)', 'PDF Menu', 'CSV Price List', 'Any file'].map(t => (
              <span key={t} style={{ background: '#fdfaf6', color: '#8b6e58', border: '1px solid #e8d9c3', borderRadius: 6, padding: '3px 10px', fontSize: 11, fontWeight: 600 }}>
                {t}
              </span>
            ))}
          </div>
          <div style={{ display: 'inline-block', background: '#6b1a32', color: '#f0e6d6', padding: '10px 28px', borderRadius: 10, fontWeight: 700, fontSize: 14 }}>
            Choose File
          </div>
          <input ref={fileRef} type="file" accept="*" style={{ display: 'none' }}
            onChange={e => { const f = e.target.files?.[0]; if (f) handleFile(f) }} />
        </div>
      )}

      {step === 'scan' && (
        <div style={{ textAlign: 'center', padding: '56px 32px', background: '#fff', borderRadius: 16, border: '1px solid #e8d9c3' }}>
          <div style={{ fontSize: 16, fontWeight: 600, color: '#2c1810', marginBottom: 6 }}>Reading {fileName}...</div>
          <div style={{ color: '#8b6e58', fontSize: 13, marginBottom: 28 }}>AI is extracting all products — 15–30 seconds</div>
          <div style={{ display: 'flex', justifyContent: 'center', gap: 6 }}>
            {[0, 1, 2].map(i => (
              <div key={i} style={{ width: 10, height: 10, borderRadius: '50%', background: '#6b1a32', animation: `bounce 1.2s ease-in-out ${i * 0.2}s infinite` }} />
            ))}
          </div>
          <style>{`@keyframes bounce{0%,60%,100%{transform:translateY(0)}30%{transform:translateY(-10px)}}`}</style>
        </div>
      )}

      {step === 'verify' && (
        <div style={{ background: '#fff', border: '1px solid #e8d9c3', borderRadius: 16, overflow: 'hidden' }}>
          <div style={{ padding: '18px 22px', borderBottom: '1px solid #e8d9c3' }}>
            <div style={{ fontSize: 15, fontWeight: 700, color: '#2c1810', marginBottom: 3 }}>
              AI found {products.length} product{products.length !== 1 ? 's' : ''} in {fileName}
            </div>
            <div style={{ fontSize: 13, color: '#8b6e58' }}>Read-only preview. Confirm this looks correct before editing.</div>
          </div>
          {products.length > 0 ? (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ background: '#fdfaf6', borderBottom: '1px solid #e8d9c3' }}>
                    <th style={{ ...TH, textAlign: 'left', minWidth: 200 }}>Product</th>
                    <th style={TH}>Price</th>
                    <th style={TH}>Category</th>
                    <th style={{ ...TH, textAlign: 'left', minWidth: 160 }}>Description</th>
                  </tr>
                </thead>
                <tbody>
                  {products.map(p => (
                    <tr key={p._id} style={{ borderBottom: '1px solid #f5ede0' }}>
                      <td style={{ ...TD, color: '#2c1810', fontWeight: 500 }}>{p.title || '—'}</td>
                      <td style={{ ...TD, textAlign: 'center', color: p.price ? '#2c1810' : '#c9a89a' }}>
                        {p.price ? `$${p.price}` : '—'}
                      </td>
                      <td style={{ ...TD, textAlign: 'center' }}>
                        <span style={{ background: '#fdfaf6', color: '#8b6e58', border: '1px solid #e8d9c3', borderRadius: 4, padding: '2px 8px', fontSize: 11, whiteSpace: 'nowrap' }}>
                          {p.category}
                        </span>
                      </td>
                      <td style={{ ...TD, color: '#8b6e58' }}>{p.description || <span style={{ color: '#c9a89a' }}>—</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div style={{ padding: '40px', textAlign: 'center', color: '#8b6e58', fontSize: 14 }}>
              No products found. Try uploading a clearer image or a different file.
            </div>
          )}
          <div style={{ padding: '18px 22px', borderTop: '1px solid #e8d9c3', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
            <div style={{ fontSize: 14, fontWeight: 600, color: '#2c1810' }}>Does this look correct?</div>
            <div style={{ display: 'flex', gap: 10 }}>
              <button onClick={backToUpload} style={BTN_G}>No, try again</button>
              <button onClick={() => setStep('review')} disabled={products.length === 0}
                style={{ ...BTN_P, opacity: products.length > 0 ? 1 : 0.4, cursor: products.length > 0 ? 'pointer' : 'not-allowed' }}>
                Yes, proceed to edit
              </button>
            </div>
          </div>
        </div>
      )}

      {step === 'review' && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
            <div>
              <span style={{ fontWeight: 700, fontSize: 15, color: '#2c1810' }}>{products.length} products</span>
              <span style={{ color: '#8b6e58', fontSize: 14, marginLeft: 8 }}>— {keepCount} selected to publish</span>
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <button onClick={backToUpload} style={BTN_G}>Start over</button>
              <button onClick={publish} disabled={publishing || keepCount === 0}
                style={{ ...BTN_P, opacity: keepCount > 0 && !publishing ? 1 : 0.4, cursor: keepCount > 0 && !publishing ? 'pointer' : 'not-allowed' }}>
                {publishing ? 'Publishing...' : `Publish ${keepCount} items`}
              </button>
            </div>
          </div>

          <div style={{ background: '#fdfaf6', border: '1px solid #e8d9c3', borderRadius: 10, padding: '10px 16px', marginBottom: 14, fontSize: 13, color: '#8b6e58' }}>
            Uncheck rows to skip. Edit any field. Then hit Publish — items go live immediately.
          </div>

          <div style={{ overflowX: 'auto', borderRadius: 12, border: '1px solid #e8d9c3', background: '#fff' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ background: '#fdfaf6', borderBottom: '1px solid #e8d9c3' }}>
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
                  <tr key={p._id} style={{ borderBottom: '1px solid #fdfaf6', background: p._keep ? '#fff' : '#fdfaf6', opacity: p._keep ? 1 : 0.45 }}>
                    <td style={{ ...TD, textAlign: 'center' }}>
                      <input type="checkbox" checked={p._keep} onChange={e => update(p._id, '_keep', e.target.checked)}
                        style={{ width: 16, height: 16, accentColor: '#6b1a32', cursor: 'pointer' }} />
                    </td>
                    <td style={TD}>
                      <input value={p.title} onChange={e => update(p._id, 'title', e.target.value)} disabled={!p._keep}
                        style={{ ...INP, width: '100%', minWidth: 200, fontWeight: 600 }} />
                    </td>
                    <td style={{ ...TD, textAlign: 'center' }}>
                      <input type="number" step="0.01" value={p.price} onChange={e => update(p._id, 'price', e.target.value)}
                        disabled={!p._keep} placeholder="—" style={{ ...INP, width: 80, textAlign: 'center' }} />
                    </td>
                    <td style={{ ...TD, textAlign: 'center' }}>
                      <select value={p.category} onChange={e => update(p._id, 'category', e.target.value)} disabled={!p._keep}
                        style={{ ...INP, width: 140, cursor: 'pointer' }}>
                        {categories.map(c => <option key={c} value={c}>{c}</option>)}
                      </select>
                    </td>
                    <td style={{ ...TD, textAlign: 'center' }}>
                      <input type="date" value={p.expiry_date} onChange={e => update(p._id, 'expiry_date', e.target.value)}
                        disabled={!p._keep} style={{ ...INP, width: 130 }} />
                    </td>
                    <td style={TD}>
                      <input value={p.description} onChange={e => update(p._id, 'description', e.target.value)}
                        disabled={!p._keep} placeholder="optional" style={{ ...INP, width: '100%', minWidth: 160 }} />
                    </td>
                    <td style={{ ...TD, textAlign: 'center' }}>
                      {p._keep ? (
                        <button onClick={() => update(p._id, '_keep', false)}
                          style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#c9a89a', fontSize: 14, padding: '2px 6px' }} title="Remove">
                          <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" viewBox="0 0 24 24">
                            <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                          </svg>
                        </button>
                      ) : (
                        <button onClick={() => update(p._id, '_keep', true)}
                          style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#16a34a', fontSize: 14, padding: '2px 6px' }} title="Restore">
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

          <div style={{ marginTop: 14, display: 'flex', justifyContent: 'flex-end' }}>
            <button onClick={publish} disabled={publishing || keepCount === 0}
              style={{ ...BTN_P, padding: '12px 32px', fontSize: 15, opacity: keepCount > 0 && !publishing ? 1 : 0.4, cursor: keepCount > 0 && !publishing ? 'pointer' : 'not-allowed' }}>
              {publishing ? 'Publishing...' : `Publish ${keepCount} items to store`}
            </button>
          </div>
        </>
      )}

      {step === 'done' && (
        <div style={{ textAlign: 'center', padding: '56px 32px', background: '#fff', borderRadius: 16, border: '1px solid #e8d9c3' }}>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 20 }}>
            <div style={{ width: 56, height: 56, borderRadius: '50%', background: '#dcfce7', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <svg width="28" height="28" fill="none" stroke="#16a34a" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
                <polyline points="20 6 9 17 4 12"/>
              </svg>
            </div>
          </div>
          <div style={{ fontSize: 22, fontWeight: 700, color: '#2c1810', marginBottom: 8 }}>
            {published} item{published !== 1 ? 's' : ''} published
          </div>
          <div style={{ color: '#8b6e58', fontSize: 14, marginBottom: 4 }}>Live on {storeName} — customers can see them now</div>
          <div style={{ color: '#c9a89a', fontSize: 13, marginBottom: 36 }}>Check the "Products" tab to view and manage your catalog.</div>
          <button onClick={reset} style={{ ...BTN_P, padding: '12px 32px', fontSize: 15 }}>
            Upload another file
          </button>
        </div>
      )}
    </div>
  )
}
