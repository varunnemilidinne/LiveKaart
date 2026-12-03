'use client'
import React, { useState, useEffect, useRef, useCallback } from 'react'
import { useParams, useRouter } from 'next/navigation'

type Store = {
  id: string; name: string; address: string | null; city: string | null
  latitude: number | null; longitude: number | null; verified: boolean
  logo_url?: string | null; phone?: string | null; website?: string | null
  store_type?: string | null; custom_url?: string | null; created_at: string
}
type Product = {
  id: string; store_name: string; name: string; brand: string | null
  category: string; price: number; unit: string | null
  photo_url: string | null; in_stock: boolean
}
type Deal = {
  id: string; title: string; price: number | null; category: string
  store_name: string | null; status: string; expiry_date: string
  photo_url: string | null; created_at: string
}
type Evt = {
  id: string; title: string; description: string | null
  store_name: string | null; status: string; expiry_date: string
  photo_url: string | null; created_at: string
}
type Tab = 'products' | 'deals' | 'events' | 'info'

const DEAL_CATS = [
  'Produce', 'Dairy', 'Meat', 'Halal Meat', 'Seafood', 'Frozen', 'Bakery',
  'Snacks', 'Beverages', 'Breakfast', 'Rice & Grains', 'Dal & Lentils',
  'Spices', 'Pasta', 'Oils & Sauces', 'Household', 'Bulk', 'Other',
]
const PROD_CATS = [
  'Rice & Grains', 'Dal & Lentils', 'Spices', 'Flours', 'Oils & Ghee',
  'Snacks', 'Frozen', 'Beverages', 'Dairy', 'Fresh Produce',
  'Pooja Items', 'Household', 'Meat & Seafood', 'Pickles & Condiments',
  'Sweets & Desserts', 'Bread & Bakery', 'Canned & Jarred', 'Baby & Kids',
  'Personal Care', 'Utensils & Cookware',
]

