import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
  Alert,
  ScrollView,
  TextInput,
  Modal,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useState } from "react";
import * as ImagePicker from "expo-image-picker";
import { api, Deal, getPhotoUrl } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { supabase } from "../../lib/supabase";
import { uploadBase64Image } from "../../lib/imageUpload";
import { useAdjustPhoto } from "../../components/AdjustPhotoModal";
import { AddressAutocomplete } from "../../components/AddressAutocomplete";

type TabKey = "info" | "products" | "deals" | "events" | "analytics";

// Hamburger drawer menu — order per the owner's layout: Store info, Products,
// Deals, Events, Analysis (Sign out is rendered separately at the bottom).
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const defaultHours = () =>
  Object.fromEntries(DAYS.map((d) => [d, { open: "9:00 AM", close: "9:00 PM", closed: false }]));

const DRAWER_ITEMS: { key: TabKey; label: string; icon: string }[] = [
  { key: "info", label: "Store info", icon: "storefront-outline" },
  { key: "products", label: "Products", icon: "cube-outline" },
  { key: "deals", label: "Deals", icon: "pricetag-outline" },
  { key: "events", label: "Events", icon: "calendar-outline" },
  { key: "analytics", label: "Analysis", icon: "stats-chart-outline" },
];

// ── Stat card ─────────────────────────────────────────────────────────────────
function StatCard({ value, label, color }: { value: number; label: string; color: string }) {
  return (
    <View
      style={{
        flex: 1,
        alignItems: "center",
        backgroundColor: "#FFFFFF",
        borderRadius: 14,
        paddingVertical: 16,
        borderWidth: 1,
        borderColor: "#e8d9c3",
      }}
    >
      <Text style={{ fontSize: 24, fontWeight: "900", color }}>{value}</Text>
      <Text style={{ fontSize: 11, color: "#8b6e58", marginTop: 3, fontWeight: "600" }}>{label}</Text>
    </View>
  );
}

// ── Deal / event row ──────────────────────────────────────────────────────────
function DealRow({ deal, onEdit, onDelete, isEvent }: {
  deal: Deal; onEdit: () => void; onDelete: () => void; isEvent?: boolean;
}) {
  const img = getPhotoUrl(deal.photo_url);
  return (
    <View
      style={{
        backgroundColor: "#FFFFFF", marginHorizontal: 16, marginBottom: 12, borderRadius: 14,
        flexDirection: "row", alignItems: "center", padding: 12, gap: 12,
        shadowColor: "#000", shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 4, elevation: 1,
      }}
    >
      {img ? (
        <Image source={{ uri: img }} style={{ width: 64, height: 64, borderRadius: 10, backgroundColor: "#f0e6d6" }} contentFit="cover" />
      ) : (
        <View style={{ width: 64, height: 64, borderRadius: 10, backgroundColor: "#f0e6d6", alignItems: "center", justifyContent: "center" }}>
          <Ionicons name={isEvent ? "calendar-outline" : "pricetag-outline"} size={26} color="#6b1a32" />
        </View>
      )}
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 14, fontWeight: "700", color: "#1A1A1A", marginBottom: 2 }} numberOfLines={2}>
          {deal.title}
        </Text>
        {isEvent ? (
          <Text style={{ fontSize: 12, color: "#8b6e58" }}>{deal.expiry_date}</Text>
        ) : (
          <Text style={{ fontSize: 16, fontWeight: "800", color: "#6b1a32" }}>
            {deal.price !== null ? `$${Number(deal.price).toFixed(2)}` : "No price"}
          </Text>
        )}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 3 }}>
          <Text style={{ fontSize: 11, color: "#9E9E9E" }}>{isEvent ? "event" : deal.category}</Text>
          <Text style={{ fontSize: 11, color: "#d4c4a8" }}>·</Text>
          <Text style={{ fontSize: 11, fontWeight: "600", color: deal.status === "approved" ? "#16a34a" : "#f59e0b" }}>
            {deal.status === "approved" ? "Live" : "Pending"}
          </Text>
        </View>
      </View>
      <View style={{ gap: 8 }}>
        <TouchableOpacity onPress={onEdit}
          style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: "#f0e6d6", alignItems: "center", justifyContent: "center" }}>
          <Ionicons name="pencil" size={16} color="#6b1a32" />
        </TouchableOpacity>
        <TouchableOpacity onPress={onDelete}
          style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: "#FFF0F0", alignItems: "center", justifyContent: "center" }}>
          <Ionicons name="trash-outline" size={16} color="#EF4444" />
        </TouchableOpacity>
      </View>
    </View>
  );
}

// ── Catalog row ───────────────────────────────────────────────────────────────
// Mirrors the web portal: photo, name + brand, unit, price, stock badge, and
// Edit / Remove actions shown on every row.
function CatalogRow({ product, onEdit, onRemove }: { product: any; onEdit: () => void; onRemove: () => void }) {
  const img = getPhotoUrl(product.photo_url);
  const outOfStock = product.in_stock === false;
  return (
    <View
      style={{
        backgroundColor: "#FFFFFF", marginHorizontal: 16, marginBottom: 12, borderRadius: 14, padding: 12,
        flexDirection: "row", alignItems: "center", gap: 10,
        shadowColor: "#000", shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 4, elevation: 1,
      }}>
      {img ? (
        <Image source={{ uri: img }} style={{ width: 52, height: 52, borderRadius: 10, backgroundColor: "#f0e6d6" }} contentFit="cover" />
      ) : (
        <View style={{ width: 52, height: 52, borderRadius: 10, backgroundColor: "#faf6ef", borderWidth: 1, borderColor: "#e8d9c3", borderStyle: "dashed", alignItems: "center", justifyContent: "center" }}>
          <Ionicons name="image-outline" size={20} color="#c9b896" />
        </View>
      )}
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 14, fontWeight: "700", color: "#1A1A1A" }} numberOfLines={1}>{product.name}</Text>
        {product.brand ? <Text style={{ fontSize: 12, color: "#9E9E9E", marginTop: 1 }} numberOfLines={1}>{product.brand}</Text> : null}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4, flexWrap: "wrap" }}>
          <Text style={{ fontSize: 15, fontWeight: "800", color: "#6b1a32" }}>
            {product.price != null ? `$${Number(product.price).toFixed(2)}` : "—"}
          </Text>
          {product.unit ? <Text style={{ fontSize: 11, color: "#9E9E9E" }}>{product.unit}</Text> : null}
          <View style={{ backgroundColor: outOfStock ? "#fef3e2" : "#e7f6ec", borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2 }}>
            <Text style={{ fontSize: 10, fontWeight: "700", color: outOfStock ? "#c2740b" : "#16884b" }}>
              {outOfStock ? "Out of stock" : "In stock"}
            </Text>
          </View>
        </View>
      </View>
      {/* Compact Edit / Remove, stacked on the right */}
      <View style={{ gap: 6 }}>
        <TouchableOpacity onPress={onEdit}
          style={{ borderWidth: 1, borderColor: "#6b1a32", borderRadius: 8, paddingHorizontal: 16, paddingVertical: 6, alignItems: "center" }}>
          <Text style={{ fontSize: 12, fontWeight: "700", color: "#6b1a32" }}>Edit</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={onRemove}
          style={{ borderWidth: 1, borderColor: "#EF4444", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, alignItems: "center" }}>
          <Text style={{ fontSize: 12, fontWeight: "700", color: "#EF4444" }}>Remove</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

