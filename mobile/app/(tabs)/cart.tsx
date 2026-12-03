import {
  View,
  Text,
  TextInput,
  ScrollView,
  TouchableOpacity,
  Alert,
  Linking,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useState, useEffect, useCallback } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCart } from "../../lib/cart";
import { getPhotoUrl } from "../../lib/api";
import { supabase } from "../../lib/supabase";
import { useAuth } from "../../lib/auth";
import { saveTrip } from "../../lib/savings";

interface ListItem { id: string; text: string; checked: boolean }
interface GroceryList { id: string; name: string; items: ListItem[]; createdAt: number; priceTier?: "low" | "mid" | "high" | null }
type CompareRow = {
  storeId: string; storeName: string; logo_url: string | null;
  matched: { itemQuery: string; productName: string; price: number; tier: string; source: string }[];
  missing: string[]; total: number; totalTier: string;
}
type ActiveTab = "list" | "cart" | "prices";

const LISTS_KEY = "lk_grocery_lists";
const TIER_COLOR: Record<string, string> = { low: "#16a34a", mid: "#b45309", high: "#dc2626" };
const TIER_BG:    Record<string, string> = { low: "#dcfce7", mid: "#fef3c7", high: "#fee2e2" };

function loadLists(raw: string | null): GroceryList[] {
  try { return raw ? JSON.parse(raw) : []; } catch { return []; }
}

