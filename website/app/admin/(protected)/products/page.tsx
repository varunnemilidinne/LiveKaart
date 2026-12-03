'use client'
import React, { useState, useEffect, useRef, useCallback } from 'react'

const PRESET_CATEGORIES = [
  'Rice & Grains', 'Dal & Lentils', 'Spices', 'Flours', 'Oils & Ghee',
  'Snacks', 'Frozen', 'Beverages', 'Dairy', 'Fresh Produce',
  'Pooja Items', 'Household', 'Meat & Seafood', 'Pickles & Condiments',
  'Sweets & Desserts', 'Bread & Bakery', 'Canned & Jarred', 'Baby & Kids',
  'Personal Care', 'Utensils & Cookware',
]

type Product = {
  id: string; store_name: string; name: string; description: string | null
  brand: string | null; category: string; price: number; unit: string | null
  photo_url: string | null; in_stock: boolean
}

type Store = { id: string; name: string }

type Row = {
  id: string; category: string; customCategory: string
  name: string; brand: string; unit: string; price: string
  photo_url: string; status: 'idle' | 'uploading' | 'analyzing' | 'ready' | 'saved' | 'error'
  error: string
}

const newRow = (): Row => ({
  id: Math.random().toString(36).slice(2), category: '', customCategory: '',
  name: '', brand: '', unit: '', price: '',
  photo_url: '', status: 'idle', error: '',
})

