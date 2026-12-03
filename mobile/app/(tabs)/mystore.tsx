/**
 * My Store tab — visible only to store owners (role === "owner")
 * Shows: store stats, live deals list, quick-post, flyer upload
 */
import {
  View, Text, FlatList, TouchableOpacity, RefreshControl,
  ActivityIndicator, Alert, ScrollView, TextInput,
  KeyboardAvoidingView, Platform, Modal,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { Ionicons } from "@expo/vector-icons";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useAuth } from "../../lib/auth";
import { api } from "../../lib/api";

const CATEGORIES = [
  { key: "produce",        label: "Produce" },
  { key: "dairy",          label: "Dairy" },
  { key: "meat",           label: "Meat" },
  { key: "halal_meat",     label: "Halal Meat" },
  { key: "frozen",         label: "Frozen" },
  { key: "bakery",         label: "Bakery" },
  { key: "snacks",         label: "Snacks" },
  { key: "beverages",      label: "Beverages" },
  { key: "breakfast",      label: "Breakfast" },
  { key: "rice_grains",    label: "Rice" },
  { key: "lentils_dal",    label: "Dal" },
  { key: "spices",         label: "Spices" },
  { key: "pasta_noodles",  label: "Pasta" },
  { key: "oils_condiments",label: "Oils" },
  { key: "household",      label: "Household" },
  { key: "bulk",           label: "Bulk" },
  { key: "other",          label: "Other" },
];

function defaultExpiry() {
  const d = new Date();
  d.setDate(d.getDate() + 30);
  return d.toISOString().split("T")[0];
}

// ── Stat card ─────────────────────────────────────────────────────────────────
function StatCard({ value, label, color }: { value: number; label: string; color: string }) {
  return (
    <View style={{ flex: 1, alignItems: "center" }}>
      <Text style={{ fontSize: 26, fontWeight: "900", color }}>{value}</Text>
      <Text style={{ fontSize: 11, color: "#9E9E9E", marginTop: 2 }}>{label}</Text>
    </View>
  );
}

// ── Deal row ──────────────────────────────────────────────────────────────────
function DealRow({ deal, onDelete }: { deal: any; onDelete: () => void }) {
  return (
    <View style={{
      backgroundColor: "#fff", borderRadius: 12, flexDirection: "row",
      alignItems: "center", padding: 12, gap: 12, marginBottom: 10,
      shadowColor: "#000", shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.05, shadowRadius: 4, elevation: 1,
    }}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 14, fontWeight: "700", color: "#1a1a1a" }} numberOfLines={1}>
          {deal.title}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 3 }}>
          <Text style={{ fontSize: 15, fontWeight: "800", color: "#6b1a32" }}>
            {deal.price != null ? `$${Number(deal.price).toFixed(2)}` : "—"}
          </Text>
          <Text style={{ fontSize: 11, color: "#bdbdbd" }}>·</Text>
          <Text style={{ fontSize: 11, color: "#9e9e9e" }}>{deal.category}</Text>
          <Text style={{ fontSize: 11, color: "#bdbdbd" }}>·</Text>
          <Text style={{ fontSize: 11, color: deal.status === "approved" ? "#16a34a" : "#f59e0b" }}>
            {deal.status === "approved" ? "Live" : "Pending"}
          </Text>
        </View>
      </View>
      <TouchableOpacity onPress={onDelete}
        style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: "#fff0f0", alignItems: "center", justifyContent: "center" }}>
        <Ionicons name="trash-outline" size={15} color="#ef4444" />
      </TouchableOpacity>
    </View>
  );
}

