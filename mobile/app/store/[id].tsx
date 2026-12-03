import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Linking,
  Modal,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useState, useEffect, useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useCart } from "../../lib/cart";
import { useAuth } from "../../lib/auth";
import type { Deal as ApiDeal } from "../../lib/api";
import SignInPrompt from "../../components/SignInPrompt";
import { SkeletonBox } from "../../components/SkeletonCard";
import { getRecentStore, loadStoreCore, loadStoreProducts } from "../../lib/storeCache";
import { track } from "../../lib/ops";

const FOOD_TYPES = new Set(["restaurant", "home_based", "food_truck", "cafe", "bakery"]);

const CAT: Record<string, string> = {
  // grocery
  produce: "Fresh Produce", dairy: "Dairy & Eggs", dairy_eggs: "Dairy & Eggs",
  meat: "Meat & Seafood", halal_meat: "Halal Meat", poultry: "Poultry",
  frozen: "Frozen Foods", bakery: "Bakery", snacks: "Snacks",
  beverages: "Beverages", rice_grains: "Rice & Grains", lentils_dal: "Dal & Lentils",
  spices: "Spices", pasta_noodles: "Pasta & Noodles", oils_condiments: "Oils",
  household: "Household", bulk: "Bulk", other: "Other",
  // restaurant / menu
  appetizer: "Starters", starter: "Starters",
  main: "Main Course", main_course: "Main Course", entree: "Main Course",
  biryani: "Biryani & Rice", rice: "Biryani & Rice",
  curry: "Curries", gravy: "Curries",
  bread: "Breads & Roti", roti: "Breads & Roti",
  dessert: "Desserts", sweet: "Desserts",
  drinks: "Beverages", juice: "Beverages", lassi: "Beverages",
  combo: "Combo Meals", thali: "Combo Meals",
  sides: "Sides", chutney: "Sides",
  breakfast: "Breakfast",
  special: "Today's Special",
};

const CAT_ICON: Record<string, any> = {
  "Fresh Produce": "leaf-outline",
  "Dairy & Eggs": "egg-outline",
  "Meat & Seafood": "fish-outline",
  "Halal Meat": "restaurant-outline",
  "Poultry": "restaurant-outline",
  "Frozen Foods": "snow-outline",
  "Bakery": "cafe-outline",
  "Snacks": "pizza-outline",
  "Beverages": "wine-outline",
  "Rice & Grains": "nutrition-outline",
  "Dal & Lentils": "nutrition-outline",
  "Spices": "color-palette-outline",
  "Pasta & Noodles": "restaurant-outline",
  "Oils": "water-outline",
  "Household": "home-outline",
  "Bulk": "cube-outline",
  "Other": "ellipsis-horizontal-outline",
};

function catLabel(k: string) {
  return CAT[k] || k.replace(/_/g, " ").replace(/\b\w/g, (l) => l.toUpperCase());
}

function initials(name: string) {
  return name.split(/\s+/).map((w) => w[0]).join("").toUpperCase().slice(0, 2);
}

const TYPE_LABEL: Record<string, string> = {
  grocery: "Grocery Store", bakery: "Bakery", halal_butcher: "Halal Butcher",
  restaurant: "Restaurant", home_based: "Home Business", mobile: "Mobile Vendor",
};

type Product = { id: string; name: string; category: string; price: number; brand?: string; unit?: string; photo_url?: string };
type StoreDeal = { id: string; title: string; price: number | null; original_price?: number | null; category: string; description?: string; photo_url?: string; expiry_date: string };
type ProductEntry = { product: Product; qty: number };

