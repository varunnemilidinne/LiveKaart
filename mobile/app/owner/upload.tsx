import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../../lib/auth";
import { api, ParsedItem, UpsertItem } from "../../lib/api";

const CATEGORIES = [
  { key: "rice_grains", label: "Rice & Grains" },
  { key: "lentils_dal", label: "Dal" },
  { key: "produce",     label: "Produce" },
  { key: "spices",      label: "Spices" },
  { key: "halal_meat",  label: "Halal Meat" },
  { key: "frozen",      label: "Frozen" },
  { key: "dairy",       label: "Dairy" },
  { key: "snacks",      label: "Snacks" },
  { key: "beverages",   label: "Beverages" },
  { key: "other",       label: "Other" },
];

function defaultExpiry() {
  const d = new Date();
  d.setDate(d.getDate() + 7);
  return d.toISOString().split("T")[0];
}

interface ReviewItem extends ParsedItem {
  _key: string;
  expiry_date: string;
}

export default function UploadScreen() {
  const router = useRouter();
  const { session } = useAuth();
  const queryClient = useQueryClient();

  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [items, setItems] = useState<ReviewItem[]>([]);

  const requestAndLaunchCamera = async () => {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== "granted") {
      Alert.alert("Camera permission needed", "Allow camera access in Settings to take photos.");
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ["images"],
      quality: 0.85,
      allowsEditing: false,
    });
    if (!result.canceled) {
      setPhotoUri(result.assets[0].uri);
      setItems([]);
    }
  };

  const pickFromGallery = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== "granted") {
      Alert.alert("Photos permission needed", "Allow photo access in Settings.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.85,
    });
    if (!result.canceled) {
      setPhotoUri(result.assets[0].uri);
      setItems([]);
    }
  };

  const extractWithAI = async () => {
    if (!photoUri || !session) return;
    setParsing(true);
    try {
      const form = new FormData();
      const ext = photoUri.split(".").pop()?.toLowerCase() ?? "jpg";
      const mime = ext === "png" ? "image/png" : "image/jpeg";
      form.append("file", { uri: photoUri, name: `price-list.${ext}`, type: mime } as any);

      const parsed = await api.deals.parsePhoto(form, session.access_token);
      if (parsed.length === 0) {
        Alert.alert(
          "Nothing found",
          "The AI couldn't find prices in this photo. Try better lighting or move closer to the list."
        );
        return;
      }
      setItems(
        parsed.map((p, i) => ({
          ...p,
          _key: `${i}-${Date.now()}`,
          expiry_date: defaultExpiry(),
        }))
      );
    } catch (e: any) {
      Alert.alert("Extraction failed", e.message ?? "Please try again.");
    } finally {
      setParsing(false);
    }
  };

  const addRow = () => {
    setItems((prev) => [
      ...prev,
      {
        _key: `m-${Date.now()}`,
        title: "",
        price: null,
        category: "other",
        description: null,
        expiry_date: defaultExpiry(),
      },
    ]);
  };

  const updateItem = (key: string, patch: Partial<ReviewItem>) =>
    setItems((prev) => prev.map((it) => (it._key === key ? { ...it, ...patch } : it)));

  const removeItem = (key: string) =>
    setItems((prev) => prev.filter((it) => it._key !== key));

  const publishAll = async () => {
    const valid = items.filter((it) => it.title.trim().length > 0);
    if (valid.length === 0) {
      Alert.alert("Nothing to publish", "Add at least one item with a name.");
      return;
    }
    if (!session) return;
    setSaving(true);
    try {
      const payload: UpsertItem[] = valid.map((it) => ({
        title: it.title.trim(),
        price: it.price,
        category: it.category,
        description: it.description,
        expiry_date: it.expiry_date,
      }));
      const result = await api.deals.batchUpsert(payload, session.access_token);
      await queryClient.invalidateQueries({ queryKey: ["owner-deals"] });
      Alert.alert(
        "Done!",
        `${result.created} new item${result.created !== 1 ? "s" : ""} added · ${result.updated} price${result.updated !== 1 ? "s" : ""} updated`,
        [{ text: "OK", onPress: () => router.back() }]
      );
    } catch (e: any) {
      Alert.alert("Error", e.message ?? "Could not publish. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#fdfaf6" }} edges={["top"]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        {/* Header */}
        <View
          style={{
            backgroundColor: "#FFFFFF",
            paddingHorizontal: 16,
            paddingTop: 8,
            paddingBottom: 14,
            borderBottomWidth: 1,
            borderBottomColor: "#e8d9c3",
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
          }}
        >
          <TouchableOpacity onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={24} color="#1A1A1A" />
          </TouchableOpacity>
          <Text style={{ flex: 1, fontSize: 20, fontWeight: "800", color: "#1A1A1A" }}>
            Update Prices
          </Text>
          {items.length > 0 && (
            <TouchableOpacity
              onPress={publishAll}
              disabled={saving}
              style={{
                backgroundColor: "#6b1a32",
                borderRadius: 10,
                paddingHorizontal: 16,
                paddingVertical: 8,
                minWidth: 90,
                alignItems: "center",
              }}
            >
              {saving ? (
                <ActivityIndicator size="small" color="#FFF" />
              ) : (
                <Text style={{ color: "#FFF", fontWeight: "700", fontSize: 14 }}>
                  Publish {items.length}
                </Text>
              )}
            </TouchableOpacity>
          )}
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
        >
          {/* Camera card */}
          {!photoUri ? (
            <View
              style={{
                backgroundColor: "#FFFFFF",
                borderRadius: 20,
                overflow: "hidden",
                shadowColor: "#000",
                shadowOffset: { width: 0, height: 2 },
                shadowOpacity: 0.06,
                shadowRadius: 8,
                elevation: 3,
                marginBottom: 16,
              }}
            >
              {/* Big camera button */}
              <TouchableOpacity
                onPress={requestAndLaunchCamera}
                activeOpacity={0.85}
                style={{
                  backgroundColor: "#1A1A1A",
                  padding: 36,
                  alignItems: "center",
                  gap: 12,
                }}
              >
                <View
                  style={{
                    width: 80,
                    height: 80,
                    borderRadius: 40,
                    backgroundColor: "#6b1a32",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Ionicons name="camera" size={40} color="#FFF" />
                </View>
                <Text style={{ fontSize: 20, fontWeight: "800", color: "#FFFFFF" }}>
                  Take a Photo
                </Text>
                <Text style={{ fontSize: 14, color: "rgba(255,255,255,0.6)", textAlign: "center" }}>
                  Point your camera at your price list,{"\n"}handwritten sheet, or whiteboard
                </Text>
              </TouchableOpacity>

              {/* Gallery option */}
              <TouchableOpacity
                onPress={pickFromGallery}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                  paddingVertical: 16,
                  borderTopWidth: 1,
                  borderTopColor: "#F0F0F0",
                }}
              >
                <Ionicons name="images-outline" size={18} color="#9E9E9E" />
                <Text style={{ fontSize: 14, color: "#9E9E9E", fontWeight: "500" }}>
                  Or pick from gallery
                </Text>
              </TouchableOpacity>
            </View>
          ) : (
            /* Photo preview + retake */
            <View style={{ marginBottom: 16 }}>
              <Image
                source={{ uri: photoUri }}
                style={{ width: "100%", height: 220, borderRadius: 16, backgroundColor: "#F0F0F0" }}
                contentFit="cover"
              />
              <View style={{ flexDirection: "row", gap: 10, marginTop: 10 }}>
                <TouchableOpacity
                  onPress={requestAndLaunchCamera}
                  style={{
                    flex: 1,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                    backgroundColor: "#FFFFFF",
                    borderRadius: 12,
                    paddingVertical: 12,
                    borderWidth: 1,
                    borderColor: "#e8d9c3",
                  }}
                >
                  <Ionicons name="camera-outline" size={16} color="#9E9E9E" />
                  <Text style={{ fontSize: 14, color: "#9E9E9E", fontWeight: "600" }}>Retake</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={extractWithAI}
                  disabled={parsing}
                  style={{
                    flex: 2,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 8,
                    backgroundColor: "#6b1a32",
                    borderRadius: 12,
                    paddingVertical: 12,
                  }}
                >
                  {parsing ? (
                    <>
                      <ActivityIndicator size="small" color="#FFF" />
                      <Text style={{ color: "#FFF", fontWeight: "700", fontSize: 14 }}>
                        Reading prices...
                      </Text>
                    </>
                  ) : (
                    <>
                      <Ionicons name="sparkles" size={16} color="#FFF" />
                      <Text style={{ color: "#FFF", fontWeight: "700", fontSize: 14 }}>
                        {items.length > 0 ? "Re-extract" : "Extract Prices"}
                      </Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          )}

          {/* Review list */}
          {items.length > 0 && (
            <>
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginBottom: 10,
                }}
              >
                <Text style={{ fontSize: 15, fontWeight: "700", color: "#1A1A1A" }}>
                  Review & edit ({items.length})
                </Text>
                <TouchableOpacity onPress={addRow}>
                  <Text style={{ fontSize: 13, color: "#6b1a32", fontWeight: "600" }}>+ Add row</Text>
                </TouchableOpacity>
              </View>

              {items.map((item) => (
                <ReviewRow
                  key={item._key}
                  item={item}
                  onChange={(patch) => updateItem(item._key, patch)}
                  onDelete={() => removeItem(item._key)}
                />
              ))}

              <TouchableOpacity onPress={addRow} style={{ alignItems: "center", paddingVertical: 12 }}>
                <Text style={{ fontSize: 13, color: "#6b1a32", fontWeight: "600" }}>
                  + Add another item
                </Text>
              </TouchableOpacity>
            </>
          )}

          {/* Manual-only (no photo yet) */}
          {!photoUri && (
            <TouchableOpacity
              onPress={addRow}
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
                paddingVertical: 16,
              }}
            >
              <Ionicons name="pencil-outline" size={16} color="#BDBDBD" />
              <Text style={{ fontSize: 14, color: "#BDBDBD", fontWeight: "500" }}>
                Skip photo — type prices manually
              </Text>
            </TouchableOpacity>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function ReviewRow({
  item,
  onChange,
  onDelete,
}: {
  item: ReviewItem;
  onChange: (patch: Partial<ReviewItem>) => void;
  onDelete: () => void;
}) {
  return (
    <View
      style={{
        backgroundColor: "#FFFFFF",
        borderRadius: 14,
        padding: 14,
        marginBottom: 10,
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.04,
        shadowRadius: 4,
        elevation: 1,
      }}
    >
      {/* Title + delete */}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10 }}>
        <TextInput
          style={{
            flex: 1,
            fontSize: 14,
            fontWeight: "600",
            color: "#1A1A1A",
            borderBottomWidth: 1,
            borderBottomColor: "#e8d9c3",
            paddingBottom: 4,
          }}
          value={item.title}
          onChangeText={(v) => onChange({ title: v })}
          placeholder="Product name"
          placeholderTextColor="#BDBDBD"
        />
        <TouchableOpacity onPress={onDelete} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Ionicons name="close-circle" size={20} color="#BDBDBD" />
        </TouchableOpacity>
      </View>

      {/* Price + Expiry */}
      <View style={{ flexDirection: "row", gap: 10, marginBottom: 10 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 11, color: "#9E9E9E", marginBottom: 4 }}>Price ($)</Text>
          <TextInput
            style={{
              backgroundColor: "#fdfaf6",
              borderRadius: 8,
              paddingHorizontal: 10,
              paddingVertical: 8,
              fontSize: 16,
              fontWeight: "800",
              color: "#6b1a32",
            }}
            value={item.price !== null ? String(item.price) : ""}
            onChangeText={(v) => {
              const n = parseFloat(v);
              onChange({ price: isNaN(n) ? null : n });
            }}
            placeholder="0.00"
            placeholderTextColor="#BDBDBD"
            keyboardType="decimal-pad"
          />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 11, color: "#9E9E9E", marginBottom: 4 }}>Valid until</Text>
          <TextInput
            style={{
              backgroundColor: "#fdfaf6",
              borderRadius: 8,
              paddingHorizontal: 10,
              paddingVertical: 8,
              fontSize: 13,
              color: "#1A1A1A",
            }}
            value={item.expiry_date}
            onChangeText={(v) => onChange({ expiry_date: v })}
            placeholder="YYYY-MM-DD"
            placeholderTextColor="#BDBDBD"
          />
        </View>
      </View>

      {/* Category chips */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={{ flexDirection: "row", gap: 6 }}>
          {CATEGORIES.map((cat) => (
            <TouchableOpacity
              key={cat.key}
              onPress={() => onChange({ category: cat.key })}
              style={{
                backgroundColor: item.category === cat.key ? "#6b1a32" : "#F5F5F5",
                borderRadius: 20,
                paddingHorizontal: 10,
                paddingVertical: 5,
              }}
            >
              <Text
                style={{
                  fontSize: 11,
                  fontWeight: "600",
                  color: item.category === cat.key ? "#FFF" : "#9E9E9E",
                }}
              >
                {cat.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}
