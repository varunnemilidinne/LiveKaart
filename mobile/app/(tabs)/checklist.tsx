import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
  Linking,
  Platform,
  Alert,
  KeyboardAvoidingView,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { useState, useMemo, useRef, useEffect } from "react";
import { Ionicons } from "@expo/vector-icons";
import * as Location from "expo-location";
import { useRouter } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { api, Deal } from "../../lib/api";
import { useCart } from "../../lib/cart";

const CHECKLIST_KEY = "lk_checklist_v1";

interface ChecklistItem {
  id: string;
  name: string;
  checked: boolean;
}

interface StoreResult {
  storeId: string;
  storeName: string;
  city: string;
  lat: number | null;
  lng: number | null;
  available: { item: ChecklistItem; deal: Deal }[];
  missing: ChecklistItem[];
  total: number;
  distanceMiles: number | null;
  coveragePct: number;
}

function haversine(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 3958.8;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/\d+(lb|kg|g|oz|ml|l|pk|pc|pcs|pack|bunch|unit|units)\b/gi, "")
    .replace(/[^a-z\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function itemMatchesDeal(item: ChecklistItem, deal: Deal): boolean {
  const itemNorm = normalize(item.name);
  const dealNorm = normalize(deal.title);
  if (itemNorm.length < 2) return false;
  const itemWords = itemNorm.split(" ").filter((w) => w.length > 2);
  return itemWords.length > 0 && itemWords.every((w) => dealNorm.includes(w));
}

function buildStoreResults(
  checklist: ChecklistItem[],
  deals: Deal[],
  userLat: number | null,
  userLng: number | null
): StoreResult[] {
  if (checklist.length === 0 || deals.length === 0) return [];
  const storeMap = new Map<string, { name: string; city: string; lat: number | null; lng: number | null; deals: Deal[] }>();
  for (const d of deals) {
    const id = d.business_id ?? "unknown";
    if (!storeMap.has(id)) storeMap.set(id, { name: d.store_name ?? "Unknown", city: d.city ?? "", lat: d.latitude, lng: d.longitude, deals: [] });
    storeMap.get(id)!.deals.push(d);
  }
  const results: StoreResult[] = [];
  storeMap.forEach((store, storeId) => {
    const available: { item: ChecklistItem; deal: Deal }[] = [];
    const missing: ChecklistItem[] = [];
    for (const item of checklist) {
      const matches = store.deals.filter((d) => itemMatchesDeal(item, d) && d.price !== null).sort((a, b) => Number(a.price) - Number(b.price));
      if (matches.length > 0) available.push({ item, deal: matches[0] });
      else missing.push(item);
    }
    const total = available.reduce((s, a) => s + Number(a.deal.price ?? 0), 0);
    const distanceMiles = userLat && userLng && store.lat && store.lng ? haversine(userLat, userLng, store.lat, store.lng) : null;
    results.push({ storeId, storeName: store.name, city: store.city, lat: store.lat, lng: store.lng, available, missing, total, distanceMiles, coveragePct: Math.round((available.length / checklist.length) * 100) });
  });
  return results.sort((a, b) => {
    if (b.coveragePct !== a.coveragePct) return b.coveragePct - a.coveragePct;
    if (a.distanceMiles !== null && b.distanceMiles !== null) return a.distanceMiles - b.distanceMiles;
    return a.total - b.total;
  });
}

function coverageColor(pct: number): string {
  if (pct === 100) return "#4CAF50";
  if (pct >= 70) return "#FF9800";
  return "#F44336";
}

function openMaps(lat: number, lng: number, name: string) {
  const label = encodeURIComponent(name);
  const url = Platform.select({ ios: `maps://?q=${label}&ll=${lat},${lng}`, android: `geo:${lat},${lng}?q=${lat},${lng}(${label})` });
  if (url) Linking.openURL(url).catch(() => Linking.openURL(`https://maps.google.com/?q=${lat},${lng}`));
}

export default function ChecklistScreen() {
  const router = useRouter();
  const { addItem: addToCart } = useCart();
  const [checklist, setChecklist] = useState<ChecklistItem[]>([]);
  const [input, setInput] = useState("");
  const [expandedStore, setExpandedStore] = useState<string | null>(null);
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [locLoading, setLocLoading] = useState(false);
  const [cartAdded, setCartAdded] = useState(false);
  const inputRef = useRef<TextInput>(null);

  // Persist checklist across app restarts
  useEffect(() => {
    AsyncStorage.getItem(CHECKLIST_KEY).then((raw) => {
      if (raw) {
        try { setChecklist(JSON.parse(raw)); } catch { /* ignore corrupt data */ }
      }
    });
  }, []);

  useEffect(() => {
    AsyncStorage.setItem(CHECKLIST_KEY, JSON.stringify(checklist));
  }, [checklist]);

  const { data: deals, isLoading: dealsLoading } = useQuery({
    queryKey: ["all-deals-checklist"],
    queryFn: () => api.deals.list(),
    staleTime: 1000 * 60 * 5,
    enabled: checklist.length > 0 || input.trim().length >= 2,
  });

  const storeResults = useMemo(
    () => buildStoreResults(checklist, deals ?? [], userLocation?.lat ?? null, userLocation?.lng ?? null),
    [checklist, deals, userLocation]
  );

  // Brand suggestions: show deal title + price + store name
  const suggestions = useMemo(() => {
    if (!input.trim() || input.trim().length < 2 || !deals) return [];
    const norm = normalize(input);
    const seen = new Set<string>();
    const out: { title: string; price: number | null; store: string }[] = [];
    for (const d of deals) {
      const key = d.title.toLowerCase();
      if (!seen.has(key) && normalize(d.title).includes(norm)) {
        seen.add(key);
        out.push({ title: d.title, price: d.price ? Number(d.price) : null, store: d.store_name ?? "" });
        if (out.length >= 5) break;
      }
    }
    return out;
  }, [input, deals]);

  const allChecked = checklist.length > 0 && checklist.every((i) => i.checked);

  const addItem = (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    if (checklist.some((c) => c.name.toLowerCase() === trimmed.toLowerCase())) { setInput(""); return; }
    setChecklist((prev) => [...prev, { id: `${Date.now()}`, name: trimmed, checked: false }]);
    setInput("");
    setCartAdded(false);
    inputRef.current?.focus();
  };

  const toggleCheck = (id: string) => setChecklist((prev) => prev.map((c) => c.id === id ? { ...c, checked: !c.checked } : c));
  const removeItem = (id: string) => setChecklist((prev) => prev.filter((c) => c.id !== id));

  const getLocation = async () => {
    setLocLoading(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") { Alert.alert("Location needed", "Allow location in Settings to show distances."); return; }
      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setUserLocation({ lat: loc.coords.latitude, lng: loc.coords.longitude });
    } catch { Alert.alert("Could not get location", "Try again."); }
    finally { setLocLoading(false); }
  };

  const handleAddToCart = () => {
    const best = storeResults[0];
    if (!best || best.available.length === 0) {
      Alert.alert("No matches found", "We couldn't find matching deals at any nearby store. Try being more specific with item names.");
      return;
    }
    best.available.forEach(({ deal }) => addToCart(deal));
    setCartAdded(true);
    Alert.alert(
      "Added to cart",
      `${best.available.length} item${best.available.length !== 1 ? "s" : ""} added from ${best.storeName}`,
      [{ text: "View cart", onPress: () => router.push("/cart") }, { text: "Keep shopping", style: "cancel" }]
    );
  };

  const uncheckedItems = checklist.filter((i) => !i.checked);
  const checkedItems  = checklist.filter((i) => i.checked);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#fdfaf6" }} edges={["top"]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={0}>

        {/* ── Header ───────────────────────────────────────────────────────────── */}
        <View style={{ backgroundColor: "#fff", paddingHorizontal: 16, paddingTop: 12, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: "#e8d9c3" }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
            <View>
              <Text style={{ fontSize: 22, fontWeight: "800", color: "#2c1810", letterSpacing: -0.5 }}>My List</Text>
              <Text style={{ fontSize: 12, color: "#8b6e58", marginTop: 1 }}>
                {checklist.length === 0 ? "Write your grocery items below" : `${checklist.length} item${checklist.length !== 1 ? "s" : ""}${checkedItems.length > 0 ? ` — ${checkedItems.length} done` : ""}`}
              </Text>
            </View>
            <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
              {checklist.length > 0 && (
                <TouchableOpacity onPress={() => { setChecklist([]); setCartAdded(false); }}>
                  <Text style={{ fontSize: 13, color: "#b09880", fontWeight: "600" }}>Clear all</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                onPress={getLocation}
                style={{ flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: userLocation ? "#f0fdf4" : "#f0e6d6", borderRadius: 20, paddingHorizontal: 10, paddingVertical: 6, borderWidth: 1, borderColor: userLocation ? "#d1fae5" : "#e8d9c3" }}
              >
                {locLoading ? <ActivityIndicator size="small" color="#6b1a32" /> : <Ionicons name="location" size={13} color={userLocation ? "#3d4e2a" : "#6b1a32"} />}
                <Text style={{ fontSize: 12, fontWeight: "700", color: userLocation ? "#3d4e2a" : "#6b1a32" }}>{userLocation ? "GPS on" : "Location"}</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Write input — feels like the next blank line */}
          <View style={{ flexDirection: "row", alignItems: "center", borderBottomWidth: 1.5, borderBottomColor: "#6b1a32", paddingBottom: 8, gap: 10 }}>
            <Ionicons name="pencil-outline" size={16} color="#8b6e58" />
            <TextInput
              ref={inputRef}
              placeholder="Write an item — e.g. Basmati Rice, Ghee..."
              placeholderTextColor="#c4a882"
              value={input}
              onChangeText={setInput}
              onSubmitEditing={() => addItem(input)}
              returnKeyType="done"
              style={{ flex: 1, fontSize: 16, color: "#2c1810", paddingVertical: 4 }}
              autoCorrect={false}
            />
            {input.trim().length > 0 && (
              <TouchableOpacity
                onPress={() => addItem(input)}
                style={{ backgroundColor: "#6b1a32", borderRadius: 8, paddingHorizontal: 14, paddingVertical: 7 }}
              >
                <Text style={{ color: "#f0e6d6", fontSize: 13, fontWeight: "700" }}>Add</Text>
              </TouchableOpacity>
            )}
          </View>

          {/* Brand suggestions with prices */}
          {suggestions.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 10 }} contentContainerStyle={{ gap: 7 }}>
              {suggestions.map((s, i) => (
                <TouchableOpacity
                  key={i}
                  onPress={() => addItem(s.title)}
                  style={{ backgroundColor: "#fdf4e7", borderRadius: 20, paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1, borderColor: "#e8d9c3", flexDirection: "row", alignItems: "center", gap: 5 }}
                >
                  <Text style={{ fontSize: 12, color: "#2c1810", fontWeight: "600" }} numberOfLines={1}>{s.title}</Text>
                  {s.price !== null && (
                    <Text style={{ fontSize: 12, color: "#6b1a32", fontWeight: "800" }}>${s.price.toFixed(2)}</Text>
                  )}
                  {s.store ? <Text style={{ fontSize: 10, color: "#b09880" }}>at {s.store}</Text> : null}
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}
        </View>

        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: 48 }}
          showsVerticalScrollIndicator={false}
        >

          {/* ── Paper list ───────────────────────────────────────────────────── */}
          {checklist.length === 0 ? (
            <View style={{ alignItems: "center", paddingVertical: 52, paddingHorizontal: 32 }}>
              <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: "#f0e6d6", alignItems: "center", justifyContent: "center", marginBottom: 18 }}>
                <Ionicons name="list-outline" size={34} color="#6b1a32" />
              </View>
              <Text style={{ fontSize: 18, fontWeight: "700", color: "#2c1810", marginBottom: 8 }}>Start writing your list</Text>
              <Text style={{ fontSize: 13, color: "#8b6e58", textAlign: "center", lineHeight: 20 }}>
                Type any grocery item above — we'll show brands and prices from nearby stores
              </Text>
              <View style={{ marginTop: 28, gap: 10, width: "100%" }}>
                {["Basmati Rice", "Toor Dal", "Fresh Okra", "Ghee", "Amul Butter"].map((s) => (
                  <TouchableOpacity
                    key={s}
                    onPress={() => addItem(s)}
                    style={{ flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#fff", borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12, borderWidth: 1, borderColor: "#e8d9c3" }}
                  >
                    <Ionicons name="add-circle-outline" size={18} color="#6b1a32" />
                    <Text style={{ fontSize: 14, color: "#2c1810", fontWeight: "500" }}>{s}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          ) : (
            <View style={{ marginHorizontal: 16, marginTop: 18, backgroundColor: "#fff", borderRadius: 16, borderWidth: 1, borderColor: "#e8d9c3", overflow: "hidden" }}>

              {/* All-done banner — appears when all items checked */}
              {allChecked && !cartAdded && (
                <View style={{ backgroundColor: "#fdf4e7", paddingHorizontal: 16, paddingVertical: 14, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomWidth: 1, borderBottomColor: "#e8d9c3" }}>
                  <View>
                    <Text style={{ fontSize: 14, fontWeight: "700", color: "#2c1810" }}>Everything checked off</Text>
                    <Text style={{ fontSize: 12, color: "#8b6e58", marginTop: 2 }}>Ready to add to your cart?</Text>
                  </View>
                  <TouchableOpacity
                    onPress={handleAddToCart}
                    style={{ backgroundColor: "#6b1a32", borderRadius: 10, paddingHorizontal: 16, paddingVertical: 9 }}
                  >
                    <Text style={{ color: "#f0e6d6", fontSize: 13, fontWeight: "700" }}>Add to cart</Text>
                  </TouchableOpacity>
                </View>
              )}
              {cartAdded && (
                <View style={{ backgroundColor: "#f0fdf4", paddingHorizontal: 16, paddingVertical: 12, flexDirection: "row", alignItems: "center", gap: 10, borderBottomWidth: 1, borderBottomColor: "#d1fae5" }}>
                  <Ionicons name="checkmark-circle" size={18} color="#16a34a" />
                  <Text style={{ fontSize: 14, fontWeight: "600", color: "#16a34a", flex: 1 }}>Items added to cart</Text>
                  <TouchableOpacity onPress={() => router.push("/cart")}>
                    <Text style={{ fontSize: 13, color: "#6b1a32", fontWeight: "700" }}>View cart</Text>
                  </TouchableOpacity>
                </View>
              )}

              {/* Unchecked items first */}
              {uncheckedItems.map((item, idx) => {
                const lineNum = idx + 1;
                return (
                  <View
                    key={item.id}
                    style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: "#f5ede0", gap: 12 }}
                  >
                    {/* Tap to check off */}
                    <TouchableOpacity onPress={() => toggleCheck(item.id)} style={{ width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: "#c4a882", alignItems: "center", justifyContent: "center" }}>
                      <Text style={{ fontSize: 11, fontWeight: "800", color: "#8b6e58" }}>{lineNum}</Text>
                    </TouchableOpacity>
                    <Text style={{ flex: 1, fontSize: 16, color: "#2c1810", fontWeight: "500" }}>{item.name}</Text>
                    <TouchableOpacity onPress={() => removeItem(item.id)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                      <Ionicons name="close" size={16} color="#c4a882" />
                    </TouchableOpacity>
                  </View>
                );
              })}

              {/* Checked items (crossed out) */}
              {checkedItems.map((item) => (
                <View
                  key={item.id}
                  style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: "#f5ede0", gap: 12, opacity: 0.55 }}
                >
                  <TouchableOpacity onPress={() => toggleCheck(item.id)} style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: "#6b1a32", alignItems: "center", justifyContent: "center" }}>
                    <Ionicons name="checkmark" size={14} color="#f0e6d6" />
                  </TouchableOpacity>
                  <Text style={{ flex: 1, fontSize: 16, color: "#8b6e58", fontWeight: "500", textDecorationLine: "line-through" }}>{item.name}</Text>
                  <TouchableOpacity onPress={() => removeItem(item.id)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                    <Ionicons name="close" size={16} color="#c4a882" />
                  </TouchableOpacity>
                </View>
              ))}

              {/* Add to cart button at bottom of list */}
              {storeResults.length > 0 && !allChecked && !cartAdded && (
                <TouchableOpacity
                  onPress={handleAddToCart}
                  style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 14, borderTopWidth: 1, borderTopColor: "#f5ede0", backgroundColor: "#fdfaf6" }}
                >
                  <Ionicons name="cart-outline" size={16} color="#6b1a32" />
                  <Text style={{ fontSize: 14, fontWeight: "700", color: "#6b1a32" }}>Add all to cart</Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          {/* ── Price comparison ─────────────────────────────────────────────── */}
          {checklist.length > 0 && dealsLoading && (
            <View style={{ alignItems: "center", paddingVertical: 36 }}>
              <ActivityIndicator size="large" color="#6b1a32" />
              <Text style={{ color: "#8b6e58", marginTop: 12, fontSize: 14 }}>Checking prices at all stores...</Text>
            </View>
          )}

          {checklist.length > 0 && !dealsLoading && storeResults.length > 0 && (
            <View style={{ paddingHorizontal: 16, marginTop: 24 }}>
              <Text style={{ fontSize: 16, fontWeight: "800", color: "#2c1810", marginBottom: 14 }}>
                Price comparison — {storeResults.length} store{storeResults.length !== 1 ? "s" : ""}
              </Text>

              {storeResults.map((store, idx) => {
                const color = coverageColor(store.coveragePct);
                const isExpanded = expandedStore === store.storeId;
                const isBest = idx === 0;

                return (
                  <View key={store.storeId} style={{ marginBottom: 12, borderRadius: 16, overflow: "hidden", borderWidth: 1.5, borderColor: isBest ? "#6b1a32" : "#e8d9c3", backgroundColor: "#fff" }}>
                    {isBest && (
                      <View style={{ backgroundColor: store.coveragePct === 100 ? "#4CAF50" : "#6b1a32", paddingHorizontal: 14, paddingVertical: 5 }}>
                        <Text style={{ fontSize: 11, fontWeight: "800", color: "#fff", letterSpacing: 0.5 }}>
                          {store.coveragePct === 100 ? "BEST STORE — all items, lowest total" : "CLOSEST MATCH — most items available"}
                        </Text>
                      </View>
                    )}

                    <TouchableOpacity
                      onPress={() => setExpandedStore(isExpanded ? null : store.storeId)}
                      activeOpacity={0.85}
                      style={{ padding: 14 }}
                    >
                      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}>
                        {/* Coverage circle */}
                        <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: color + "18", borderWidth: 2, borderColor: color, alignItems: "center", justifyContent: "center" }}>
                          <Text style={{ fontSize: 13, fontWeight: "900", color }}>{store.coveragePct}%</Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontSize: 15, fontWeight: "700", color: "#2c1810" }} numberOfLines={1}>{store.storeName}</Text>
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 3, flexWrap: "wrap" }}>
                            {store.distanceMiles !== null && (
                              <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
                                <Ionicons name="location-outline" size={11} color="#8b6e58" />
                                <Text style={{ fontSize: 12, color: "#8b6e58" }}>{store.distanceMiles.toFixed(1)} mi</Text>
                              </View>
                            )}
                            {store.city ? <Text style={{ fontSize: 12, color: "#8b6e58" }}>{store.city}</Text> : null}
                          </View>
                          <View style={{ flexDirection: "row", gap: 10, marginTop: 5 }}>
                            <Text style={{ fontSize: 12, fontWeight: "600", color: "#4CAF50" }}>{store.available.length} found</Text>
                            {store.missing.length > 0 && <Text style={{ fontSize: 12, fontWeight: "600", color: "#F44336" }}>{store.missing.length} missing</Text>}
                          </View>
                        </View>
                        <View style={{ alignItems: "flex-end", gap: 6 }}>
                          <Text style={{ fontSize: 20, fontWeight: "900", color }}>${store.total.toFixed(2)}</Text>
                          <Ionicons name={isExpanded ? "chevron-up" : "chevron-down"} size={15} color="#b09880" />
                        </View>
                      </View>
                    </TouchableOpacity>

                    {isExpanded && (
                      <View style={{ borderTopWidth: 1, borderTopColor: "#f5ede0", backgroundColor: "#fdfaf6" }}>
                        {store.available.length > 0 && (
                          <>
                            <Text style={{ fontSize: 11, fontWeight: "700", color: "#4CAF50", textTransform: "uppercase", letterSpacing: 0.5, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 4 }}>Available</Text>
                            {store.available.map(({ item, deal }) => (
                              <View key={item.id} style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 9, borderBottomWidth: 0.5, borderBottomColor: "#f0e6d6", gap: 10 }}>
                                <Ionicons name="checkmark-circle" size={16} color="#4CAF50" />
                                <View style={{ flex: 1 }}>
                                  <Text style={{ fontSize: 13, fontWeight: "600", color: "#2c1810" }}>{item.name}</Text>
                                  <Text style={{ fontSize: 11, color: "#8b6e58" }} numberOfLines={1}>{deal.title}</Text>
                                </View>
                                <Text style={{ fontSize: 15, fontWeight: "800", color: "#4CAF50" }}>${Number(deal.price).toFixed(2)}</Text>
                              </View>
                            ))}
                          </>
                        )}
                        {store.missing.length > 0 && (
                          <>
                            <Text style={{ fontSize: 11, fontWeight: "700", color: "#F44336", textTransform: "uppercase", letterSpacing: 0.5, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 4 }}>Not found</Text>
                            {store.missing.map((item) => (
                              <View key={item.id} style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 9, borderBottomWidth: 0.5, borderBottomColor: "#f0e6d6", gap: 10, opacity: 0.6 }}>
                                <Ionicons name="close-circle" size={16} color="#F44336" />
                                <Text style={{ flex: 1, fontSize: 13, color: "#8b6e58", fontWeight: "500" }}>{item.name}</Text>
                              </View>
                            ))}
                          </>
                        )}
                        <View style={{ flexDirection: "row", gap: 10, padding: 12 }}>
                          <View style={{ flex: 1, backgroundColor: "#fff", borderRadius: 12, padding: 12, alignItems: "center", borderWidth: 1, borderColor: "#e8d9c3" }}>
                            <Text style={{ fontSize: 11, color: "#8b6e58", marginBottom: 4 }}>Total ({store.available.length}/{checklist.length})</Text>
                            <Text style={{ fontSize: 22, fontWeight: "900", color }}>${store.total.toFixed(2)}</Text>
                          </View>
                          {store.lat && store.lng && (
                            <TouchableOpacity
                              onPress={() => openMaps(store.lat!, store.lng!, store.storeName)}
                              style={{ flex: 1, backgroundColor: "#2c1810", borderRadius: 12, alignItems: "center", justifyContent: "center", gap: 4, padding: 12 }}
                            >
                              <Ionicons name="navigate" size={20} color="#f0e6d6" />
                              <Text style={{ color: "#f0e6d6", fontSize: 13, fontWeight: "700" }}>Navigate</Text>
                              {store.distanceMiles !== null && (
                                <Text style={{ color: "#b09880", fontSize: 11 }}>{store.distanceMiles.toFixed(1)} mi</Text>
                              )}
                            </TouchableOpacity>
                          )}
                        </View>
                      </View>
                    )}
                  </View>
                );
              })}
            </View>
          )}

          {checklist.length > 0 && !dealsLoading && storeResults.length === 0 && (
            <View style={{ alignItems: "center", paddingVertical: 36, paddingHorizontal: 32 }}>
              <Ionicons name="storefront-outline" size={36} color="#c4a882" />
              <Text style={{ fontSize: 14, color: "#8b6e58", textAlign: "center", marginTop: 12, lineHeight: 20 }}>
                No matching deals found yet. Prices are added by store owners — check back soon.
              </Text>
            </View>
          )}

        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