function ProductCard({ product, cart, onAdd, onRemove, onGuest, onZoom }: { product: Product; cart: Record<string, ProductEntry>; onAdd: () => void; onRemove: () => void; onGuest: () => void; onZoom?: () => void }) {
  const inCart = cart[product.id];
  const whole = Math.floor(Number(product.price));
  const cents = (Number(product.price) % 1).toFixed(2).slice(1);
  const hasCents = Number(product.price) % 1 !== 0;
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <View style={{ width: 140, backgroundColor: "#fff", borderRadius: 12, overflow: "hidden", borderWidth: 1, borderColor: "#eee" }}>
      <View style={{ width: "100%", height: 120, backgroundColor: "#f9f9f9", alignItems: "center", justifyContent: "center" }}>
        {product.photo_url && !imgFailed ? (
          <TouchableOpacity activeOpacity={0.85} onPress={onZoom} disabled={!onZoom} style={{ width: "100%", height: "100%" }}>
            <Image source={{ uri: product.photo_url }} style={{ width: "100%", height: "100%" }} contentFit="cover" onError={() => setImgFailed(true)} />
          </TouchableOpacity>
        ) : (
          <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: "#f0e6d6", alignItems: "center", justifyContent: "center" }}>
            <Ionicons name="image-outline" size={24} color="#c9a87c" />
          </View>
        )}
        {inCart ? (
          <View style={{ position: "absolute", bottom: 8, right: 8, flexDirection: "row", alignItems: "center", backgroundColor: "#6b1a32", borderRadius: 9999, overflow: "hidden" }}>
            <TouchableOpacity onPress={onRemove} style={{ width: 26, height: 26, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ color: "#fff", fontSize: 16, fontWeight: "700" }}>-</Text>
            </TouchableOpacity>
            <Text style={{ color: "#fff", fontWeight: "800", fontSize: 13, minWidth: 14, textAlign: "center" }}>{inCart.qty}</Text>
            <TouchableOpacity onPress={onAdd} style={{ width: 26, height: 26, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ color: "#fff", fontSize: 16, fontWeight: "700" }}>+</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <TouchableOpacity onPress={onGuest} style={{ position: "absolute", bottom: 8, right: 8, width: 28, height: 28, borderRadius: 14, backgroundColor: "#6b1a32", alignItems: "center", justifyContent: "center" }}>
            <Text style={{ color: "#fff", fontSize: 18, fontWeight: "700", lineHeight: 20 }}>+</Text>
          </TouchableOpacity>
        )}
      </View>
      <View style={{ padding: 8 }}>
        <Text style={{ color: "#111", marginBottom: 2 }}>
          <Text style={{ fontSize: 10, fontWeight: "800" }}>$</Text>
          <Text style={{ fontSize: 22, fontWeight: "900" }}>{whole}</Text>
          {hasCents && <Text style={{ fontSize: 10, fontWeight: "800" }}>{cents}</Text>}
        </Text>
        <Text style={{ fontWeight: "600", fontSize: 12, color: "#111", marginBottom: 1 }} numberOfLines={2}>{product.name}</Text>
        {!!product.unit && <Text style={{ fontSize: 11, color: "#888" }}>{product.unit}</Text>}
      </View>
    </View>
  );
}

// Grey pulsing boxes shown while deals / products are still loading.
function DealsPlaceholder() {
  return (
    <View style={{ backgroundColor: "#fff", borderBottomWidth: 1, borderBottomColor: "#e5e5e5", paddingVertical: 14 }}>
      <SkeletonBox width={130} height={14} style={{ marginHorizontal: 16, marginBottom: 12 }} />
      <View style={{ flexDirection: "row", gap: 12, paddingHorizontal: 16 }}>
        {[0, 1, 2].map((i) => (
          <View key={i} style={{ width: 140, gap: 6 }}>
            <SkeletonBox width={140} height={100} radius={12} />
            <SkeletonBox width="80%" height={11} />
            <SkeletonBox width="45%" height={13} />
          </View>
        ))}
      </View>
    </View>
  );
}