export default function CartScreen() {
  const router = useRouter();
  const { session } = useAuth();
  const { items, removeItem, incrementQty, decrementQty, clearCart, totalCount } = useCart();

  const [activeTab, setActiveTab] = useState<ActiveTab>("list");

  // My List state
  const [lists, setLists] = useState<GroceryList[]>([]);
  const [activeListId, setActiveListId] = useState<string | null>(null);
  const [listInput, setListInput] = useState("");
  const [compareSource, setCompareSource] = useState<"cart" | "list">("cart");
  const [itemCompare, setItemCompare] = useState<{ itemId: string; loading: boolean; results: CompareRow[] | null } | null>(null);

  // Prices state
  const [compareData, setCompareData] = useState<CompareRow[] | null>(null);
  const [compareLoading, setCompareLoading] = useState(false);
  const [compareItems, setCompareItems] = useState<string[]>([]);
  const [expandedStore, setExpandedStore] = useState<string | null>(null);
  const [savingStoreId, setSavingStoreId] = useState<string | null>(null);

  const activeList = lists.find(l => l.id === activeListId) ?? null;
  const cartTotal = items.reduce((s, { deal, qty }) => s + Number(deal.price ?? 0) * qty, 0);

  // ── Load grocery lists ────────────────────────────────────────
  useEffect(() => {
    const uid = session?.user?.id;
    if (uid) {
      supabase.from("user_grocery_lists")
        .select("list_client_id, name, items, created_at")
        .eq("user_id", uid)
        .order("created_at", { ascending: true })
        .then(({ data }) => {
          if (data && data.length > 0) {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const remote: GroceryList[] = data.map((r: any) => ({
              id: r.list_client_id, name: r.name, items: r.items ?? [],
              createdAt: new Date(r.created_at).getTime(),
            }));
            setLists(remote);
            AsyncStorage.setItem(LISTS_KEY, JSON.stringify(remote));
          } else {
            AsyncStorage.getItem(LISTS_KEY).then(raw => setLists(loadLists(raw)));
          }
        });
    } else {
      AsyncStorage.getItem(LISTS_KEY).then(raw => setLists(loadLists(raw)));
    }
  }, [session?.user?.id]);

  const updateList = useCallback((id: string, updater: (l: GroceryList) => GroceryList) => {
    const uid = session?.user?.id;
    setLists(prev => {
      const next = prev.map(l => l.id === id ? updater(l) : l);
      AsyncStorage.setItem(LISTS_KEY, JSON.stringify(next));
      if (uid) {
        const updated = next.find(l => l.id === id);
        if (updated) {
          supabase.from("user_grocery_lists").upsert({
            user_id: uid, list_client_id: updated.id,
            name: updated.name, items: updated.items, updated_at: new Date().toISOString(),
          }, { onConflict: "user_id,list_client_id" }).then();
        }
      }
      return next;
    });
  }, [session?.user?.id]);

  const createList = useCallback(() => {
    const uid = session?.user?.id;
    const name = `List ${lists.length + 1}`;
    const newList: GroceryList = { id: Date.now().toString(), name, items: [], createdAt: Date.now() };
    const next = [...lists, newList];
    setLists(next);
    AsyncStorage.setItem(LISTS_KEY, JSON.stringify(next));
    setActiveListId(newList.id);
    if (uid) {
      supabase.from("user_grocery_lists").insert({
        user_id: uid, list_client_id: newList.id, name: newList.name, items: [],
      }).then();
    }
  }, [lists, session?.user?.id]);

  const deleteList = useCallback((id: string) => {
    const uid = session?.user?.id;
    const next = lists.filter(l => l.id !== id);
    setLists(next);
    AsyncStorage.setItem(LISTS_KEY, JSON.stringify(next));
    if (activeListId === id) setActiveListId(null);
    if (uid) {
      supabase.from("user_grocery_lists").delete()
        .eq("user_id", uid).eq("list_client_id", id).then();
    }
  }, [lists, activeListId, session?.user?.id]);

  const addListItem = useCallback(() => {
    if (!activeListId) return;
    const text = listInput.trim(); if (!text) return;
    updateList(activeListId, l => ({ ...l, items: [...l.items, { id: Date.now().toString(), text, checked: false }] }));
    setListInput("");
  }, [activeListId, listInput, updateList]);

  const removeListItem = useCallback((listId: string, itemId: string) => {
    updateList(listId, l => ({ ...l, items: l.items.filter(i => i.id !== itemId) }));
  }, [updateList]);

  const setPriceTier = useCallback((id: string, tier: "low" | "mid" | "high" | null) => {
    updateList(id, l => ({ ...l, priceTier: tier }));
  }, [updateList]);

  // ── Price comparison ──────────────────────────────────────────
  const runCompare = useCallback(async (queryItems: string[], qtyMap?: Record<string, number>) => {
    if (queryItems.length === 0) { setCompareData([]); return; }
    setCompareLoading(true);
    setCompareData(null);
    setExpandedStore(null);
    try {
      const res = await fetch("https://livekaart.com/api/compare-list", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: queryItems }),
      });
      const data = await res.json();
      setCompareItems(data.items ?? queryItems);
      if (qtyMap) {
        const scaled = (data.results ?? []).map((row: CompareRow) => ({
          ...row,
          matched: row.matched.map((m: CompareRow["matched"][number]) => ({
            ...m,
            price: m.price * (qtyMap[m.itemQuery] ?? 1),
          })),
          total: row.matched.reduce(
            (s: number, m: CompareRow["matched"][number]) => s + m.price * (qtyMap[m.itemQuery] ?? 1),
            0
          ),
        }));
        scaled.sort((a: CompareRow, b: CompareRow) => a.total - b.total);
        setCompareData(scaled);
      } else {
        setCompareData(data.results ?? []);
      }
    } catch {
      setCompareData([]);
    } finally {
      setCompareLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab !== "prices") return;
    if (compareSource === "list") {
      const queryItems = (activeList?.items ?? []).filter(i => !i.checked).map(i => i.text);
      runCompare(queryItems);
    } else {
      const queryItems = items.map(i => i.deal.title);
      const qtyMap: Record<string, number> = {};
      items.forEach(({ deal, qty }) => { qtyMap[deal.title] = qty; });
      runCompare(queryItems, qtyMap);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, compareSource, activeListId, items.length]);

  const compareItem = useCallback(async (item: ListItem) => {
    if (itemCompare?.itemId === item.id) { setItemCompare(null); return; }
    setItemCompare({ itemId: item.id, loading: true, results: null });
    try {
      const res = await fetch("https://livekaart.com/api/compare-list", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: [item.text] }),
      });
      const data = await res.json();
      setItemCompare({ itemId: item.id, loading: false, results: data.results ?? [] });
    } catch {
      setItemCompare({ itemId: item.id, loading: false, results: [] });
    }
  }, [itemCompare]);

  const saveAndGo = useCallback(async (s: CompareRow) => {
    setSavingStoreId(s.storeId);
    const uid = session?.user?.id;
    const savedAt = new Date().toISOString();
    // Savings = vs the priciest store that has the SAME items available;
    // comparing against a store missing half the list would be meaningless.
    const peers = (compareData ?? []).filter(r => r.matched.length === s.matched.length);
    const worstTotal = peers.length ? Math.max(...peers.map(r => r.total)) : s.total;
    const totalSaved = Math.max(0, worstTotal - s.total);

    if (uid) {
      await supabase.from("user_savings_history").insert({
        user_id: uid,
        store_id: s.storeId, store_name: s.storeName, logo_url: s.logo_url,
        items: s.matched.map(m => ({ name: m.itemQuery, price: m.price, tier: m.tier })),
        total: s.total, total_tier: s.totalTier, total_saved: totalSaved,
        saved_at: savedAt,
      });
    }

    await saveTrip({
      storeName: s.storeName,
      itemCount: s.matched.length,
      totalPaid: s.total,
      totalSaved,
      items: s.matched.map(m => ({ name: m.itemQuery, price: m.price, qty: 1 })),
    });

    setSavingStoreId(null);
    if (compareSource === "list" && activeListId) {
      deleteList(activeListId);
      setActiveListId(null);
      setCompareData(null);
      setActiveTab("list");
    } else if (compareSource === "cart") {
      clearCart();
      setCompareData(null);
      setActiveTab("cart");
    }
    const mapsUrl = Platform.select({
      ios: `maps://?q=${encodeURIComponent(s.storeName)}`,
      android: `geo:0,0?q=${encodeURIComponent(s.storeName)}`,
    }) ?? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(s.storeName)}`;
    Linking.openURL(mapsUrl).catch(() =>
      Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(s.storeName)}`)
    );
  }, [session?.user?.id, compareSource, activeListId, deleteList, clearCart, compareData]);

  // ── RENDER ───────────────────────────────────────────────────
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#fdfaf6" }} edges={["top"]}>

      {/* ── Header ── */}
      <View style={{ backgroundColor: "#fff", borderBottomWidth: 1, borderBottomColor: "#e8d9c3" }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12 }}>
          <TouchableOpacity onPress={() => router.back()}>
            <Ionicons name="chevron-back" size={22} color="#6b1a32" />
          </TouchableOpacity>
          <View style={{ alignItems: "center" }}>
            <Text style={{ fontSize: 17, fontWeight: "800", color: "#2c1810" }}>Your Cart</Text>
            <Text style={{ fontSize: 12, color: "#8b6e58" }}>{totalCount} item{totalCount !== 1 ? "s" : ""}</Text>
          </View>
          <View style={{ width: 22 }} />
        </View>

        {/* Tab bar */}
        <View style={{ flexDirection: "row" }}>
          {([
            { key: "list" as const,   label: `My List (${lists.length})` },
            { key: "cart" as const,   label: `Cart (${totalCount})` },
            { key: "prices" as const, label: "Total" },
          ]).map(tab => (
            <TouchableOpacity
              key={tab.key}
              onPress={() => setActiveTab(tab.key)}
              style={{ flex: 1, paddingVertical: 11, alignItems: "center", borderBottomWidth: 2.5, borderBottomColor: activeTab === tab.key ? "#6b1a32" : "transparent" }}
            >
              <Text style={{ fontSize: 13, fontWeight: "700", color: activeTab === tab.key ? "#6b1a32" : "#8b6e58" }}>
                {tab.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {/* ── MY LIST — overview ── */}
      {activeTab === "list" && !activeListId && (
        <View style={{ flex: 1 }}>
          <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 100 }}>
            {lists.length === 0 ? (
              <View style={{ alignItems: "center", paddingTop: 64 }}>
                <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: "#f0e6d6", alignItems: "center", justifyContent: "center", marginBottom: 14 }}>
                  <Ionicons name="list-outline" size={26} color="#6b1a32" />
                </View>
                <Text style={{ fontSize: 16, fontWeight: "700", color: "#2c1810", marginBottom: 6 }}>No lists yet</Text>
                <Text style={{ fontSize: 13, color: "#8b6e58" }}>Tap "Add new list" to start</Text>
              </View>
            ) : (
              lists.map(lst => (
                <View key={lst.id} style={{ backgroundColor: "#fff", borderRadius: 14, borderWidth: 1, borderColor: "#e8d9c3", marginBottom: 10, overflow: "hidden" }}>
                  <TouchableOpacity onPress={() => setActiveListId(lst.id)} style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 14 }}>
                    <View style={{ width: 38, height: 38, borderRadius: 10, backgroundColor: "#fdf0f4", alignItems: "center", justifyContent: "center" }}>
                      <Ionicons name="clipboard-outline" size={18} color="#6b1a32" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 15, fontWeight: "700", color: "#1a1a1a" }}>{lst.name}</Text>
                      <Text style={{ fontSize: 12, color: "#8b6e58", marginTop: 2 }}>{lst.items.length} item{lst.items.length !== 1 ? "s" : ""}</Text>
                    </View>
                    {lst.priceTier && (
                      <View style={{ backgroundColor: TIER_BG[lst.priceTier], borderRadius: 20, paddingHorizontal: 9, paddingVertical: 3 }}>
                        <Text style={{ fontSize: 10, fontWeight: "700", color: TIER_COLOR[lst.priceTier] }}>
                          {lst.priceTier === "low" ? "Price 1" : lst.priceTier === "mid" ? "Price 2" : "Price 3"}
                        </Text>
                      </View>
                    )}
                    <Ionicons name="chevron-forward" size={16} color="#c0a898" />
                  </TouchableOpacity>
                  <View style={{ flexDirection: "row", borderTopWidth: 1, borderTopColor: "#f0e6d6" }}>
                    {lst.items.length > 0 && (
                      <TouchableOpacity
                        onPress={() => { setActiveListId(lst.id); setCompareSource("list"); setActiveTab("prices"); }}
                        style={{ flex: 2, paddingVertical: 11, alignItems: "center", borderRightWidth: 1, borderRightColor: "#f0e6d6" }}
                      >
                        <Text style={{ fontSize: 13, fontWeight: "700", color: "#3d4e2a" }}>Add to cart →</Text>
                      </TouchableOpacity>
                    )}
                    <TouchableOpacity
                      onPress={() => Alert.alert("Delete list", `Delete "${lst.name}"?`, [
                        { text: "Cancel", style: "cancel" },
                        { text: "Delete", style: "destructive", onPress: () => deleteList(lst.id) },
                      ])}
                      style={{ flex: 1, paddingVertical: 11, alignItems: "center" }}
                    >
                      <Text style={{ fontSize: 13, color: "#b09880" }}>Delete</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))
            )}
          </ScrollView>
          <View style={{ position: "absolute", bottom: 0, left: 0, right: 0, padding: 16, backgroundColor: "#fdfaf6", borderTopWidth: 1, borderTopColor: "#e8d9c3" }}>
            <TouchableOpacity onPress={createList} style={{ backgroundColor: "#6b1a32", borderRadius: 14, paddingVertical: 15, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 }}>
              <Ionicons name="add" size={20} color="#f0e6d6" />
              <Text style={{ color: "#f0e6d6", fontSize: 15, fontWeight: "700" }}>Add new list</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* ── MY LIST — detail view ── */}
      {activeTab === "list" && activeListId && activeList && (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: "#e8d9c3", backgroundColor: "#fff" }}>
            <TouchableOpacity onPress={() => { setActiveListId(null); setListInput(""); setItemCompare(null); }}>
              <Ionicons name="chevron-back" size={20} color="#6b1a32" />
            </TouchableOpacity>
            <Text style={{ flex: 1, fontSize: 16, fontWeight: "800", color: "#1a1a1a" }}>{activeList.name}</Text>
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: "#f0e6d6", backgroundColor: "#fff" }}>
            <TextInput
              value={listInput}
              onChangeText={setListInput}
              onSubmitEditing={addListItem}
              placeholder="Add item — e.g. basmati rice, tomatoes..."
              placeholderTextColor="#b09880"
              returnKeyType="done"
              style={{ flex: 1, fontSize: 15, color: "#2c1810", outlineWidth: 0, outlineStyle: "none" } as any}
            />
            <TouchableOpacity onPress={addListItem} style={{ width: 34, height: 34, backgroundColor: "#6b1a32", borderRadius: 9, alignItems: "center", justifyContent: "center" }}>
              <Ionicons name="add" size={20} color="#f0e6d6" />
            </TouchableOpacity>
          </View>

          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 90 }}>
            {activeList.items.length === 0 ? (
              <View style={{ alignItems: "center", paddingTop: 48 }}>
                <Text style={{ fontSize: 14, color: "#c0b0a0" }}>Type an item above and press Enter</Text>
              </View>
            ) : (
              activeList.items.map((item, idx) => {
                const isExpanded = itemCompare?.itemId === item.id;
                const isLoading  = isExpanded && itemCompare?.loading;
                return (
                  <View key={item.id}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: "#f5f0eb" }}>
                      <Text style={{ fontSize: 12, color: "#c0a898", fontWeight: "600", minWidth: 22, textAlign: "right" }}>{idx + 1}.</Text>
                      <Text style={{ flex: 1, fontSize: 15, color: "#2c1810" }}>{item.text}</Text>
                      <TouchableOpacity
                        onPress={() => compareItem(item)}
                        style={{ width: 28, height: 28, borderRadius: 7, borderWidth: 1.5, borderColor: isExpanded ? "#3d4e2a" : "#e8d9c3", backgroundColor: isExpanded ? "#f0fdf4" : "transparent", alignItems: "center", justifyContent: "center" }}
                      >
                        {isLoading
                          ? <ActivityIndicator size="small" color="#3d4e2a" />
                          : <Ionicons name="stats-chart" size={13} color={isExpanded ? "#3d4e2a" : "#8b6e58"} />
                        }
                      </TouchableOpacity>
                      <TouchableOpacity onPress={() => removeListItem(activeListId, item.id)}>
                        <Ionicons name="close" size={18} color="#c0a898" />
                      </TouchableOpacity>
                    </View>
                    {isExpanded && !isLoading && itemCompare?.results && (
                      <View style={{ backgroundColor: "#f9fef9", marginLeft: 48, marginRight: 16, borderRadius: 10, padding: 10, marginBottom: 2 }}>
                        {itemCompare.results.length === 0 ? (
                          <Text style={{ fontSize: 13, color: "#8b6e58" }}>Not found in any store</Text>
                        ) : (
                          itemCompare.results.map((s, i) => (
                            <View key={s.storeId} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 5, borderBottomWidth: i < itemCompare.results!.length - 1 ? 1 : 0, borderBottomColor: "#e8f5e9" }}>
                              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                                {i === 0 && (
                                  <View style={{ backgroundColor: "#3d4e2a", borderRadius: 4, paddingHorizontal: 5, paddingVertical: 1 }}>
                                    <Text style={{ fontSize: 9, fontWeight: "800", color: "#fff" }}>BEST</Text>
                                  </View>
                                )}
                                <Text style={{ fontSize: 13, color: "#1a1a1a", fontWeight: i === 0 ? "700" : "400" }}>{s.storeName}</Text>
                              </View>
                              <Text style={{ fontSize: 13, fontWeight: "700", color: "#6b1a32" }}>${s.total.toFixed(2)}</Text>
                            </View>
                          ))
                        )}
                      </View>
                    )}
                  </View>
                );
              })
            )}
          </ScrollView>

          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, padding: 14, borderTopWidth: 1, borderTopColor: "#e8d9c3", backgroundColor: "#fdfaf6" }}>
            {(["low", "mid", "high"] as const).map((tier, i) => {
              const label = ["Price 1", "Price 2", "Price 3"][i];
              const isSelected = activeList.priceTier === tier;
              return (
                <TouchableOpacity
                  key={tier}
                  onPress={() => setPriceTier(activeListId, isSelected ? null : tier)}
                  style={{ flex: 1, paddingVertical: 9, borderRadius: 10, borderWidth: 1.5, borderColor: isSelected ? TIER_COLOR[tier] : "#e8d9c3", backgroundColor: isSelected ? TIER_BG[tier] : "transparent", alignItems: "center" }}
                >
                  <Text style={{ fontSize: 12, fontWeight: isSelected ? "700" : "500", color: isSelected ? TIER_COLOR[tier] : "#8b6e58" }}>{label}</Text>
                </TouchableOpacity>
              );
            })}
            <TouchableOpacity
              onPress={() => { setActiveListId(null); setListInput(""); setItemCompare(null); }}
              style={{ paddingHorizontal: 16, paddingVertical: 9, backgroundColor: "#6b1a32", borderRadius: 10 }}
            >
              <Text style={{ fontSize: 13, fontWeight: "700", color: "#f0e6d6" }}>Done</Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      )}

      {/* ── CART TAB ── */}
      {activeTab === "cart" && (
        <View style={{ flex: 1 }}>
          {items.length === 0 ? (
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 32 }}>
              <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: "#f0e6d6", alignItems: "center", justifyContent: "center", marginBottom: 18 }}>
                <Ionicons name="cart-outline" size={34} color="#6b1a32" />
              </View>
              <Text style={{ fontSize: 19, fontWeight: "700", color: "#1a1a1a", marginBottom: 8 }}>Your cart is empty</Text>
              <Text style={{ fontSize: 14, color: "#9E9E9E", textAlign: "center", lineHeight: 20, marginBottom: 24 }}>
                Tap the + icon on any deal to add it, then compare prices across stores
              </Text>
              <TouchableOpacity onPress={() => router.replace("/")} style={{ backgroundColor: "#6b1a32", borderRadius: 14, paddingHorizontal: 28, paddingVertical: 14 }}>
                <Text style={{ color: "#fff", fontSize: 15, fontWeight: "700" }}>Browse Deals</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <>
              <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 180 }}>
                {items.map(({ deal, qty }) => {
                  const img = getPhotoUrl(deal.photo_url);
                  return (
                    <View key={deal.id} style={{ backgroundColor: "#fff", borderRadius: 14, marginBottom: 10, padding: 12, flexDirection: "row", alignItems: "center", gap: 12, boxShadow: "0 1px 3px rgba(0,0,0,0.05)" } as any}>
                      {img ? (
                        <Image source={{ uri: img }} style={{ width: 60, height: 60, borderRadius: 10, backgroundColor: "#f0e6d6" }} contentFit="cover" />
                      ) : (
                        <View style={{ width: 60, height: 60, borderRadius: 10, backgroundColor: "#f0e6d6", alignItems: "center", justifyContent: "center" }}>
                          <Ionicons name="pricetag-outline" size={24} color="#6b1a32" />
                        </View>
                      )}
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontSize: 14, fontWeight: "700", color: "#1a1a1a" }} numberOfLines={2}>{deal.title}</Text>
                        <Text style={{ fontSize: 12, color: "#9E9E9E", marginTop: 2 }}>{deal.store_name ?? "Unknown store"}</Text>
                        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 6, backgroundColor: "#fdfaf6", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 6 }}>
                          <Text style={{ fontSize: 13, fontWeight: "700", color: "#2c1810" }}>Price</Text>
                          <Text style={{ fontSize: 14, fontWeight: "800", color: "#6b1a32" }}>
                            {deal.price != null && Number(deal.price) > 0 ? `$${Number(deal.price).toFixed(2)}` : "TBD"}
                          </Text>
                        </View>
                      </View>
                      <View style={{ alignItems: "center", gap: 8 }}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                          <TouchableOpacity onPress={() => decrementQty(deal.id)} style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: "#f0e6d6", alignItems: "center", justifyContent: "center" }}>
                            <Ionicons name="remove" size={16} color="#6b1a32" />
                          </TouchableOpacity>
                          <Text style={{ fontSize: 16, fontWeight: "700", color: "#1a1a1a", minWidth: 20, textAlign: "center" }}>{qty}</Text>
                          <TouchableOpacity onPress={() => incrementQty(deal.id)} style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: "#6b1a32", alignItems: "center", justifyContent: "center" }}>
                            <Ionicons name="add" size={16} color="#fff" />
                          </TouchableOpacity>
                        </View>
                        <TouchableOpacity onPress={() => removeItem(deal.id)}>
                          <Text style={{ fontSize: 11, color: "#BDBDBD" }}>Remove</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  );
                })}
              </ScrollView>

              <View style={{ position: "absolute", bottom: 0, left: 0, right: 0, padding: 16, backgroundColor: "#fdfaf6", borderTopWidth: 1, borderTopColor: "#e8d9c3" }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                  <Text style={{ fontSize: 17, fontWeight: "800", color: "#2c1810" }}>Total</Text>
                  <Text style={{ fontSize: 22, fontWeight: "900", color: "#6b1a32" }}>${cartTotal.toFixed(2)}</Text>
                </View>
                <TouchableOpacity
                  onPress={() => { setCompareSource("cart"); setActiveTab("prices"); }}
                  style={{ backgroundColor: "#f0e6d6", borderRadius: 14, paddingVertical: 14, alignItems: "center", marginBottom: 10, borderWidth: 1.5, borderColor: "#3d4e2a" }}
                >
                  <Text style={{ fontSize: 15, fontWeight: "700", color: "#3d4e2a" }}>Compare store prices →</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => Alert.alert("Clear Cart", "Remove all items?", [
                    { text: "Cancel", style: "cancel" },
                    { text: "Clear", style: "destructive", onPress: clearCart },
                  ])}
                  style={{ alignItems: "center" }}
                >
                  <Text style={{ fontSize: 13, color: "#8b6e58" }}>Clear cart</Text>
                </TouchableOpacity>
              </View>
            </>
          )}
        </View>
      )}

      {/* ── PRICES TAB ── */}
      {activeTab === "prices" && (
        <View style={{ flex: 1 }}>
          <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 100 }}>

            {compareLoading && (
              <View style={{ alignItems: "center", paddingVertical: 48 }}>
                <ActivityIndicator size="large" color="#6b1a32" />
                <Text style={{ color: "#8b6e58", marginTop: 12, fontSize: 14 }}>Searching all stores…</Text>
              </View>
            )}

            {!compareLoading && compareData !== null && compareData.length === 0 && (
              <View style={{ alignItems: "center", paddingVertical: 48 }}>
                <Text style={{ fontSize: 16, fontWeight: "700", color: "#2c1810", marginBottom: 8 }}>No matches found</Text>
                <Text style={{ fontSize: 13, color: "#8b6e58", textAlign: "center" }}>
                  These items aren't listed in any store catalog yet
                </Text>
              </View>
            )}

            {!compareLoading && (compareData ?? []).map((s, idx) => {
              const isBest = idx === 0;
              const isExpanded = expandedStore === s.storeId;
              const isSaving = savingStoreId === s.storeId;
              const worstTotal = compareData?.[compareData.length - 1]?.total ?? 0;
              const storeSavings = worstTotal - s.total;
              return (
                <View key={s.storeId} style={{ marginBottom: 12, borderWidth: 1.5, borderColor: isBest ? "#3d4e2a" : "#e8d9c3", borderRadius: 14, overflow: "hidden", boxShadow: isBest ? "0 2px 8px rgba(0,0,0,0.1)" : "none" } as any}>
                  <TouchableOpacity
                    onPress={() => setExpandedStore(isExpanded ? null : s.storeId)}
                    style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 14, backgroundColor: isBest ? "#f0fdf4" : "#fff" }}
                  >
                    <View style={{ width: 44, height: 44, borderRadius: 10, backgroundColor: "#f0e6d6", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
                      {s.logo_url
                        ? <Image source={{ uri: s.logo_url }} style={{ width: 44, height: 44 }} contentFit="contain" />
                        : <Text style={{ fontSize: 13, fontWeight: "800", color: "#6b1a32" }}>{s.storeName.slice(0, 2).toUpperCase()}</Text>
                      }
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 15, fontWeight: "700", color: "#1a1a1a" }}>{s.storeName}</Text>
                      <Text style={{ fontSize: 12, color: "#8b6e58", marginTop: 2 }}>
                        {s.matched.length} found · {s.missing.length} not available
                      </Text>
                    </View>
                    <View style={{ alignItems: "flex-end", gap: 3 }}>
                      <Text style={{ fontSize: 18, fontWeight: "800", color: "#1a1a1a" }}>${s.total.toFixed(2)}</Text>
                      {storeSavings > 0.01 && (
                        <Text style={{ fontSize: 11, fontWeight: "700", color: "#3d4e2a" }}>save ${storeSavings.toFixed(2)}</Text>
                      )}
                      <Ionicons name={isExpanded ? "chevron-up" : "chevron-down"} size={14} color="#8b6e58" />
                    </View>
                  </TouchableOpacity>

                  {isExpanded && (
                    <View style={{ borderTopWidth: 1, borderTopColor: "#e8d9c3", backgroundColor: "#fdfaf6", padding: 14 }}>
                      {s.matched.map((m, mi) => (
                        <View key={m.itemQuery} style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 7, borderBottomWidth: mi < s.matched.length - 1 ? 1 : 0, borderBottomColor: "#f0e6d6" }}>
                          <View style={{ flex: 1 }}>
                            <Text style={{ fontSize: 14, fontWeight: "600", color: "#1a1a1a" }}>{m.productName}</Text>
                            <Text style={{ fontSize: 11, color: "#aaa", marginTop: 1 }}>matched "{m.itemQuery}" · {m.source}</Text>
                          </View>
                          <Text style={{ fontSize: 14, fontWeight: "700", color: "#1a1a1a", marginLeft: 12 }}>${m.price.toFixed(2)}</Text>
                        </View>
                      ))}
                      {s.missing.length > 0 && (
                        <View style={{ marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: "#f0e6d6" }}>
                          {s.missing.map(q => (
                            <View key={q} style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 4 }}>
                              <Text style={{ fontSize: 11, fontWeight: "700", color: "#b09880", width: 52 }}>Missing</Text>
                              <Text style={{ fontSize: 13, color: "#b09880" }}>{q}</Text>
                            </View>
                          ))}
                        </View>
                      )}
                    </View>
                  )}

                  <View style={{ borderTopWidth: 1, borderTopColor: "#f0e6d6", backgroundColor: isBest ? "#f0fdf4" : "#fafaf8" }}>
                    <TouchableOpacity
                      onPress={() => saveAndGo(s)}
                      disabled={isSaving}
                      style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 12, opacity: isSaving ? 0.6 : 1 }}
                    >
                      <Ionicons name="bookmark-outline" size={14} color={isBest ? "#3d4e2a" : "#6b1a32"} />
                      <Text style={{ fontSize: 13, fontWeight: "700", color: isBest ? "#3d4e2a" : "#6b1a32" }}>
                        {isSaving ? "Saving…" : "Save & Go to store"}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })}
          </ScrollView>

          <View style={{ position: "absolute", bottom: 0, left: 0, right: 0, padding: 16, backgroundColor: "#fdfaf6", borderTopWidth: 1, borderTopColor: "#e8d9c3" }}>
            <TouchableOpacity
              onPress={() => setActiveTab(compareSource === "list" ? "list" : "cart")}
              style={{ backgroundColor: "#6b1a32", borderRadius: 14, paddingVertical: 15, alignItems: "center" }}
            >
              <Text style={{ color: "#f0e6d6", fontSize: 15, fontWeight: "700" }}>
                {compareSource === "list" ? "Back to My List" : "Back to Cart"}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

    </SafeAreaView>
  );
}