export default function OwnerDashboard() {
  const { session, signOut } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<TabKey>("analytics");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editProduct, setEditProduct] = useState<any>(null);
  const [showAddProduct, setShowAddProduct] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [showUpdatePrices, setShowUpdatePrices] = useState(false);

  const { data: store } = useQuery({
    queryKey: ["owner-store"],
    queryFn: () => api.businesses.getMine(session!.access_token),
    enabled: !!session,
  });

  const { data: deals, isLoading, refetch, isRefetching } = useQuery({
    queryKey: ["owner-deals"],
    queryFn: async () => {
      const biz = await api.businesses.getMine(session!.access_token);
      return api.deals.list({ business_id: biz.id });
    },
    enabled: !!session,
  });

  const { data: catalog } = useQuery({
    queryKey: ["owner-catalog", store?.id],
    queryFn: async () => {
      const res = await fetch("https://livekaart.com/api/business/products", {
        headers: { Authorization: `Bearer ${session!.access_token}`, "X-Store-Id": store!.id },
      });
      return res.ok ? res.json() : [];
    },
    enabled: !!store?.id && !!session,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.deals.delete(id, session!.access_token),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["owner-deals"] }),
  });

  const handleDelete = (deal: Deal, noun: string) => {
    Alert.alert(`Delete ${noun}`, `Remove "${deal.title}"?`, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => deleteMutation.mutate(deal.id) },
    ]);
  };

  const handleRemoveProduct = (product: any) => {
    Alert.alert("Remove product", `Remove "${product.name}" from your catalog?`, [
      { text: "Cancel", style: "cancel" },
      { text: "Remove", style: "destructive", onPress: async () => {
        try {
          const res = await fetch(`https://livekaart.com/api/business/products/${product.id}`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${session?.access_token ?? ""}`, "X-Store-Id": store?.id ?? "" },
          });
          if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.error ?? "Remove failed"); }
          queryClient.invalidateQueries({ queryKey: ["owner-catalog", store?.id] });
        } catch (e: any) {
          Alert.alert("Error", e.message ?? "Could not remove product");
        }
      } },
    ]);
  };

  // Same split as the web portal
  const events    = deals?.filter((d) => d.category === "event") ?? [];
  const nonEvents = deals?.filter((d) => d.category !== "event") ?? [];
  const active    = nonEvents.filter((d) => d.status === "approved").length;
  const pending   = nonEvents.filter((d) => d.status !== "approved").length;

  const TABS: { key: TabKey; label: string }[] = [
    { key: "info",      label: "Info" },
    { key: "products",  label: `Products (${catalog?.length ?? 0})` },
    { key: "deals",     label: `Deals (${nonEvents.length})` },
    { key: "events",    label: `Events (${events.length})` },
    { key: "analytics", label: "Analytics" },
  ];

  // Products tab: group by category with headers, like the web portal.
  const groupedProducts = (() => {
    const products = catalog ?? [];
    const cats = Array.from(new Set(products.map((p: any) => p.category || "Other"))).sort();
    const rows: any[] = [];
    for (const c of cats) {
      const items = products.filter((p: any) => (p.category || "Other") === c);
      rows.push({ _type: "header", category: c, count: items.length, id: `hdr-${c}` });
      for (const p of items) rows.push({ ...p, _type: "product" });
    }
    return rows;
  })();

  const listData: any[] =
    tab === "deals"    ? nonEvents :
    tab === "events"   ? events :
    tab === "products" ? groupedProducts : [];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#fdfaf6" }} edges={["top"]}>
      {/* Header */}
      <View
        style={{
          backgroundColor: "#FFFFFF", paddingHorizontal: 16, paddingTop: 8, paddingBottom: 14,
          borderBottomWidth: 1, borderBottomColor: "#e8d9c3",
          flexDirection: "row", alignItems: "center", gap: 10,
        }}
      >
        <TouchableOpacity onPress={() => setDrawerOpen(true)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Ionicons name="menu" size={26} color="#6b1a32" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 12, fontWeight: "800", color: "#6b1a32", letterSpacing: 0.2 }}>LiveKaart</Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 7, marginTop: 1 }}>
            <Text style={{ fontSize: 17, fontWeight: "800", color: "#1A1A1A", flexShrink: 1 }} numberOfLines={1}>
              {store?.name ?? "My Store"}
            </Text>
            {store?.verified ? (
              <View style={{ backgroundColor: "#dcfce7", borderRadius: 20, paddingHorizontal: 8, paddingVertical: 3 }}>
                <Text style={{ fontSize: 10, fontWeight: "700", color: "#16a34a" }}>Verified</Text>
              </View>
            ) : null}
          </View>
        </View>
        <TouchableOpacity onPress={() => router.push("/(tabs)")}
          style={{ flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: "#6b1a32", borderRadius: 20, paddingHorizontal: 13, height: 38 }}>
          <Ionicons name="cart-outline" size={15} color="#fff" />
          <Text style={{ fontSize: 12.5, fontWeight: "700", color: "#fff" }}>Shop on LiveKaart</Text>
        </TouchableOpacity>
      </View>

      {isLoading ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator size="large" color="#6b1a32" />
        </View>
      ) : (
        <FlatList
          data={listData}
          keyExtractor={(item) => item.id}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 120 }}
          refreshControl={
            <RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor="#6b1a32" colors={["#6b1a32"]} />
          }
          ListHeaderComponent={
            <View>
              {/* Quick stats — hidden on Analysis, which shows its own richer set */}
              {tab !== "analytics" && (
                <View style={{ flexDirection: "row", gap: 10, paddingHorizontal: 16, marginTop: 16, marginBottom: 16 }}>
                  <StatCard value={active}               label="Live Deals"  color="#16a34a" />
                  <StatCard value={pending}              label="Pending"     color="#f59e0b" />
                  <StatCard value={catalog?.length ?? 0} label="Products"    color="#2563eb" />
                  <StatCard value={deals?.length ?? 0}   label="Total Posts" color="#6b1a32" />
                </View>
              )}

              {/* Current section title — navigation is via the hamburger drawer */}
              <View style={{ paddingHorizontal: 16, marginBottom: 14, flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Ionicons
                  name={tab === "analytics" ? "stats-chart" : tab === "products" ? "cube" : tab === "deals" ? "pricetag" : tab === "events" ? "calendar" : "storefront"}
                  size={18} color="#6b1a32" />
                <Text style={{ fontSize: 18, fontWeight: "800", color: "#1A1A1A" }}>
                  {tab === "analytics" ? "Analysis" : tab === "products" ? "Products" : tab === "deals" ? "Deals" : tab === "events" ? "Events" : "Store Info"}
                </Text>
              </View>

              {/* Per-tab header */}
              {tab === "deals" && (
                <Text style={{ paddingHorizontal: 16, marginBottom: 10, fontSize: 16, fontWeight: "700", color: "#1A1A1A" }}>
                  Your Deals ({nonEvents.length})
                </Text>
              )}

              {tab === "events" && (
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, marginBottom: 12 }}>
                  <View style={{ flex: 1, paddingRight: 10 }}>
                    <Text style={{ fontSize: 16, fontWeight: "700", color: "#1A1A1A" }}>Store Events</Text>
                    <Text style={{ fontSize: 12, color: "#8b6e58", marginTop: 2 }}>Events, sales, and specials at your store</Text>
                  </View>
                  <TouchableOpacity onPress={() => router.push("/owner/post?type=event")}
                    style={{ backgroundColor: "#6b1a32", borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 5 }}>
                    <Ionicons name="add" size={16} color="#FFF" />
                    <Text style={{ color: "#FFF", fontWeight: "700", fontSize: 13 }}>Post Event</Text>
                  </TouchableOpacity>
                </View>
              )}

              {tab === "products" && (
                <View style={{ paddingHorizontal: 16, marginBottom: 12 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                    <Text style={{ fontSize: 16, fontWeight: "700", color: "#1A1A1A" }}>Store Catalog ({catalog?.length ?? 0})</Text>
                    <TouchableOpacity onPress={() => setShowAddProduct(true)}
                      style={{ flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "#6b1a32", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 }}>
                      <Ionicons name="add" size={16} color="#fff" />
                      <Text style={{ color: "#fff", fontWeight: "700", fontSize: 13 }}>Add Product</Text>
                    </TouchableOpacity>
                  </View>
                  <View style={{ flexDirection: "row", gap: 10 }}>
                    <TouchableOpacity onPress={() => setShowUpdatePrices(true)}
                      style={{ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, borderWidth: 1.5, borderColor: "#6b1a32", borderRadius: 12, paddingVertical: 11 }}>
                      <Ionicons name="camera-outline" size={16} color="#6b1a32" />
                      <Text style={{ color: "#6b1a32", fontWeight: "700", fontSize: 13 }}>Update Prices from Photo</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => setShowImport(true)}
                      style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, borderWidth: 1.5, borderColor: "#3d4e2a", borderRadius: 12, paddingVertical: 11, paddingHorizontal: 14 }}>
                      <Ionicons name="cloud-upload-outline" size={16} color="#3d4e2a" />
                      <Text style={{ color: "#3d4e2a", fontWeight: "700", fontSize: 13 }}>Import Catalog</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}

              {tab === "info" && store ? (
                <StoreInfoSection store={store} session={session}
                  onSaved={() => queryClient.invalidateQueries({ queryKey: ["owner-store"] })} />
              ) : null}

              {tab === "analytics" && (
                <AnalyticsSection deals={deals ?? []} catalogCount={catalog?.length ?? 0} />
              )}
            </View>
          }
          renderItem={({ item }) =>
            tab === "products" ? (
              item._type === "header" ? (
                <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 6 }}>
                  <Text style={{ fontSize: 12, fontWeight: "800", color: "#8b6e58", letterSpacing: 0.8, textTransform: "uppercase" }}>
                    {item.category}  ({item.count})
                  </Text>
                </View>
              ) : (
                <CatalogRow product={item} onEdit={() => setEditProduct(item)} onRemove={() => handleRemoveProduct(item)} />
              )
            ) : (
              <DealRow deal={item} isEvent={tab === "events"}
                onEdit={() => router.push(`/owner/edit/${item.id}`)}
                onDelete={() => handleDelete(item, tab === "events" ? "Event" : "Deal")} />
            )
          }
          ListEmptyComponent={
            tab === "info" || tab === "analytics" ? null : (
              <View style={{ padding: 40, alignItems: "center" }}>
                <Ionicons
                  name={tab === "events" ? "calendar-outline" : tab === "products" ? "cube-outline" : "pricetag-outline"}
                  size={48} color="#EBEBEB" />
                <Text style={{ color: "#9E9E9E", marginTop: 12, fontSize: 14, textAlign: "center", paddingHorizontal: 30 }}>
                  {tab === "events"
                    ? "No events yet. Post a festival sale or tasting to draw shoppers in."
                    : tab === "products"
                    ? "No catalog items yet. Add your price list via Upload PDF or the web portal."
                    : "No deals yet. Add your first one with the + button."}
                </Text>
              </View>
            )
          }
        />
      )}

      {/* FABs — only on Deals tab */}
      {tab === "deals" && (
        <View style={{ position: "absolute", bottom: 28, right: 20, flexDirection: "row", gap: 12, alignItems: "center" }}>
          <TouchableOpacity onPress={() => router.push("/owner/upload")}
            style={{
              height: 48, borderRadius: 24, backgroundColor: "#1A1A1A", paddingHorizontal: 16,
              flexDirection: "row", alignItems: "center", gap: 6,
              shadowColor: "#000", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.2, shadowRadius: 8, elevation: 6,
            }}>
            <Ionicons name="cloud-upload-outline" size={18} color="#FFF" />
            <Text style={{ color: "#FFF", fontWeight: "700", fontSize: 13 }}>Upload PDF</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => router.push("/owner/post")}
            style={{
              width: 56, height: 56, borderRadius: 28, backgroundColor: "#6b1a32", alignItems: "center", justifyContent: "center",
              shadowColor: "#6b1a32", shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.35, shadowRadius: 12, elevation: 8,
            }}>
            <Ionicons name="add" size={28} color="#FFF" />
          </TouchableOpacity>
        </View>
      )}

      <EditProductModal
        product={editProduct}
        storeId={store?.id ?? ""}
        token={session?.access_token ?? ""}
        onClose={() => setEditProduct(null)}
        onDone={() => {
          setEditProduct(null);
          queryClient.invalidateQueries({ queryKey: ["owner-catalog", store?.id] });
        }}
      />

      <AddProductModal
        visible={showAddProduct}
        storeId={store?.id ?? ""}
        token={session?.access_token ?? ""}
        onClose={() => setShowAddProduct(false)}
        onDone={() => {
          setShowAddProduct(false);
          queryClient.invalidateQueries({ queryKey: ["owner-catalog", store?.id] });
        }}
      />
      <ImportCatalogModal
        visible={showImport}
        storeId={store?.id ?? ""}
        token={session?.access_token ?? ""}
        existing={catalog ?? []}
        onClose={() => setShowImport(false)}
        onDone={() => {
          setShowImport(false);
          queryClient.invalidateQueries({ queryKey: ["owner-catalog", store?.id] });
        }}
      />
      <UpdatePricesModal
        visible={showUpdatePrices}
        storeId={store?.id ?? ""}
        token={session?.access_token ?? ""}
        onClose={() => setShowUpdatePrices(false)}
        onDone={() => {
          setShowUpdatePrices(false);
          queryClient.invalidateQueries({ queryKey: ["owner-catalog", store?.id] });
        }}
      />

      {/* Hamburger navigation drawer */}
      <Modal visible={drawerOpen} transparent animationType="fade" onRequestClose={() => setDrawerOpen(false)}>
        <View style={{ flex: 1, flexDirection: "row" }}>
          <View style={{ width: "78%", maxWidth: 320, backgroundColor: "#fff" }}>
            <View style={{ backgroundColor: "#6b1a32", paddingTop: 56, paddingBottom: 18, paddingHorizontal: 18 }}>
              <Text style={{ color: "#f0d9e0", fontSize: 12, fontWeight: "800", letterSpacing: 0.3, marginBottom: 5 }}>LiveKaart</Text>
              <Text style={{ color: "#fff", fontSize: 17, fontWeight: "800" }} numberOfLines={1}>{store?.name ?? "My Store"}</Text>
              <Text style={{ color: "rgba(255,255,255,0.75)", fontSize: 12, marginTop: 3 }} numberOfLines={1}>{session?.user?.email ?? "Owner Dashboard"}</Text>
            </View>
            {DRAWER_ITEMS.map((it) => (
              <TouchableOpacity key={it.key} onPress={() => { setTab(it.key); setDrawerOpen(false); }}
                style={{ flexDirection: "row", alignItems: "center", gap: 13, paddingHorizontal: 18, paddingVertical: 15, borderBottomWidth: 1, borderBottomColor: "#f1e9db", backgroundColor: tab === it.key ? "#faf3ea" : "#fff" }}>
                <Ionicons name={it.icon as any} size={20} color="#6b1a32" style={{ width: 24 }} />
                <Text style={{ fontSize: 15, fontWeight: "600", color: tab === it.key ? "#6b1a32" : "#1A1A1A" }}>{it.label}</Text>
              </TouchableOpacity>
            ))}
            <TouchableOpacity onPress={() => { setDrawerOpen(false); router.push("/profile"); }}
              style={{ flexDirection: "row", alignItems: "center", gap: 13, paddingHorizontal: 18, paddingVertical: 15, borderBottomWidth: 1, borderBottomColor: "#f1e9db", backgroundColor: "#fff" }}>
              <Ionicons name="person-outline" size={20} color="#6b1a32" style={{ width: 24 }} />
              <Text style={{ fontSize: 15, fontWeight: "600", color: "#1A1A1A" }}>Profile</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => { setDrawerOpen(false); signOut(); }}
              style={{ marginTop: "auto", flexDirection: "row", alignItems: "center", gap: 13, paddingHorizontal: 18, paddingVertical: 16, borderTopWidth: 1, borderTopColor: "#f1e9db" }}>
              <Ionicons name="log-out-outline" size={20} color="#a3324a" style={{ width: 24 }} />
              <Text style={{ fontSize: 15, fontWeight: "600", color: "#a3324a" }}>Sign out</Text>
            </TouchableOpacity>
          </View>
          <TouchableOpacity activeOpacity={1} style={{ flex: 1, backgroundColor: "rgba(20,10,8,0.34)" }} onPress={() => setDrawerOpen(false)} />
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const PRODUCT_CATEGORIES = ["Rice & Grains", "Dal & Lentils", "Flours", "Spices", "Oils & Ghee", "Dairy", "Frozen", "Snacks", "Produce", "Beverages", "Household", "Other"];

// ── Add Product (manual) ────────────────────────────────────────────────────
function AddProductModal({ visible, storeId, token, onClose, onDone }: {
  visible: boolean; storeId: string; token: string; onClose: () => void; onDone: () => void;
}) {
  const [name, setName]   = useState("");
  const [price, setPrice] = useState("");
  const [unit, setUnit]   = useState("");
  const [brand, setBrand] = useState("");
  const [category, setCategory] = useState(PRODUCT_CATEGORIES[0]);
  const [inStock, setInStock]   = useState(true);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (!name.trim()) { Alert.alert("Enter a product name"); return; }
    const priceNum = parseFloat(price);
    if (price.trim() === "" || Number.isNaN(priceNum)) { Alert.alert("Enter a price", "A price is required to add a product."); return; }
    setSaving(true);
    try {
      const res = await fetch("https://livekaart.com/api/business/products", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "X-Store-Id": storeId },
        body: JSON.stringify({
          name: name.trim(), price: priceNum,
          category, unit: unit.trim() || null, brand: brand.trim() || null, in_stock: inStock,
        }),
      });
      if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.error ?? "Could not add product"); }
      setName(""); setPrice(""); setUnit(""); setBrand(""); setCategory(PRODUCT_CATEGORIES[0]); setInStock(true);
      onDone();
    } catch (e: any) {
      Alert.alert("Error", e.message ?? "Could not add product");
    } finally { setSaving(false); }
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <SafeAreaView style={{ flex: 1, backgroundColor: "#fdfaf6" }} edges={["top"]}>
          <ModalHeader title="Add Product" onClose={onClose} onSave={submit} saving={saving} saveLabel="Add" />
          <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }} keyboardShouldPersistTaps="handled">
            <LabeledInput label="Product Name *" value={name} onChangeText={setName} placeholder="e.g. Basmati Rice 10lb" />
            <View style={{ flexDirection: "row", gap: 12 }}>
              <View style={{ flex: 1 }}><LabeledInput label="Price ($) *" value={price} onChangeText={setPrice} placeholder="9.99" keyboardType="decimal-pad" /></View>
              <View style={{ flex: 1 }}><LabeledInput label="Unit" value={unit} onChangeText={setUnit} placeholder="10 lb, 2 pc..." /></View>
            </View>
            <LabeledInput label="Brand" value={brand} onChangeText={setBrand} placeholder="e.g. Laxmi, Deep (optional)" />
            <View>
              <FieldLabel>Category</FieldLabel>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={{ flexDirection: "row", gap: 6, paddingVertical: 4 }}>
                  {PRODUCT_CATEGORIES.map(c => (
                    <TouchableOpacity key={c} onPress={() => setCategory(c)}
                      style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 20, backgroundColor: category === c ? "#6b1a32" : "#f0ead9" }}>
                      <Text style={{ fontSize: 13, fontWeight: "600", color: category === c ? "#fff" : "#8b6e58" }}>{c}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </ScrollView>
            </View>
            <View>
              <FieldLabel>Availability</FieldLabel>
              <View style={{ flexDirection: "row", gap: 8 }}>
                {[{ v: true, label: "In stock" }, { v: false, label: "Out of stock" }].map(opt => (
                  <TouchableOpacity key={String(opt.v)} onPress={() => setInStock(opt.v)}
                    style={{ paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20, backgroundColor: inStock === opt.v ? "#6b1a32" : "#f0ead9" }}>
                    <Text style={{ fontSize: 13, fontWeight: "600", color: inStock === opt.v ? "#fff" : "#8b6e58" }}>{opt.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          </ScrollView>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// ── Import Catalog (CSV / file) ─────────────────────────────────────────────
function ImportCatalogModal({ visible, storeId, token, existing, onClose, onDone }: {
  visible: boolean; storeId: string; token: string; existing: any[]; onClose: () => void; onDone: () => void;
}) {
  const [step, setStep] = useState<"pick" | "parsing" | "review" | "edit" | "done">("pick");
  const [items, setItems] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);
  const [importedCount, setImportedCount] = useState(0);

  // Names already in the catalog, normalized, so we can skip re-importing them.
  const existingNames = new Set((existing ?? []).map((p: any) => String(p.name || "").toLowerCase().trim()));
  const setField = (key: string, field: string, val: any) =>
    setItems(prev => prev.map(it => it._key === key ? { ...it, [field]: val } : it));

  const pick = async (fromCamera: boolean) => {
    if (fromCamera) {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) { Alert.alert("Camera access needed", "Enable camera access in Settings to photograph a price list."); return; }
    } else {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) { Alert.alert("Photo access needed", "Enable photo access in Settings to import a price list."); return; }
    }
    const result = fromCamera
      ? await ImagePicker.launchCameraAsync({ quality: 0.7, base64: true })
      : await ImagePicker.launchImageLibraryAsync({ quality: 0.7, base64: true });
    if (result.canceled || !result.assets?.[0]?.base64) return;
    const asset = result.assets[0];
    const imageType = asset.uri.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg";
    setStep("parsing");
    try {
      const res = await fetch("https://livekaart.com/api/business/parse-file", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "X-Store-Id": storeId },
        body: JSON.stringify({ image_base64: asset.base64, image_type: imageType }),
      });
      if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.error ?? "Could not read the photo"); }
      const data = await res.json();
      const rows = (data.products ?? []).map((p: any, i: number) => {
        const dup = existingNames.has(String(p.title || "").toLowerCase().trim());
        return { ...p, _key: String(i), _dup: dup, _keep: !dup };
      });
      if (!rows.length) { Alert.alert("No items found", "We couldn't read any products from that photo. Try a clearer photo."); setStep("pick"); return; }
      setItems(rows); setStep("review");
    } catch (e: any) {
      Alert.alert("Error", e.message ?? "Could not read the photo"); setStep("pick");
    }
  };

  const publish = async () => {
    const kept = items.filter(it => it._keep && String(it.title || "").trim());
    if (!kept.length) { Alert.alert("Select at least one item"); return; }
    setSaving(true);
    try {
      const res = await fetch("https://livekaart.com/api/business/products/bulk", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "X-Store-Id": storeId },
        body: JSON.stringify({ items: kept.map(p => ({ name: String(p.title).trim(), price: p.price ? parseFloat(p.price) : null, category: p.category, brand: p.brand || null, unit: p.unit || null })) }),
      });
      if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.error ?? "Import failed"); }
      const data = await res.json();
      setImportedCount(data.upserted ?? kept.length);
      setStep("done");
      onDone();
    } catch (e: any) {
      Alert.alert("Error", e.message ?? "Import failed");
    } finally { setSaving(false); }
  };

  const reset = () => { setStep("pick"); setItems([]); setImportedCount(0); };
  const keptCount = items.filter(i => i._keep && String(i.title || "").trim()).length;

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => { reset(); onClose(); }}>
      <SafeAreaView style={{ flex: 1, backgroundColor: "#fdfaf6" }} edges={["top"]}>
        <ModalHeader title="Import Catalog" onClose={() => { reset(); onClose(); }}
          onSave={step === "review" ? (keptCount > 0 ? () => setStep("edit") : undefined) : step === "edit" ? publish : undefined}
          saving={saving}
          saveLabel={step === "review" ? "Next" : `Import ${keptCount}`} />
        {/* Wizard step indicator: Upload -> Reading -> Verify -> Edit -> Done */}
        <View style={{ flexDirection: "row", alignItems: "flex-start", paddingHorizontal: 12, paddingTop: 14, paddingBottom: 6 }}>
          {["Upload", "Reading", "Verify", "Edit", "Done"].map((label, i, arr) => {
            const idx = step === "pick" ? 0 : step === "parsing" ? 1 : step === "review" ? 2 : step === "edit" ? 3 : 4;
            const active = i <= idx;
            return (
              <View key={label} style={{ flex: 1, alignItems: "center" }}>
                <View style={{ flexDirection: "row", alignItems: "center", width: "100%" }}>
                  <View style={{ flex: 1, height: 2, backgroundColor: i === 0 ? "transparent" : (i <= idx ? "#6b1a32" : "#eadfce") }} />
                  <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: active ? "#6b1a32" : "#eadfce", alignItems: "center", justifyContent: "center" }}>
                    <Text style={{ color: active ? "#fff" : "#b09880", fontSize: 11, fontWeight: "800" }}>{i + 1}</Text>
                  </View>
                  <View style={{ flex: 1, height: 2, backgroundColor: i === arr.length - 1 ? "transparent" : (i < idx ? "#6b1a32" : "#eadfce") }} />
                </View>
                <Text style={{ fontSize: 9.5, color: active ? "#6b1a32" : "#b09880", fontWeight: "600", marginTop: 4 }}>{label}</Text>
              </View>
            );
          })}
        </View>
        {step === "pick" && (
          <View style={{ flex: 1, padding: 24, gap: 14, justifyContent: "center" }}>
            <Text style={{ fontSize: 14, color: "#8b6e58", textAlign: "center", marginBottom: 6 }}>
              Take or choose a photo of your price list. We read every item and price, then you review before adding to your catalog.
            </Text>
            <TouchableOpacity onPress={() => pick(true)} style={{ backgroundColor: "#6b1a32", borderRadius: 16, padding: 26, alignItems: "center", gap: 10 }}>
              <Ionicons name="camera" size={36} color="#fff" />
              <Text style={{ color: "#fff", fontWeight: "800", fontSize: 17 }}>Take Photo</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => pick(false)} style={{ backgroundColor: "#fff", borderRadius: 16, padding: 18, alignItems: "center", flexDirection: "row", justifyContent: "center", gap: 8, borderWidth: 1, borderColor: "#e8d9c3" }}>
              <Ionicons name="images-outline" size={18} color="#8b6e58" />
              <Text style={{ color: "#8b6e58", fontWeight: "600", fontSize: 14 }}>Choose from Gallery</Text>
            </TouchableOpacity>
          </View>
        )}
        {step === "parsing" && (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 14 }}>
            <ActivityIndicator size="large" color="#6b1a32" />
            <Text style={{ fontSize: 16, fontWeight: "600", color: "#1A1A1A" }}>Reading your price list...</Text>
          </View>
        )}
        {step === "review" && (
          <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
            <Text style={{ fontSize: 13, color: "#8b6e58", marginBottom: 12 }}>
              {items.length} products found. Uncheck any you don't want, then tap Next.
              {items.some(i => i._dup) ? ` ${items.filter(i => i._dup).length} already in your catalog were unchecked.` : ""}
            </Text>
            {items.map(item => (
              <TouchableOpacity key={item._key} onPress={() => setItems(prev => prev.map(it => it._key === item._key ? { ...it, _keep: !it._keep } : it))}
                style={{ backgroundColor: "#fff", borderRadius: 12, padding: 14, marginBottom: 8, flexDirection: "row", alignItems: "center", gap: 12, opacity: item._keep ? 1 : 0.45, borderWidth: 1, borderColor: "#e8d9c3" }}>
                <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: item._keep ? "#6b1a32" : "#d4c4a8", backgroundColor: item._keep ? "#6b1a32" : "transparent", alignItems: "center", justifyContent: "center" }}>
                  {item._keep && <Ionicons name="checkmark" size={13} color="#fff" />}
                </View>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <Text style={{ fontSize: 14, fontWeight: "700", color: "#1A1A1A", flexShrink: 1 }} numberOfLines={1}>{item.title}</Text>
                    {item._dup && (
                      <View style={{ backgroundColor: "#f3e6d6", borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 }}>
                        <Text style={{ fontSize: 10, fontWeight: "700", color: "#8b6e58" }}>In catalog</Text>
                      </View>
                    )}
                  </View>
                  <View style={{ flexDirection: "row", gap: 8, marginTop: 2 }}>
                    {item.price ? <Text style={{ fontSize: 14, fontWeight: "800", color: "#6b1a32" }}>${Number(item.price).toFixed(2)}</Text> : null}
                    <Text style={{ fontSize: 12, color: "#8b6e58" }}>{item.category}</Text>
                  </View>
                </View>
              </TouchableOpacity>
            ))}
          </ScrollView>
        )}
        {step === "edit" && (
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
            <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
              <Text style={{ fontSize: 13, color: "#8b6e58", marginBottom: 12 }}>
                Review and edit each item, then tap Import {keptCount}. Fix the category here if it's wrong.
              </Text>
              {items.filter(it => it._keep).map(item => (
                <View key={item._key} style={{ backgroundColor: "#fff", borderRadius: 12, padding: 12, marginBottom: 10, borderWidth: 1, borderColor: "#e8d9c3", gap: 8 }}>
                  <TextInput value={String(item.title ?? "")} onChangeText={(t) => setField(item._key, "title", t)}
                    placeholder="Product name" placeholderTextColor="#c9b896"
                    style={{ fontSize: 15, fontWeight: "700", color: "#1A1A1A", borderBottomWidth: 1, borderBottomColor: "#f0ead9", paddingVertical: 6 }} />
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 10, color: "#b09880", fontWeight: "700", marginBottom: 2 }}>PRICE ($)</Text>
                      <TextInput value={item.price != null ? String(item.price) : ""} onChangeText={(t) => setField(item._key, "price", t)}
                        placeholder="0.00" keyboardType="decimal-pad" placeholderTextColor="#c9b896"
                        style={{ fontSize: 14, color: "#1A1A1A", backgroundColor: "#faf6ef", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8 }} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 10, color: "#b09880", fontWeight: "700", marginBottom: 2 }}>UNIT</Text>
                      <TextInput value={String(item.unit ?? "")} onChangeText={(t) => setField(item._key, "unit", t)}
                        placeholder="per lb, box..." placeholderTextColor="#c9b896"
                        style={{ fontSize: 14, color: "#1A1A1A", backgroundColor: "#faf6ef", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8 }} />
                    </View>
                  </View>
                  <View>
                    <Text style={{ fontSize: 10, color: "#b09880", fontWeight: "700", marginBottom: 2 }}>CATEGORY</Text>
                    <TextInput value={String(item.category ?? "")} onChangeText={(t) => setField(item._key, "category", t)}
                      placeholder="e.g. Sweets" placeholderTextColor="#c9b896"
                      style={{ fontSize: 14, color: "#1A1A1A", backgroundColor: "#faf6ef", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8 }} />
                  </View>
                </View>
              ))}
            </ScrollView>
          </KeyboardAvoidingView>
        )}
        {step === "done" && (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 32, gap: 16 }}>
            <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: "#e7f6ec", alignItems: "center", justifyContent: "center" }}>
              <Ionicons name="checkmark" size={40} color="#16884b" />
            </View>
            <Text style={{ fontSize: 20, fontWeight: "900", color: "#1A1A1A" }}>Import complete</Text>
            <Text style={{ fontSize: 14, color: "#8b6e58", textAlign: "center" }}>
              {importedCount} product{importedCount === 1 ? "" : "s"} added to your catalog. They're live for shoppers now.
            </Text>
            <TouchableOpacity onPress={() => { reset(); onClose(); }}
              style={{ backgroundColor: "#6b1a32", borderRadius: 14, paddingHorizontal: 40, paddingVertical: 14, marginTop: 8 }}>
              <Text style={{ color: "#fff", fontWeight: "800", fontSize: 15 }}>Done</Text>
            </TouchableOpacity>
          </View>
        )}
      </SafeAreaView>
    </Modal>
  );
}

// ── Update Prices from Photo ────────────────────────────────────────────────
// Mirrors the web portal: scan a photo -> AI extracts prices -> we match them
// to catalog items -> owner reviews matches -> confirm applies each new price.
function UpdatePricesModal({ visible, storeId, token, onClose, onDone }: {
  visible: boolean; storeId: string; token: string; onClose: () => void; onDone: () => void;
}) {
  const [step, setStep] = useState<"pick" | "scanning" | "review" | "applying">("pick");
  const [rows, setRows] = useState<any[]>([]);

  const scan = async (fromCamera: boolean) => {
    if (fromCamera) {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) { Alert.alert("Camera access needed", "Enable camera access in Settings to take a photo."); return; }
    }
    const result = fromCamera
      ? await ImagePicker.launchCameraAsync({ quality: 0.7, base64: true })
      : await ImagePicker.launchImageLibraryAsync({ quality: 0.7, base64: true });
    if (result.canceled || !result.assets?.[0]?.base64) return;
    const asset = result.assets[0];
    const imageType = asset.uri.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg";
    setStep("scanning");
    try {
      const res = await fetch("https://livekaart.com/api/business/price-scan", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "X-Store-Id": storeId },
        body: JSON.stringify({ image_base64: asset.base64, image_type: imageType }),
      });
      if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.error ?? "Could not read the photo"); }
      const data = await res.json();
      const matched = (data.results ?? [])
        .filter((r: any) => r.matched_product_id && typeof r.new_price === "number")
        .map((r: any, i: number) => ({ ...r, _key: String(i), _keep: true }));
      if (!matched.length) {
        Alert.alert("No matches found", "We read the photo but couldn't match any items to your catalog. Make sure those products already exist in your catalog.");
        setStep("pick"); return;
      }
      setRows(matched); setStep("review");
    } catch (e: any) {
      Alert.alert("Error", e.message ?? "Could not read the photo"); setStep("pick");
    }
  };

  const apply = async () => {
    const kept = rows.filter(r => r._keep);
    if (!kept.length) { Alert.alert("Select at least one price to update"); return; }
    setStep("applying");
    let ok = 0;
    for (const r of kept) {
      try {
        const res = await fetch(`https://livekaart.com/api/business/products/${r.matched_product_id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "X-Store-Id": storeId },
          body: JSON.stringify({ price: r.new_price }),
        });
        if (res.ok) ok++;
      } catch { /* count only successes */ }
    }
    Alert.alert("Prices updated", `${ok} of ${kept.length} product price${kept.length === 1 ? "" : "s"} updated.`);
    setStep("pick"); setRows([]); onDone();
  };

  const reset = () => { setStep("pick"); setRows([]); };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => { reset(); onClose(); }}>
      <SafeAreaView style={{ flex: 1, backgroundColor: "#fdfaf6" }} edges={["top"]}>
        <ModalHeader title="Update Prices from Photo" onClose={() => { reset(); onClose(); }}
          onSave={step === "review" ? apply : undefined}
          saveLabel={`Update ${rows.filter(r => r._keep).length}`} />
        {(step === "scanning" || step === "applying") && (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 14 }}>
            <ActivityIndicator size="large" color="#6b1a32" />
            <Text style={{ fontSize: 16, fontWeight: "600", color: "#1A1A1A" }}>
              {step === "scanning" ? "Reading prices from your photo..." : "Updating your catalog..."}
            </Text>
          </View>
        )}
        {step === "pick" && (
          <View style={{ flex: 1, padding: 24, gap: 14, justifyContent: "center" }}>
            <Text style={{ fontSize: 14, color: "#8b6e58", textAlign: "center", marginBottom: 6 }}>
              Snap a photo of your shelf tags or price sheet. We match items to products already in your catalog and update their prices.
            </Text>
            <TouchableOpacity onPress={() => scan(true)} style={{ backgroundColor: "#6b1a32", borderRadius: 16, padding: 26, alignItems: "center", gap: 10 }}>
              <Ionicons name="camera" size={36} color="#fff" />
              <Text style={{ color: "#fff", fontWeight: "800", fontSize: 17 }}>Take Photo</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => scan(false)} style={{ backgroundColor: "#fff", borderRadius: 16, padding: 18, alignItems: "center", flexDirection: "row", justifyContent: "center", gap: 8, borderWidth: 1, borderColor: "#e8d9c3" }}>
              <Ionicons name="images-outline" size={18} color="#8b6e58" />
              <Text style={{ color: "#8b6e58", fontWeight: "600", fontSize: 14 }}>Choose from Gallery</Text>
            </TouchableOpacity>
          </View>
        )}
        {step === "review" && (
          <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
            <Text style={{ fontSize: 13, color: "#8b6e58", marginBottom: 12 }}>{rows.length} match{rows.length === 1 ? "" : "es"} found. Uncheck any you don't want, then Update.</Text>
            {rows.map(r => (
              <TouchableOpacity key={r._key} onPress={() => setRows(prev => prev.map(it => it._key === r._key ? { ...it, _keep: !it._keep } : it))}
                style={{ backgroundColor: "#fff", borderRadius: 12, padding: 14, marginBottom: 8, flexDirection: "row", alignItems: "center", gap: 12, opacity: r._keep ? 1 : 0.45, borderWidth: 1, borderColor: "#e8d9c3" }}>
                <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: r._keep ? "#6b1a32" : "#d4c4a8", backgroundColor: r._keep ? "#6b1a32" : "transparent", alignItems: "center", justifyContent: "center" }}>
                  {r._keep && <Ionicons name="checkmark" size={13} color="#fff" />}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 14, fontWeight: "700", color: "#1A1A1A" }} numberOfLines={1}>{r.matched_product_name}</Text>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 3 }}>
                    {typeof r.current_price === "number" && (
                      <Text style={{ fontSize: 13, color: "#9E9E9E", textDecorationLine: "line-through" }}>${r.current_price.toFixed(2)}</Text>
                    )}
                    <Ionicons name="arrow-forward" size={13} color="#8b6e58" />
                    <Text style={{ fontSize: 15, fontWeight: "800", color: "#6b1a32" }}>${Number(r.new_price).toFixed(2)}</Text>
                    <Text style={{ fontSize: 11, color: "#9E9E9E", marginLeft: "auto" }}>{r.match_confidence}% match</Text>
                  </View>
                </View>
              </TouchableOpacity>
            ))}
          </ScrollView>
        )}
      </SafeAreaView>
    </Modal>
  );
}