const F: React.CSSProperties = { fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' }
const cell: React.CSSProperties = {
  background: '#0f0609', border: '1px solid #3d1a28', borderRadius: 7,
  color: '#f0e6d6', fontSize: '0.82rem', outline: 'none', padding: '8px 10px',
  width: '100%', boxSizing: 'border-box',
}

const COLS = '26px 165px 145px 1fr 110px 78px 72px 44px 32px'

export default function ProductsPage() {
  const [stores, setStores]         = useState<Store[]>([])
  const [products, setProducts]     = useState<Product[]>([])
  const [selectedStore, setSelectedStore] = useState('')
  const [selectedStoreId, setSelectedStoreId] = useState<string | null>(null)
  const [filterCat, setFilterCat]   = useState('')
  const [rows, setRows]             = useState<Row[]>([newRow(), newRow(), newRow()])
  const [saving, setSaving]         = useState(false)
  const [globalError, setGlobalError] = useState('')
  const [saveCount, setSaveCount]   = useState(0)
  const [dragging, setDragging]     = useState(false)
  const fileRefs  = useRef<Record<string, HTMLInputElement | null>>({})
  const multiRef  = useRef<HTMLInputElement | null>(null)
  const existingFileRef = useRef<HTMLInputElement | null>(null)
  const [uploadingProductId, setUploadingProductId] = useState<string | null>(null)
  const [pendingProductId, setPendingProductId]     = useState<string | null>(null)
  const [coverPhotos, setCoverPhotos]               = useState<Record<string, string>>({})
  const [uploadingCoverCat, setUploadingCoverCat]   = useState<string | null>(null)
  const coverRefs = useRef<Record<string, HTMLInputElement | null>>({})
  const [savedCats, setSavedCats] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem('lk_custom_cats') || '[]') } catch { return [] }
  })
  const [catalogDragging, setCatalogDragging] = useState(false)
  const [catalogImporting, setCatalogImporting] = useState(false)
  const [catalogImportMsg, setCatalogImportMsg] = useState('')
  const catalogRef = useRef<HTMLInputElement | null>(null)

  const authH = () => ({ Authorization: `Bearer ${localStorage.getItem('lk_admin_token') ?? ''}` })

  useEffect(() => {
    fetch('/api/admin/stores', { headers: authH() })
      .then(r => r.json()).then(d => { if (Array.isArray(d)) setStores(d) }).catch(() => {})
  }, [])

  useEffect(() => {
    if (!selectedStore) { setProducts([]); setCoverPhotos({}); return }
    const bizParam = selectedStoreId ? `&business_id=${selectedStoreId}` : ''
    fetch(`/api/admin/products?store=${encodeURIComponent(selectedStore)}${bizParam}`, { headers: authH() })
      .then(r => r.json()).then(d => { if (Array.isArray(d)) setProducts(d) }).catch(() => {})
    // Load existing category covers from public store API
    if (selectedStoreId) {
      fetch(`/api/store/${selectedStoreId}`)
        .then(r => r.json())
        .then(d => { if (d.category_covers) setCoverPhotos(d.category_covers) })
        .catch(() => {})
    }
  }, [selectedStore, selectedStoreId, saveCount])

  const setRow = (id: string, patch: Partial<Row>) =>
    setRows(rs => rs.map(r => r.id === id ? { ...r, ...patch } : r))

  const addRows = (n = 5) => setRows(rs => [...rs, ...Array.from({ length: n }, newRow)])

  // Upload photo for a sheet row
  const uploadRowPhoto = async (rowId: string, file: File): Promise<string | null> => {
    setRow(rowId, { status: 'uploading', error: '' })
    const fd = new FormData()
    fd.append('file', file); fd.append('bucket', 'livekaart-public'); fd.append('folder', 'products')
    const res = await fetch('/api/admin/upload', { method: 'POST', headers: authH(), body: fd })
    if (!res.ok) { setRow(rowId, { status: 'error', error: 'Upload failed' }); return null }
    const { url } = await res.json()
    setRow(rowId, { photo_url: url })
    return url
  }

  // Call AI to extract product fields from a photo URL
  const aiAnalyze = async (rowId: string, imageUrl: string) => {
    setRow(rowId, { status: 'analyzing' })
    try {
      const res = await fetch('/api/admin/ai-product-fill', {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...authH() },
        body: JSON.stringify({ imageUrl }),
      })
      if (!res.ok) { setRow(rowId, { status: 'ready' }); return }
      const d = await res.json()
      // Determine if AI-returned category matches a preset
      const matchedCategory = PRESET_CATEGORIES.includes(d.category) ? d.category : '__custom__'
      setRow(rowId, {
        status: 'ready',
        name:     d.name     || '',
        brand:    d.brand    || '',
        unit:     d.unit     || '',
        price:    d.price ? String(d.price) : '',
        category: matchedCategory,
        customCategory: matchedCategory === '__custom__' ? d.category : '',
      })
    } catch {
      setRow(rowId, { status: 'ready' })
    }
  }

  // Handle multiple photo files → create rows, upload, AI-fill
  const processPhotoFiles = useCallback(async (files: FileList | File[]) => {
    const arr = Array.from(files).filter(f => f.type.startsWith('image/'))
    if (!arr.length) return

    // Create rows for all photos upfront
    const newRows = arr.map(() => newRow())
    setRows(rs => [...rs, ...newRows])

    // Process in batches of 4 to avoid OpenAI rate limits
    const batchSize = 4
    for (let b = 0; b < newRows.length; b += batchSize) {
      const batchRows = newRows.slice(b, b + batchSize)
      await Promise.all(batchRows.map(async (row, j) => {
        const url = await uploadRowPhoto(row.id, arr[b + j])
        if (url) await aiAnalyze(row.id, url)
      }))
    }
  }, [])

  // Import all products from a catalog image, PDF, or CSV
  const importFromCatalog = useCallback(async (file: File) => {
    setCatalogImporting(true)
    setCatalogImportMsg('Scanning catalog...')
    try {
      const fd = new FormData()
      fd.append('file', file)
      const res = await fetch('/api/admin/ai-catalog-rows', {
        method: 'POST', headers: authH(), body: fd,
      })
      if (!res.ok) {
        const d = await res.json().catch(() => ({}))
        setCatalogImportMsg(d.error || 'Extraction failed — try again')
        return
      }
      const { rows: extracted } = await res.json()
      if (!Array.isArray(extracted) || !extracted.length) {
        setCatalogImportMsg('No products found in this file')
        return
      }
      const newRows: Row[] = extracted.map((e: any) => {
        const matchedCategory = PRESET_CATEGORIES.includes(e.category) ? e.category : '__custom__'
        return {
          ...newRow(),
          name:           e.name     || '',
          brand:          e.brand    || '',
          unit:           e.unit     || '',
          price:          e.price    || '',
          category:       matchedCategory,
          customCategory: matchedCategory === '__custom__' ? e.category : '',
          status:         'ready' as const,
        }
      })
      setRows(rs => [...rs, ...newRows])
      setCatalogImportMsg(`${newRows.length} products imported — review below and click Save All`)
    } catch (e: any) {
      setCatalogImportMsg(e.message || 'Extraction failed')
    } finally {
      setCatalogImporting(false)
    }
  }, [])

  // Upload photo for existing saved product
  const uploadProductPhoto = async (productId: string, file: File) => {
    setUploadingProductId(productId)
    const fd = new FormData()
    fd.append('file', file); fd.append('bucket', 'livekaart-public'); fd.append('folder', 'products')
    const res = await fetch('/api/admin/upload', { method: 'POST', headers: authH(), body: fd })
    if (res.ok) {
      const { url } = await res.json()
      await fetch(`/api/admin/products/${productId}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json', ...authH() },
        body: JSON.stringify({ photo_url: url }),
      })
      setSaveCount(c => c + 1)
    }
    setUploadingProductId(null)
  }

  const saveAll = async () => {
    if (!selectedStore) { setGlobalError('Select a store first'); return }
    const toSave = rows.filter(r => r.name.trim() && (r.category || r.customCategory) && r.price)
    if (!toSave.length) { setGlobalError('Fill in at least one row with category, name and price'); return }
    setSaving(true); setGlobalError('')

    for (const r of toSave) {
      const category = r.customCategory.trim() || r.category
      const payload = {
        store_name: selectedStore, name: r.name.trim(), category,
        brand: r.brand.trim() || null, unit: r.unit.trim() || null,
        price: parseFloat(r.price), photo_url: r.photo_url || null,
        description: null, in_stock: true,
        business_id: selectedStoreId ?? null,
      }
      const res = await fetch('/api/admin/products', {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...authH() },
        body: JSON.stringify(payload),
      })
      if (res.ok) { setRow(r.id, { status: 'saved', error: '' }) }
      else {
        try { const d = await res.json(); setRow(r.id, { status: 'error', error: d.error || 'Failed' }) }
        catch { setRow(r.id, { status: 'error', error: 'Failed' }) }
      }
    }

    setSaving(false); setSaveCount(c => c + 1)
    // Persist any new custom categories to localStorage
    const newCustom = toSave
      .map(r => (r.customCategory.trim() || r.category))
      .filter(c => c && c !== '__custom__' && !PRESET_CATEGORIES.includes(c))
    if (newCustom.length) {
      setSavedCats(prev => {
        const merged = Array.from(new Set([...prev, ...newCustom])).sort()
        try { localStorage.setItem('lk_custom_cats', JSON.stringify(merged)) } catch {}
        return merged
      })
    }
    setTimeout(() => {
      setRows(rs => {
        const remaining = rs.filter(r => r.status !== 'saved')
        return remaining.length > 0 ? remaining : [newRow(), newRow(), newRow()]
      })
    }, 1500)
  }

  const uploadCoverPhoto = async (category: string, file: File) => {
    if (!selectedStoreId) return
    setUploadingCoverCat(category)
    try {
      const fd = new FormData()
      fd.append('file', file); fd.append('bucket', 'livekaart-public'); fd.append('folder', 'category-covers')
      const upRes = await fetch('/api/admin/upload', { method: 'POST', headers: authH(), body: fd })
      if (!upRes.ok) return
      const { url } = await upRes.json()
      const saveRes = await fetch(`/api/admin/stores/${selectedStoreId}/category-cover`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authH() },
        body: JSON.stringify({ category, coverUrl: url }),
      })
      if (saveRes.ok) {
        const d = await saveRes.json()
        setCoverPhotos(d.category_covers || {})
      }
    } finally {
      setUploadingCoverCat(null)
    }
  }

  const delProduct = async (id: string) => {
    await fetch(`/api/admin/products/${id}`, { method: 'DELETE', headers: authH() })
    setSaveCount(c => c + 1)
  }

  const toggleStock = async (p: Product) => {
    await fetch(`/api/admin/products/${p.id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json', ...authH() },
      body: JSON.stringify({ in_stock: !p.in_stock }),
    })
    setSaveCount(c => c + 1)
  }

  const grouped: Record<string, Product[]> = {}
  products
    .filter(p => p.name !== '__cover__')
    .filter(p => !filterCat || p.category === filterCat)
    .forEach(p => { if (!grouped[p.category]) grouped[p.category] = []; grouped[p.category].push(p) })

  const allCategories = Array.from(new Set([
    ...PRESET_CATEGORIES,
    ...savedCats,
    ...products.filter(p => p.name !== '__cover__').map(p => p.category),
  ])).filter(Boolean).sort()

  const rowStatusIcon = (row: Row) => {
    if (row.status === 'saved')     return <span style={{ color: '#4ade80', fontSize: 16 }}>✓</span>
    if (row.status === 'uploading') return <span style={{ color: '#fbbf24', fontSize: 10, whiteSpace: 'nowrap' }}>up...</span>
    if (row.status === 'analyzing') return <span style={{ color: '#a78bfa', fontSize: 10, whiteSpace: 'nowrap' }}>AI...</span>
    if (row.status === 'error')     return <span title={row.error} style={{ color: '#f87171', fontSize: 13, cursor: 'help' }}>!</span>
    return (
      <button onClick={() => setRows(rs => rs.filter(r => r.id !== row.id))}
        style={{ background: 'none', border: 'none', color: '#5c3d2e', cursor: 'pointer', fontSize: 16, lineHeight: 1 }}>×</button>
    )
  }

  return (
    <div style={{ padding: 32, ...F }}>
      {/* Hidden inputs */}
      <input ref={catalogRef} type="file" accept="image/*,.pdf,.csv,.tsv,.txt" style={{ display: 'none' }}
        onChange={e => { const f = e.target.files?.[0]; if (f) importFromCatalog(f); e.target.value = '' }} />
      <input ref={multiRef} type="file" accept="image/*" multiple style={{ display: 'none' }}
        onChange={e => { if (e.target.files) processPhotoFiles(e.target.files); e.target.value = '' }} />
      <input ref={existingFileRef} type="file" accept="image/*" style={{ display: 'none' }}
        onChange={e => {
          const file = e.target.files?.[0]
          if (file && pendingProductId) uploadProductPhoto(pendingProductId, file)
          e.target.value = ''
        }} />

      <div style={{ marginBottom: 24 }}>
        <h1 style={{ color: '#f0e6d6', fontWeight: 700, fontSize: '1.4rem', marginBottom: 4 }}>Products Catalog</h1>
        <p style={{ color: '#8b6e58', fontSize: '0.85rem' }}>Add items in bulk — fill the sheet or drop product photos for AI auto-fill</p>
      </div>

      {/* Store selector */}
      <div style={{ marginBottom: 20 }}>
        <label style={{ display: 'block', color: '#c9a89a', fontSize: '0.8rem', fontWeight: 600, marginBottom: 6 }}>Store</label>
        <select value={selectedStore} onChange={e => { const s = stores.find(x => x.name === e.target.value); setSelectedStore(e.target.value); setSelectedStoreId(s?.id ?? null) }}
          style={{ ...cell, width: 260, color: selectedStore ? '#f0e6d6' : '#5c3d2e', borderRadius: 9, padding: '10px 12px' }}>
          <option value="">— Select store —</option>
          {stores.map(s => <option key={s.id} value={s.name}>{s.name}</option>)}
        </select>
      </div>

      {/* ── AI PHOTO DROP ZONE ── */}
      <div
        onDragOver={e => { e.preventDefault(); setDragging(true) }}
        onDragLeave={() => setDragging(false)}
        onDrop={e => { e.preventDefault(); setDragging(false); if (e.dataTransfer.files) processPhotoFiles(e.dataTransfer.files) }}
        onClick={() => multiRef.current?.click()}
        style={{
          border: `2px dashed ${dragging ? '#6b1a32' : '#3d1a28'}`,
          borderRadius: 12, padding: '22px 24px', marginBottom: 20,
          background: dragging ? 'rgba(107,26,50,0.08)' : '#0f0609',
          cursor: 'pointer', transition: 'all 0.15s', textAlign: 'center',
        }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
          <svg width="20" height="20" fill="none" stroke={dragging ? '#c9a89a' : '#5c3d2e'} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
            <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M17 8l-5-5-5 5M12 3v12"/>
          </svg>
          <div style={{ textAlign: 'left' }}>
            <p style={{ color: dragging ? '#f0e6d6' : '#8b6e58', fontWeight: 700, fontSize: '0.88rem', margin: 0 }}>
              Drop product photos here — AI auto-fills the details
            </p>
            <p style={{ color: '#5c3d2e', fontSize: '0.75rem', margin: '2px 0 0' }}>
              Select multiple photos at once. Each photo creates one row with name, brand, category, unit filled automatically.
            </p>
          </div>
          <div style={{ marginLeft: 'auto', background: 'rgba(107,26,50,0.2)', border: '1px solid #3d1a28', borderRadius: 8, padding: '6px 14px' }}>
            <span style={{ color: '#c9a89a', fontWeight: 700, fontSize: '0.78rem' }}>Browse photos</span>
          </div>
        </div>
      </div>

      {/* ── CATALOG / DOCUMENT IMPORT ── */}
      <div
        onDragOver={e => { e.preventDefault(); setCatalogDragging(true) }}
        onDragLeave={() => setCatalogDragging(false)}
        onDrop={e => {
          e.preventDefault(); setCatalogDragging(false)
          const f = e.dataTransfer.files?.[0]
          if (f) importFromCatalog(f)
        }}
        onClick={() => { if (!catalogImporting) catalogRef.current?.click() }}
        style={{
          border: `2px dashed ${catalogDragging ? '#2a5c3f' : '#1a3a28'}`,
          borderRadius: 12, padding: '22px 24px', marginBottom: 20,
          background: catalogDragging ? 'rgba(42,92,63,0.08)' : '#090f0b',
          cursor: catalogImporting ? 'default' : 'pointer', transition: 'all 0.15s', textAlign: 'center',
        }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
          <svg width="20" height="20" fill="none" stroke={catalogDragging ? '#4ade80' : '#2a5c3f'} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
            <path d="M9 12h6M9 16h6M9 8h3M5 3h10l4 4v14a1 1 0 01-1 1H6a1 1 0 01-1-1V4a1 1 0 011-1z"/>
          </svg>
          <div style={{ textAlign: 'left' }}>
            <p style={{ color: catalogDragging ? '#4ade80' : '#4a8c66', fontWeight: 700, fontSize: '0.88rem', margin: 0 }}>
              {catalogImporting ? 'Extracting products...' : 'Drop a product catalog, PDF, or spreadsheet — AI fills all rows at once'}
            </p>
            <p style={{ color: catalogImportMsg ? '#4ade80' : '#3a7a55', fontSize: '0.75rem', margin: '2px 0 0' }}>
              {catalogImportMsg || 'Accepts spreadsheet screenshots, PDF price lists, CSV files. Document is NOT used as a product photo.'}
            </p>
          </div>
          {!catalogImporting && (
            <div style={{ marginLeft: 'auto', background: 'rgba(42,92,63,0.2)', border: '1px solid #1a3a28', borderRadius: 8, padding: '6px 14px', flexShrink: 0 }}>
              <span style={{ color: '#4a8c66', fontWeight: 700, fontSize: '0.78rem' }}>Browse file</span>
            </div>
          )}
          {catalogImporting && (
            <div style={{ marginLeft: 'auto', flexShrink: 0 }}>
              <div style={{ width: 18, height: 18, border: '2px solid #1a3a28', borderTopColor: '#4ade80', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
            </div>
          )}
        </div>
      </div>

      {/* ── SPREADSHEET ── */}
      <div style={{ background: '#1a0a0f', border: '1px solid #3d1a28', borderRadius: 14, overflow: 'hidden', marginBottom: 32 }}>
        <div style={{ padding: '14px 16px', borderBottom: '1px solid #3d1a28', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ color: '#f0e6d6', fontWeight: 700, fontSize: '0.95rem' }}>Add Products</span>
          <span style={{ color: '#5c3d2e', fontSize: '0.75rem' }}>Fill manually or use photo drop above for AI fill. Leave blank rows empty.</span>
        </div>

        {/* Header */}
        <div style={{ display: 'grid', gridTemplateColumns: COLS, gap: 6, padding: '8px 12px', borderBottom: '1px solid #3d1a28' }}>
          {['#', 'Category', 'Custom Category', 'Item Name', 'Brand', 'Unit/Size', 'Price $', 'Photo', ''].map(h => (
            <span key={h} style={{ color: '#5c3d2e', fontSize: '0.65rem', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase' }}>{h}</span>
          ))}
        </div>

        {/* Rows */}
        <div style={{ maxHeight: 480, overflowY: 'auto' }}>
          {rows.map((row, i) => (
            <div key={row.id}>
              <input
                ref={el => { fileRefs.current[row.id] = el }}
                type="file" accept="image/*" style={{ display: 'none' }}
                onChange={async e => {
                  const file = e.target.files?.[0]
                  if (file) {
                    const url = await uploadRowPhoto(row.id, file)
                    if (url) await aiAnalyze(row.id, url)
                  }
                  e.target.value = ''
                }}
              />
              <div style={{
                display: 'grid', gridTemplateColumns: COLS, gap: 6, padding: '6px 12px',
                borderBottom: '1px solid #1f0a12', alignItems: 'center',
                background: row.status === 'saved' ? 'rgba(74,222,128,0.06)'
                  : row.status === 'analyzing' ? 'rgba(167,139,250,0.04)'
                  : row.status === 'error' ? 'rgba(220,38,38,0.06)' : 'transparent',
              }}>
                <span style={{ color: '#5c3d2e', fontSize: '0.72rem', textAlign: 'center' }}>{i + 1}</span>

                {/* Category */}
                <select value={row.category}
                  onChange={e => setRow(row.id, { category: e.target.value, customCategory: e.target.value === '__custom__' ? row.customCategory : '' })}
                  style={{ ...cell, color: row.category ? '#f0e6d6' : '#5c3d2e', fontSize: '0.76rem' }}>
                  <option value="">— pick —</option>
                  {allCategories.map(c => <option key={c} value={c}>{c}</option>)}
                  <option value="__custom__">+ New category...</option>
                </select>

                {/* Custom category */}
                <input
                  value={row.customCategory}
                  onChange={e => setRow(row.id, { customCategory: e.target.value })}
                  placeholder={row.category === '__custom__' ? 'Type category name' : '(or type custom)'}
                  style={{ ...cell, fontSize: '0.76rem', opacity: row.category === '__custom__' ? 1 : 0.45 }}
                  onFocus={e => { e.target.style.borderColor = '#6b1a32'; setRow(row.id, { category: '__custom__' }) }}
                  onBlur={e => (e.target.style.borderColor = '#3d1a28')}
                />

                {/* Name */}
                <input value={row.name} onChange={e => setRow(row.id, { name: e.target.value })}
                  placeholder="e.g. Basmati Rice 10lb"
                  style={{ ...cell, fontSize: '0.82rem', borderColor: row.status === 'analyzing' ? '#4c1d95' : '#3d1a28' }}
                  onFocus={e => (e.target.style.borderColor = '#6b1a32')} onBlur={e => (e.target.style.borderColor = '#3d1a28')} />

                {/* Brand */}
                <input value={row.brand} onChange={e => setRow(row.id, { brand: e.target.value })}
                  placeholder="Laxmi / Deep"
                  style={{ ...cell, fontSize: '0.76rem' }}
                  onFocus={e => (e.target.style.borderColor = '#6b1a32')} onBlur={e => (e.target.style.borderColor = '#3d1a28')} />

                {/* Unit */}
                <input value={row.unit} onChange={e => setRow(row.id, { unit: e.target.value })}
                  placeholder="10 lb"
                  style={{ ...cell, fontSize: '0.76rem' }}
                  onFocus={e => (e.target.style.borderColor = '#6b1a32')} onBlur={e => (e.target.style.borderColor = '#3d1a28')} />

                {/* Price */}
                <input type="number" step="0.01" min="0" value={row.price} onChange={e => setRow(row.id, { price: e.target.value })}
                  placeholder="9.99"
                  style={{ ...cell, fontSize: '0.82rem' }}
                  onFocus={e => (e.target.style.borderColor = '#6b1a32')} onBlur={e => (e.target.style.borderColor = '#3d1a28')} />

                {/* Photo */}
                <button
                  onClick={() => fileRefs.current[row.id]?.click()}
                  title={row.photo_url ? 'Change photo' : 'Upload photo (AI will fill fields)'}
                  style={{ width: 40, height: 40, borderRadius: 7, overflow: 'hidden', border: `1px dashed ${row.photo_url ? '#6b1a32' : '#3d1a28'}`, background: '#0f0609', cursor: 'pointer', padding: 0, flexShrink: 0, position: 'relative' }}>
                  {row.status === 'uploading' || row.status === 'analyzing' ? (
                    <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 2 }}>
                      <div style={{ width: 14, height: 14, border: '2px solid #3d1a28', borderTopColor: row.status === 'analyzing' ? '#a78bfa' : '#fbbf24', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
                    </div>
                  ) : row.photo_url ? (
                    <img src={row.photo_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : (
                    <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <svg width="14" height="14" fill="none" stroke="#5c3d2e" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
                        <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M17 8l-5-5-5 5M12 3v12"/>
                      </svg>
                    </div>
                  )}
                </button>

                {/* Status */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {rowStatusIcon(row)}
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div style={{ padding: '10px 12px', borderTop: '1px solid #3d1a28', display: 'flex', alignItems: 'center', gap: 10 }}>
          <button onClick={() => addRows(5)} style={{ padding: '7px 14px', background: 'transparent', border: '1px solid #3d1a28', borderRadius: 7, color: '#8b6e58', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer' }}>
            + 5 more rows
          </button>
          <button onClick={() => addRows(20)} style={{ padding: '7px 14px', background: 'transparent', border: '1px solid #3d1a28', borderRadius: 7, color: '#8b6e58', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer' }}>
            + 20 rows
          </button>
          <div style={{ flex: 1 }} />
          {globalError && <span style={{ color: '#f87171', fontSize: '0.78rem' }}>{globalError}</span>}
          <button onClick={saveAll} disabled={saving}
            style={{ padding: '9px 24px', background: '#6b1a32', border: 'none', borderRadius: 9, color: '#f0e6d6', fontWeight: 700, fontSize: '0.88rem', cursor: saving ? 'not-allowed' : 'pointer', opacity: saving ? 0.7 : 1 }}>
            {saving ? 'Saving...' : 'Save All'}
          </button>
        </div>
      </div>

      {/* Spinner keyframe */}
      <style>{`@keyframes spin { to { transform: rotate(360deg) } }`}</style>

      {/* ── EXISTING PRODUCTS ── */}
      {selectedStore && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
            <h2 style={{ color: '#f0e6d6', fontWeight: 700, fontSize: '1rem' }}>
              {selectedStore} — {products.filter(p => p.name !== '__cover__').length} products
            </h2>
            <select value={filterCat} onChange={e => setFilterCat(e.target.value)}
              style={{ ...cell, width: 200, color: filterCat ? '#f0e6d6' : '#5c3d2e', borderRadius: 9, padding: '7px 10px', fontSize: '0.8rem' }}>
              <option value="">All categories</option>
              {allCategories.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>

          {Object.keys(grouped).length === 0 ? (
            <div style={{ textAlign: 'center', padding: '48px 32px', background: '#1a0a0f', borderRadius: 14, border: '1px solid #3d1a28' }}>
              <p style={{ color: '#5c3d2e', fontSize: '0.88rem' }}>No products yet. Drop photos above or fill the sheet and click Save All.</p>
            </div>
          ) : (
            Object.entries(grouped).map(([cat, items]) => (
              <div key={cat} style={{ marginBottom: 24 }}>
                {/* Hidden file input per category for cover photo */}
                <input
                  ref={el => { coverRefs.current[cat] = el }}
                  type="file" accept="image/*" style={{ display: 'none' }}
                  onChange={e => {
                    const file = e.target.files?.[0]
                    if (file) uploadCoverPhoto(cat, file)
                    e.target.value = ''
                  }}
                />
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8, borderBottom: '1px solid #3d1a28', paddingBottom: 8 }}>
                  {/* Cover preview */}
                  <div style={{ width: 34, height: 34, borderRadius: 7, overflow: 'hidden', background: '#0f0609', border: '1px solid #3d1a28', flexShrink: 0 }}>
                    {coverPhotos[cat]
                      ? <img src={coverPhotos[cat]} alt={cat} style={{ width: '100%', height: '100%', objectFit: 'cover' }}/>
                      : <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <svg width="13" height="13" fill="none" stroke="#3d1a28" strokeWidth="1.5" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>
                        </div>}
                  </div>
                  <h3 style={{ color: '#c9a89a', fontWeight: 700, fontSize: '0.78rem', letterSpacing: '0.08em', textTransform: 'uppercase', margin: 0, flex: 1 }}>
                    {cat} <span style={{ color: '#5c3d2e', fontWeight: 400 }}>({items.length})</span>
                  </h3>
                  <button
                    onClick={() => coverRefs.current[cat]?.click()}
                    disabled={uploadingCoverCat === cat}
                    style={{ padding: '4px 12px', background: 'transparent', border: '1px solid #3d1a28', borderRadius: 6, color: '#8b6e58', fontSize: '0.72rem', fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap', opacity: uploadingCoverCat === cat ? 0.5 : 1 }}>
                    {uploadingCoverCat === cat ? 'Uploading...' : coverPhotos[cat] ? 'Change cover' : 'Upload cover'}
                  </button>
                </div>
                <div style={{ background: '#1a0a0f', border: '1px solid #3d1a28', borderRadius: 10, overflow: 'hidden' }}>
                  {items.map((p, idx) => (
                    <div key={p.id} style={{ display: 'grid', gridTemplateColumns: '44px 1fr 120px 90px 72px 80px 90px', gap: 8, padding: '10px 14px', borderBottom: idx < items.length - 1 ? '1px solid #1f0a12' : 'none', alignItems: 'center' }}>
                      <button
                        onClick={() => { setPendingProductId(p.id); existingFileRef.current?.click() }}
                        title="Click to change photo"
                        style={{ width: 40, height: 40, borderRadius: 7, overflow: 'hidden', background: '#0f0609', border: `1px ${p.photo_url ? 'solid #3d1a28' : 'dashed #3d1a28'}`, cursor: 'pointer', padding: 0 }}>
                        {uploadingProductId === p.id ? (
                          <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#8b6e58', fontSize: 10 }}>...</div>
                        ) : p.photo_url ? (
                          <img src={p.photo_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        ) : (
                          <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <svg width="13" height="13" fill="none" stroke="#5c3d2e" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
                              <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M17 8l-5-5-5 5M12 3v12"/>
                            </svg>
                          </div>
                        )}
                      </button>
                      <div>
                        <p style={{ color: '#f0e6d6', fontWeight: 600, fontSize: '0.85rem', margin: 0 }}>{p.name}</p>
                        {p.brand && <p style={{ color: '#8b6e58', fontSize: '0.7rem', margin: 0 }}>{p.brand}</p>}
                      </div>
                      <p style={{ color: '#8b6e58', fontSize: '0.72rem', margin: 0 }}>{p.unit || '—'}</p>
                      <p style={{ color: '#f0e6d6', fontWeight: 700, fontSize: '0.9rem', margin: 0 }}>${Number(p.price).toFixed(2)}</p>
                      <button onClick={() => toggleStock(p)}
                        style={{ fontSize: 10, padding: '3px 8px', borderRadius: 9999, fontWeight: 700, border: 'none', cursor: 'pointer',
                          background: p.in_stock ? 'rgba(61,78,42,0.4)' : 'rgba(100,40,40,0.4)',
                          color: p.in_stock ? '#4ade80' : '#f87171' }}>
                        {p.in_stock ? 'In stock' : 'Out'}
                      </button>
                      <button onClick={() => delProduct(p.id)}
                        style={{ padding: '4px 10px', background: 'rgba(220,38,38,0.1)', border: '1px solid rgba(220,38,38,0.25)', borderRadius: 6, color: '#fca5a5', fontSize: '0.7rem', fontWeight: 600, cursor: 'pointer' }}>
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </>
      )}
    </div>
  )
}