const S: Record<string, React.CSSProperties> = {
  inp: { width: '100%', padding: '10px 12px', background: '#0f0609', border: '1.5px solid #3d1a28', borderRadius: 9, color: '#f0e6d6', fontSize: '0.88rem', outline: 'none', boxSizing: 'border-box' },
  btn: { padding: '7px 14px', background: 'rgba(107,26,50,0.25)', border: '1px solid #6b1a32', borderRadius: 8, color: '#f0e6d6', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer' },
  btnPrimary: { padding: '10px 20px', background: '#6b1a32', border: 'none', borderRadius: 10, color: '#f0e6d6', fontWeight: 700, fontSize: '0.88rem', cursor: 'pointer' },
  btnDanger: { padding: '5px 10px', background: 'rgba(220,38,38,0.15)', border: '1px solid rgba(220,38,38,0.3)', borderRadius: 7, color: '#fca5a5', fontSize: '0.73rem', fontWeight: 600, cursor: 'pointer' },
  label: { display: 'block', color: '#c9a89a', fontSize: '0.78rem', fontWeight: 600, marginBottom: 5 },
}

const emptyDeal = { title: '', description: '', price: '', category: 'Produce', expiry_date: '', photo_url: '', status: 'approved' }
const emptyEvt  = { title: '', details: '', start_date: new Date().toISOString().split('T')[0], start_time: '10:00', end_date: new Date().toISOString().split('T')[0], end_time: '21:00', photo_url: '', status: 'approved' }
const emptyProd = { name: '', brand: '', category: 'Rice & Grains', price: '', unit: '', photo_url: '', in_stock: true }

export default function StorePage() {
  const params  = useParams()
  const router  = useRouter()
  const storeId = params.id as string

  const [store,    setStore]    = useState<Store | null>(null)
  const [tab,      setTab]      = useState<Tab>('products')
  const [products, setProducts] = useState<Product[]>([])
  const [deals,    setDeals]    = useState<Deal[]>([])
  const [events,   setEvents]   = useState<Evt[]>([])
  const [loading,  setLoading]  = useState(true)
  const [filterCat, setFilterCat] = useState('')

  // Category cover photos
  const [coverPhotos, setCoverPhotos] = useState<Record<string, string>>({})
  const [uploadingCoverCat, setUploadingCoverCat] = useState<string | null>(null)
  const coverRefs = useRef<Record<string, HTMLInputElement | null>>({})

  // Existing product photo upload
  const [pendingProductId, setPendingProductId] = useState<string | null>(null)
  const existingFileRef = useRef<HTMLInputElement | null>(null)

  // Product modal
  const [prodModal,   setProdModal]   = useState(false)
  const [editingProd, setEditingProd] = useState<Product | null>(null)
  const [prodForm,    setProdForm]    = useState({ ...emptyProd })
  const [prodSaving,  setProdSaving]  = useState(false)
  const [prodErr,     setProdErr]     = useState('')
  const prodFileRef = useRef<HTMLInputElement>(null)
  const [prodUploading, setProdUploading] = useState(false)

  // Deal modal
  const [dealModal,   setDealModal]   = useState(false)
  const [editingDeal, setEditingDeal] = useState<Deal | null>(null)
  const [dealForm,    setDealForm]    = useState({ ...emptyDeal })
  const [dealSaving,  setDealSaving]  = useState(false)
  const [dealErr,     setDealErr]     = useState('')
  const dealFileRef = useRef<HTMLInputElement>(null)
  const [dealUploading, setDealUploading] = useState(false)

  // Event modal
  const [evtModal,   setEvtModal]   = useState(false)
  const [editingEvt, setEditingEvt] = useState<Evt | null>(null)
  const [evtForm,    setEvtForm]    = useState({ ...emptyEvt })
  const [evtSaving,  setEvtSaving]  = useState(false)
  const [evtErr,     setEvtErr]     = useState('')
  const evtFileRef = useRef<HTMLInputElement>(null)
  const [evtUploading, setEvtUploading] = useState(false)

  // Store info edit modal
  const [infoModal,  setInfoModal]  = useState(false)
  type HoursDay = { open: string; close: string; closed: boolean }
  const defaultHours = (): Record<string, HoursDay> => ({
    Mon: { open: '09:00', close: '21:00', closed: false },
    Tue: { open: '09:00', close: '21:00', closed: false },
    Wed: { open: '09:00', close: '21:00', closed: false },
    Thu: { open: '09:00', close: '21:00', closed: false },
    Fri: { open: '09:00', close: '21:00', closed: false },
    Sat: { open: '10:00', close: '20:00', closed: false },
    Sun: { open: '11:00', close: '18:00', closed: false },
  })
  const [infoForm,   setInfoForm]   = useState({ name: '', address: '', city: '', phone: '', website: '', custom_url: '', store_type: '', hours: defaultHours() })
  const [infoSaving, setInfoSaving] = useState(false)
  const [infoErr,    setInfoErr]    = useState('')

  // Banner generator
  const [bannerModal,      setBannerModal]      = useState(false)
  const [bannerTheme,      setBannerTheme]      = useState('red')
  const [bannerGenerating, setBannerGenerating] = useState(false)

  // Price scan from photo
  type ScanRow = {
    extracted_name: string; new_price: number
    matched_product_id: string | null; matched_product_name: string | null
    current_price: number | null; category: string | null; match_confidence: number
    apply: boolean; edited_price: string
  }
  const [scanModal,    setScanModal]    = useState(false)
  const [scanLoading,  setScanLoading]  = useState(false)
  const [scanErr,      setScanErr]      = useState('')
  const [scanRows,     setScanRows]     = useState<ScanRow[]>([])
  const [scanApplying, setScanApplying] = useState(false)
  const [scanMsg,      setScanMsg]      = useState('')
  const scanFileRef = useRef<HTMLInputElement>(null)

  const runPriceScan = async (file: File) => {
    setScanLoading(true); setScanErr(''); setScanRows([]); setScanMsg('')
    try {
      const reader = new FileReader()
      const base64 = await new Promise<string>((resolve, reject) => {
        reader.onload = e => resolve((e.target?.result as string).split(',')[1])
        reader.onerror = reject
        reader.readAsDataURL(file)
      })
      const res = await fetch('/api/admin/price-scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...auth() },
        body: JSON.stringify({ image_base64: base64, image_type: file.type, store_id: storeId }),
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
      const res = await fetch(`/api/admin/products/${row.matched_product_id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...auth() },
        body: JSON.stringify({ price: parseFloat(row.edited_price) }),
      })
      if (res.ok) ok++
    }
    setScanMsg(`Updated ${ok} of ${toApply.length} products`)
    setScanApplying(false)
    if (store) loadProducts(store.name)
  }

  // Catalog import
  const [catalogDragging,  setCatalogDragging]  = useState(false)
  const [catalogImporting, setCatalogImporting] = useState(false)
  const [catalogMsg,       setCatalogMsg]       = useState('')
  const catalogRef = useRef<HTMLInputElement>(null)

  const auth = () => ({ Authorization: `Bearer ${localStorage.getItem('lk_admin_token') ?? ''}` })

  const loadStore = useCallback(async () => {
    const res = await fetch(`/api/admin/stores/${storeId}`, { headers: auth() })
    if (res.ok) {
      const s = await res.json()
      setStore(s)
      const savedHours = s.store_hours && typeof s.store_hours === 'object' ? s.store_hours : {}
      setInfoForm({ name: s.name || '', address: s.address || '', city: s.city || '', phone: s.phone || '', website: s.website || '', custom_url: s.custom_url || '', store_type: s.store_type || '', hours: { ...defaultHours(), ...savedHours } })
    }
  }, [storeId])

  const loadProducts = useCallback(async (storeName: string) => {
    const res = await fetch(`/api/admin/products?store=${encodeURIComponent(storeName)}&business_id=${storeId}`, { headers: auth() })
    if (res.ok) setProducts((await res.json()).filter((p: Product) => p.name !== '__cover__'))
  }, [storeId])

  const loadDeals = useCallback(async () => {
    const res = await fetch(`/api/admin/deals?business_id=${storeId}`, { headers: auth() })
    if (res.ok) setDeals((await res.json()).filter((d: Deal) => d.category !== 'event'))
  }, [storeId])

  const loadEvents = useCallback(async () => {
    const res = await fetch(`/api/admin/events?business_id=${storeId}`, { headers: auth() })
    if (res.ok) setEvents(await res.json())
  }, [storeId])

  const loadCovers = useCallback(async () => {
    try {
      const res = await fetch(`/api/store/${storeId}`)
      if (res.ok) { const d = await res.json(); if (d.category_covers) setCoverPhotos(d.category_covers) }
    } catch {}
  }, [storeId])

  useEffect(() => {
    loadStore().then(() => setLoading(false))
    loadCovers()
  }, [loadStore, loadCovers])

  useEffect(() => {
    if (!store) return
    loadProducts(store.name)
    loadDeals()
    loadEvents()
  }, [store, loadProducts, loadDeals, loadEvents])

  const uploadFile = async (file: File, folder: string): Promise<string | null> => {
    const fd = new FormData()
    fd.append('file', file); fd.append('bucket', 'livekaart-public'); fd.append('folder', folder)
    const res = await fetch('/api/admin/upload', { method: 'POST', headers: auth(), body: fd })
    if (res.ok) { const { url } = await res.json(); return url }
    return null
  }

  const uploadCoverPhoto = async (cat: string, file: File) => {
    setUploadingCoverCat(cat)
    try {
      const fd = new FormData()
      fd.append('file', file); fd.append('bucket', 'livekaart-public'); fd.append('folder', 'category-covers')
      const upRes = await fetch('/api/admin/upload', { method: 'POST', headers: auth(), body: fd })
      if (!upRes.ok) return
      const { url } = await upRes.json()
      const saveRes = await fetch(`/api/admin/stores/${storeId}/category-cover`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...auth() },
        body: JSON.stringify({ category: cat, coverUrl: url }),
      })
      if (saveRes.ok) { const d = await saveRes.json(); setCoverPhotos(d.category_covers || {}) }
    } finally {
      setUploadingCoverCat(null)
    }
  }

  const uploadProductPhoto = async (productId: string, file: File) => {
    const url = await uploadFile(file, 'products')
    if (url) {
      await fetch(`/api/admin/products/${productId}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json', ...auth() },
        body: JSON.stringify({ photo_url: url }),
      })
      if (store) loadProducts(store.name)
    }
  }

  const importCatalog = async (file: File) => {
    if (!store) return
    setCatalogImporting(true); setCatalogMsg('Extracting products from catalog...')
    try {
      const fd = new FormData(); fd.append('file', file)
      const res = await fetch('/api/admin/ai-catalog-rows', { method: 'POST', headers: auth(), body: fd })
      if (!res.ok) { setCatalogMsg('AI extraction failed'); return }
      const { rows } = await res.json()
      if (!rows?.length) { setCatalogMsg('No products found in file'); return }
      setCatalogMsg(`Saving ${rows.length} products...`)
      let saved = 0
      for (const row of rows) {
        const cat = PROD_CATS.includes(row.category) ? row.category : 'Other'
        const r = await fetch('/api/admin/products', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...auth() },
          body: JSON.stringify({ store_name: store.name, business_id: store.id, name: row.name, brand: row.brand || null, category: cat, unit: row.unit || null, price: parseFloat(row.price) || 0, in_stock: true }),
        })
        if (r.ok) saved++
      }
      setCatalogMsg(`${saved} of ${rows.length} products imported`)
      loadProducts(store.name)
    } catch { setCatalogMsg('Import failed — try again') }
    finally { setCatalogImporting(false) }
  }

  // Save product
  const saveProd = async (e: React.FormEvent) => {
    e.preventDefault(); setProdSaving(true); setProdErr('')
    try {
      const payload = { store_name: store!.name, business_id: store!.id, name: prodForm.name, brand: prodForm.brand || null, category: prodForm.category, price: parseFloat(prodForm.price) || 0, unit: prodForm.unit || null, photo_url: prodForm.photo_url || null, in_stock: prodForm.in_stock }
      const url = editingProd ? `/api/admin/products/${editingProd.id}` : '/api/admin/products'
      const res = await fetch(url, { method: editingProd ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json', ...auth() }, body: JSON.stringify(payload) })
      if (res.ok) { setProdModal(false); loadProducts(store!.name) }
      else { const d = await res.json().catch(() => ({})); setProdErr(d.error || `Save failed (${res.status})`) }
    } catch (err: any) { setProdErr(err.message || 'Network error') }
    finally { setProdSaving(false) }
  }

  const delProd = async (id: string) => {
    if (!confirm('Delete this product?')) return
    await fetch(`/api/admin/products/${id}`, { method: 'DELETE', headers: auth() })
    loadProducts(store!.name)
  }

  // Save deal
  const saveDeal = async (e: React.FormEvent) => {
    e.preventDefault(); setDealSaving(true); setDealErr('')
    try {
      const payload = { ...dealForm, price: dealForm.price ? parseFloat(dealForm.price) : null, business_id: store!.id, store_name: store!.name }
      const url = editingDeal ? `/api/admin/deals/${editingDeal.id}` : '/api/admin/deals'
      const res = await fetch(url, { method: editingDeal ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json', ...auth() }, body: JSON.stringify(payload) })
      if (res.ok) { setDealModal(false); loadDeals() }
      else { const d = await res.json().catch(() => ({})); setDealErr(d.error || `Save failed (${res.status})`) }
    } catch (err: any) { setDealErr(err.message || 'Network error') }
    finally { setDealSaving(false) }
  }

  const delDeal = async (id: string) => {
    if (!confirm('Delete this deal?')) return
    await fetch(`/api/admin/deals/${id}`, { method: 'DELETE', headers: auth() }); loadDeals()
  }

  // Save event
  const saveEvt = async (e: React.FormEvent) => {
    e.preventDefault(); setEvtSaving(true); setEvtErr('')
    try {
      const timeline = `${evtForm.start_date} ${evtForm.start_time} – ${evtForm.end_date} ${evtForm.end_time}`
      const description = evtForm.details.trim() ? `${timeline}\n${evtForm.details.trim()}` : timeline
      const payload = { title: evtForm.title, description, expiry_date: evtForm.end_date, photo_url: evtForm.photo_url || null, status: evtForm.status, business_id: store!.id, store_name: store!.name }
      const url = editingEvt ? `/api/admin/events/${editingEvt.id}` : '/api/admin/events'
      const res = await fetch(url, { method: editingEvt ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json', ...auth() }, body: JSON.stringify(payload) })
      if (res.ok) { setEvtModal(false); loadEvents() }
      else { const d = await res.json().catch(() => ({})); setEvtErr(d.error || `Save failed (${res.status})`) }
    } catch (err: any) { setEvtErr(err.message || 'Network error') }
    finally { setEvtSaving(false) }
  }

  const delEvt = async (id: string) => {
    if (!confirm('Delete this event?')) return
    await fetch(`/api/admin/events/${id}`, { method: 'DELETE', headers: auth() }); loadEvents()
  }

  // Save store info
  const saveInfo = async (e: React.FormEvent) => {
    e.preventDefault(); setInfoSaving(true); setInfoErr('')
    try {
      const res = await fetch(`/api/admin/stores/${storeId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...auth() },
        body: JSON.stringify({ name: infoForm.name, address: infoForm.address || null, city: infoForm.city || null, phone: infoForm.phone || null, website: infoForm.website || null, custom_url: infoForm.custom_url || null, store_type: infoForm.store_type || null, store_hours: infoForm.hours }),
      })
      if (res.ok) { const s = await res.json(); setStore(s); setInfoModal(false) }
      else { const d = await res.json().catch(() => ({})); setInfoErr(d.error || `Save failed (${res.status})`) }
    } catch (err: any) { setInfoErr(err.message || 'Network error') }
    finally { setInfoSaving(false) }
  }

  const BANNER_THEMES: Record<string, { g1: string; g2: string; fg: string; sub: string; accent: string }> = {
    red:    { g1: '#6b1a32', g2: '#2a0a14', fg: '#fff5f0', sub: '#c9a89a', accent: '#fbbf24' },
    green:  { g1: '#14532d', g2: '#052e16', fg: '#f0fdf4', sub: '#86efac', accent: '#4ade80' },
    blue:   { g1: '#1e3a5f', g2: '#0c1a2e', fg: '#eff6ff', sub: '#93c5fd', accent: '#60a5fa' },
    orange: { g1: '#9a3412', g2: '#431407', fg: '#fff7ed', sub: '#fed7aa', accent: '#fb923c' },
    dark:   { g1: '#18181b', g2: '#09090b', fg: '#fafafa', sub: '#a1a1aa', accent: '#f59e0b' },
  }

  const generateBanner = async (): Promise<void> => {
    setBannerGenerating(true)
    try {
      const canvas = document.createElement('canvas')
      canvas.width = 1200; canvas.height = 630
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      const th = BANNER_THEMES[bannerTheme]

      const g = ctx.createLinearGradient(0, 0, 1200, 630)
      g.addColorStop(0, th.g1); g.addColorStop(1, th.g2)
      ctx.fillStyle = g; ctx.fillRect(0, 0, 1200, 630)

      ctx.fillStyle = th.accent; ctx.fillRect(0, 0, 6, 630)

      ctx.fillStyle = th.accent + '33'
      ctx.fillRect(0, 540, 1200, 90)

      ctx.fillStyle = th.accent; ctx.font = 'bold 22px Arial'
      ctx.fillText((store?.name || '').toUpperCase(), 60, 90)

      const titleLen = dealForm.title.length
      const titleSize = titleLen > 50 ? 44 : titleLen > 30 ? 56 : 70
      ctx.fillStyle = th.fg; ctx.font = `bold ${titleSize}px Arial`
      canvasWrap(ctx, dealForm.title, 60, 210, 1100, titleSize * 1.3)

      if (dealForm.description) {
        ctx.fillStyle = th.sub; ctx.font = '400 28px Arial'
        canvasWrap(ctx, dealForm.description, 60, 390, 1100, 42)
      }

      if (dealForm.price) {
        ctx.fillStyle = th.accent; ctx.font = 'bold 52px Arial'
        ctx.fillText(`$${dealForm.price}`, 60, 590)
      }

      ctx.fillStyle = th.accent + '44'
      canvasRoundRect(ctx, 1040, 28, 130, 44, 10); ctx.fill()
      ctx.fillStyle = th.accent; ctx.font = 'bold 18px Arial'
      ctx.fillText('DEAL', 1078, 54)

      await new Promise<void>(resolve => {
        canvas.toBlob(async blob => {
          if (!blob) { resolve(); return }
          const file = new File([blob], 'deal-banner.png', { type: 'image/png' })
          const url = await uploadFile(file, 'deals')
          if (url) setDealForm(f => ({ ...f, photo_url: url }))
          resolve()
        }, 'image/png', 0.92)
      })
      setBannerModal(false)
    } finally {
      setBannerGenerating(false)
    }
  }

  function canvasWrap(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lh: number) {
    const words = text.split(' '); let line = ''; let cy = y
    for (const w of words) {
      const t = line + w + ' '
      if (ctx.measureText(t).width > maxW && line) { ctx.fillText(line.trim(), x, cy); line = w + ' '; cy += lh }
      else line = t
    }
    if (line.trim()) ctx.fillText(line.trim(), x, cy)
  }

  function canvasRoundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
    ctx.beginPath()
    ctx.moveTo(x+r,y); ctx.lineTo(x+w-r,y); ctx.quadraticCurveTo(x+w,y,x+w,y+r)
    ctx.lineTo(x+w,y+h-r); ctx.quadraticCurveTo(x+w,y+h,x+w-r,y+h)
    ctx.lineTo(x+r,y+h); ctx.quadraticCurveTo(x,y+h,x,y+h-r)
    ctx.lineTo(x,y+r); ctx.quadraticCurveTo(x,y,x+r,y); ctx.closePath()
  }

  if (loading) return <div style={{ padding: 32, color: '#8b6e58', fontFamily: '-apple-system, sans-serif' }}>Loading...</div>
  if (!store)  return <div style={{ padding: 32, color: '#fca5a5', fontFamily: '-apple-system, sans-serif' }}>Store not found.</div>

  // Group products by category
  const grouped: Record<string, Product[]> = {}
  products
    .filter(p => !filterCat || p.category === filterCat)
    .forEach(p => { if (!grouped[p.category]) grouped[p.category] = []; grouped[p.category].push(p) })
  const sortedCats = Object.keys(grouped).sort()
  const allCats = Array.from(new Set(products.map(p => p.category))).sort()

  const tabStyle = (t: Tab): React.CSSProperties => ({
    padding: '9px 18px', background: tab === t ? '#6b1a32' : 'transparent',
    border: tab === t ? 'none' : '1px solid #3d1a28', borderRadius: 8,
    color: tab === t ? '#f0e6d6' : '#8b6e58', fontWeight: 700, fontSize: '0.82rem', cursor: 'pointer',
  })

  return (
    <div style={{ padding: 32, fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif', maxWidth: 1100 }}>

      {/* Hidden file inputs */}
      <input ref={existingFileRef} type="file" accept="image/*" style={{ display: 'none' }}
        onChange={e => {
          const file = e.target.files?.[0]
          if (file && pendingProductId) uploadProductPhoto(pendingProductId, file)
          e.target.value = ''
        }} />
      {Object.keys(coverRefs.current || {}).map(cat => null) /* rendered inline below */}

      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 28 }}>
        <button onClick={() => router.push('/admin/stores')} style={{ background: 'transparent', border: '1px solid #3d1a28', borderRadius: 8, padding: '6px 12px', color: '#8b6e58', cursor: 'pointer', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: 6 }}>
          <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round"/></svg>
          Stores
        </button>
        {store.logo_url
          ? <img src={store.logo_url} alt="" style={{ width: 44, height: 44, borderRadius: 10, objectFit: 'cover', border: '1px solid #3d1a28' }} />
          : <div style={{ width: 44, height: 44, borderRadius: 10, background: '#6b1a3233', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#6b1a32', fontWeight: 700, fontSize: 18 }}>{store.name[0]}</div>
        }
        <div>
          <h1 style={{ color: '#f0e6d6', fontWeight: 700, fontSize: '1.35rem', margin: 0 }}>{store.name}</h1>
          <p style={{ color: '#8b6e58', fontSize: '0.8rem', margin: 0 }}>{store.city || store.address || 'No location set'}</p>
        </div>
        <div style={{ marginLeft: 'auto' }}>
          <span style={{ fontSize: 11, padding: '4px 10px', borderRadius: 9999, fontWeight: 700, background: store.verified ? 'rgba(61,78,42,0.4)' : 'rgba(100,80,40,0.4)', color: store.verified ? '#4ade80' : '#fbbf24' }}>
            {store.verified ? 'Verified' : 'Pending'}
          </span>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 24 }}>
        {(['products', 'deals', 'events', 'info'] as Tab[]).map(t => (
          <button key={t} onClick={() => setTab(t)} style={tabStyle(t)}>
            {t.charAt(0).toUpperCase() + t.slice(1)}
            {t !== 'info' && <span style={{ marginLeft: 6, opacity: 0.6, fontWeight: 400, fontSize: '0.75rem' }}>({t === 'products' ? products.length : t === 'deals' ? deals.length : events.length})</span>}
          </button>
        ))}
      </div>

      {/* ---- PRODUCTS TAB ---- */}
      {tab === 'products' && (
        <div>
          {/* Toolbar */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ color: '#f0e6d6', fontWeight: 700, fontSize: '1rem' }}>{store.name} — {products.length} products</span>
              {allCats.length > 1 && (
                <select value={filterCat} onChange={e => setFilterCat(e.target.value)}
                  style={{ padding: '5px 10px', background: '#0f0609', border: '1px solid #3d1a28', borderRadius: 7, color: '#c9a89a', fontSize: '0.78rem', outline: 'none' }}>
                  <option value="">All categories</option>
                  {allCats.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              )}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={() => { setScanModal(true); setScanRows([]); setScanErr(''); setScanMsg('') }}
                style={{ ...S.btn, background: 'rgba(139,0,0,0.2)', border: '1px solid rgba(185,28,28,0.4)', color: '#fca5a5' }}>
                Update Prices from Photo
              </button>
              <input ref={scanFileRef} type="file" accept="image/*" style={{ display: 'none' }}
                onChange={e => { if (e.target.files?.[0]) runPriceScan(e.target.files[0]); e.target.value = '' }} />
              <button onClick={() => catalogRef.current?.click()} disabled={catalogImporting}
                style={{ ...S.btn, background: 'rgba(34,100,60,0.2)', border: '1px solid rgba(74,222,128,0.3)', color: '#4ade80', opacity: catalogImporting ? 0.6 : 1 }}>
                {catalogImporting ? 'Importing...' : 'Import Catalog'}
              </button>
              <input ref={catalogRef} type="file" accept="image/*,.pdf,.csv,.tsv,.txt" style={{ display: 'none' }}
                onChange={e => { if (e.target.files?.[0]) importCatalog(e.target.files[0]); e.target.value = '' }} />
              <button onClick={() => { setEditingProd(null); setProdForm({ ...emptyProd }); setProdErr(''); setProdModal(true) }} style={S.btnPrimary}>
                + Add Product
              </button>
            </div>
          </div>

          {catalogMsg && (
            <div style={{ background: catalogMsg.includes('fail') ? 'rgba(220,38,38,0.1)' : 'rgba(34,100,60,0.15)', border: '1px solid rgba(74,222,128,0.25)', borderRadius: 8, padding: '9px 14px', color: catalogMsg.includes('fail') ? '#fca5a5' : '#4ade80', fontSize: '0.8rem', marginBottom: 12 }}>
              {catalogMsg}
            </div>
          )}

          {/* Drag-drop catalog import */}
          <div
            onDragOver={e => { e.preventDefault(); setCatalogDragging(true) }}
            onDragLeave={() => setCatalogDragging(false)}
            onDrop={e => { e.preventDefault(); setCatalogDragging(false); const f = e.dataTransfer.files[0]; if (f) importCatalog(f) }}
            onClick={() => catalogRef.current?.click()}
            style={{ border: `2px dashed ${catalogDragging ? '#4ade80' : '#2a3d1a'}`, borderRadius: 10, padding: '12px 20px', marginBottom: 20, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 10, background: catalogDragging ? 'rgba(34,100,60,0.1)' : 'transparent' }}>
            <svg width="16" height="16" fill="none" stroke="#4ade80" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" strokeLinecap="round" strokeLinejoin="round"/></svg>
            <span style={{ color: '#4ade80', fontSize: '0.78rem', fontWeight: 600 }}>Drop a catalog image, PDF, or CSV to bulk-import products</span>
          </div>

          {/* Category groups */}
          {sortedCats.length === 0 && (
            <div style={{ padding: 40, textAlign: 'center', color: '#5c3d2e', fontSize: '0.88rem', background: '#1a0a0f', border: '1px solid #3d1a28', borderRadius: 12 }}>
              No products yet. Add one or import a catalog.
            </div>
          )}

          {sortedCats.map(cat => {
            const catProds = grouped[cat]
            const cover    = coverPhotos[cat]
            return (
              <div key={cat} style={{ marginBottom: 20 }}>
                {/* Category header */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 16px', background: '#150810', border: '1px solid #3d1a28', borderRadius: '12px 12px 0 0', borderBottom: 'none' }}>
                  {/* Cover thumbnail — click to upload */}
                  <div
                    onClick={() => coverRefs.current[cat]?.click()}
                    style={{ width: 32, height: 32, borderRadius: 7, border: '1px solid #3d1a28', background: '#0f0609', overflow: 'hidden', cursor: 'pointer', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    {cover
                      ? <img src={cover} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      : <svg width="14" height="14" fill="none" stroke="#5c3d2e" strokeWidth="1.5" viewBox="0 0 24 24"><path d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" strokeLinecap="round" strokeLinejoin="round"/></svg>
                    }
                  </div>
                  <input
                    key={cat}
                    ref={el => { coverRefs.current[cat] = el }}
                    type="file" accept="image/*" style={{ display: 'none' }}
                    onChange={e => { if (e.target.files?.[0]) uploadCoverPhoto(cat, e.target.files[0]); e.target.value = '' }} />

                  <span style={{ color: '#c9a89a', fontWeight: 800, fontSize: '0.77rem', letterSpacing: '0.1em', textTransform: 'uppercase' }}>{cat}</span>
                  <span style={{ color: '#5c3d2e', fontSize: '0.73rem' }}>({catProds.length})</span>

                  <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
                    {uploadingCoverCat === cat && <span style={{ color: '#8b6e58', fontSize: '0.7rem' }}>Uploading cover...</span>}
                    <button onClick={() => coverRefs.current[cat]?.click()}
                      style={{ padding: '3px 10px', background: 'transparent', border: '1px solid #3d1a28', borderRadius: 6, color: '#5c3d2e', fontSize: '0.7rem', cursor: 'pointer' }}>
                      Upload cover
                    </button>
                  </div>
                </div>

                {/* Products in this category */}
                <div style={{ background: '#1a0a0f', border: '1px solid #3d1a28', borderTop: 'none', borderRadius: '0 0 12px 12px', overflow: 'hidden' }}>
                  {catProds.map((p, pi) => (
                    <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '11px 16px', borderTop: pi > 0 ? '1px solid #2a1018' : 'none' }}>
                      {/* Photo — click to upload */}
                      <div
                        onClick={() => { setPendingProductId(p.id); existingFileRef.current?.click() }}
                        style={{ width: 46, height: 46, borderRadius: 9, border: '1px dashed #3d1a28', background: '#0f0609', overflow: 'hidden', cursor: 'pointer', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        {p.photo_url
                          ? <img src={p.photo_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                          : <svg width="16" height="16" fill="none" stroke="#3d1a28" strokeWidth="1.5" viewBox="0 0 24 24"><path d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" strokeLinecap="round" strokeLinejoin="round"/></svg>
                        }
                      </div>
                      {/* Name + brand */}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <p style={{ color: '#f0e6d6', fontWeight: 700, fontSize: '0.9rem', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</p>
                        {p.brand && <p style={{ color: '#8b6e58', fontSize: '0.75rem', margin: 0 }}>{p.brand}</p>}
                      </div>
                      {/* Unit */}
                      <span style={{ color: '#8b6e58', fontSize: '0.78rem', minWidth: 60, textAlign: 'right' }}>{p.unit || '—'}</span>
                      {/* Price */}
                      <span style={{ color: '#f0e6d6', fontWeight: 700, fontSize: '0.92rem', minWidth: 54, textAlign: 'right' }}>${p.price}</span>
                      {/* Stock badge */}
                      <span style={{ fontSize: 11, padding: '3px 10px', borderRadius: 9999, fontWeight: 700, background: p.in_stock ? 'rgba(61,78,42,0.4)' : 'rgba(100,40,40,0.4)', color: p.in_stock ? '#4ade80' : '#fca5a5', whiteSpace: 'nowrap', minWidth: 62, textAlign: 'center' }}>
                        {p.in_stock ? 'In stock' : 'Out'}
                      </span>
                      {/* Actions */}
                      <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
                        <button onClick={() => { setEditingProd(p); setProdForm({ name: p.name, brand: p.brand || '', category: p.category, price: String(p.price), unit: p.unit || '', photo_url: p.photo_url || '', in_stock: p.in_stock }); setProdErr(''); setProdModal(true) }} style={S.btn}>Edit</button>
                        <button onClick={() => delProd(p.id)} style={S.btnDanger}>Remove</button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* ---- DEALS TAB ---- */}
      {tab === 'deals' && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <p style={{ color: '#8b6e58', fontSize: '0.83rem', margin: 0 }}>{deals.length} deals for {store.name}</p>
            <button onClick={() => { setEditingDeal(null); setDealForm({ ...emptyDeal }); setDealErr(''); setDealModal(true) }} style={S.btnPrimary}>+ Add Deal</button>
          </div>
          <div style={{ background: '#1a0a0f', border: '1px solid #3d1a28', borderRadius: 12, overflow: 'hidden' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr style={{ borderBottom: '1px solid #3d1a28' }}>
                {['Photo', 'Title', 'Category', 'Price', 'Expires', 'Status', 'Actions'].map(h => (
                  <th key={h} style={{ padding: '10px 14px', textAlign: 'left', color: '#8b6e58', fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase' }}>{h}</th>
                ))}
              </tr></thead>
              <tbody>
                {deals.map(d => (
                  <tr key={d.id} style={{ borderTop: '1px solid #2a1018' }}>
                    <td style={{ padding: '10px 14px' }}>
                      {d.photo_url ? <img src={d.photo_url} alt="" style={{ width: 34, height: 34, borderRadius: 7, objectFit: 'cover' }} /> : <div style={{ width: 34, height: 34, borderRadius: 7, background: '#3d1a2822' }} />}
                    </td>
                    <td style={{ padding: '10px 14px', color: '#f0e6d6', fontWeight: 600, fontSize: '0.85rem', maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.title}</td>
                    <td style={{ padding: '10px 14px', color: '#8b6e58', fontSize: '0.78rem' }}>{d.category}</td>
                    <td style={{ padding: '10px 14px', color: '#f0e6d6', fontWeight: 700 }}>{d.price != null ? `$${d.price}` : '—'}</td>
                    <td style={{ padding: '10px 14px', color: '#8b6e58', fontSize: '0.78rem' }}>{d.expiry_date}</td>
                    <td style={{ padding: '10px 14px' }}>
                      <span style={{ fontSize: 11, padding: '3px 8px', borderRadius: 9999, fontWeight: 700, background: d.status === 'approved' ? 'rgba(61,78,42,0.4)' : 'rgba(100,80,40,0.4)', color: d.status === 'approved' ? '#4ade80' : '#fbbf24' }}>{d.status}</span>
                    </td>
                    <td style={{ padding: '10px 14px' }}>
                      <div style={{ display: 'flex', gap: 5 }}>
                        <button onClick={() => { setEditingDeal(d); setDealForm({ title: d.title, description: '', price: d.price?.toString() || '', category: d.category, expiry_date: d.expiry_date, photo_url: d.photo_url || '', status: d.status }); setDealErr(''); setDealModal(true) }} style={S.btn}>Edit</button>
                        <button onClick={() => delDeal(d.id)} style={S.btnDanger}>Delete</button>
                      </div>
                    </td>
                  </tr>
                ))}
                {!deals.length && <tr><td colSpan={7} style={{ padding: 36, textAlign: 'center', color: '#5c3d2e', fontSize: '0.85rem' }}>No deals yet. Click "+ Add Deal" to create one.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ---- EVENTS TAB ---- */}
      {tab === 'events' && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <p style={{ color: '#8b6e58', fontSize: '0.83rem', margin: 0 }}>{events.length} events for {store.name}</p>
            <button onClick={() => { setEditingEvt(null); setEvtForm({ ...emptyEvt }); setEvtErr(''); setEvtModal(true) }} style={S.btnPrimary}>+ Add Event</button>
          </div>
          <div style={{ background: '#1a0a0f', border: '1px solid #3d1a28', borderRadius: 12, overflow: 'hidden' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr style={{ borderBottom: '1px solid #3d1a28' }}>
                {['Photo', 'Title', 'Timeline', 'Status', 'Actions'].map(h => (
                  <th key={h} style={{ padding: '10px 14px', textAlign: 'left', color: '#8b6e58', fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase' }}>{h}</th>
                ))}
              </tr></thead>
              <tbody>
                {events.map(ev => (
                  <tr key={ev.id} style={{ borderTop: '1px solid #2a1018' }}>
                    <td style={{ padding: '10px 14px' }}>
                      {ev.photo_url ? <img src={ev.photo_url} alt="" style={{ width: 34, height: 34, borderRadius: 7, objectFit: 'cover' }} /> : <div style={{ width: 34, height: 34, borderRadius: 7, background: '#3d1a2822' }} />}
                    </td>
                    <td style={{ padding: '10px 14px', color: '#f0e6d6', fontWeight: 600, fontSize: '0.85rem', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{ev.title}</td>
                    <td style={{ padding: '10px 14px', color: '#8b6e58', fontSize: '0.75rem', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{ev.description?.split('\n')[0] || ev.expiry_date}</td>
                    <td style={{ padding: '10px 14px' }}>
                      <span style={{ fontSize: 11, padding: '3px 8px', borderRadius: 9999, fontWeight: 700, background: ev.status === 'approved' ? 'rgba(61,78,42,0.4)' : 'rgba(100,80,40,0.4)', color: ev.status === 'approved' ? '#4ade80' : '#fbbf24' }}>{ev.status}</span>
                    </td>
                    <td style={{ padding: '10px 14px' }}>
                      <div style={{ display: 'flex', gap: 5 }}>
                        <button onClick={() => {
                          setEditingEvt(ev)
                          const desc = ev.description ?? ''
                          const m = desc.match(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) – (\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})/)
                          const details = m ? desc.slice(m[0].length).replace(/^\n/, '') : desc
                          setEvtForm({ title: ev.title, details, start_date: m ? m[1] : ev.expiry_date, start_time: m ? m[2] : '10:00', end_date: m ? m[3] : ev.expiry_date, end_time: m ? m[4] : '21:00', photo_url: ev.photo_url || '', status: ev.status })
                          setEvtErr(''); setEvtModal(true)
                        }} style={S.btn}>Edit</button>
                        <button onClick={() => delEvt(ev.id)} style={S.btnDanger}>Delete</button>
                      </div>
                    </td>
                  </tr>
                ))}
                {!events.length && <tr><td colSpan={5} style={{ padding: 36, textAlign: 'center', color: '#5c3d2e', fontSize: '0.85rem' }}>No events yet. Click "+ Add Event" to create one.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ---- INFO TAB ---- */}
      {tab === 'info' && (
        <div style={{ maxWidth: 520 }}>
          <div style={{ background: '#1a0a0f', border: '1px solid #3d1a28', borderRadius: 14, padding: 24, display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 14 }}>
            <InfoRow label="Store Name"  value={store.name} />
            <InfoRow label="Address"     value={store.address} />
            <InfoRow label="City"        value={store.city} />
            <InfoRow label="Phone"       value={store.phone} />
            <InfoRow label="Website"     value={store.website} />
            <InfoRow label="Custom URL"  value={store.custom_url} />
            <InfoRow label="Type"        value={store.store_type} />
            <InfoRow label="Status"      value={store.verified ? 'Verified' : 'Pending'} />
            <InfoRow label="Store ID"    value={store.id} mono />
          </div>

          {/* Store hours display */}
          {infoForm.hours && (
            <div style={{ background: '#1a0a0f', border: '1px solid #3d1a28', borderRadius: 14, padding: 20, marginBottom: 14 }}>
              <p style={{ color: '#c9a89a', fontSize: '0.78rem', fontWeight: 700, marginBottom: 12 }}>Store Hours</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                {(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const).map(day => {
                  const h = infoForm.hours[day] || { open: '09:00', close: '21:00', closed: false }
                  const fmt = (t: string) => { const [hh, mm] = t.split(':'); const h = parseInt(hh); return `${h % 12 || 12}:${mm} ${h < 12 ? 'AM' : 'PM'}` }
                  return (
                    <div key={day} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span style={{ color: '#8b6e58', fontSize: '0.75rem', fontWeight: 700, minWidth: 32 }}>{day}</span>
                      {h.closed
                        ? <span style={{ color: '#5c3d2e', fontSize: '0.75rem' }}>Closed</span>
                        : <span style={{ color: '#f0e6d6', fontSize: '0.75rem' }}>{fmt(h.open)} – {fmt(h.close)}</span>
                      }
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          <button onClick={() => setInfoModal(true)} style={S.btnPrimary}>Edit Store Info</button>
        </div>
      )}

      {/* ---- PRODUCT MODAL ---- */}
      {prodModal && (
        <Modal onClose={() => setProdModal(false)} title={editingProd ? 'Edit Product' : 'Add Product'}>
          <form onSubmit={saveProd} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              {prodForm.photo_url ? <img src={prodForm.photo_url} alt="" style={{ width: 56, height: 56, borderRadius: 10, objectFit: 'cover', border: '1px solid #3d1a28' }} /> : <div style={{ width: 56, height: 56, borderRadius: 10, background: '#0f0609', border: '1px dashed #3d1a28' }} />}
              <button type="button" disabled={prodUploading} onClick={() => prodFileRef.current?.click()} style={S.btn}>{prodUploading ? 'Uploading...' : 'Upload Photo'}</button>
              <input ref={prodFileRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={async e => {
                if (!e.target.files?.[0]) return
                setProdUploading(true)
                const url = await uploadFile(e.target.files[0], 'products')
                if (url) setProdForm(f => ({ ...f, photo_url: url }))
                setProdUploading(false)
              }} />
            </div>
            <LabelInput label="Product Name *" value={prodForm.name} onChange={v => setProdForm(f => ({ ...f, name: v }))} required />
            <LabelInput label="Brand" value={prodForm.brand} onChange={v => setProdForm(f => ({ ...f, brand: v }))} />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div>
                <label style={S.label}>Category</label>
                <select value={prodForm.category} onChange={e => setProdForm(f => ({ ...f, category: e.target.value }))} style={S.inp}>
                  {PROD_CATS.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <LabelInput label="Price ($) *" value={prodForm.price} onChange={v => setProdForm(f => ({ ...f, price: v }))} type="number" required />
            </div>
            <LabelInput label="Unit (e.g. 10 lb, 500g)" value={prodForm.unit} onChange={v => setProdForm(f => ({ ...f, unit: v }))} />
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
              <input type="checkbox" checked={prodForm.in_stock} onChange={e => setProdForm(f => ({ ...f, in_stock: e.target.checked }))} />
              <span style={{ color: '#c9a89a', fontSize: '0.83rem' }}>In Stock</span>
            </label>
            {prodErr && <Err msg={prodErr} />}
            <ModalActions onCancel={() => setProdModal(false)} saving={prodSaving} label={editingProd ? 'Save Changes' : 'Add Product'} />
          </form>
        </Modal>
      )}

      {/* ---- DEAL MODAL ---- */}
      {dealModal && (
        <Modal onClose={() => setDealModal(false)} title={editingDeal ? 'Edit Deal' : 'Add Deal'}>
          <form onSubmit={saveDeal} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              {dealForm.photo_url ? <img src={dealForm.photo_url} alt="" style={{ width: 56, height: 56, borderRadius: 10, objectFit: 'cover', border: '1px solid #3d1a28' }} /> : <div style={{ width: 56, height: 56, borderRadius: 10, background: '#0f0609', border: '1px dashed #3d1a28' }} />}
              <button type="button" disabled={dealUploading} onClick={() => dealFileRef.current?.click()} style={S.btn}>{dealUploading ? 'Uploading...' : 'Upload Photo'}</button>
              <button type="button" onClick={() => setBannerModal(true)}
                style={{ ...S.btn, background: 'rgba(99,60,180,0.2)', border: '1px solid rgba(167,139,250,0.4)', color: '#a78bfa' }}>
                Generate Banner
              </button>
              <input ref={dealFileRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={async e => {
                if (!e.target.files?.[0]) return
                setDealUploading(true)
                const url = await uploadFile(e.target.files[0], 'deals')
                if (url) setDealForm(f => ({ ...f, photo_url: url }))
                setDealUploading(false)
              }} />
            </div>
            <LabelInput label="Title *" value={dealForm.title} onChange={v => setDealForm(f => ({ ...f, title: v }))} required />
            <LabelInput label="Description" value={dealForm.description} onChange={v => setDealForm(f => ({ ...f, description: v }))} />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <LabelInput label="Price ($)" value={dealForm.price} onChange={v => setDealForm(f => ({ ...f, price: v }))} type="number" />
              <LabelInput label="Expiry Date *" value={dealForm.expiry_date} onChange={v => setDealForm(f => ({ ...f, expiry_date: v }))} type="date" required />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div><label style={S.label}>Category</label>
                <select value={dealForm.category} onChange={e => setDealForm(f => ({ ...f, category: e.target.value }))} style={S.inp}>
                  {DEAL_CATS.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div><label style={S.label}>Status</label>
                <select value={dealForm.status} onChange={e => setDealForm(f => ({ ...f, status: e.target.value }))} style={S.inp}>
                  <option value="approved">Approved</option>
                  <option value="pending">Pending</option>
                </select>
              </div>
            </div>
            {dealErr && <Err msg={dealErr} />}
            <ModalActions onCancel={() => setDealModal(false)} saving={dealSaving} label={editingDeal ? 'Save Changes' : 'Add Deal'} />
          </form>
        </Modal>
      )}

      {/* ---- BANNER GENERATOR MODAL ---- */}
      {bannerModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.8)', zIndex: 60, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }} onClick={() => setBannerModal(false)}>
          <div style={{ background: '#1a0a0f', border: '1px solid #3d1a28', borderRadius: 18, padding: 28, width: '100%', maxWidth: 560 }} onClick={e => e.stopPropagation()}>
            <h2 style={{ color: '#f0e6d6', fontWeight: 700, fontSize: '1.05rem', marginBottom: 16 }}>Generate Deal Banner</h2>

            {/* Live CSS Preview */}
            <div style={{
              width: '100%', aspectRatio: '1200/630', borderRadius: 10, marginBottom: 16, padding: '18px 22px',
              background: `linear-gradient(135deg, ${BANNER_THEMES[bannerTheme].g1}, ${BANNER_THEMES[bannerTheme].g2})`,
              display: 'flex', flexDirection: 'column', justifyContent: 'space-between', boxSizing: 'border-box',
              borderLeft: `5px solid ${BANNER_THEMES[bannerTheme].accent}`,
            }}>
              <div>
                <p style={{ color: BANNER_THEMES[bannerTheme].accent, fontWeight: 800, fontSize: '0.65rem', letterSpacing: '0.12em', margin: '0 0 6px' }}>{store.name.toUpperCase()}</p>
                <h3 style={{ color: BANNER_THEMES[bannerTheme].fg, fontWeight: 800, fontSize: '1.2rem', margin: '0 0 6px', lineHeight: 1.2 }}>{dealForm.title || 'Deal Title'}</h3>
                {dealForm.description && <p style={{ color: BANNER_THEMES[bannerTheme].sub, fontSize: '0.75rem', margin: 0 }}>{dealForm.description}</p>}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                {dealForm.price && <span style={{ color: BANNER_THEMES[bannerTheme].accent, fontWeight: 800, fontSize: '1.4rem' }}>${dealForm.price}</span>}
                <span style={{ color: BANNER_THEMES[bannerTheme].accent, fontWeight: 700, fontSize: '0.65rem', letterSpacing: '0.1em', background: BANNER_THEMES[bannerTheme].accent + '22', padding: '3px 10px', borderRadius: 6 }}>DEAL</span>
              </div>
            </div>

            {/* Theme picker */}
            <p style={{ color: '#8b6e58', fontSize: '0.75rem', fontWeight: 600, marginBottom: 8 }}>Color Theme</p>
            <div style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
              {Object.entries(BANNER_THEMES).map(([key, th]) => (
                <button key={key} type="button" onClick={() => setBannerTheme(key)}
                  style={{ flex: 1, height: 36, borderRadius: 8, border: `2px solid ${bannerTheme === key ? th.accent : 'transparent'}`, background: `linear-gradient(135deg, ${th.g1}, ${th.g2})`, cursor: 'pointer', position: 'relative' }}>
                  {bannerTheme === key && <div style={{ position: 'absolute', inset: 0, border: `2px solid ${th.accent}`, borderRadius: 7 }} />}
                  <span style={{ color: th.accent, fontSize: '0.6rem', fontWeight: 800 }}>{key.toUpperCase()}</span>
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', gap: 10 }}>
              <button type="button" onClick={() => setBannerModal(false)} style={{ flex: 1, padding: '11px', background: 'transparent', border: '1px solid #3d1a28', borderRadius: 10, color: '#8b6e58', fontWeight: 600, cursor: 'pointer', fontSize: '0.85rem' }}>Cancel</button>
              <button type="button" onClick={generateBanner} disabled={bannerGenerating}
                style={{ flex: 2, padding: '11px', background: '#5b21b6', border: 'none', borderRadius: 10, color: '#f0e6d6', fontWeight: 700, cursor: bannerGenerating ? 'not-allowed' : 'pointer', fontSize: '0.88rem', opacity: bannerGenerating ? 0.7 : 1 }}>
                {bannerGenerating ? 'Generating...' : 'Generate & Use Banner'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ---- EVENT MODAL ---- */}
      {evtModal && (
        <Modal onClose={() => setEvtModal(false)} title={editingEvt ? 'Edit Event' : 'Add Event'}>
          <form onSubmit={saveEvt} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              {evtForm.photo_url ? <img src={evtForm.photo_url} alt="" style={{ width: 56, height: 56, borderRadius: 10, objectFit: 'cover', border: '1px solid #3d1a28' }} /> : <div style={{ width: 56, height: 56, borderRadius: 10, background: '#0f0609', border: '1px dashed #3d1a28' }} />}
              <button type="button" disabled={evtUploading} onClick={() => evtFileRef.current?.click()} style={S.btn}>{evtUploading ? 'Uploading...' : 'Upload Photo'}</button>
              <input ref={evtFileRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={async e => {
                if (!e.target.files?.[0]) return
                setEvtUploading(true)
                const url = await uploadFile(e.target.files[0], 'events')
                if (url) setEvtForm(f => ({ ...f, photo_url: url }))
                setEvtUploading(false)
              }} />
            </div>
            <LabelInput label="Event Title *" value={evtForm.title} onChange={v => setEvtForm(f => ({ ...f, title: v }))} required />
            <LabelInput label="Details (optional)" value={evtForm.details} onChange={v => setEvtForm(f => ({ ...f, details: v }))} />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <LabelInput label="Start Date *" value={evtForm.start_date} onChange={v => setEvtForm(f => ({ ...f, start_date: v }))} type="date" required />
              <LabelInput label="Start Time"   value={evtForm.start_time} onChange={v => setEvtForm(f => ({ ...f, start_time: v }))} type="time" />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <LabelInput label="End Date *" value={evtForm.end_date} onChange={v => setEvtForm(f => ({ ...f, end_date: v }))} type="date" required />
              <LabelInput label="End Time"   value={evtForm.end_time} onChange={v => setEvtForm(f => ({ ...f, end_time: v }))} type="time" />
            </div>
            <div><label style={S.label}>Status</label>
              <select value={evtForm.status} onChange={e => setEvtForm(f => ({ ...f, status: e.target.value }))} style={S.inp}>
                <option value="approved">Approved</option>
                <option value="pending">Pending</option>
              </select>
            </div>
            {evtErr && <Err msg={evtErr} />}
            <ModalActions onCancel={() => setEvtModal(false)} saving={evtSaving} label={editingEvt ? 'Save Changes' : 'Add Event'} />
          </form>
        </Modal>
      )}

      {/* ---- STORE INFO EDIT MODAL ---- */}
      {infoModal && (
        <Modal onClose={() => setInfoModal(false)} title="Edit Store Info">
          <form onSubmit={saveInfo} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <LabelInput label="Store Name *" value={infoForm.name} onChange={v => setInfoForm(f => ({ ...f, name: v }))} required />
            <LabelInput label="Address" value={infoForm.address} onChange={v => setInfoForm(f => ({ ...f, address: v }))} />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <LabelInput label="City" value={infoForm.city} onChange={v => setInfoForm(f => ({ ...f, city: v }))} />
              <LabelInput label="Phone" value={infoForm.phone} onChange={v => setInfoForm(f => ({ ...f, phone: v }))} />
            </div>
            <LabelInput label="Website" value={infoForm.website} onChange={v => setInfoForm(f => ({ ...f, website: v }))} placeholder="https://example.com" />
            <LabelInput label="Custom URL / Vanity Link" value={infoForm.custom_url} onChange={v => setInfoForm(f => ({ ...f, custom_url: v }))} placeholder="e.g. india-bazur" />

            {/* Store Hours */}
            <div style={{ marginTop: 4 }}>
              <label style={{ ...S.label, marginBottom: 10 }}>Store Hours</label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const).map(day => {
                  const h = infoForm.hours[day] || { open: '09:00', close: '21:00', closed: false }
                  return (
                    <div key={day} style={{ display: 'grid', gridTemplateColumns: '44px 1fr 1fr 1fr', gap: 8, alignItems: 'center' }}>
                      <span style={{ color: '#c9a89a', fontSize: '0.75rem', fontWeight: 700 }}>{day}</span>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                        <input type="checkbox" checked={!h.closed} onChange={e => setInfoForm(f => ({ ...f, hours: { ...f.hours, [day]: { ...h, closed: !e.target.checked } } }))} />
                        <span style={{ color: h.closed ? '#5c3d2e' : '#4ade80', fontSize: '0.7rem' }}>{h.closed ? 'Closed' : 'Open'}</span>
                      </label>
                      <input type="time" value={h.open} disabled={h.closed} onChange={e => setInfoForm(f => ({ ...f, hours: { ...f.hours, [day]: { ...h, open: e.target.value } } }))}
                        style={{ ...S.inp, padding: '6px 8px', fontSize: '0.75rem', opacity: h.closed ? 0.4 : 1 }} />
                      <input type="time" value={h.close} disabled={h.closed} onChange={e => setInfoForm(f => ({ ...f, hours: { ...f.hours, [day]: { ...h, close: e.target.value } } }))}
                        style={{ ...S.inp, padding: '6px 8px', fontSize: '0.75rem', opacity: h.closed ? 0.4 : 1 }} />
                    </div>
                  )
                })}
              </div>
            </div>

            {infoErr && <Err msg={infoErr} />}
            <ModalActions onCancel={() => setInfoModal(false)} saving={infoSaving} label="Save Changes" />
          </form>
        </Modal>
      )}

      {/* Price scan modal */}
      {scanModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', zIndex: 60, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}
          onClick={() => { if (!scanApplying) setScanModal(false) }}>
          <div style={{ background: '#1a0a0f', border: '1px solid #3d1a28', borderRadius: 18, padding: 28, width: '100%', maxWidth: 680, maxHeight: '90vh', overflowY: 'auto' }}
            onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
              <h2 style={{ color: '#f0e6d6', fontWeight: 700, fontSize: '1.05rem', margin: 0 }}>Update Prices from Photo</h2>
              <button onClick={() => setScanModal(false)} style={{ background: 'none', border: 'none', color: '#5c3d2e', cursor: 'pointer', fontSize: '1.2rem', lineHeight: 1 }}>x</button>
            </div>

            {scanRows.length === 0 && (
              <div
                onClick={() => scanFileRef.current?.click()}
                style={{ border: '2px dashed #5c1a2e', borderRadius: 12, padding: '36px 20px', textAlign: 'center', cursor: scanLoading ? 'default' : 'pointer', background: 'rgba(139,0,0,0.06)' }}>
                {scanLoading ? (
                  <div style={{ color: '#c9a89a', fontSize: '0.9rem' }}>Reading prices from image...</div>
                ) : (
                  <>
                    <svg width="32" height="32" fill="none" stroke="#fca5a5" strokeWidth="1.5" viewBox="0 0 24 24" style={{ margin: '0 auto 10px' }}>
                      <path d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" strokeLinecap="round" strokeLinejoin="round"/>
                      <circle cx="12" cy="13" r="3" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                    <div style={{ color: '#fca5a5', fontWeight: 600, fontSize: '0.9rem', marginBottom: 4 }}>Click to upload a price board photo</div>
                    <div style={{ color: '#5c3d2e', fontSize: '0.78rem' }}>Claude will read the prices and match them to your products</div>
                  </>
                )}
              </div>
            )}

            {scanErr && (
              <div style={{ background: 'rgba(220,38,38,0.1)', border: '1px solid rgba(185,28,28,0.4)', borderRadius: 8, padding: '10px 14px', color: '#fca5a5', fontSize: '0.82rem', marginTop: 12 }}>
                {scanErr}
                <button onClick={() => { setScanErr(''); setScanRows([]) }} style={{ marginLeft: 12, background: 'none', border: 'none', color: '#fca5a5', cursor: 'pointer', textDecoration: 'underline', fontSize: '0.78rem' }}>Try again</button>
              </div>
            )}

            {scanRows.length > 0 && (
              <>
                <div style={{ marginBottom: 12, color: '#c9a89a', fontSize: '0.8rem' }}>
                  {scanRows.filter(r => r.matched_product_id).length} matched &bull; {scanRows.filter(r => !r.matched_product_id).length} unmatched
                  <span style={{ marginLeft: 16, color: '#5c3d2e' }}>Check the boxes and edit prices before applying.</span>
                </div>
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid #3d1a28' }}>
                        <th style={{ textAlign: 'left', padding: '6px 8px', color: '#5c3d2e', fontWeight: 600, width: 32 }}></th>
                        <th style={{ textAlign: 'left', padding: '6px 8px', color: '#5c3d2e', fontWeight: 600 }}>Detected</th>
                        <th style={{ textAlign: 'left', padding: '6px 8px', color: '#5c3d2e', fontWeight: 600 }}>Matched Product</th>
                        <th style={{ textAlign: 'right', padding: '6px 8px', color: '#5c3d2e', fontWeight: 600 }}>Current</th>
                        <th style={{ textAlign: 'right', padding: '6px 8px', color: '#5c3d2e', fontWeight: 600 }}>New Price</th>
                      </tr>
                    </thead>
                    <tbody>
                      {scanRows.map((row, i) => {
                        const isMatch = !!row.matched_product_id
                        const diff = isMatch && row.current_price != null ? parseFloat(row.edited_price) - row.current_price : 0
                        const rowBg = !isMatch ? 'transparent' : diff < -0.001 ? 'rgba(120,0,0,0.18)' : diff > 0.001 ? 'rgba(120,80,0,0.15)' : 'transparent'
                        const diffLabel = !isMatch ? null : diff < -0.001 ? `- $${Math.abs(diff).toFixed(2)}` : diff > 0.001 ? `+ $${diff.toFixed(2)}` : null
                        return (
                          <tr key={i} style={{ background: rowBg, borderBottom: '1px solid #2a0f1a' }}>
                            <td style={{ padding: '7px 8px' }}>
                              <input type="checkbox" checked={row.apply && isMatch} disabled={!isMatch}
                                onChange={e => setScanRows(rows => rows.map((r, j) => j === i ? { ...r, apply: e.target.checked } : r))} />
                            </td>
                            <td style={{ padding: '7px 8px', color: '#c9a89a' }}>{row.extracted_name}</td>
                            <td style={{ padding: '7px 8px' }}>
                              {isMatch ? (
                                <span style={{ color: '#f0e6d6' }}>{row.matched_product_name}
                                  <span style={{ marginLeft: 6, color: '#5c3d2e', fontSize: '0.72rem' }}>{row.match_confidence}%</span>
                                </span>
                              ) : (
                                <span style={{ color: '#5c3d2e', fontStyle: 'italic' }}>no match</span>
                              )}
                            </td>
                            <td style={{ padding: '7px 8px', textAlign: 'right', color: '#5c3d2e' }}>
                              {row.current_price != null ? `$${row.current_price.toFixed(2)}` : '—'}
                            </td>
                            <td style={{ padding: '7px 8px', textAlign: 'right' }}>
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 6 }}>
                                {diffLabel && <span style={{ fontSize: '0.7rem', color: diff < 0 ? '#f87171' : '#fbbf24' }}>{diffLabel}</span>}
                                <input
                                  type="number" step="0.01" min="0"
                                  value={row.edited_price}
                                  onChange={e => setScanRows(rows => rows.map((r, j) => j === i ? { ...r, edited_price: e.target.value } : r))}
                                  style={{ width: 72, padding: '4px 8px', background: '#0f0609', border: '1px solid #3d1a28', borderRadius: 6, color: '#f0e6d6', fontSize: '0.82rem', textAlign: 'right' }} />
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>

                {scanMsg && (
                  <div style={{ marginTop: 12, background: 'rgba(34,100,60,0.15)', border: '1px solid rgba(74,222,128,0.25)', borderRadius: 8, padding: '9px 14px', color: '#4ade80', fontSize: '0.82rem' }}>
                    {scanMsg}
                  </div>
                )}

                <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 18 }}>
                  <button onClick={() => { setScanRows([]); setScanMsg('') }}
                    style={{ ...S.btn }}>Scan Different Photo</button>
                  <button
                    onClick={applyScan}
                    disabled={scanApplying || !scanRows.some(r => r.apply && r.matched_product_id)}
                    style={{ ...S.btnPrimary, background: '#7f1d1d', borderColor: '#991b1b', opacity: (scanApplying || !scanRows.some(r => r.apply && r.matched_product_id)) ? 0.5 : 1 }}>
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

function Modal({ children, title, onClose }: { children: React.ReactNode; title: string; onClose: () => void }) {
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.72)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }} onClick={onClose}>
      <div style={{ background: '#1a0a0f', border: '1px solid #3d1a28', borderRadius: 18, padding: 28, width: '100%', maxWidth: 500, maxHeight: '90vh', overflowY: 'auto' }} onClick={e => e.stopPropagation()}>
        <h2 style={{ color: '#f0e6d6', fontWeight: 700, fontSize: '1.05rem', marginBottom: 20 }}>{title}</h2>
        {children}
      </div>
    </div>
  )
}

function LabelInput({ label, value, onChange, required, type = 'text', placeholder }: {
  label: string; value: string; onChange: (v: string) => void; required?: boolean; type?: string; placeholder?: string
}) {
  return (
    <div>
      <label style={{ display: 'block', color: '#c9a89a', fontSize: '0.78rem', fontWeight: 600, marginBottom: 5 }}>{label}</label>
      <input type={type} value={value} onChange={e => onChange(e.target.value)} required={required} placeholder={placeholder}
        style={{ width: '100%', padding: '9px 12px', background: '#0f0609', border: '1.5px solid #3d1a28', borderRadius: 9, color: '#f0e6d6', fontSize: '0.85rem', outline: 'none', boxSizing: 'border-box' }}
        onFocus={e => (e.target.style.borderColor = '#6b1a32')}
        onBlur={e => (e.target.style.borderColor = '#3d1a28')} />
    </div>
  )
}

function ModalActions({ onCancel, saving, label }: { onCancel: () => void; saving: boolean; label: string }) {
  return (
    <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
      <button type="button" onClick={onCancel} style={{ flex: 1, padding: '11px', background: 'transparent', border: '1px solid #3d1a28', borderRadius: 10, color: '#8b6e58', fontWeight: 600, cursor: 'pointer', fontSize: '0.85rem' }}>Cancel</button>
      <button type="submit" disabled={saving} style={{ flex: 2, padding: '11px', background: '#6b1a32', border: 'none', borderRadius: 10, color: '#f0e6d6', fontWeight: 700, cursor: saving ? 'not-allowed' : 'pointer', fontSize: '0.88rem', opacity: saving ? 0.7 : 1 }}>
        {saving ? 'Saving...' : label}
      </button>
    </div>
  )
}

function Err({ msg }: { msg: string }) {
  return <div style={{ background: 'rgba(220,38,38,0.15)', border: '1px solid rgba(220,38,38,0.3)', borderRadius: 8, padding: '8px 12px', color: '#fca5a5', fontSize: '0.78rem' }}>{msg}</div>
}

function InfoRow({ label, value, mono }: { label: string; value: string | null | undefined; mono?: boolean }) {
  return (
    <div style={{ display: 'flex', gap: 12 }}>
      <span style={{ color: '#5c3d2e', fontSize: '0.78rem', fontWeight: 700, minWidth: 100 }}>{label}</span>
      <span style={{ color: value ? '#f0e6d6' : '#3d1a28', fontSize: '0.83rem', fontFamily: mono ? 'monospace' : 'inherit' }}>{value || '—'}</span>
    </div>
  )
}