// ── Small shared modal helpers ──────────────────────────────────────────────
function ModalHeader({ title, onClose, onSave, saving, saveLabel }: {
  title: string; onClose: () => void; onSave?: () => void; saving?: boolean; saveLabel?: string;
}) {
  return (
    <View style={{ backgroundColor: "#fff", paddingHorizontal: 16, paddingVertical: 14, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomWidth: 1, borderBottomColor: "#e8d9c3" }}>
      <TouchableOpacity onPress={onClose}><Ionicons name="close" size={24} color="#9e9e9e" /></TouchableOpacity>
      <Text style={{ fontSize: 16, fontWeight: "700", color: "#1A1A1A" }} numberOfLines={1}>{title}</Text>
      {onSave ? (
        <TouchableOpacity onPress={onSave} disabled={saving}>
          {saving ? <ActivityIndicator size="small" color="#6b1a32" /> : <Text style={{ fontSize: 15, fontWeight: "700", color: "#6b1a32" }}>{saveLabel ?? "Save"}</Text>}
        </TouchableOpacity>
      ) : <View style={{ width: 40 }} />}
    </View>
  );
}
function FieldLabel({ children }: { children: React.ReactNode }) {
  return <Text style={{ fontSize: 12, fontWeight: "600", color: "#8b6e58", marginBottom: 6, textTransform: "uppercase", letterSpacing: 0.5 }}>{children}</Text>;
}
function LabeledInput({ label, ...props }: any) {
  return (
    <View>
      <FieldLabel>{label}</FieldLabel>
      <TextInput placeholderTextColor="#c9b896" {...props}
        style={{ backgroundColor: "#fff", borderRadius: 10, borderWidth: 1, borderColor: "#e8d9c3", paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: "#1A1A1A" }} />
    </View>
  );
}