function ProductsPlaceholder() {
  return (
    <View style={{ padding: 16, flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
      {[0, 1, 2, 3].map((i) => (
        <View key={i} style={{ width: "47%", backgroundColor: "#fff", borderRadius: 12, padding: 10, gap: 6 }}>
          <SkeletonBox width="100%" height={90} radius={10} />
          <SkeletonBox width="85%" height={11} />
          <SkeletonBox width="40%" height={13} />
        </View>
      ))}
    </View>
  );
}

export default function StoreScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { session } = useAuth();
  const queryClient = useQueryClient();
  // Show something on the first frame: the full store if it was opened in the
  // last few minutes, otherwise its details from the Stores list already in
  // memory. deals/products stay null (= still loading) until they arrive.
  const [data, setData] = useState<any>(() => {
    if (!id) return null;
    const recent = getRecentStore(id);
    if (recent) return recent;
    const listed = queryClient.getQueryData<any[]>(["businesses"])?.find((b) => b.id === id);
    return listed ? { store: listed, deals: null, products: null } : null;
  });
  const [loading, setLoading] = useState(() => data === null);
  const [search, setSearch] = useState("");
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [selectedDeal, setSelectedDeal] = useState<StoreDeal | null>(null);
  const [zoomImg, setZoomImg] = useState<string | null>(null);
  const [expandedAisles, setExpandedAisles] = useState<Set<string>>(new Set());
  const [showSignIn, setShowSignIn] = useState(false);

  function toggleAisle(key: string) {
    setExpandedAisles((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }
  const { items: globalItems, addItem, removeItem, incrementQty, decrementQty } = useCart();

  useEffect(() => {
    if (!id) return;
    let alive = true;
    const t0 = Date.now();
    const shownFrom = data ? (data.deals ? "memory" : "list") : "none";
    // Store + deals first (shared with the touch prefetch), then products.
    loadStoreCore(id).then((core) => {
      if (!alive) return;
      if (!core) {
        // Not found or offline: keep whatever we already show, stop the placeholders.
        setData((prev: any) => (prev ? { ...prev, deals: prev.deals ?? [], products: prev.products ?? [] } : null));
        setLoading(false);
        return;
      }
      setData((prev: any) => ({ store: core.store, deals: core.deals, products: prev?.products ?? null }));
      setLoading(false);
      track("vital", { n: "store_open_ms", v: Date.now() - t0, p: "/store/[id]", m: { from: shownFrom } });
      loadStoreProducts(id, core.store.name).then((products) => {
        if (alive) setData((prev: any) => (prev ? { ...prev, products } : prev));
      });
    });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Build a product-keyed cart record from the global cart for ProductCard compatibility
  const cart = useMemo<Record<string, ProductEntry>>(() => {
    const rec: Record<string, ProductEntry> = {};
    for (const item of globalItems) {
      const prod = (data?.products ?? []).find((p: Product) => p.id === item.deal.id);
      if (prod && item.deal.business_id === id) rec[prod.id] = { product: prod, qty: item.qty };
    }
    return rec;
  }, [globalItems, data, id]);

  const storeItems = globalItems.filter((i) => i.deal.business_id === id);
  const cartCount = storeItems.reduce((s, i) => s + i.qty, 0);
  const cartTotal = storeItems.reduce((s, i) => s + (i.deal.price ?? 0) * i.qty, 0);

  function productToApiDeal(product: Product): ApiDeal {
    return {
      id: product.id,
      title: product.name,
      description: null,
      price: product.price,
      category: product.category,
      business_id: id as string,
      store_name: data?.store?.name ?? null,
      city: data?.store?.city ?? null,
      latitude: data?.store?.latitude ?? null,
      longitude: data?.store?.longitude ?? null,
      expiry_date: "9999-12-31",
      photo_url: product.photo_url ?? null,
      submitted_by: "store",
      source: "store",
      status: "active",
      created_at: new Date().toISOString(),
    };
  }

  function addToCart(product: Product) {
    if (globalItems.find((i) => i.deal.id === product.id)) {
      incrementQty(product.id);
    } else {
      addItem(productToApiDeal(product));
    }
  }

  function removeFromCart(productId: string) {
    const item = globalItems.find((i) => i.deal.id === productId);
    if (!item) return;
    if (item.qty <= 1) removeItem(productId);
    else decrementQty(productId);
  }

  const handleDirections = () => {
    const store = data?.store;
    const addr = store?.address ? `${store.address}${store.city ? `, ${store.city}` : ""}` : store?.city;
    if (addr) Linking.openURL(`https://maps.google.com/?q=${encodeURIComponent(addr)}`);
  };

  const filteredProducts: Product[] = useMemo(() => {
    if (!data?.products) return [];
    const q = search.trim().toLowerCase();
    let list: Product[] = data.products;
    if (q) list = list.filter((p: Product) => p.name.toLowerCase().includes(q) || catLabel(p.category).toLowerCase().includes(q));
    if (activeCategory) list = list.filter((p: Product) => catLabel(p.category) === activeCategory);
    return list;
  }, [data, search, activeCategory]);

  const byAisle: Record<string, Product[]> = useMemo(() => {
    const map: Record<string, Product[]> = {};
    for (const p of filteredProducts) {
      const aisle = catLabel(p.category);
      if (!map[aisle]) map[aisle] = [];
      map[aisle].push(p);
    }
    return map;
  }, [filteredProducts]);

  const aisles = Object.keys(byAisle);

  const allCategories: string[] = useMemo(() => {
    if (!data?.products) return [];
    const seen = new Set<string>();
    for (const p of data.products) seen.add(catLabel(p.category));
    return Array.from(seen);
  }, [data]);

  if (loading) {
    // Nothing known about this store yet: page-shaped placeholders instead of a spinner.
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f5f5f5" }} edges={["top"]}>
        <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 12, backgroundColor: "#fff", gap: 10 }}>
          <TouchableOpacity onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} hitSlop={10}>
            <Ionicons name="chevron-back" size={18} color="#6b1a32" />
          </TouchableOpacity>
          <SkeletonBox width="50%" height={16} />
        </View>
        <View style={{ backgroundColor: "#6b1a32", padding: 16, flexDirection: "row", gap: 14, alignItems: "center" }}>
          <SkeletonBox width={64} height={64} radius={14} style={{ backgroundColor: "rgba(255,255,255,0.25)" }} />
          <View style={{ flex: 1, gap: 8 }}>
            <SkeletonBox width="70%" height={16} style={{ backgroundColor: "rgba(255,255,255,0.25)" }} />
            <SkeletonBox width="55%" height={12} style={{ backgroundColor: "rgba(255,255,255,0.25)" }} />
          </View>
        </View>
        <DealsPlaceholder />
        <ProductsPlaceholder />
      </SafeAreaView>
    );
  }

  if (!data) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f5f5f5" }} edges={["top"]}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ color: "#9E9E9E" }}>Store not found</Text>
        </View>
      </SafeAreaView>
    );
  }

  const { store, website } = data;
  const dealsLoading = data.deals == null;
  const productsLoading = data.products == null;
  const deals = data.deals ?? [];
  const products = data.products ?? [];
  const isFood = FOOD_TYPES.has(store.store_type ?? "");

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f5f5f5" }} edges={["top"]}>

      {/* ── NAV BAR ── */}
      <View style={{ backgroundColor: "#fff", borderBottomWidth: 1, borderBottomColor: "#e5e5e5", paddingHorizontal: 16, height: 52, flexDirection: "row", alignItems: "center", gap: 8 }}>
        <TouchableOpacity onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <Ionicons name="chevron-back" size={18} color="#6b1a32" />
          <Text style={{ color: "#6b1a32", fontWeight: "700", fontSize: 14 }}>Back</Text>
        </TouchableOpacity>
        <Text style={{ flex: 1, fontWeight: "800", fontSize: 15, color: "#111", marginLeft: 4 }} numberOfLines={1}>{store.name}</Text>
        <TouchableOpacity
          onPress={() => router.push("/cart")}
          style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 9999, borderWidth: 1.5, borderColor: cartCount > 0 ? "#6b1a32" : "#ccc", backgroundColor: cartCount > 0 ? "#6b1a32" : "#fff" }}
        >
          <Ionicons name="cart-outline" size={15} color={cartCount > 0 ? "#fff" : "#666"} />
          {cartCount > 0 && <Text style={{ fontSize: 12, fontWeight: "800", color: "#fff" }}>{cartCount}</Text>}
          <Text style={{ fontSize: 12, fontWeight: "700", color: cartCount > 0 ? "#fff" : "#666" }}>Cart</Text>
        </TouchableOpacity>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 32 }}>

        {/* ── HERO ── */}
        <View style={{ backgroundColor: "#6b1a32", padding: 20, paddingBottom: 18 }}>
          <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}>
            <View style={{ width: 64, height: 64, borderRadius: 14, backgroundColor: "#fff", borderWidth: 2, borderColor: "rgba(255,255,255,0.25)", alignItems: "center", justifyContent: "center", overflow: "hidden", flexShrink: 0 }}>
              {store.logo_url
                ? <Image source={{ uri: store.logo_url }} style={{ width: "85%", height: "85%" }} contentFit="contain" />
                : <Text style={{ fontSize: 20, fontWeight: "900", color: "#6b1a32" }}>{initials(store.name)}</Text>}
            </View>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 2 }}>
                <Text style={{ color: "#fff", fontSize: 18, fontWeight: "900" }}>{store.name}</Text>
                {store.verified && (
                  <View style={{ backgroundColor: "rgba(255,255,255,0.18)", borderRadius: 9999, paddingHorizontal: 8, paddingVertical: 2, borderWidth: 1, borderColor: "rgba(255,255,255,0.35)" }}>
                    <Text style={{ color: "#fff", fontSize: 11, fontWeight: "700" }}>Verified</Text>
                  </View>
                )}
              </View>
              <Text style={{ color: "rgba(255,255,255,0.7)", fontSize: 13, marginBottom: 3 }}>{TYPE_LABEL[store.store_type] ?? "Store"}</Text>
              {!!store.address && <Text style={{ color: "rgba(255,255,255,0.82)", fontSize: 13 }}>{store.address}{store.city ? `, ${store.city}` : ""}</Text>}
            </View>
          </View>
          <View style={{ flexDirection: "row", columnGap: 8, rowGap: 8, marginTop: 14, flexWrap: "wrap" } as any}>
            {store.phone ? (
              <TouchableOpacity onPress={() => Linking.openURL(`tel:${store.phone}`)} style={{ flexDirection: "row", alignItems: "center", columnGap: 6, backgroundColor: "rgba(255,255,255,0.15)", borderWidth: 1, borderColor: "rgba(255,255,255,0.25)", borderRadius: 9999, paddingHorizontal: 14, paddingVertical: 7 } as any}>
                <Ionicons name="call-outline" size={14} color="#fff" />
                <Text style={{ color: "#fff", fontSize: 13, fontWeight: "600" }}>Call store</Text>
              </TouchableOpacity>
            ) : null}
            {(store.address || store.city) ? (
              <TouchableOpacity onPress={handleDirections} style={{ flexDirection: "row", alignItems: "center", columnGap: 6, backgroundColor: "rgba(255,255,255,0.15)", borderWidth: 1, borderColor: "rgba(255,255,255,0.25)", borderRadius: 9999, paddingHorizontal: 14, paddingVertical: 7 } as any}>
                <Ionicons name="navigate-outline" size={14} color="#fff" />
                <Text style={{ color: "#fff", fontSize: 13, fontWeight: "600" }}>Directions</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>

        {dealsLoading && <DealsPlaceholder />}

        {/* ── DEALS & SPECIALS (events shown in their own section below) ── */}
        {deals.filter((d: StoreDeal) => d.category !== "event").length > 0 && (
          <View style={{ backgroundColor: "#fff", borderBottomWidth: 1, borderBottomColor: "#e5e5e5", paddingVertical: 14 }}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, marginBottom: 10 }}>
              <Text style={{ fontWeight: "800", fontSize: 15, color: "#111" }}>{isFood ? "Today's Specials" : "Deals & Specials"}</Text>
              <View style={{ backgroundColor: "#fdf0f4", borderWidth: 1, borderColor: "#f0c4cc", borderRadius: 9999, paddingHorizontal: 10, paddingVertical: 2 }}>
                <Text style={{ fontWeight: "700", fontSize: 11, color: "#6b1a32" }}>{deals.filter((d: StoreDeal) => d.category !== "event").length} active</Text>
              </View>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 12 }}>
              {deals.filter((d: StoreDeal) => d.category !== "event").map((deal: StoreDeal) => {
                const [whole, cents] = (Number(deal.price) || 0).toFixed(2).split(".");
                return (
                  <TouchableOpacity key={deal.id} activeOpacity={0.85} onPress={() => setSelectedDeal(deal)} style={{ flexShrink: 0, width: 190, backgroundColor: "#fff", borderRadius: 12, borderWidth: 1, borderColor: "#e8d9c3", overflow: "hidden" }}>
                    {deal.photo_url && (
                      <View style={{ width: "100%", height: 100, overflow: "hidden", backgroundColor: "#f9f0e8" }}>
                        <Image source={{ uri: deal.photo_url }} style={{ width: "100%", height: "100%" }} contentFit="cover" />
                      </View>
                    )}
                    <View style={{ padding: 10 }}>
                      <Text style={{ fontWeight: "700", fontSize: 13, color: "#1a1a1a", marginBottom: 3 }} numberOfLines={2}>{deal.title}</Text>
                      {deal.price != null && (
                        <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
                          <Text style={{ fontSize: 11, fontWeight: "800", color: "#6b1a32" }}>Now $</Text>
                          <Text style={{ fontSize: 22, fontWeight: "900", color: "#6b1a32", lineHeight: 26 }}>{whole}</Text>
                          <Text style={{ fontSize: 11, fontWeight: "800", color: "#6b1a32", marginTop: 2 }}>{`.${cents}`}</Text>
                        </View>
                      )}
                      <Text style={{ fontSize: 11, color: "#999", marginTop: 3 }}>Until {deal.expiry_date}</Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        )}

        {/* ── EVENTS (strictly separate from deals) ── */}
        {deals.filter((d: StoreDeal) => d.category === "event").length > 0 && (
          <View style={{ backgroundColor: "#fff", borderBottomWidth: 1, borderBottomColor: "#e5e5e5", paddingVertical: 14 }}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, marginBottom: 10 }}>
              <Text style={{ fontWeight: "800", fontSize: 15, color: "#111" }}>Events</Text>
              <View style={{ backgroundColor: "#fdf0f4", borderWidth: 1, borderColor: "#f0c4cc", borderRadius: 9999, paddingHorizontal: 10, paddingVertical: 2 }}>
                <Text style={{ fontWeight: "700", fontSize: 11, color: "#6b1a32" }}>{deals.filter((d: StoreDeal) => d.category === "event").length} upcoming</Text>
              </View>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 12 }}>
              {deals.filter((d: StoreDeal) => d.category === "event").map((ev: StoreDeal) => {
                const timeline = (ev.description || "").split("\n")[0];
                return (
                  <TouchableOpacity key={ev.id} activeOpacity={0.85} onPress={() => ev.photo_url && setZoomImg(ev.photo_url)} style={{ flexShrink: 0, width: 240, backgroundColor: "#fff", borderRadius: 12, borderWidth: 1, borderColor: "#e8d9c3", overflow: "hidden" }}>
                    {ev.photo_url && (
                      <View style={{ width: "100%", height: 120, overflow: "hidden", backgroundColor: "#f9f0e8" }}>
                        <Image source={{ uri: ev.photo_url }} style={{ width: "100%", height: "100%" }} contentFit="cover" />
                      </View>
                    )}
                    <View style={{ padding: 10 }}>
                      <View style={{ alignSelf: "flex-start", backgroundColor: "#6b1a32", borderRadius: 9999, paddingHorizontal: 8, paddingVertical: 2, marginBottom: 5 }}>
                        <Text style={{ color: "#f0e6d6", fontSize: 9, fontWeight: "800", letterSpacing: 0.5 }}>EVENT</Text>
                      </View>
                      <Text style={{ fontWeight: "700", fontSize: 13, color: "#1a1a1a", marginBottom: 3 }} numberOfLines={2}>{ev.title}</Text>
                      {!!timeline && <Text style={{ fontSize: 11, color: "#6b1a32", fontWeight: "600" }} numberOfLines={2}>{timeline}</Text>}
                    </View>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        )}

        {/* ── SEARCH ── */}
        <View style={{ backgroundColor: "#fff", paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: "#e5e5e5" }}>
          <View style={{ flexDirection: "row", alignItems: "center", backgroundColor: "#f9f9f9", borderRadius: 10, borderWidth: 1.5, borderColor: "#e5e5e5", paddingHorizontal: 12, paddingVertical: 8, gap: 8 }}>
            <Ionicons name="search" size={15} color="#999" />
            <TextInput
              value={search}
              onChangeText={(t) => { setSearch(t); setActiveCategory(null); }}
              placeholder={isFood ? `Search menu...` : `Search ${store.name}...`}
              placeholderTextColor="#bbb"
              style={{ flex: 1, fontSize: 14, color: "#111", outlineWidth: 0, outlineStyle: "none" } as any}
            />
            {search.length > 0 && (
              <TouchableOpacity onPress={() => setSearch("")}>
                <Ionicons name="close-circle" size={16} color="#bbb" />
              </TouchableOpacity>
            )}
          </View>
        </View>

        {productsLoading ? (
          <ProductsPlaceholder />
        ) : products.length === 0 ? (
          <View style={{ padding: 60, alignItems: "center" }}>
            <Ionicons name={isFood ? "restaurant-outline" : "pricetag-outline"} size={44} color="#e0e0e0" />
            <Text style={{ color: "#9E9E9E", marginTop: 14, fontSize: 15, fontWeight: "700" }}>
              {isFood ? "Menu coming soon" : "No products listed yet"}
            </Text>
            <Text style={{ color: "#bbb", marginTop: 4, fontSize: 13 }}>Check back soon</Text>
          </View>
        ) : (
          <>
            {/* ── CATEGORY CHIPS — horizontal scroll row ── */}
            {allCategories.length > 1 && !search && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: 16, gap: 8, paddingVertical: 10 }}
                style={{ backgroundColor: "#fff", borderBottomWidth: 1, borderBottomColor: "#e5e5e5" }}
              >
                <TouchableOpacity
                  onPress={() => setActiveCategory(null)}
                  style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 9999, backgroundColor: activeCategory === null ? "#6b1a32" : "#fff", borderWidth: 1.5, borderColor: activeCategory === null ? "#6b1a32" : "#e8d9c3" }}
                >
                  <Text style={{ fontSize: 13, fontWeight: "600", color: activeCategory === null ? "#f0e6d6" : "#8b6e58" }}>All</Text>
                </TouchableOpacity>
                {allCategories.map((cat) => {
                  const isActive = activeCategory === cat;
                  return (
                    <TouchableOpacity
                      key={cat}
                      onPress={() => setActiveCategory(isActive ? null : cat)}
                      style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 9999, backgroundColor: isActive ? "#6b1a32" : "#fff", borderWidth: 1.5, borderColor: isActive ? "#6b1a32" : "#e8d9c3" }}
                    >
                      <Text style={{ fontSize: 13, fontWeight: "600", color: isActive ? "#f0e6d6" : "#8b6e58" }}>{cat}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            )}

            {/* ── BEST SELLERS / POPULAR DISHES ── */}
            {!search && !activeCategory && products.length > 0 && (
              <View style={{ marginBottom: 4 }}>
                <View style={{ paddingHorizontal: 16, paddingVertical: 14, backgroundColor: "#f5f5f5", flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                  <Text style={{ fontWeight: "800", fontSize: 15, color: "#111" }}>{isFood ? "Popular Dishes" : "Best Sellers"}</Text>
                  <TouchableOpacity onPress={() => toggleAisle("__best_sellers__")}>
                    <Text style={{ fontWeight: "700", fontSize: 13, color: "#6b1a32" }}>
                      {expandedAisles.has("__best_sellers__") ? "Show less" : "Show all →"}
                    </Text>
                  </TouchableOpacity>
                </View>
                {expandedAisles.has("__best_sellers__") ? (
                  <View style={{ flexDirection: "row", flexWrap: "wrap", paddingHorizontal: 14, gap: 10, paddingBottom: 14, paddingTop: 4 }}>
                    {(products as Product[]).map((product) => (
                      <ProductCard key={`bs-${product.id}`} product={product} cart={cart} onAdd={() => addToCart(product)} onRemove={() => removeFromCart(product.id)} onGuest={() => session ? addToCart(product) : setShowSignIn(true)} onZoom={product.photo_url ? () => setZoomImg(product.photo_url!) : undefined} />
                    ))}
                  </View>
                ) : (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 14, gap: 10, paddingBottom: 14, paddingTop: 4 }}>
                    {(products as Product[]).slice(0, 6).map((product) => (
                      <ProductCard key={`bs-${product.id}`} product={product} cart={cart} onAdd={() => addToCart(product)} onRemove={() => removeFromCart(product.id)} onGuest={() => session ? addToCart(product) : setShowSignIn(true)} onZoom={product.photo_url ? () => setZoomImg(product.photo_url!) : undefined} />
                    ))}
                  </ScrollView>
                )}
              </View>
            )}

            {/* ── CATEGORY SECTIONS ── */}
            {aisles.length === 0 && search ? (
              <View style={{ padding: 60, alignItems: "center" }}>
                <Text style={{ fontWeight: "700", color: "#333", fontSize: 15 }}>No products match "{search}"</Text>
              </View>
            ) : (
              aisles.map((aisle) => {
                const isExpanded = expandedAisles.has(aisle);
                return (
                  <View key={aisle} style={{ marginBottom: 4 }}>
                    <View style={{ paddingHorizontal: 16, paddingVertical: 14, backgroundColor: "#f5f5f5", flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                      <Text style={{ fontWeight: "800", fontSize: 15, color: "#111" }}>{aisle}</Text>
                      <TouchableOpacity onPress={() => toggleAisle(aisle)}>
                        <Text style={{ fontWeight: "700", fontSize: 13, color: "#6b1a32" }}>
                          {isExpanded ? "Show less" : "Show all →"}
                        </Text>
                      </TouchableOpacity>
                    </View>
                    {isExpanded ? (
                      <View style={{ flexDirection: "row", flexWrap: "wrap", paddingHorizontal: 14, gap: 10, paddingBottom: 14, paddingTop: 4 }}>
                        {byAisle[aisle].map((product) => (
                          <ProductCard key={product.id} product={product} cart={cart} onAdd={() => addToCart(product)} onRemove={() => removeFromCart(product.id)} onGuest={() => session ? addToCart(product) : setShowSignIn(true)} onZoom={product.photo_url ? () => setZoomImg(product.photo_url!) : undefined} />
                        ))}
                      </View>
                    ) : (
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 14, gap: 10, paddingBottom: 14, paddingTop: 4 }}>
                        {byAisle[aisle].slice(0, 6).map((product) => (
                          <ProductCard key={product.id} product={product} cart={cart} onAdd={() => addToCart(product)} onRemove={() => removeFromCart(product.id)} onGuest={() => session ? addToCart(product) : setShowSignIn(true)} onZoom={product.photo_url ? () => setZoomImg(product.photo_url!) : undefined} />
                        ))}
                      </ScrollView>
                    )}
                  </View>
                );
              })
            )}
          </>
        )}
      </ScrollView>

      {/* Deal image modal */}
      <Modal visible={!!selectedDeal} transparent animationType="fade" onRequestClose={() => setSelectedDeal(null)}>
        <TouchableOpacity
          style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.88)", alignItems: "center", justifyContent: "center", padding: 24 }}
          activeOpacity={1}
          onPress={() => setSelectedDeal(null)}
        >
          {selectedDeal?.photo_url && (
            <Image
              source={{ uri: selectedDeal.photo_url }}
              style={{ width: "100%", height: 320, borderRadius: 14 }}
              contentFit="contain"
            />
          )}
          <View style={{ marginTop: 18, alignItems: "center", paddingHorizontal: 16 }}>
            <Text style={{ color: "#fff", fontSize: 16, fontWeight: "700", textAlign: "center" }}>
              {selectedDeal?.title}
            </Text>
            {selectedDeal?.price != null && (
              <Text style={{ color: "#f0e6d6", fontSize: 22, fontWeight: "900", marginTop: 6 }}>
                ${Number(selectedDeal.price).toFixed(2)}
              </Text>
            )}
            <Text style={{ color: "rgba(255,255,255,0.4)", fontSize: 12, marginTop: 10 }}>Tap anywhere to close</Text>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Full-screen image zoom (products and events) */}
      <Modal visible={!!zoomImg} transparent animationType="fade" onRequestClose={() => setZoomImg(null)}>
        <TouchableOpacity
          style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.88)", alignItems: "center", justifyContent: "center", padding: 24 }}
          activeOpacity={1}
          onPress={() => setZoomImg(null)}
        >
          {zoomImg && (
            <Image source={{ uri: zoomImg }} style={{ width: "100%", height: 420, borderRadius: 14 }} contentFit="contain" />
          )}
          <Text style={{ color: "rgba(255,255,255,0.4)", fontSize: 12, marginTop: 14 }}>Tap anywhere to close</Text>
        </TouchableOpacity>
      </Modal>

      <SignInPrompt visible={showSignIn} onClose={() => setShowSignIn(false)} />
    </SafeAreaView>
  );
}