// ── Catalog row (products table — what shoppers see on the store page) ───────
function CatalogRow({ product, onEdit }: { product: any; onEdit: () => void }) {
  return (
    <TouchableOpacity onPress={onEdit} style={{
      backgroundColor: "#fff", borderRadius: 12, flexDirection: "row",
      alignItems: "center", padding: 12, gap: 12, marginBottom: 10,
      shadowColor: "#000", shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.05, shadowRadius: 4, elevation: 1,
    }}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 14, fontWeight: "700", color: "#1a1a1a" }} numberOfLines={1}>
          {product.name}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 3 }}>
          <Text style={{ fontSize: 15, fontWeight: "800", color: "#6b1a32" }}>
            {product.price != null ? `$${Number(product.price).toFixed(2)}` : "—"}
          </Text>
          {product.unit ? (
            <>
              <Text style={{ fontSize: 11, color: "#bdbdbd" }}>·</Text>
              <Text style={{ fontSize: 11, color: "#9e9e9e" }}>{product.unit}</Text>
            </>
          ) : null}
          <Text style={{ fontSize: 11, color: "#bdbdbd" }}>·</Text>
          <Text style={{ fontSize: 11, color: product.in_stock === false ? "#f59e0b" : "#16a34a" }}>
            {product.in_stock === false ? "Out of stock" : "In stock"}
          </Text>
        </View>
      </View>
      <Ionicons name="pencil-outline" size={15} color="#9e9e9e" />
    </TouchableOpacity>
  );
}

// ── Main screen ───────────────────────────────────────────────────────────────
export default function MyStoreTab() {
  const { session } = useAuth();
  const queryClient = useQueryClient();

  const [showPost, setShowPost]     = useState(false);
  const [showUpload, setShowUpload] = useState(false);
  const [editProduct, setEditProduct] = useState<any>(null);

  const { data: store } = useQuery({
    queryKey: ["owner-store"],
    queryFn: () => api.businesses.getMine(session!.access_token),
    enabled: !!session,
  });

  const { data: catalog } = useQuery({
    queryKey: ["owner-catalog", store?.id],
    queryFn: async () => {
      // Authenticated route: includes out-of-stock items, unlike the public one
      const res = await fetch("https://livekaart.com/api/business/products", {
        headers: { Authorization: `Bearer ${session!.access_token}`, "X-Store-Id": store!.id },
      });
      return res.ok ? res.json() : [];
    },
    enabled: !!store?.id && !!session,
  });

  const { data: deals, isLoading, refetch, isRefetching } = useQuery({
    queryKey: ["owner-deals"],
    queryFn: async () => {
      const biz = await api.businesses.getMine(session!.access_token);
      return api.deals.list({ business_id: biz.id });
    },
    enabled: !!session,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.deals.delete(id, session!.access_token),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["owner-deals"] }),
  });

  const handleDelete = (deal: any) => {
    Alert.alert("Delete Deal", `Remove "${deal.title}"?`, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => deleteMutation.mutate(deal.id) },
    ]);
  };

  const active  = deals?.filter(d => d.status === "approved").length ?? 0;
  const pending = deals?.filter(d => d.status !== "approved").length ?? 0;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f8f8f8" }} edges={["top"]}>
      {/* Header */}
      <View style={{
        backgroundColor: "#fff", paddingHorizontal: 16,
        paddingTop: 8, paddingBottom: 14,
        borderBottomWidth: 1, borderBottomColor: "#ebebeb",
      }}>
        <Text style={{ fontSize: 20, fontWeight: "800", color: "#1a1a1a" }}>
          {store?.name ?? "My Store"}
        </Text>
        <Text style={{ fontSize: 13, color: "#9e9e9e", marginTop: 2 }}>Owner Dashboard</Text>
      </View>

      <FlatList
        data={deals ?? []}
        keyExtractor={d => d.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 16, paddingBottom: 100 }}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor="#6b1a32" colors={["#6b1a32"]} />}
        ListHeaderComponent={
          <>
            {/* Stats */}
            <View style={{
              backgroundColor: "#fff", borderRadius: 14, padding: 16,
              flexDirection: "row", marginBottom: 16,
              shadowColor: "#000", shadowOffset: { width: 0, height: 2 },
              shadowOpacity: 0.05, shadowRadius: 6, elevation: 2,
            }}>
              <StatCard value={deals?.length ?? 0} label="Total Deals" color="#6b1a32" />
              <View style={{ width: 1, backgroundColor: "#ebebeb" }} />
              <StatCard value={active}  label="Live Now"  color="#16a34a" />
              <View style={{ width: 1, backgroundColor: "#ebebeb" }} />
              <StatCard value={pending} label="Pending"   color="#f59e0b" />
            </View>

            {/* Action buttons */}
            <View style={{ flexDirection: "row", gap: 10, marginBottom: 20 }}>
              <TouchableOpacity onPress={() => setShowUpload(true)} style={{
                flex: 1, backgroundColor: "#1a1a1a", borderRadius: 12,
                paddingVertical: 14, alignItems: "center", flexDirection: "row",
                justifyContent: "center", gap: 8,
              }}>
                <Ionicons name="camera-outline" size={18} color="#6b1a32" />
                <Text style={{ color: "#fff", fontWeight: "700", fontSize: 14 }}>Scan Flyer</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setShowPost(true)} style={{
                flex: 1, backgroundColor: "#6b1a32", borderRadius: 12,
                paddingVertical: 14, alignItems: "center", flexDirection: "row",
                justifyContent: "center", gap: 8,
              }}>
                <Ionicons name="add" size={18} color="#fff" />
                <Text style={{ color: "#fff", fontWeight: "700", fontSize: 14 }}>Add Deal</Text>
              </TouchableOpacity>
            </View>

            <Text style={{ fontSize: 15, fontWeight: "700", color: "#1a1a1a", marginBottom: 10 }}>
              Your Deals ({deals?.length ?? 0})
            </Text>
          </>
        }
        renderItem={({ item }) => (
          <DealRow deal={item} onDelete={() => handleDelete(item)} />
        )}
        ListEmptyComponent={
          !isLoading ? (
            <View style={{ alignItems: "center", padding: 40 }}>
              <Ionicons name="pricetag-outline" size={48} color="#ebebeb" />
              <Text style={{ color: "#9e9e9e", marginTop: 12, fontSize: 14 }}>
                No deals yet. Scan a flyer or add one manually.
              </Text>
            </View>
          ) : (
            <ActivityIndicator color="#6b1a32" style={{ marginTop: 40 }} />
          )
        }
        ListFooterComponent={
          catalog?.length ? (
            <>
              <Text style={{ fontSize: 15, fontWeight: "700", color: "#1a1a1a", marginBottom: 10, marginTop: 16 }}>
                Store Catalog ({catalog.length})
              </Text>
              {catalog.map((p: any) => (
                <CatalogRow key={p.id} product={p} onEdit={() => setEditProduct(p)} />
              ))}
            </>
          ) : null
        }
      />

      {/* Modals */}
      <PostDealModal
        visible={showPost}
        onClose={() => setShowPost(false)}
        token={session?.access_token ?? ""}
        storeId={store?.id ?? ""}
        onDone={() => {
          setShowPost(false);
          queryClient.invalidateQueries({ queryKey: ["owner-deals"] });
        }}
      />
      <ScanFlyerModal
        visible={showUpload}
        onClose={() => setShowUpload(false)}
        token={session?.access_token ?? ""}
        storeId={store?.id ?? ""}
        onDone={(count) => {
          setShowUpload(false);
          queryClient.invalidateQueries({ queryKey: ["owner-deals"] });
          Alert.alert("Published!", `${count} deals are now live.`);
        }}
      />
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
    </SafeAreaView>
  );
}