// ── Edit Catalog Item Modal — full product editor (photo, name, brand, category,
// price, unit, stock); mirrors the web portal. Changes go live for shoppers.
function EditProductModal({ product, storeId, token, onClose, onDone }: {
  product: any; storeId: string; token: string; onClose: () => void; onDone: () => void;
}) {
  const [name,     setName]     = useState("");
  const [brand,    setBrand]    = useState("");
  const [category, setCategory] = useState(PRODUCT_CATEGORIES[0]);
  const [price,    setPrice]    = useState("");
  const [unit,     setUnit]     = useState("");
  const [inStock,  setInStock]  = useState(true);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [uploading,setUploading]= useState(false);
  const [saving,   setSaving]   = useState(false);
  const [loadedId, setLoadedId] = useState<string | null>(null);

  if (product && product.id !== loadedId) {
    setLoadedId(product.id);
    setName(product.name ?? "");
    setBrand(product.brand ?? "");
    setCategory(product.category || PRODUCT_CATEGORIES[0]);
    setPrice(product.price != null ? String(product.price) : "");
    setUnit(product.unit ?? "");
    setInStock(product.in_stock !== false);
    setPhotoUrl(product.photo_url ?? null);
  }

  const { adjust: adjustPhoto, adjustNode: photoAdjustNode } = useAdjustPhoto(1);
  const pickPhoto = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) { Alert.alert("Photo access needed", "Enable photo access in Settings to add a product photo."); return; }
    const result = await ImagePicker.launchImageLibraryAsync({ quality: 0.9 });
    if (result.canceled || !result.assets?.[0]?.uri) return;
    const cropped = await adjustPhoto(result.assets[0].uri);
    if (!cropped?.base64) return;
    setUploading(true);
    try {
      const path = await uploadBase64Image("deal-photos", "products", cropped.base64, cropped.uri);
      setPhotoUrl(supabase.storage.from("deal-photos").getPublicUrl(path).data.publicUrl);
    } catch (e: any) {
      Alert.alert("Upload failed", e.message ?? "Could not upload photo");
    } finally { setUploading(false); }
  };

  const submit = async () => {
    if (!name.trim()) { Alert.alert("Product name required", "Enter a name for this product."); return; }
    if (price.trim() !== "" && Number.isNaN(parseFloat(price))) { Alert.alert("Enter a valid price"); return; }
    setSaving(true);
    try {
      const res = await fetch(`https://livekaart.com/api/business/products/${product.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "X-Store-Id": storeId },
        body: JSON.stringify({
          name: name.trim(), brand: brand.trim() || null, category,
          price: price === "" ? null : parseFloat(price),
          unit: unit.trim() || null, in_stock: inStock, photo_url: photoUrl,
        }),
      });
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        throw new Error(e.error ?? "Update failed");
      }
      onDone();
    } catch (e: any) {
      Alert.alert("Error", e.message ?? "Could not update item");
    } finally { setSaving(false); }
  };

  const inputStyle = { backgroundColor: "#fff", borderRadius: 10, borderWidth: 1, borderColor: "#e8d9c3", paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: "#1A1A1A" } as const;
  const labelStyle = { fontSize: 12, fontWeight: "600" as const, color: "#8b6e58", marginBottom: 6, textTransform: "uppercase" as const, letterSpacing: 0.5 };

  return (
    <Modal visible={!!product} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <SafeAreaView style={{ flex: 1, backgroundColor: "#fdfaf6" }} edges={["top"]}>
          <View style={{
            backgroundColor: "#fff", paddingHorizontal: 16, paddingVertical: 14,
            flexDirection: "row", alignItems: "center", justifyContent: "space-between",
            borderBottomWidth: 1, borderBottomColor: "#e8d9c3",
          }}>
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close" size={24} color="#9e9e9e" />
            </TouchableOpacity>
            <Text style={{ fontSize: 16, fontWeight: "700", color: "#1A1A1A" }} numberOfLines={1}>Edit Product</Text>
            <TouchableOpacity onPress={submit} disabled={saving}>
              {saving ? <ActivityIndicator size="small" color="#6b1a32" />
                : <Text style={{ fontSize: 15, fontWeight: "700", color: "#6b1a32" }}>Save</Text>}
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
            {/* Photo */}
            <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
              {photoUrl ? (
                <Image source={{ uri: photoUrl }} style={{ width: 72, height: 72, borderRadius: 12, backgroundColor: "#f0e6d6" }} contentFit="cover" />
              ) : (
                <View style={{ width: 72, height: 72, borderRadius: 12, backgroundColor: "#faf6ef", borderWidth: 1, borderColor: "#e8d9c3", borderStyle: "dashed", alignItems: "center", justifyContent: "center" }}>
                  <Ionicons name="image-outline" size={24} color="#c9b896" />
                </View>
              )}
              <TouchableOpacity onPress={pickPhoto} disabled={uploading}
                style={{ borderWidth: 1, borderColor: "#6b1a32", borderRadius: 10, paddingHorizontal: 18, paddingVertical: 12 }}>
                {uploading ? <ActivityIndicator size="small" color="#6b1a32" />
                  : <Text style={{ fontSize: 14, fontWeight: "700", color: "#6b1a32" }}>{photoUrl ? "Change Photo" : "Upload Photo"}</Text>}
              </TouchableOpacity>
            </View>

            {/* Name */}
            <View>
              <Text style={labelStyle}>Product Name *</Text>
              <TextInput value={name} onChangeText={setName} placeholder="e.g. Mango Pulp (Kesar)" placeholderTextColor="#c9b896" style={inputStyle} />
            </View>

            {/* Brand */}
            <View>
              <Text style={labelStyle}>Brand</Text>
              <TextInput value={brand} onChangeText={setBrand} placeholder="e.g. Deep (optional)" placeholderTextColor="#c9b896" style={inputStyle} />
            </View>

            {/* Category */}
            <View>
              <Text style={labelStyle}>Category</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {PRODUCT_CATEGORIES.map(c => (
                  <TouchableOpacity key={c} onPress={() => setCategory(c)}
                    style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 20, backgroundColor: category === c ? "#6b1a32" : "#f0ead9" }}>
                    <Text style={{ fontSize: 13, fontWeight: "600", color: category === c ? "#fff" : "#8b6e58" }}>{c}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            {/* Price + Unit */}
            <View style={{ flexDirection: "row", gap: 12 }}>
              <View style={{ flex: 1 }}>
                <Text style={labelStyle}>Price ($) *</Text>
                <TextInput value={price} onChangeText={setPrice} placeholder="9.99" keyboardType="decimal-pad" placeholderTextColor="#c9b896" style={inputStyle} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={labelStyle}>Unit</Text>
                <TextInput value={unit} onChangeText={setUnit} placeholder="30 oz, 10 lb..." placeholderTextColor="#c9b896" style={inputStyle} />
              </View>
            </View>

            {/* Availability */}
            <View>
              <Text style={labelStyle}>Availability</Text>
              <View style={{ flexDirection: "row", gap: 8 }}>
                {[{ v: true, label: "In stock" }, { v: false, label: "Out of stock" }].map(opt => (
                  <TouchableOpacity key={String(opt.v)} onPress={() => setInStock(opt.v)}
                    style={{ paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20, backgroundColor: inStock === opt.v ? "#6b1a32" : "#f0ead9" }}>
                    <Text style={{ fontSize: 13, fontWeight: "600", color: inStock === opt.v ? "#fff" : "#8b6e58" }}>{opt.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            <Text style={{ fontSize: 12, color: "#8b6e58", textAlign: "center", marginTop: 4 }}>
              Changes go live for shoppers immediately.
            </Text>
          </ScrollView>
        </SafeAreaView>
      </KeyboardAvoidingView>
      {photoAdjustNode}
    </Modal>
  );
}

// ── Info tab ──────────────────────────────────────────────────────────────────
function StoreInfoSection({ store, session, onSaved }: { store: any; session: any; onSaved: () => void }) {
  const meta = session?.user?.user_metadata || {};
  const [name,    setName]    = useState(store.name    || "");
  const [address, setAddress] = useState(store.address || "");
  const [city,    setCity]    = useState(store.city    || "");
  const [phone,   setPhone]   = useState(meta.store_phone   || "");
  const [website, setWebsite] = useState(meta.store_website || "");
  const [desc,    setDesc]    = useState(meta.store_desc    || "");
  const [saving,  setSaving]  = useState(false);
  const [delState, setDelState] = useState<"idle" | "confirm" | "sending" | "sent">("idle");
  const [hours, setHours] = useState<any>(meta.store_hours || defaultHours());
  const [logoUrl, setLogoUrl] = useState<string | null>(store.logo_url || null);
  const [logoUploading, setLogoUploading] = useState(false);

  const { adjust: adjustLogo, adjustNode: logoAdjustNode } = useAdjustPhoto(1);
  const pickLogo = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) { Alert.alert("Permission needed", "Allow photo access to change your logo."); return; }
    const res = await ImagePicker.launchImageLibraryAsync({ quality: 0.9 });
    if (res.canceled || !res.assets?.[0]?.uri) return;
    const cropped = await adjustLogo(res.assets[0].uri);
    if (!cropped?.base64) return;
    setLogoUploading(true);
    try {
      const path = await uploadBase64Image("deal-photos", "logos", cropped.base64, cropped.uri);
      setLogoUrl(supabase.storage.from("deal-photos").getPublicUrl(path).data.publicUrl);
    } catch (e: any) {
      Alert.alert("Upload failed", e.message ?? "Could not upload logo.");
    } finally { setLogoUploading(false); }
  };

  const setDay = (day: string, patch: any) => setHours({ ...hours, [day]: { ...(hours[day] || { open: "9:00 AM", close: "9:00 PM", closed: false }), ...patch } });

  const save = async () => {
    if (!name.trim()) { Alert.alert("Store name is required"); return; }
    setSaving(true);
    try {
      await api.businesses.update({ name: name.trim(), address: address.trim(), city: city.trim(), logo_url: logoUrl || undefined }, session!.access_token);
      await supabase.auth.updateUser({ data: { store_phone: phone.trim(), store_website: website.trim(), store_desc: desc.trim(), store_hours: hours } });
      onSaved();
      Alert.alert("Saved", "Store details updated.");
    } catch (e: any) {
      Alert.alert("Error", e.message ?? "Could not save");
    } finally { setSaving(false); }
  };

  const requestDelete = async () => {
    if (delState === "sent" || delState === "sending") return;
    if (delState === "idle") { setDelState("confirm"); return; }
    // second tap confirms
    setDelState("sending");
    try {
      await api.businesses.requestDeletion(session!.access_token);
      setDelState("sent");
    } catch (e: any) {
      setDelState("idle");
      Alert.alert("Error", e.message ?? "Could not send request");
    }
  };

  return (
    <View style={{ paddingHorizontal: 16, gap: 14, marginBottom: 20 }}>
      <View>
        <Text style={{ fontSize: 13, fontWeight: "800", color: "#1A1A1A", marginBottom: 8 }}>Store Logo</Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <View style={{ width: 60, height: 60, borderRadius: 14, backgroundColor: "#f0e6d6", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
            {logoUrl ? <Image source={{ uri: logoUrl }} style={{ width: "100%", height: "100%" }} contentFit="cover" /> : <Ionicons name="storefront" size={26} color="#6b1a32" />}
          </View>
          <TouchableOpacity onPress={pickLogo} disabled={logoUploading}
            style={{ backgroundColor: "#6b1a32", borderRadius: 10, paddingHorizontal: 16, paddingVertical: 11 }}>
            {logoUploading ? <ActivityIndicator size="small" color="#fff" /> : <Text style={{ color: "#fff", fontWeight: "700", fontSize: 13 }}>{logoUrl ? "Change logo" : "Upload logo"}</Text>}
          </TouchableOpacity>
        </View>
      </View>
      <InfoField label="Store Name *" value={name} onChange={setName} />
      <View>
        <Text style={{ fontSize: 13, fontWeight: "600", color: "#1A1A1A", marginBottom: 8 }}>Address</Text>
        <AddressAutocomplete
          value={address}
          onChangeText={setAddress}
          onSelect={(r) => { setAddress(r.address); if (r.city) setCity(r.city); }}
          placeholder="Start typing your address…"
          style={{ backgroundColor: "#F5F5F5", borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: "#1A1A1A", height: 48 } as any}
        />
      </View>
      <View style={{ flexDirection: "row", gap: 12 }}>
        <View style={{ flex: 1 }}><InfoField label="Phone" value={phone} onChange={setPhone} placeholder="(555) 555-5555" keyboardType="phone-pad" /></View>
        <View style={{ flex: 1 }}><InfoField label="Website" value={website} onChange={setWebsite} placeholder="mystore.com" autoCapitalize="none" /></View>
      </View>
      <InfoField label="About the Store" value={desc} onChange={setDesc} placeholder="What makes your store special?" multiline />

      <View>
        <Text style={{ fontSize: 13, fontWeight: "800", color: "#1A1A1A", marginBottom: 10 }}>Store Hours</Text>
        {DAYS.map((day) => {
          const h = hours[day] || { open: "9:00 AM", close: "9:00 PM", closed: false };
          return (
            <View key={day} style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 }}>
              <Text style={{ width: 82, fontSize: 13, fontWeight: "600", color: "#1A1A1A" }}>{day}</Text>
              <TouchableOpacity onPress={() => setDay(day, { closed: !h.closed })} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                <Ionicons name={h.closed ? "checkbox" : "square-outline"} size={16} color="#6b1a32" />
                <Text style={{ fontSize: 12, color: "#8b6e58" }}>Closed</Text>
              </TouchableOpacity>
              {!h.closed && (
                <>
                  <TextInput value={h.open} onChangeText={(t) => setDay(day, { open: t })} placeholder="9:00 AM" placeholderTextColor="#BDBDBD"
                    style={{ flex: 1, backgroundColor: "#F5F5F5", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 8, fontSize: 13, color: "#1A1A1A", textAlign: "center" }} />
                  <Text style={{ fontSize: 12, color: "#8b6e58" }}>to</Text>
                  <TextInput value={h.close} onChangeText={(t) => setDay(day, { close: t })} placeholder="9:00 PM" placeholderTextColor="#BDBDBD"
                    style={{ flex: 1, backgroundColor: "#F5F5F5", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 8, fontSize: 13, color: "#1A1A1A", textAlign: "center" }} />
                </>
              )}
            </View>
          );
        })}
      </View>

      <TouchableOpacity onPress={save} disabled={saving}
        style={{ backgroundColor: "#6b1a32", borderRadius: 12, paddingVertical: 14, alignItems: "center", opacity: saving ? 0.6 : 1 }}>
        {saving ? <ActivityIndicator size="small" color="#FFF" /> : <Text style={{ color: "#FFF", fontWeight: "700", fontSize: 14 }}>Save Store Info</Text>}
      </TouchableOpacity>
      <Text style={{ fontSize: 12, color: "#8b6e58", textAlign: "center" }}>
        Changes appear on your LiveKaart store listing.
      </Text>
      <TouchableOpacity onPress={requestDelete} disabled={delState === "sending" || delState === "sent"}
        style={{ marginTop: 4, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 13, borderRadius: 12, borderWidth: 1, borderColor: delState === "confirm" ? "#7f1d1d" : "#eccdd6", backgroundColor: delState === "confirm" ? "#7f1d1d" : delState === "sent" ? "#eef4e8" : "#fdf4f6" }}>
        <Ionicons name={delState === "sent" ? "checkmark-circle" : "trash-outline"} size={16} color={delState === "confirm" ? "#fff" : delState === "sent" ? "#3d4e2a" : "#b3123f"} />
        <Text style={{ color: delState === "confirm" ? "#fff" : delState === "sent" ? "#3d4e2a" : "#b3123f", fontWeight: "700", fontSize: 14 }}>
          {delState === "sent" ? "Deletion requested" : delState === "sending" ? "Sending…" : delState === "confirm" ? "Tap again to confirm" : "Request store deletion"}
        </Text>
      </TouchableOpacity>
      {delState === "sent" && (
        <Text style={{ fontSize: 12, color: "#3d4e2a", textAlign: "center" }}>Our team will review and remove your store. You'll be notified.</Text>
      )}
      {logoAdjustNode}
    </View>
  );
}

function InfoField({ label, value, onChange, placeholder, multiline, keyboardType, autoCapitalize }: {
  label: string; value: string; onChange: (t: string) => void; placeholder?: string;
  multiline?: boolean; keyboardType?: any; autoCapitalize?: any;
}) {
  return (
    <View>
      <Text style={{ fontSize: 12, fontWeight: "600", color: "#8b6e58", marginBottom: 6, textTransform: "uppercase", letterSpacing: 0.5 }}>{label}</Text>
      <TextInput
        value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor="#c9b896"
        multiline={multiline} keyboardType={keyboardType} autoCapitalize={autoCapitalize}
        style={{
          backgroundColor: "#FFFFFF", borderRadius: 10, borderWidth: 1, borderColor: "#e8d9c3",
          paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: "#1A1A1A",
          height: multiline ? 80 : undefined, textAlignVertical: multiline ? "top" : "center",
        }}
      />
    </View>
  );
}

// ── Analytics tab ─────────────────────────────────────────────────────────────
function AnalyticsSection({ deals, catalogCount }: { deals: Deal[]; catalogCount: number }) {
  const nonEvents = deals.filter((d) => d.category !== "event");
  const live      = nonEvents.filter((d) => d.status === "approved").length;
  const pending   = nonEvents.filter((d) => d.status !== "approved").length;
  const events    = deals.filter((d) => d.category === "event").length;
  const expired   = deals.filter((d) => d.expiry_date && new Date(d.expiry_date) < new Date()).length;

  const weekCounts = [0, 0, 0, 0];
  const now = Date.now();
  for (const d of deals) {
    const age = (now - new Date(d.created_at).getTime()) / (7 * 24 * 60 * 60 * 1000);
    const bucket = Math.floor(age);
    if (bucket >= 0 && bucket < 4) weekCounts[bucket]++;
  }
  const weekLabels = ["3w ago", "2w ago", "Last wk", "This wk"];
  const maxW = Math.max(...weekCounts, 1);

  const catMap: Record<string, number> = {};
  for (const d of deals) if (d.category) catMap[d.category] = (catMap[d.category] ?? 0) + 1;
  const topCats = Object.entries(catMap).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const maxCat = Math.max(...topCats.map((c) => c[1]), 1);

  return (
    <View style={{ paddingHorizontal: 16, gap: 16, marginBottom: 20 }}>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <StatCard value={live}    label="Live Deals"     color="#16a34a" />
        <StatCard value={pending} label="Pending Review" color="#f59e0b" />
      </View>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <StatCard value={events}       label="Events"   color="#7c3aed" />
        <StatCard value={catalogCount} label="Products" color="#2563eb" />
        <StatCard value={expired}      label="Expired"  color="#8b6e58" />
      </View>

      <View style={{ backgroundColor: "#FFFFFF", borderRadius: 14, padding: 18, borderWidth: 1, borderColor: "#e8d9c3" }}>
        <Text style={{ fontSize: 14, fontWeight: "800", color: "#1A1A1A", marginBottom: 14 }}>Posts per week</Text>
        <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 10, height: 90 }}>
          {[3, 2, 1, 0].map((i) => (
            <View key={i} style={{ flex: 1, alignItems: "center", gap: 5, justifyContent: "flex-end" }}>
              <Text style={{ fontSize: 11, fontWeight: "700", color: "#6b1a32" }}>{weekCounts[i] || ""}</Text>
              <View style={{ width: "100%", borderTopLeftRadius: 4, borderTopRightRadius: 4, backgroundColor: i === 0 ? "#6b1a32" : "#f0e6d6", height: Math.max(4, (weekCounts[i] / maxW) * 55) }} />
              <Text style={{ fontSize: 10, color: "#8b6e58" }}>{weekLabels[3 - i]}</Text>
            </View>
          ))}
        </View>
      </View>

      <View style={{ backgroundColor: "#FFFFFF", borderRadius: 14, padding: 18, borderWidth: 1, borderColor: "#e8d9c3" }}>
        <Text style={{ fontSize: 14, fontWeight: "800", color: "#1A1A1A", marginBottom: 14 }}>Top categories</Text>
        {topCats.length === 0 ? (
          <Text style={{ color: "#8b6e58", fontSize: 13 }}>No posts yet.</Text>
        ) : (
          <View style={{ gap: 10 }}>
            {topCats.map(([cat, count]) => (
              <View key={cat} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <Text style={{ fontSize: 12, color: "#757575", width: 90 }} numberOfLines={1}>{cat}</Text>
                <View style={{ flex: 1, height: 8, backgroundColor: "#f0ead9", borderRadius: 4, overflow: "hidden" }}>
                  <View style={{ width: `${(count / maxCat) * 100}%`, height: 8, backgroundColor: "#6b1a32", borderRadius: 4 }} />
                </View>
                <Text style={{ fontSize: 12, fontWeight: "700", color: "#1A1A1A", width: 20, textAlign: "right" }}>{count}</Text>
              </View>
            ))}
          </View>
        )}
      </View>
    </View>
  );
}
