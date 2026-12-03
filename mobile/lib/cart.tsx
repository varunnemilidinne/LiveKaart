import React, { createContext, useContext, useState, useCallback, useEffect } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Deal } from "./api";
import { supabase } from "./supabase";

const CART_KEY = "@livekaart_cart";

export interface CartItem {
  deal: Deal;
  qty: number;
}

interface CartContextType {
  items: CartItem[];
  addItem: (deal: Deal) => void;
  removeItem: (dealId: string) => void;
  incrementQty: (dealId: string) => void;
  decrementQty: (dealId: string) => void;
  clearCart: () => void;
  totalCount: number;
  isInCart: (dealId: string) => boolean;
}

const CartContext = createContext<CartContextType>({
  items: [],
  addItem: () => {},
  removeItem: () => {},
  incrementQty: () => {},
  decrementQty: () => {},
  clearCart: () => {},
  totalCount: 0,
  isInCart: () => false,
});

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(CART_KEY).then((raw) => {
      if (raw) {
        try { setItems(JSON.parse(raw)); } catch {}
      }
      setLoaded(true);
    });
  }, []);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        setItems([]);
        AsyncStorage.removeItem(CART_KEY);
      }
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!loaded) return;
    AsyncStorage.setItem(CART_KEY, JSON.stringify(items));
  }, [items, loaded]);

  const addItem = useCallback((deal: Deal) => {
    setItems((prev) => {
      const existing = prev.find((i) => i.deal.id === deal.id);
      if (existing) return prev.map((i) => i.deal.id === deal.id ? { ...i, qty: i.qty + 1 } : i);
      return [...prev, { deal, qty: 1 }];
    });
  }, []);

  const removeItem = useCallback((dealId: string) => {
    setItems((prev) => prev.filter((i) => i.deal.id !== dealId));
  }, []);

  const incrementQty = useCallback((dealId: string) => {
    setItems((prev) => prev.map((i) => i.deal.id === dealId ? { ...i, qty: i.qty + 1 } : i));
  }, []);

  const decrementQty = useCallback((dealId: string) => {
    setItems((prev) =>
      prev
        .map((i) => i.deal.id === dealId ? { ...i, qty: i.qty - 1 } : i)
        .filter((i) => i.qty > 0)
    );
  }, []);

  const clearCart = useCallback(() => setItems([]), []);

  const isInCart = useCallback(
    (dealId: string) => items.some((i) => i.deal.id === dealId),
    [items]
  );

  return (
    <CartContext.Provider
      value={{
        items,
        addItem,
        removeItem,
        incrementQty,
        decrementQty,
        clearCart,
        totalCount: items.reduce((s, i) => s + i.qty, 0),
        isInCart,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export const useCart = () => useContext(CartContext);

/** Group cart items by store and compute totals for price comparison */
export function computeStoreComparison(items: CartItem[]) {
  const storeMap = new Map<
    string,
    { storeId: string; storeName: string; city: string | null; items: CartItem[]; total: number }
  >();

  for (const item of items) {
    const storeId = item.deal.business_id ?? "unknown";
    const storeName = item.deal.store_name ?? "Unknown Store";
    if (!storeMap.has(storeId)) {
      storeMap.set(storeId, { storeId, storeName, city: item.deal.city, items: [], total: 0 });
    }
    const entry = storeMap.get(storeId)!;
    entry.items.push(item);
    if (item.deal.price !== null) {
      entry.total += Number(item.deal.price) * item.qty;
    }
  }

  return Array.from(storeMap.values()).sort((a, b) => a.total - b.total);
}