// ── Edit Catalog Item Modal ───────────────────────────────────────────────────
function EditProductModal({ product, storeId, token, onClose, onDone }: {
  product: any; storeId: string; token: string; onClose: () => void; onDone: () => void;
}) {
  const [price,   setPrice]   = useState("");
  const [inStock, setInStock] = useState(true);
  const [saving,  setSaving]  = useState(false);
  const [loadedId, setLoadedId] = useState<string | null>(null);

  if (product && product.id !== loadedId) {
    setLoadedId(product.id);
    setPrice(product.price != null ? String(product.price) : "");
    setInStock(product.in_stock !== false);
  }

  const submit = async () => {
    setSaving(true);
    try {
      const res = await fetch(`https://livekaart.com/api/business/products/${product.id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          "X-Store-Id": storeId,
        },
        body: JSON.stringify({ price: price === "" ? null : parseFloat(price), in_stock: inStock }),
      });
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        throw new Error(e.error ?? "Update failed");
      }
      onDone();
    } catch (e: any) {
      Alert.alert("Error", e.message ?? "Could not update item");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={!!product} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <SafeAreaView style={{ flex: 1, backgroundColor: "#f8f8f8" }} edges={["top"]}>
          <View style={{
            backgroundColor: "#fff", paddingHorizontal: 16, paddingVertical: 14,
            flexDirection: "row", alignItems: "center", justifyContent: "space-between",
            borderBottomWidth: 1, borderBottomColor: "#ebebeb",
          }}>
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close" size={24} color="#9e9e9e" />
            </TouchableOpacity>
            <Text style={{ fontSize: 16, fontWeight: "700", color: "#1a1a1a" }} numberOfLines={1}>
              {product?.name ?? "Edit Item"}
            </Text>
            <TouchableOpacity onPress={submit} disabled={saving}>
              {saving
                ? <ActivityIndicator size="small" color="#6b1a32" />
                : <Text style={{ fontSize: 15, fontWeight: "700", color: "#6b1a32" }}>Save</Text>
              }
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }} keyboardShouldPersistTaps="handled">
            <Field label="Price ($)">
              <TextInput value={price} onChangeText={setPrice} placeholder="9.99"
                style={INPUT} keyboardType="decimal-pad" placeholderTextColor="#bdbdbd" />
            </Field>
            <Field label="Availability">
              <View style={{ flexDirection: "row", gap: 8 }}>
                {[{ v: true, label: "In stock" }, { v: false, label: "Out of stock" }].map(opt => (
                  <TouchableOpacity key={String(opt.v)} onPress={() => setInStock(opt.v)}
                    style={{
                      paddingHorizontal: 14, paddingVertical: 9, borderRadius: 20,
                      backgroundColor: inStock === opt.v ? "#6b1a32" : "#f0f0f0",
                    }}>
                    <Text style={{ fontSize: 13, fontWeight: "600", color: inStock === opt.v ? "#fff" : "#757575" }}>
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </Field>
          </ScrollView>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// ── Post Single Deal Modal ────────────────────────────────────────────────────
function PostDealModal({ visible, onClose, token, storeId, onDone }: {
  visible: boolean; onClose: () => void; token: string; storeId: string; onDone: () => void;
}) {
  const [title,    setTitle]    = useState("");
  const [price,    setPrice]    = useState("");
  const [category, setCategory] = useState("produce");
  const [expiry,   setExpiry]   = useState(defaultExpiry());
  const [saving,   setSaving]   = useState(false);

  const submit = async () => {
    if (!title.trim()) { Alert.alert("Enter a product name"); return; }
    setSaving(true);
    try {
      const form = new FormData();
      form.append("title", title.trim());
      form.append("category", category);
      form.append("expiry_date", expiry);
      if (storeId) form.append("business_id", storeId);
      if (price) form.append("price", price);
      await api.deals.create(form, token);
      setTitle(""); setPrice(""); setCategory("produce"); setExpiry(defaultExpiry());
      onDone();
    } catch (e: any) {
      Alert.alert("Error", e.message ?? "Could not post deal");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <SafeAreaView style={{ flex: 1, backgroundColor: "#f8f8f8" }} edges={["top"]}>
          {/* Header */}
          <View style={{
            backgroundColor: "#fff", paddingHorizontal: 16, paddingVertical: 14,
            flexDirection: "row", alignItems: "center", justifyContent: "space-between",
            borderBottomWidth: 1, borderBottomColor: "#ebebeb",
          }}>
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close" size={24} color="#9e9e9e" />
            </TouchableOpacity>
            <Text style={{ fontSize: 16, fontWeight: "700", color: "#1a1a1a" }}>Add Deal</Text>
            <TouchableOpacity onPress={submit} disabled={saving}>
              {saving
                ? <ActivityIndicator size="small" color="#6b1a32" />
                : <Text style={{ fontSize: 15, fontWeight: "700", color: "#6b1a32" }}>Post</Text>
              }
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }} keyboardShouldPersistTaps="handled">
            <Field label="Product Name *">
              <TextInput value={title} onChangeText={setTitle} placeholder="e.g. Basmati Rice 20lb"
                style={INPUT} placeholderTextColor="#bdbdbd" />
            </Field>
            <View style={{ flexDirection: "row", gap: 12 }}>
              <View style={{ flex: 1 }}>
                <Field label="Price ($)">
                  <TextInput value={price} onChangeText={setPrice} placeholder="9.99"
                    style={INPUT} keyboardType="decimal-pad" placeholderTextColor="#bdbdbd" />
                </Field>
              </View>
              <View style={{ flex: 1 }}>
                <Field label="Valid Until">
                  <TextInput value={expiry} onChangeText={setExpiry} placeholder="YYYY-MM-DD"
                    style={INPUT} placeholderTextColor="#bdbdbd" />
                </Field>
              </View>
            </View>
            <Field label="Category">
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={{ flexDirection: "row", gap: 6, paddingVertical: 4 }}>
                  {CATEGORIES.map(c => (
                    <TouchableOpacity key={c.key} onPress={() => setCategory(c.key)}
                      style={{
                        paddingHorizontal: 12, paddingVertical: 7, borderRadius: 20,
                        backgroundColor: category === c.key ? "#6b1a32" : "#f0f0f0",
                      }}>
                      <Text style={{ fontSize: 13, fontWeight: "600", color: category === c.key ? "#fff" : "#757575" }}>
                        {c.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </ScrollView>
            </Field>
          </ScrollView>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// ── Scan Flyer Modal ──────────────────────────────────────────────────────────
function ScanFlyerModal({ visible, onClose, token, storeId, onDone }: {
  visible: boolean; onClose: () => void; token: string; storeId: string; onDone: (count: number) => void;
}) {
  const [step,    setStep]    = useState<"pick" | "scanning" | "review">("pick");
  const [items,   setItems]   = useState<any[]>([]);
  const [saving,  setSaving]  = useState(false);
  const [photoUri, setPhotoUri] = useState<string | null>(null);

  const pick = async (fromCamera: boolean) => {
    const result = fromCamera
      ? await ImagePicker.launchCameraAsync({ quality: 0.85 })
      : await ImagePicker.launchImageLibraryAsync({ quality: 0.85 });
    if (result.canceled) return;
    const uri = result.assets[0].uri;
    setPhotoUri(uri);
    await scan(uri);
  };

  const scan = async (uri: string) => {
    setStep("scanning");
    try {
      // Upload photo first, then parse
      const ext  = uri.split(".").pop()?.toLowerCase() ?? "jpg";
      const mime = ext === "png" ? "image/png" : "image/jpeg";
      const form = new FormData();
      form.append("file", { uri, name: `flyer.${ext}`, type: mime } as any);

      // Use existing parse-photo endpoint (multipart) for mobile
      const parsed = await api.deals.parsePhoto(form, token);
      const rows = parsed.map((p: any, i: number) => ({
        ...p,
        _key: String(i),
        expiry_date: defaultExpiry(),
        _keep: true,
      }));
      setItems(rows);
      setStep("review");
    } catch (e: any) {
      Alert.alert("Scan failed", e.message ?? "Try a clearer photo");
      setStep("pick");
    }
  };

  const toggle = (key: string) =>
    setItems(prev => prev.map(it => it._key === key ? { ...it, _keep: !it._keep } : it));

  const publish = async () => {
    const kept = items.filter(it => it._keep && it.title?.trim());
    if (!kept.length) { Alert.alert("Select at least one deal"); return; }
    setSaving(true);
    try {
      const result = await api.deals.batchUpsert(
        kept.map(it => ({
          title: it.title.trim(),
          price: it.price ?? null,
          category: it.category || "other",
          description: it.description ?? null,
          expiry_date: it.expiry_date,
        })),
        token,
        storeId || undefined,
      );
      reset();
      onDone(result.created);
    } catch (e: any) {
      Alert.alert("Error", e.message ?? "Could not publish");
    } finally {
      setSaving(false);
    }
  };

  const reset = () => { setStep("pick"); setItems([]); setPhotoUri(null); };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => { reset(); onClose(); }}>
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f8f8f8" }} edges={["top"]}>
        {/* Header */}
        <View style={{
          backgroundColor: "#fff", paddingHorizontal: 16, paddingVertical: 14,
          flexDirection: "row", alignItems: "center", justifyContent: "space-between",
          borderBottomWidth: 1, borderBottomColor: "#ebebeb",
        }}>
          <TouchableOpacity onPress={() => { reset(); onClose(); }}>
            <Ionicons name="close" size={24} color="#9e9e9e" />
          </TouchableOpacity>
          <Text style={{ fontSize: 16, fontWeight: "700", color: "#1a1a1a" }}>Scan Flyer</Text>
          {step === "review"
            ? <TouchableOpacity onPress={publish} disabled={saving}>
                {saving
                  ? <ActivityIndicator size="small" color="#6b1a32" />
                  : <Text style={{ fontSize: 15, fontWeight: "700", color: "#6b1a32" }}>
                      Publish {items.filter(i => i._keep).length}
                    </Text>
                }
              </TouchableOpacity>
            : <View style={{ width: 40 }} />
          }
        </View>

        {/* Pick photo */}
        {step === "pick" && (
          <View style={{ flex: 1, padding: 24, gap: 14, justifyContent: "center" }}>
            <TouchableOpacity onPress={() => pick(true)} style={{
              backgroundColor: "#1a1a1a", borderRadius: 16, padding: 28,
              alignItems: "center", gap: 10,
            }}>
              <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: "#6b1a32", alignItems: "center", justifyContent: "center" }}>
                <Ionicons name="camera" size={32} color="#fff" />
              </View>
              <Text style={{ color: "#fff", fontWeight: "800", fontSize: 17 }}>Take Photo of Flyer</Text>
              <Text style={{ color: "rgba(255,255,255,0.5)", fontSize: 13, textAlign: "center" }}>
                Point at any store circular, price sheet or weekly ad
              </Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => pick(false)} style={{
              backgroundColor: "#fff", borderRadius: 16, padding: 18,
              alignItems: "center", flexDirection: "row", justifyContent: "center",
              gap: 8, borderWidth: 1, borderColor: "#ebebeb",
            }}>
              <Ionicons name="images-outline" size={18} color="#9e9e9e" />
              <Text style={{ color: "#757575", fontWeight: "600", fontSize: 14 }}>Choose from Gallery</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Scanning */}
        {step === "scanning" && (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 16 }}>
            {photoUri && (
              <Image source={{ uri: photoUri }} style={{ width: 200, height: 150, borderRadius: 12 }} contentFit="cover" />
            )}
            <ActivityIndicator size="large" color="#6b1a32" />
            <Text style={{ fontSize: 16, fontWeight: "600", color: "#1a1a1a" }}>AI is reading every deal...</Text>
            <Text style={{ fontSize: 13, color: "#9e9e9e" }}>Takes 10–20 seconds</Text>
          </View>
        )}

        {/* Review */}
        {step === "review" && (
          <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
            <View style={{
              backgroundColor: "#fff3ee", borderRadius: 10, padding: 12, marginBottom: 14,
              flexDirection: "row", alignItems: "center", gap: 8,
            }}>
              <Ionicons name="information-circle-outline" size={16} color="#6b1a32" />
              <Text style={{ fontSize: 13, color: "#6b1a32", flex: 1 }}>
                {items.length} deals found. Uncheck any you don't want, then tap Publish.
              </Text>
            </View>
            {items.map(item => (
              <TouchableOpacity key={item._key} onPress={() => toggle(item._key)}
                style={{
                  backgroundColor: "#fff", borderRadius: 12, padding: 14, marginBottom: 8,
                  flexDirection: "row", alignItems: "center", gap: 12, opacity: item._keep ? 1 : 0.45,
                  shadowColor: "#000", shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.04, shadowRadius: 4, elevation: 1,
                }}>
                <View style={{
                  width: 22, height: 22, borderRadius: 6, borderWidth: 2,
                  borderColor: item._keep ? "#6b1a32" : "#e0e0e0",
                  backgroundColor: item._keep ? "#6b1a32" : "transparent",
                  alignItems: "center", justifyContent: "center",
                }}>
                  {item._keep && <Ionicons name="checkmark" size={13} color="#fff" />}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 14, fontWeight: "700", color: "#1a1a1a" }} numberOfLines={1}>
                    {item.title}
                  </Text>
                  <View style={{ flexDirection: "row", gap: 8, marginTop: 2 }}>
                    {item.price != null && (
                      <Text style={{ fontSize: 14, fontWeight: "800", color: "#6b1a32" }}>
                        ${Number(item.price).toFixed(2)}
                      </Text>
                    )}
                    <Text style={{ fontSize: 12, color: "#9e9e9e" }}>{item.category}</Text>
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

// ── Helpers ───────────────────────────────────────────────────────────────────
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View>
      <Text style={{ fontSize: 12, fontWeight: "600", color: "#9e9e9e", marginBottom: 6, textTransform: "uppercase", letterSpacing: 0.5 }}>
        {label}
      </Text>
      {children}
    </View>
  );
}

const INPUT: any = {
  backgroundColor: "#fff", borderRadius: 10, borderWidth: 1, borderColor: "#ebebeb",
  paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: "#1a1a1a",
};
