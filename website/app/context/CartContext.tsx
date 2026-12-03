'use client'
import { createContext, useContext, useState, useEffect, useCallback, useRef, ReactNode } from 'react'
import { supabase } from '../lib/supabase'

export interface CartItem {
  id: string
  name: string
  price: number
  original: number
  store: string
  storeId: string
  category: string
  qty: number
}

interface CartCtx {
  items: CartItem[]
  count: number
  total: number
  addItem: (item: Omit<CartItem, 'qty'>) => void
  removeItem: (id: string) => void
  updateQty: (id: string, qty: number) => void
  clearCart: () => void
  isInCart: (id: string) => boolean
  getQty: (id: string) => number
}

const CartContext = createContext<CartCtx>({
  items: [], count: 0, total: 0,
  addItem: () => {}, removeItem: (_id: string) => {}, updateQty: (_id: string, _qty: number) => {}, clearCart: () => {},
  isInCart: (_id: string) => false, getQty: (_id: string) => 0,
})

function cartKey(uid: string | null) {
  return uid ? `livekaart_cart_${uid}` : 'livekaart_cart_guest'
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function rowToItem(r: Record<string, any>): CartItem {
  return {
    id: r.product_id as string,
    name: r.name,
    price: Number(r.price),
    original: Number(r.original),
    store: r.store,
    storeId: r.store_id,
    category: r.category ?? '',
    qty: r.qty,
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([])
  const [userId, setUserId] = useState<string | null>(null)
  const userIdRef = useRef<string | null>(null)

  async function loadCart(uid: string | null) {
    userIdRef.current = uid
    if (uid) {
      const { data } = await supabase.from('user_cart_items').select('*').eq('user_id', uid)
      if (data && data.length > 0) {
        const loaded = data.map(rowToItem)
        setItems(loaded)
        try { localStorage.setItem(cartKey(uid), JSON.stringify(loaded)) } catch {}
        return
      }
    }
    try {
      const saved = localStorage.getItem(cartKey(uid))
      setItems(saved ? JSON.parse(saved) : [])
    } catch { setItems([]) }
  }

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      const uid = session?.user?.id ?? null
      setUserId(uid)
      loadCart(uid)
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, session) => {
      const uid = session?.user?.id ?? null
      setUserId(uid)
      loadCart(uid)
    })

    return () => subscription.unsubscribe()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Always keep localStorage in sync
  useEffect(() => {
    try { localStorage.setItem(cartKey(userId), JSON.stringify(items)) } catch {}
  }, [items, userId])

  const addItem = useCallback((item: Omit<CartItem, 'qty'>) => {
    const uid = userIdRef.current
    setItems(prev => {
      const existing = prev.find(i => i.id === item.id)
      const newQty = (existing?.qty ?? 0) + 1
      if (uid) {
        supabase.from('user_cart_items').upsert({
          user_id: uid, product_id: item.id, name: item.name,
          price: item.price, original: item.original,
          store: item.store, store_id: item.storeId,
          category: item.category, qty: newQty,
          updated_at: new Date().toISOString(),
        }, { onConflict: 'user_id,product_id' }).then()
      }
      if (existing) return prev.map(i => i.id === item.id ? { ...i, qty: newQty } : i)
      return [...prev, { ...item, qty: 1 }]
    })
  }, [])

  const removeItem = useCallback((id: string) => {
    const uid = userIdRef.current
    setItems(prev => prev.filter(i => i.id !== id))
    if (uid) {
      supabase.from('user_cart_items').delete()
        .eq('user_id', uid).eq('product_id', id).then()
    }
  }, [])

  const updateQty = useCallback((id: string, qty: number) => {
    if (qty <= 0) { removeItem(id); return }
    const uid = userIdRef.current
    setItems(prev => prev.map(i => i.id === id ? { ...i, qty } : i))
    if (uid) {
      supabase.from('user_cart_items')
        .update({ qty, updated_at: new Date().toISOString() })
        .eq('user_id', uid).eq('product_id', id).then()
    }
  }, [removeItem])

  const clearCart = useCallback(() => {
    const uid = userIdRef.current
    setItems([])
    if (uid) {
      supabase.from('user_cart_items').delete().eq('user_id', uid).then()
    }
  }, [])

  const isInCart = useCallback((id: string) => items.some(i => i.id === id), [items])
  const getQty   = useCallback((id: string) => items.find(i => i.id === id)?.qty ?? 0, [items])

  const count = items.reduce((s, i) => s + i.qty, 0)
  const total = items.reduce((s, i) => s + i.price * i.qty, 0)

  return (
    <CartContext.Provider value={{ items, count, total, addItem, removeItem, updateQty, clearCart, isInCart, getQty }}>
      {children}
    </CartContext.Provider>
  )
}

export const useCart = () => useContext(CartContext)
