'use client'
import { useMemo, useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { useCart } from '../context/CartContext'
import StoreLogo from './StoreLogo'
import { supabase } from '../lib/supabase'

/* ── Grocery list helpers ─────────────────────────────────────── */
interface ListItem { id: string; text: string; checked: boolean }
interface GroceryList { id: string; name: string; items: ListItem[]; createdAt: number; priceTier?: 'low' | 'mid' | 'high' | null }
const LISTS_KEY = 'lk_grocery_lists'
function loadLists(): GroceryList[] {
  try {
    const raw = localStorage.getItem(LISTS_KEY)
    if (raw) return JSON.parse(raw)
    // migrate old single list
    const old = localStorage.getItem('lk_grocery_list')
    if (old) {
      const items = JSON.parse(old) as ListItem[]
      if (items.length) return [{ id: Date.now().toString(), name: 'List 1', items, createdAt: Date.now() }]
    }
    return []
  } catch { return [] }
}
function saveLists(lists: GroceryList[]) {
  try { localStorage.setItem(LISTS_KEY, JSON.stringify(lists)) } catch {}
}

/* ── Cross-store basket comparison ──────────────────────────────── */
function normalize(s: string): string {
  return s.toLowerCase()
    .replace(/\d+(lb|kg|g|oz|ml|l|pk|pk|pack|bunch|unit|units)\b/gi, '')
    .replace(/[^a-z\s]/g, '').replace(/\s+/g, ' ').trim()
}

function itemMatchesDeal(itemName: string, dealTitle: string): boolean {
  const itemNorm = normalize(itemName)
  const dealNorm = normalize(dealTitle)
  const words = itemNorm.split(' ').filter(w => w.length > 2)
  return words.length > 0 && words.every(w => dealNorm.includes(w))
}

interface StoreBasket {
  storeId: string
  storeName: string
  distanceMi: number | null
  driveMin: number | null
  available: { itemName: string; dealPrice: number; qty: number }[]
  missing: { itemName: string; itemPrice: number; qty: number }[]
  total: number          // what you'd pay at this store (incl. original for missing)
  savings: number        // vs original total
  coveragePct: number
}

type AppDeal = { id: number | string; storeId: string; item: string; price: number }
type AppStore = { id: string; name: string; lat?: number | null; lng?: number | null; logo_url?: string | null }

function buildStoreComparison(
  cartItems: { name: string; price: number; original: number; qty: number }[],
  appDeals: AppDeal[],
  appStores: AppStore[],
  userLat?: number,
  userLng?: number
): StoreBasket[] {
  function haversine(lat1: number, lng1: number, lat2: number, lng2: number): number {
    const R = 3958.8
    const dLat = ((lat2 - lat1) * Math.PI) / 180
    const dLng = ((lng2 - lng1) * Math.PI) / 180
    const a = Math.sin(dLat / 2) ** 2 + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  }

  // Only compare stores that actually have deals in the app
  const storeIdsWithDeals = new Set(appDeals.map(d => d.storeId))
  const storesWithDeals = appStores.filter(s => storeIdsWithDeals.has(s.id))

  const results: StoreBasket[] = storesWithDeals.map(store => {
    const dist = (userLat && userLng && store.lat && store.lng)
      ? haversine(userLat, userLng, store.lat, store.lng) : null
    const driveMin = dist ? Math.round(dist * 1.35 / 28 * 60) : null

    const storeDeals = appDeals.filter(d => d.storeId === store.id)

    const available: StoreBasket['available'] = []
    const missing: StoreBasket['missing'] = []

    for (const item of cartItems) {
      const matchingDeal = storeDeals.find(d => itemMatchesDeal(item.name, d.item))
      if (matchingDeal) {
        available.push({ itemName: item.name, dealPrice: matchingDeal.price, qty: item.qty })
      } else {
        missing.push({ itemName: item.name, itemPrice: item.original, qty: item.qty })
      }
    }

    const total = available.reduce((s, a) => s + a.dealPrice * a.qty, 0)
    const availableOriginal = cartItems
      .filter(i => available.some(a => a.itemName === i.name))
      .reduce((s, i) => s + i.original * i.qty, 0)
    const savings = availableOriginal - total
    const coveragePct = cartItems.length > 0 ? Math.round((available.length / cartItems.length) * 100) : 0

    return { storeId: store.id, storeName: store.name, distanceMi: dist, driveMin, available, missing, total, savings, coveragePct }
  })

  // Sort: coverage desc → savings desc → distance asc
  return results.sort((a, b) => {
    if (b.coveragePct !== a.coveragePct) return b.coveragePct - a.coveragePct
    if (b.savings !== a.savings) return b.savings - a.savings
    if (a.distanceMi !== null && b.distanceMi !== null) return a.distanceMi - b.distanceMi
    return a.total - b.total
  })
}

/* ── Main CartDrawer ─────────────────────────────────────────────── */
interface Props {
  open: boolean
  onClose: () => void
  userLat?: number
  userLng?: number
  appDeals?: AppDeal[]
  appStores?: AppStore[]
}

type ListCompareRow = {
  storeId: string; storeName: string; logo_url: string | null
  address: string | null; city: string | null; latitude: number | null; longitude: number | null
  matched: { itemQuery: string; productName: string; price: number; tier: 'low' | 'mid' | 'high'; source: 'product' | 'deal'; qty?: number; unitPrice?: number }[]
  missing: string[]; total: number; totalTier: 'low' | 'mid' | 'high'
}

const TIER_COLOR = { low: '#16a34a', mid: '#b45309', high: '#dc2626' }
const TIER_BG    = { low: '#dcfce7', mid: '#fef3c7', high: '#fee2e2' }
const TIER_LABEL = { low: 'LOW', mid: 'MID', high: 'HIGH' }

export default function CartDrawer({ open, onClose, userLat, userLng, appDeals = [], appStores = [] }: Props) {
  const { items, count, total, removeItem, updateQty, clearCart } = useCart()
  const router = useRouter()
  const [expandedStore, setExpandedStore] = useState<string | null>(null)
  const [savingStoreId, setSavingStoreId] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<'items' | 'list' | 'compare'>('items')
  const [lists, setLists]             = useState<GroceryList[]>([])
  const [activeListId, setActiveListId] = useState<string | null>(null)
  const [listInput, setListInput]     = useState('')
  const [editingListId, setEditingListId] = useState<string | null>(null)
  const [editingName, setEditingName] = useState('')
  const [compareSource, setCompareSource] = useState<'cart' | 'list'>('cart')
  const [compareData, setCompareData]         = useState<ListCompareRow[] | null>(null)
  const [compareLoading, setCompareLoading]   = useState(false)
  const [compareQueryItems, setCompareQueryItems] = useState<string[]>([])
  const [itemCompare, setItemCompare] = useState<{ itemId: string; loading: boolean; results: ListCompareRow[] | null } | null>(null)
  const [supabaseUserId, setSupabaseUserId] = useState<string | null>(null)
  const supabaseUserIdRef = useRef<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  // Track auth state
  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      const uid = session?.user?.id ?? null
      setSupabaseUserId(uid); supabaseUserIdRef.current = uid
    })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, session) => {
      const uid = session?.user?.id ?? null
      setSupabaseUserId(uid); supabaseUserIdRef.current = uid
    })
    return () => subscription.unsubscribe()
  }, [])

  // Load lists — Supabase when logged in, else localStorage
  useEffect(() => {
    if (supabaseUserId) {
      supabase.from('user_grocery_lists')
        .select('list_client_id, name, items, created_at')
        .eq('user_id', supabaseUserId)
        .order('created_at', { ascending: true })
        .then(({ data }) => {
          if (data && data.length > 0) {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const remote: GroceryList[] = data.map((r: any) => ({
              id: r.list_client_id, name: r.name, items: r.items,
              createdAt: new Date(r.created_at).getTime(),
            }))
            setLists(remote); saveLists(remote)
          } else {
            setLists(loadLists())
          }
        })
    } else {
      setLists(loadLists())
    }
  }, [supabaseUserId])

  const activeList = lists.find(l => l.id === activeListId) ?? null

  const updateList = (id: string, updater: (l: GroceryList) => GroceryList) => {
    const next = lists.map(l => l.id === id ? updater(l) : l)
    setLists(next); saveLists(next)
    const uid = supabaseUserIdRef.current
    if (uid) {
      const updated = next.find(l => l.id === id)
      if (updated) {
        supabase.from('user_grocery_lists').upsert({
          user_id: uid, list_client_id: updated.id, name: updated.name,
          items: updated.items, updated_at: new Date().toISOString(),
        }, { onConflict: 'user_id,list_client_id' }).then()
      }
    }
  }

  const createList = () => {
    const name = `List ${lists.length + 1}`
    const newList: GroceryList = { id: Date.now().toString(), name, items: [], createdAt: Date.now() }
    const next = [...lists, newList]; setLists(next); saveLists(next)
    setActiveListId(newList.id)
    const uid = supabaseUserIdRef.current
    if (uid) {
      supabase.from('user_grocery_lists').insert({
        user_id: uid, list_client_id: newList.id, name: newList.name, items: [],
      }).then()
    }
  }

  const deleteList = (id: string) => {
    const next = lists.filter(l => l.id !== id); setLists(next); saveLists(next)
    if (activeListId === id) setActiveListId(null)
    const uid = supabaseUserIdRef.current
    if (uid) {
      supabase.from('user_grocery_lists').delete()
        .eq('user_id', uid).eq('list_client_id', id).then()
    }
  }

  const addListItem = () => {
    if (!activeListId) return
    const text = listInput.trim(); if (!text) return
    updateList(activeListId, l => ({ ...l, items: [...l.items, { id: Date.now().toString(), text, checked: false }] }))
    setListInput(''); inputRef.current?.focus()
  }

  const toggleCheck = (listId: string, itemId: string) => {
    updateList(listId, l => ({ ...l, items: l.items.map(i => i.id === itemId ? { ...i, checked: !i.checked } : i) }))
  }

  const removeListItem = (listId: string, itemId: string) => {
    updateList(listId, l => ({ ...l, items: l.items.filter(i => i.id !== itemId) }))
  }

  const clearChecked = (listId: string) => {
    updateList(listId, l => ({ ...l, items: l.items.filter(i => !i.checked) }))
  }

  const renameList = (id: string, name: string) => {
    updateList(id, l => ({ ...l, name })); setEditingListId(null)
  }

  const setPriceTier = (id: string, tier: 'low' | 'mid' | 'high' | null) => {
    updateList(id, l => ({ ...l, priceTier: tier }))
  }

  const saveToHistory = async (s: ListCompareRow) => {
    setSavingStoreId(s.storeId)
    const uid = supabaseUserIdRef.current
    // Savings vs the priciest store carrying the same number of items
    const peers = (compareData ?? []).filter(r => r.matched.length === s.matched.length)
    const worstTotal = peers.length ? Math.max(...peers.map(r => r.total)) : s.total
    const totalSaved = Math.max(0, worstTotal - s.total)
    if (uid) {
      await supabase.from('user_savings_history').insert({
        user_id: uid,
        store_id: s.storeId,
        store_name: s.storeName,
        logo_url: s.logo_url,
        items: s.matched.map(m => ({ name: m.itemQuery, price: m.price, tier: m.tier })),
        total: s.total,
        total_tier: s.totalTier,
        total_saved: totalSaved,
      })
    }
    setSavingStoreId(null)
    onClose()
    // Open in the device's default maps app
    const dest = s.latitude && s.longitude
      ? `${s.latitude},${s.longitude}`
      : encodeURIComponent(`${s.address ?? s.storeName}${s.city ? ', ' + s.city : ''}`)
    const label = encodeURIComponent(s.storeName)
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent)
    const isAndroid = /Android/.test(navigator.userAgent)
    let mapsUrl: string
    if (isIOS) {
      mapsUrl = `maps://?daddr=${dest}&q=${label}`
    } else if (isAndroid) {
      mapsUrl = `geo:0,0?q=${dest}(${label})`
    } else {
      mapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${dest}`
    }
    window.open(mapsUrl, '_blank')
  }

  const compareItem = async (item: ListItem) => {
    if (itemCompare?.itemId === item.id) { setItemCompare(null); return }
    setItemCompare({ itemId: item.id, loading: true, results: null })
    try {
      const res = await fetch('/api/compare-list', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: [item.text] }),
      })
      const data = await res.json()
      setItemCompare({ itemId: item.id, loading: false, results: data.results ?? [] })
    } catch {
      setItemCompare({ itemId: item.id, loading: false, results: [] })
    }
  }

  // Call compare-list API for BOTH cart and list sources
  useEffect(() => {
    if (activeTab !== 'compare') return
    const queryItems = compareSource === 'list'
      ? (activeList?.items ?? []).filter(i => !i.checked).map(i => i.text)
      : items.map(i => i.name)
    if (queryItems.length === 0) return
    setCompareLoading(true)
    setCompareData(null)
    fetch('/api/compare-list', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: queryItems }),
    })
      .then(r => r.json())
      .then(d => {
        // Scale each matched item by the cart quantity, keeping the unit price so
        // the row can show "qty x unit = line total". Totals then reflect quantities.
        const qtyMap: Record<string, number> = {}
        items.forEach(i => { qtyMap[i.name] = i.qty; qtyMap[(i.name ?? '').trim().toLowerCase()] = i.qty })
        const results: ListCompareRow[] = (d.results ?? []).map((row: ListCompareRow) => {
          const matched = row.matched.map(m => {
            const q = qtyMap[m.itemQuery] ?? qtyMap[(m.itemQuery ?? '').trim().toLowerCase()] ?? 1
            return { ...m, qty: q, unitPrice: m.price, price: m.price * q }
          })
          return { ...row, matched, total: matched.reduce((s, m) => s + m.price, 0) }
        })
        setCompareData(results); setCompareQueryItems(d.items ?? [])
      })
      .catch(() => {})
      .finally(() => setCompareLoading(false))
  }, [activeTab, compareSource, activeList, items])

  // Filter compare results by the active list's saved price tier
  const filteredCompareData = useMemo(() => {
    if (!compareData) return null
    const tier = compareSource === 'list' ? activeList?.priceTier : null
    if (!tier) return compareData
    return compareData.filter(s => s.totalTier === tier)
  }, [compareData, compareSource, activeList])

  const originalTotal = items.reduce((s, i) => s + i.original * i.qty, 0)
  const savings = originalTotal - total

  const cartComparison = useMemo(() => {
    if (items.length === 0) return []
    return buildStoreComparison(
      items.map(i => ({ name: i.name, price: i.price, original: i.original, qty: i.qty })),
      appDeals, appStores, userLat, userLng
    )
  }, [items, appDeals, appStores, userLat, userLng])

  const storeComparison = cartComparison

  const F = { fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' }

  if (!open) return null

  const bestStore = storeComparison[0]

  return (
    <>
      {/* Backdrop */}
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(44,24,16,0.4)', zIndex: 50 }} onClick={onClose} />

      {/* Drawer */}
      <div style={{ position: 'fixed', right: 0, top: 0, bottom: 0, width: '100%', maxWidth: 400, background: '#fdfaf6', zIndex: 51, boxShadow: '-8px 0 32px rgba(0,0,0,0.12)', display: 'flex', flexDirection: 'column', ...F }}>

        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px', borderBottom: '1px solid #e8d9c3' }}>
          <div>
            <h2 style={{ fontWeight: 700, fontSize: '1.1rem', color: '#2c1810', margin: 0 }}>Your Cart</h2>
            <p style={{ fontSize: '0.75rem', color: '#8b6e58', margin: '2px 0 0' }}>{count} item{count !== 1 ? 's' : ''}</p>
          </div>
          <button onClick={onClose} style={{ width: 32, height: 32, borderRadius: '50%', background: '#f0e6d6', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <svg width="14" height="14" fill="none" stroke="#6b1a32" strokeWidth="2" viewBox="0 0 24 24"><path d="M6 18L18 6M6 6l12 12" strokeLinecap="round"/></svg>
          </button>
        </div>

        {/* Tab switcher */}
        <div style={{ display: 'flex', borderBottom: '1px solid #e8d9c3', background: '#fff' }}>
          {[
            { key: 'list' as const,    label: `My List (${lists.length})` },
            { key: 'items' as const,   label: `Cart (${count})` },
            { key: 'compare' as const, label: 'Prices' },
          ].map(tab => (
            <button key={tab.key} onClick={() => setActiveTab(tab.key)}
              style={{ flex: 1, padding: '11px 4px', ...F, fontSize: '0.75rem', fontWeight: 700, border: 'none', borderBottom: activeTab === tab.key ? '2.5px solid #6b1a32' : '2.5px solid transparent', background: 'transparent', cursor: 'pointer', color: activeTab === tab.key ? '#6b1a32' : '#8b6e58' }}>
              {tab.label}
            </button>
          ))}
        </div>

        {/* Savings banner */}
        {savings > 0 && items.length > 0 && (
          <div style={{ background: '#3d4e2a', color: '#f0e6d6', padding: '9px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.82rem', fontWeight: 600 }}>You're saving</span>
            <span style={{ fontSize: '1.05rem', fontWeight: 700 }}>${savings.toFixed(2)}</span>
          </div>
        )}

        {/* ── ITEMS TAB ────────────────────────────────────────── */}
        {activeTab === 'items' && (
          <div style={{ flex: 1, overflowY: 'auto', padding: '16px 20px' }}>
            {items.length === 0 ? (
              <div style={{ textAlign: 'center', paddingTop: 56 }}>
                <div style={{ width: 60, height: 60, background: '#f0e6d6', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 14px' }}>
                  <svg width="26" height="26" fill="none" stroke="#8b6e58" strokeWidth="1.5" viewBox="0 0 24 24"><path d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" strokeLinecap="round" strokeLinejoin="round"/></svg>
                </div>
                <p style={{ color: '#6b4e3a', fontWeight: 600, fontSize: '0.95rem' }}>Your cart is empty</p>
                <p style={{ color: '#8b6e58', fontSize: '0.8rem', marginTop: 4 }}>Add deals from the page</p>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {items.map(item => {
                  const store = appStores.find(s => s.id === item.storeId)
                  const itemSaving = (item.original - item.price) * item.qty
                  return (
                    <div key={item.id} style={{ background: '#fff', border: '1px solid #e8d9c3', borderRadius: 14, padding: 13 }}>
                      <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                        {store && <StoreLogo store={store} size={38} />}
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <p style={{ fontSize: '0.84rem', fontWeight: 700, color: '#2c1810', lineHeight: 1.3 }}>{item.name}</p>
                          <p style={{ fontSize: '0.7rem', color: '#8b6e58', marginBottom: 8 }}>{item.store}</p>
                          <div style={{ background: '#fdfaf6', border: '1px solid #f0e6d6', borderRadius: 8, padding: '8px 10px', marginBottom: 8 }}>
                            {itemSaving > 0 && (
                              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
                                <span style={{ fontSize: '0.7rem', color: '#8b6e58' }}>Original</span>
                                <span style={{ fontSize: '0.7rem', color: '#8b6e58', textDecoration: 'line-through' }}>${(item.original * item.qty).toFixed(2)}</span>
                              </div>
                            )}
                            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: itemSaving > 0 ? 3 : 0 }}>
                              <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#2c1810' }}>{itemSaving > 0 ? 'You pay' : 'Price'}</span>
                              <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#6b1a32' }}>${(item.price * item.qty).toFixed(2)}</span>
                            </div>
                            {itemSaving > 0 && (
                              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                <span style={{ fontSize: '0.7rem', fontWeight: 600, color: '#3d4e2a' }}>You save</span>
                                <span style={{ fontSize: '0.7rem', fontWeight: 700, color: '#3d4e2a' }}>-${itemSaving.toFixed(2)}</span>
                              </div>
                            )}
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <button onClick={() => updateQty(item.id, item.qty - 1)}
                                style={{ width: 26, height: 26, borderRadius: '50%', background: '#f0e6d6', border: '1px solid #d9c9b5', cursor: 'pointer', fontSize: 15, fontWeight: 700, color: '#6b1a32', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>−</button>
                              <span style={{ fontSize: '0.9rem', fontWeight: 700, color: '#2c1810', minWidth: 18, textAlign: 'center' }}>{item.qty}</span>
                              <button onClick={() => updateQty(item.id, item.qty + 1)}
                                style={{ width: 26, height: 26, borderRadius: '50%', background: '#6b1a32', border: 'none', cursor: 'pointer', fontSize: 17, fontWeight: 700, color: '#f0e6d6', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>+</button>
                            </div>
                            <button onClick={() => removeItem(item.id)}
                              style={{ fontSize: '0.7rem', color: '#b09880', background: 'none', border: 'none', cursor: 'pointer', ...F }}>
                              Remove
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {/* ── MY LIST TAB — overview ──────────────────────────── */}
        {activeTab === 'list' && !activeListId && (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflowY: 'auto' }}>
            <div style={{ flex: 1, padding: '12px 16px', overflowY: 'auto' }}>
              {lists.length === 0 ? (
                <div style={{ textAlign: 'center', paddingTop: 64 }}>
                  <div style={{ width: 52, height: 52, borderRadius: '50%', background: '#f0e6d6', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 14px' }}>
                    <svg width="22" height="22" fill="none" stroke="#8b6e58" strokeWidth="1.6" viewBox="0 0 24 24"><path d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" strokeLinecap="round"/></svg>
                  </div>
                  <p style={{ color: '#6b4e3a', fontWeight: 600, fontSize: '0.9rem', ...F, margin: 0 }}>No lists yet</p>
                  <p style={{ color: '#b09880', fontSize: '0.78rem', marginTop: 5 }}>Tap "+ Add new list" to start</p>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {lists.map(lst => {
                    const tierLabels = { low: 'Price 1', mid: 'Price 2', high: 'Price 3' }
                    const tierColors = { low: '#16a34a', mid: '#b45309', high: '#dc2626' }
                    const tierBgs   = { low: '#dcfce7', mid: '#fef3c7', high: '#fee2e2' }
                    return (
                      <div key={lst.id} style={{ background: '#fff', border: '1px solid #e8d9c3', borderRadius: 14, overflow: 'hidden' }}>
                        {/* Tap to open list */}
                        <button onClick={() => setActiveListId(lst.id)}
                          style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '13px 14px', background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left' }}>
                          <div style={{ width: 38, height: 38, borderRadius: 10, background: '#fdf0f4', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                            <svg width="16" height="16" fill="none" stroke="#6b1a32" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" strokeLinecap="round"/><path d="M9 12h6M9 16h4" strokeLinecap="round"/></svg>
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <p style={{ ...F, fontSize: '0.9rem', fontWeight: 700, color: '#1a1a1a', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{lst.name}</p>
                            <p style={{ ...F, fontSize: '0.72rem', color: '#8b6e58', margin: '2px 0 0' }}>{lst.items.length} item{lst.items.length !== 1 ? 's' : ''}</p>
                          </div>
                          {lst.priceTier && (
                            <span style={{ fontSize: '0.65rem', fontWeight: 700, padding: '2px 8px', borderRadius: 20, background: tierBgs[lst.priceTier], color: tierColors[lst.priceTier], flexShrink: 0 }}>
                              {tierLabels[lst.priceTier]}
                            </span>
                          )}
                          <svg width="14" height="14" fill="none" stroke="#c0a898" strokeWidth="2" viewBox="0 0 24 24" style={{ flexShrink: 0 }}><path d="M9 18l6-6-6-6" strokeLinecap="round"/></svg>
                        </button>
                        {/* Actions */}
                        <div style={{ display: 'flex', borderTop: '1px solid #f0e6d6' }}>
                          {lst.items.length > 0 && (
                            <button onClick={() => { setActiveListId(lst.id); setCompareSource('list'); setActiveTab('compare') }}
                              style={{ flex: 2, padding: '9px', background: 'none', border: 'none', borderRight: '1px solid #f0e6d6', cursor: 'pointer', fontSize: '0.78rem', fontWeight: 700, color: '#3d4e2a', ...F }}>
                              Add to cart →
                            </button>
                          )}
                          <button onClick={() => deleteList(lst.id)}
                            style={{ flex: 1, padding: '9px', background: 'none', border: 'none', cursor: 'pointer', fontSize: '0.72rem', color: '#b09880', ...F }}>
                            Delete
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
            {/* Add new list */}
            <div style={{ padding: '12px 16px', borderTop: '1px solid #e8d9c3' }}>
              <button onClick={createList}
                style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, padding: '12px', background: '#6b1a32', color: '#f0e6d6', border: 'none', borderRadius: 12, fontWeight: 700, fontSize: '0.88rem', cursor: 'pointer', ...F }}>
                <span style={{ fontSize: '1.2rem', lineHeight: 1 }}>+</span> Add new list
              </button>
            </div>
          </div>
        )}

        {/* ── MY LIST TAB — notes detail view ──────────────────── */}
        {activeTab === 'list' && activeListId && activeList && (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', background: '#fff' }}>
            {/* Header: list name (editable) */}
            <div style={{ padding: '12px 16px', borderBottom: '1px solid #e8d9c3', display: 'flex', alignItems: 'center', gap: 10 }}>
              <button onClick={() => { setActiveListId(null); setListInput('') }}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#6b1a32', padding: 4, display: 'flex', alignItems: 'center', flexShrink: 0 }}>
                <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6" strokeLinecap="round"/></svg>
              </button>
              {editingListId === activeListId ? (
                <input value={editingName} onChange={e => setEditingName(e.target.value)}
                  onBlur={() => renameList(activeListId, editingName || activeList.name)}
                  onKeyDown={e => { if (e.key === 'Enter') renameList(activeListId, editingName || activeList.name) }}
                  autoFocus
                  style={{ flex: 1, fontSize: '1rem', fontWeight: 800, color: '#1a1a1a', border: 'none', borderBottom: '2px solid #6b1a32', outline: 'none', background: 'none', ...F }} />
              ) : (
                <p onClick={() => { setEditingListId(activeListId); setEditingName(activeList.name) }}
                  style={{ flex: 1, ...F, fontSize: '1rem', fontWeight: 800, color: '#1a1a1a', margin: 0, cursor: 'text' }}>{activeList.name}</p>
              )}
            </div>

            {/* Notes body */}
            <div style={{ flex: 1, overflowY: 'auto', padding: '0 20px 12px' }}>
              {/* Add item row */}
              <div style={{ display: 'flex', gap: 8, padding: '12px 0', borderBottom: '1px solid #f0e6d6', marginBottom: 4 }}>
                <input ref={inputRef} type="text" value={listInput}
                  onChange={e => setListInput(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') addListItem() }}
                  placeholder="Add item — e.g. basmati rice, tomatoes..."
                  style={{ flex: 1, padding: '8px 0', border: 'none', borderBottom: '1.5px solid #e8d9c3', fontSize: '0.9rem', outline: 'none', ...F, background: 'transparent', color: '#2c1810' }}
                  onFocus={e => (e.target.style.borderBottomColor = '#6b1a32')}
                  onBlur={e => (e.target.style.borderBottomColor = '#e8d9c3')} />
                <button onClick={addListItem}
                  style={{ width: 34, height: 34, flexShrink: 0, background: '#6b1a32', color: '#f0e6d6', border: 'none', borderRadius: 9, fontWeight: 700, fontSize: '1.2rem', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>+</button>
              </div>

              {/* Numbered list — notes style */}
              {activeList.items.length === 0 ? (
                <p style={{ color: '#c0b0a0', fontSize: '0.85rem', ...F, marginTop: 24, textAlign: 'center' }}>Type an item above and press Enter</p>
              ) : (
                activeList.items.map((item, idx) => {
                  const isExpanded = itemCompare?.itemId === item.id
                  const isLoading  = isExpanded && itemCompare?.loading
                  return (
                    <div key={item.id}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0', borderBottom: '1px solid #f5f0eb' }}>
                        <span style={{ fontSize: '0.78rem', color: '#c0a898', fontWeight: 600, minWidth: 20, textAlign: 'right', flexShrink: 0, ...F }}>{idx + 1}.</span>
                        <span style={{ flex: 1, ...F, fontSize: '0.92rem', color: '#2c1810', lineHeight: 1.4 }}>{item.text}</span>
                        <button onClick={() => compareItem(item)} title="Compare prices for this item"
                          style={{ width: 26, height: 26, borderRadius: 7, border: `1.5px solid ${isExpanded ? '#3d4e2a' : '#e8d9c3'}`, background: isExpanded ? '#f0fdf4' : 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                          {isLoading
                            ? <span style={{ fontSize: 10, color: '#3d4e2a' }}>…</span>
                            : <svg width="12" height="12" fill="none" stroke={isExpanded ? '#3d4e2a' : '#8b6e58'} strokeWidth="1.8" viewBox="0 0 24 24"><path d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" strokeLinecap="round"/></svg>
                          }
                        </button>
                        <button onClick={() => removeListItem(activeListId, item.id)}
                          style={{ width: 22, height: 22, background: 'none', border: 'none', cursor: 'pointer', color: '#c0a898', fontSize: 17, lineHeight: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>×</button>
                      </div>
                      {isExpanded && !isLoading && itemCompare?.results && (
                        <div style={{ background: '#f9fef9', borderRadius: 8, padding: '8px 10px', margin: '4px 0 4px 30px' }}>
                          {itemCompare.results.length === 0 ? (
                            <p style={{ ...F, fontSize: '0.75rem', color: '#8b6e58', margin: 0 }}>Not found in any store</p>
                          ) : itemCompare.results.map((s, i) => (
                            <div key={s.storeId} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '4px 0', borderBottom: i < itemCompare.results!.length - 1 ? '1px solid #e8f5e9' : 'none' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                {i === 0 && <span style={{ fontSize: '0.58rem', fontWeight: 800, background: '#3d4e2a', color: '#fff', borderRadius: 3, padding: '1px 4px' }}>BEST</span>}
                                <span style={{ ...F, fontSize: '0.77rem', color: '#1a1a1a', fontWeight: i === 0 ? 700 : 400 }}>{s.storeName}</span>
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
                                <span style={{ ...F, fontSize: '0.8rem', fontWeight: 700 }}>${s.total.toFixed(2)}</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )
                })
              )}
            </div>

            {/* Bottom bar: Price 1 / Price 2 / Price 3 + Done */}
            <div style={{ padding: '10px 16px', borderTop: '1px solid #e8d9c3', background: '#fdfaf6', display: 'flex', alignItems: 'center', gap: 6 }}>
              {(['low', 'mid', 'high'] as const).map((tier, i) => {
                const label = ['Price 1', 'Price 2', 'Price 3'][i]
                const isSelected = activeList.priceTier === tier
                return (
                  <button key={tier}
                    onClick={() => setPriceTier(activeListId, isSelected ? null : tier)}
                    style={{ flex: 1, padding: '8px 4px', borderRadius: 9, border: `1.5px solid ${isSelected ? TIER_COLOR[tier] : '#e8d9c3'}`, background: isSelected ? TIER_BG[tier] : 'transparent', color: isSelected ? TIER_COLOR[tier] : '#8b6e58', fontWeight: isSelected ? 700 : 500, fontSize: '0.72rem', cursor: 'pointer', ...F, transition: 'all 0.15s' }}>
                    {label}
                  </button>
                )
              })}
              <button onClick={() => { setActiveListId(null); setListInput('') }}
                style={{ padding: '8px 16px', borderRadius: 9, border: 'none', background: '#6b1a32', color: '#f0e6d6', fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer', ...F, flexShrink: 0 }}>
                Done
              </button>
            </div>
          </div>
        )}

        {/* ── COMPARE TAB — unified API-powered view ───────────── */}
        {activeTab === 'compare' && (
          <div style={{ flex: 1, overflowY: 'auto', padding: '16px 20px' }}>
            <p style={{ fontSize: '0.78rem', color: '#8b6e58', ...F, marginBottom: 14, fontStyle: 'italic' }}>
              {compareSource === 'list'
                ? `Comparing prices for: ${compareQueryItems.join(', ') || '…'}`
                : `Prices for your ${compareQueryItems.length || items.length} item${(compareQueryItems.length || items.length) !== 1 ? 's' : ''} across all LiveKaart stores`}
            </p>
            {compareLoading && (
              <div style={{ textAlign: 'center', padding: '40px 0', color: '#8b6e58', ...F }}>Searching all stores…</div>
            )}
            {!compareLoading && filteredCompareData !== null && filteredCompareData.length === 0 && (
              <div style={{ textAlign: 'center', padding: '40px 0' }}>
                <p style={{ color: '#6b4e3a', fontWeight: 600, fontSize: '0.9rem', ...F }}>No matches found</p>
                <p style={{ color: '#8b6e58', fontSize: '0.78rem', marginTop: 6, ...F }}>
                  {compareData && compareData.length > 0
                    ? 'No stores in this price tier — try a different price filter'
                    : 'These items aren\'t listed in any store catalog yet'}
                </p>
              </div>
            )}
            {!compareLoading && (filteredCompareData ?? []).map((s, idx) => {
              const isExpanded = expandedStore === s.storeId
              const isBest = idx === 0
              const isSaving = savingStoreId === s.storeId
              const _totals = (filteredCompareData ?? []).map(r => r.total)
              const highestTotal = _totals.length ? Math.max(..._totals) : s.total
              const saved = highestTotal - s.total // vs the most expensive store
              return (
                <div key={s.storeId} style={{ marginBottom: 12, border: `1.5px solid ${isBest ? '#3d4e2a' : '#e8d9c3'}`, borderRadius: 14, overflow: 'hidden', boxShadow: isBest ? '0 2px 12px rgba(61,78,42,0.12)' : 'none' }}>
                  {isBest && (
                    <div style={{ background: '#3d4e2a', padding: '5px 14px', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <svg width="11" height="11" fill="#f0e6d6" viewBox="0 0 24 24"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>
                      <span style={{ ...F, fontSize: '0.72rem', fontWeight: 700, color: '#f0e6d6', letterSpacing: '0.08em' }}>BEST PRICE · {s.matched.length}/{compareQueryItems.length} items found</span>
                    </div>
                  )}
                  <button onClick={() => setExpandedStore(isExpanded ? null : s.storeId)}
                    style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', background: isBest ? '#f0fdf4' : '#fff', border: 'none', cursor: 'pointer', textAlign: 'left' }}>
                    <div style={{ width: 44, height: 44, borderRadius: 10, background: '#f0e6d6', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', flexShrink: 0 }}>
                      {s.logo_url ? <img src={s.logo_url} alt={s.storeName} style={{ width: '100%', height: '100%', objectFit: 'contain' }} /> : <span style={{ fontSize: '0.75rem', fontWeight: 800, color: '#6b1a32' }}>{s.storeName.slice(0, 2).toUpperCase()}</span>}
                    </div>
                    <div style={{ flex: 1 }}>
                      <p style={{ ...F, fontWeight: 700, fontSize: '0.88rem', color: '#1a1a1a', margin: 0 }}>{s.storeName}</p>
                      <p style={{ ...F, fontSize: '0.7rem', color: '#8b6e58', margin: '2px 0 0' }}>{s.matched.length} found · {s.missing.length} not available</p>
                    </div>
                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <p style={{ ...F, fontWeight: 800, fontSize: '1rem', color: '#1a1a1a', margin: 0 }}>${s.total.toFixed(2)}</p>
                      {isBest && saved > 0.01 && (
                        <span style={{ ...F, display: 'inline-block', fontSize: '0.64rem', fontWeight: 800, color: '#2f7d32', background: '#e5f0e0', borderRadius: 10, padding: '2px 7px', marginTop: 3 }}>Save ${saved.toFixed(2)}</span>
                      )}
                    </div>
                    <svg width="14" height="14" fill="none" stroke="#8b6e58" strokeWidth="2" viewBox="0 0 24 24" style={{ transform: isExpanded ? 'rotate(180deg)' : 'none', transition: '0.2s', flexShrink: 0 }}><path d="M6 9l6 6 6-6" strokeLinecap="round"/></svg>
                  </button>
                  {isExpanded && (
                    <div style={{ borderTop: '1px solid #e8d9c3', background: '#fdfaf6', padding: '10px 14px' }}>
                      {s.matched.map(m => (
                        <div key={m.itemQuery} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 0', borderBottom: '1px solid #f0e6d6' }}>
                          <div>
                            <p style={{ ...F, fontSize: '0.8rem', fontWeight: 600, color: '#1a1a1a', margin: 0 }}>{m.productName}</p>
                            <p style={{ ...F, fontSize: '0.68rem', color: '#aaa', margin: '1px 0 0' }}>matched "{m.itemQuery}" · {m.source}</p>
                            {(m.qty ?? 1) > 1 && m.unitPrice != null && (
                              <p style={{ ...F, fontSize: '0.7rem', color: '#8b6e58', fontWeight: 600, margin: '2px 0 0' }}>{m.qty} × ${m.unitPrice.toFixed(2)}</p>
                            )}
                          </div>
                          <div style={{ textAlign: 'right', flexShrink: 0, marginLeft: 12 }}>
                            <p style={{ ...F, fontWeight: 700, fontSize: '0.85rem', color: '#1a1a1a', margin: 0 }}>${m.price.toFixed(2)}</p>
                          </div>
                        </div>
                      ))}
                      {s.missing.length > 0 && (
                        <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid #f0e6d6' }}>
                          {s.missing.map((q, i) => (
                            <div key={q} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0' }}>
                              <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#b09880', minWidth: 64, ...F }}>Missing {i + 1}</span>
                              <span style={{ fontSize: '0.78rem', color: '#b09880', ...F }}>{q}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                  {/* Save & Go to store */}
                  <div style={{ borderTop: '1px solid #f0e6d6', background: isBest ? '#f0fdf4' : '#fafaf8' }}>
                    <button
                      onClick={() => saveToHistory(s)}
                      disabled={isSaving}
                      style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, padding: '10px 14px', background: 'none', border: 'none', cursor: isSaving ? 'not-allowed' : 'pointer', color: isBest ? '#3d4e2a' : '#6b1a32', fontWeight: 700, fontSize: '0.8rem', ...F, opacity: isSaving ? 0.6 : 1 }}>
                      {isSaving ? (
                        <span>Saving…</span>
                      ) : (
                        <>
                          <svg width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M19 21l-7-5-7 5V5a2 2 0 012-2h10a2 2 0 012 2z" strokeLinecap="round" strokeLinejoin="round"/></svg>
                          Save & Go to store
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {/* kept for old cart compare path — now unreachable but satisfies TS */}
        {false && (
          <div style={{ flex: 1, overflowY: 'auto', padding: '16px 20px' }}>
            <p style={{ fontSize: '0.78rem', color: '#8b6e58', ...F, marginBottom: 14, fontStyle: 'italic' }}>
              {`Prices for your ${items.length} cart item${items.length !== 1 ? 's' : ''} across all LiveKaart stores`}
            </p>

            {storeComparison.map((s, idx) => {
              const store = appStores.find(st => st.id === s.storeId)
              const isBest = idx === 0
              const isExpanded = expandedStore === s.storeId

              return (
                <div key={s.storeId} style={{ marginBottom: 10, border: `1.5px solid ${isBest ? '#3d4e2a' : '#e8d9c3'}`, borderRadius: 14, overflow: 'hidden', boxShadow: isBest ? '0 2px 12px rgba(61,78,42,0.12)' : 'none' }}>

                  {/* Best banner */}
                  {isBest && (
                    <div style={{ background: '#3d4e2a', padding: '5px 14px', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <svg width="11" height="11" fill="#f0e6d6" viewBox="0 0 24 24"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>
                      <span style={{ ...F, fontSize: '0.72rem', fontWeight: 700, color: '#f0e6d6', letterSpacing: '0.08em' }}>
                        BEST PRICE · {s.coveragePct}% of your items available
                      </span>
                    </div>
                  )}

                  {/* Store row */}
                  <button onClick={() => setExpandedStore(isExpanded ? null : s.storeId)}
                    style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', background: isBest ? '#f0fdf4' : '#fff', border: 'none', cursor: 'pointer', textAlign: 'left' }}>
                    {store && <StoreLogo store={store} size={44} />}
                    <div style={{ flex: 1 }}>
                      <p style={{ ...F, fontWeight: 700, fontSize: '0.88rem', color: '#1a1a1a' }}>{s.storeName}</p>
                      <div style={{ display: 'flex', gap: 8, marginTop: 3, flexWrap: 'wrap' }}>
                        {s.distanceMi != null && (
                          <span style={{ ...F, fontSize: '0.7rem', color: '#6b1a32', fontWeight: 600 }}>
                            {s.distanceMi.toFixed(1)} mi · {s.driveMin} min drive
                          </span>
                        )}
                        <span style={{ ...F, fontSize: '0.7rem', color: s.coveragePct === 100 ? '#3d4e2a' : '#8b6e58', fontWeight: 600 }}>
                          ✓ {s.available.length}/{items.length} items
                        </span>
                        {s.missing.length > 0 && (
                          <span style={{ ...F, fontSize: '0.7rem', color: '#dc2626', fontWeight: 600 }}>
                            ✗ {s.missing.length} not found
                          </span>
                        )}
                      </div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <p style={{ ...F, fontWeight: 700, fontSize: '1.15rem', color: isBest ? '#3d4e2a' : '#6b1a32' }}>
                        ${s.total.toFixed(2)}
                      </p>
                      {s.savings > 0 && (
                        <p style={{ ...F, fontSize: '0.7rem', color: '#3d4e2a', fontWeight: 600 }}>
                          save ${s.savings.toFixed(2)}
                        </p>
                      )}
                      <svg width="12" height="12" fill="none" stroke="#8b6e58" strokeWidth="2" viewBox="0 0 24 24" style={{ marginTop: 4 }}>
                        <path d={isExpanded ? 'M18 15l-6-6-6 6' : 'M6 9l6 6 6-6'} strokeLinecap="round"/>
                      </svg>
                    </div>
                  </button>

                  {/* Expanded breakdown */}
                  {isExpanded && (
                    <div style={{ borderTop: '1px solid #e8d9c3', background: '#fdfaf6', padding: '10px 14px' }}>
                      {s.available.length > 0 && (
                        <>
                          <p style={{ ...F, fontSize: '0.68rem', fontWeight: 700, color: '#3d4e2a', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 6 }}>Available</p>
                          {s.available.map(a => (
                            <div key={a.itemName} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '5px 0', borderBottom: '0.5px solid #f0e6d6' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <span style={{ fontSize: 8, color: '#3d4e2a', fontWeight: 700 }}>✓</span>
                                <span style={{ ...F, fontSize: '0.78rem', color: '#2c1810' }} >{a.itemName}</span>
                                {a.qty > 1 && <span style={{ ...F, fontSize: '0.68rem', color: '#8b6e58' }}>×{a.qty}</span>}
                              </div>
                              <span style={{ ...F, fontWeight: 700, fontSize: '0.82rem', color: '#3d4e2a' }}>${(a.dealPrice * a.qty).toFixed(2)}</span>
                            </div>
                          ))}
                        </>
                      )}
                      {s.missing.length > 0 && (
                        <>
                          <p style={{ ...F, fontSize: '0.68rem', fontWeight: 700, color: '#dc2626', textTransform: 'uppercase', letterSpacing: '0.1em', margin: '8px 0 6px' }}>Not at this store</p>
                          {s.missing.map(m => (
                            <div key={m.itemName} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '5px 0', opacity: 0.6 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <span style={{ fontSize: 8, color: '#dc2626' }}>✗</span>
                                <span style={{ ...F, fontSize: '0.78rem', color: '#8b6e58' }}>{m.itemName}</span>
                              </div>
                              <span style={{ ...F, fontSize: '0.75rem', color: '#dc2626', fontWeight: 600 }}>Not found</span>
                            </div>
                          ))}
                        </>
                      )}
                      <div style={{ borderTop: '1px solid #e8d9c3', marginTop: 8, paddingTop: 8, display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ ...F, fontWeight: 700, fontSize: '0.85rem', color: '#2c1810' }}>
                          {s.missing.length > 0 ? `Subtotal (${s.available.length} of ${items.length} items)` : `Total at ${s.storeName.split(' ')[0]}`}
                        </span>
                        <span style={{ ...F, fontWeight: 700, fontSize: '0.95rem', color: isBest ? '#3d4e2a' : '#6b1a32' }}>${s.total.toFixed(2)}</span>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}

            {bestStore && (
              <div style={{ background: '#3d4e2a', borderRadius: 14, padding: '14px 16px', marginTop: 6, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <p style={{ ...F, fontWeight: 700, fontSize: '0.85rem', color: '#f0e6d6' }}>Best: {bestStore.storeName}</p>
                  <p style={{ ...F, fontSize: '0.72rem', color: '#a8c4a2', fontStyle: 'italic' }}>
                    {bestStore.distanceMi != null ? `${(bestStore.distanceMi as number).toFixed(1)} mi · ${bestStore.driveMin} min drive` : 'Nearest match'}
                  </p>
                </div>
                <p style={{ ...F, fontWeight: 700, fontSize: '1.3rem', color: '#f0e6d6' }}>${bestStore.total.toFixed(2)}</p>
              </div>
            )}
          </div>
        )}

        {/* Footer — cart items */}
        {items.length > 0 && activeTab === 'items' && (
          <div style={{ padding: '14px 20px', borderTop: '1px solid #e8d9c3' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginBottom: 12 }}>
              {savings > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: '0.8rem', color: '#8b6e58', ...F }}>Original total</span>
                  <span style={{ fontSize: '0.8rem', color: '#8b6e58', textDecoration: 'line-through', ...F }}>${originalTotal.toFixed(2)}</span>
                </div>
              )}
              {savings > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: '0.85rem', fontWeight: 700, color: '#3d4e2a', ...F }}>You save</span>
                  <span style={{ fontSize: '0.85rem', fontWeight: 700, color: '#3d4e2a', ...F }}>-${savings.toFixed(2)}</span>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: savings > 0 ? 5 : 0, borderTop: savings > 0 ? '1px solid #e8d9c3' : 'none' }}>
                <span style={{ fontSize: '1rem', fontWeight: 700, color: '#2c1810', ...F }}>Total</span>
                <span style={{ fontSize: '1.3rem', fontWeight: 700, color: '#6b1a32', ...F }}>${total.toFixed(2)}</span>
              </div>
            </div>
            <button onClick={() => { setCompareSource('cart'); setActiveTab('compare') }}
              style={{ width: '100%', background: '#f0e6d6', color: '#3d4e2a', border: '1.5px solid #3d4e2a', borderRadius: 12, padding: '11px', fontSize: '0.85rem', fontWeight: 700, cursor: 'pointer', ...F, marginBottom: 8 }}>
              Compare store prices →
            </button>
            <button onClick={clearCart} style={{ width: '100%', background: 'none', border: 'none', color: '#8b6e58', fontSize: '0.73rem', cursor: 'pointer', ...F }}>
              Clear cart
            </button>
          </div>
        )}

        {/* Footer — compare */}
        {activeTab === 'compare' && (
          <div style={{ padding: '12px 20px', borderTop: '1px solid #e8d9c3' }}>
            <button onClick={() => setActiveTab(compareSource === 'list' ? 'list' : 'items')}
              style={{ width: '100%', background: '#6b1a32', color: '#f0e6d6', border: 'none', borderRadius: 12, padding: '13px', fontSize: '0.88rem', fontWeight: 700, cursor: 'pointer', ...F }}>
              {compareSource === 'list' ? 'Back to My List' : 'Back to Cart'}
            </button>
          </div>
        )}
      </div>
    </>
  )
}
