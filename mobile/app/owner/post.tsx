import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Alert,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { useRouter, useLocalSearchParams } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { supabase } from "../../lib/supabase";
import { useAdjustPhoto } from "../../components/AdjustPhotoModal";
import { uploadBase64Image } from "../../lib/imageUpload";

const CATEGORIES = ["Vegetables", "Fruits", "Dairy", "Spices", "Rice & Grains", "Snacks", "Beverages", "Other"];

// Default end: 30 days from now
function defaultExpiry() {
  const d = new Date();
  d.setDate(d.getDate() + 30);
  return d.toISOString().split("T")[0];
}
function todayStr() {
  return new Date().toISOString().split("T")[0];
}

export default function PostDealScreen() {
  const router = useRouter();
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const { type } = useLocalSearchParams<{ type?: string }>();
  const isEvent = type === "event";

  const [title, setTitle] = useState("");
  const [price, setPrice] = useState("");
  const [category, setCategory] = useState(isEvent ? "event" : "Other");
  const [description, setDescription] = useState("");
  const [startDate, setStartDate] = useState(todayStr());
  const [startTime, setStartTime] = useState("10:00");
  const [endDate, setEndDate] = useState(defaultExpiry());
  const [endTime, setEndTime] = useState("21:00");
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [photoBase64, setPhotoBase64] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const { adjust: adjustPhoto, adjustNode: photoAdjustNode } = useAdjustPhoto(4 / 3);

  const pickPhoto = async (fromCamera: boolean) => {
    const perm = fromCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (perm.status !== "granted") {
      Alert.alert("Permission needed", fromCamera ? "Allow camera access in Settings." : "Allow photo access in Settings.");
      return;
    }
    const result = fromCamera
      ? await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.9 })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.9 });
    if (result.canceled || !result.assets?.[0]?.uri) return;
    const cropped = await adjustPhoto(result.assets[0].uri);
    if (cropped?.uri) { setPhotoUri(cropped.uri); setPhotoBase64(cropped.base64 ?? null); }
  };

  const uploadPhotoToStorage = async (): Promise<string | null> => {
    if (!photoUri) return null;
    setUploading(true);
    try {
      // Upload via base64 bytes — the reliable path on React Native (fetch().blob()
      // fails with an ArrayBuffer error on device).
      if (photoBase64) {
        const path = await uploadBase64Image("deal-photos", "deals", photoBase64, photoUri);
        return supabase.storage.from("deal-photos").getPublicUrl(path).data.publicUrl;
      }
      const ext = photoUri.split(".").pop()?.toLowerCase() ?? "jpg";
      const path = `deals/${Date.now()}.${ext}`;
      const response = await fetch(photoUri);
      const blob = await response.blob();
      const { error } = await supabase.storage.from("deal-photos").upload(path, blob, { contentType: `image/${ext}` });
      if (error) throw error;
      return supabase.storage.from("deal-photos").getPublicUrl(path).data.publicUrl;
    } catch (e: any) {
      Alert.alert("Photo upload failed", e.message ?? "Could not upload photo.");
      return null;
    } finally {
      setUploading(false);
    }
  };

  const mutation = useMutation({
    mutationFn: async () => {
      const photoPath = await uploadPhotoToStorage();
      const form = new FormData();
      form.append("title", title.trim());
      form.append("category", category);
      // Start / end date + time. expiry_date (= end date) kept for back-compat.
      form.append("expiry_date", endDate);
      form.append("starts_at", `${startDate}T${startTime}:00`);
      form.append("ends_at", `${endDate}T${endTime}:00`);
      if (price) form.append("price", price);
      if (description.trim()) form.append("description", description.trim());
      if (photoPath) form.append("photo_url", photoPath);
      return api.deals.create(form, session!.access_token);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["owner-deals"] });
      if (router.canGoBack()) router.back(); else router.replace("/owner");
    },
    onError: (err: any) => {
      Alert.alert("Error", err.message ?? "Failed to create deal");
    },
  });

  const handleSave = () => {
    if (!title.trim()) return Alert.alert("Error", "Title is required");
    const dOK = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s.trim());
    const tOK = (s: string) => /^\d{1,2}:\d{2}$/.test(s.trim());
    if (!dOK(startDate) || !dOK(endDate)) return Alert.alert("Check dates", "Use YYYY-MM-DD for both dates.");
    if (!tOK(startTime) || !tOK(endTime)) return Alert.alert("Check times", "Use HH:MM (24-hour) for both times.");
    const today = new Date().toISOString().slice(0, 10);
    if (endDate.trim() < today) return Alert.alert("Check dates", "The end date can't be in the past.");
    if (endDate.trim() < startDate.trim()) return Alert.alert("Check dates", "The end date can't be before the start date.");
    mutation.mutate();
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#FFFFFF" }} edges={["top", "bottom"]}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
        {/* Nav */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            paddingHorizontal: 16,
            paddingVertical: 14,
            borderBottomWidth: 1,
            borderBottomColor: "#e8d9c3",
            gap: 12,
          }}
        >
          <TouchableOpacity onPress={() => (router.canGoBack() ? router.back() : router.replace("/owner"))}>
            <Ionicons name="close" size={22} color="#1A1A1A" />
          </TouchableOpacity>
          <Text style={{ flex: 1, fontSize: 18, fontWeight: "700", color: "#1A1A1A" }}>
            {isEvent ? "Post Event" : "Add Deal"}
          </Text>
          <TouchableOpacity
            onPress={handleSave}
            disabled={mutation.isPending || uploading}
            style={{
              backgroundColor: "#6b1a32",
              borderRadius: 10,
              paddingHorizontal: 18,
              paddingVertical: 10,
            }}
          >
            {mutation.isPending || uploading ? (
              <ActivityIndicator size="small" color="#FFF" />
            ) : (
              <Text style={{ color: "#FFF", fontWeight: "700", fontSize: 14 }}>Post</Text>
            )}
          </TouchableOpacity>
        </View>

        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 320 }}>

          {/* Product Photo */}
          <View>
            <Text style={{ fontSize: 13, fontWeight: "600", color: "#1A1A1A", marginBottom: 8 }}>Product Photo</Text>
            {photoUri ? (
              <View key="photo-preview" style={{ borderRadius: 14, overflow: "hidden", marginBottom: 8 }}>
                <Image source={{ uri: photoUri }} style={{ width: "100%", height: 180 }} contentFit="cover" />
                <View style={{ flexDirection: "row", gap: 8, padding: 8, backgroundColor: "#fdfaf6" }}>
                  <TouchableOpacity onPress={() => pickPhoto(true)} style={{ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: "#FFF", borderRadius: 10, paddingVertical: 10, borderWidth: 1, borderColor: "#e8d9c3" }}>
                    <Ionicons name="camera-outline" size={16} color="#9E9E9E" />
                    <Text style={{ fontSize: 13, color: "#9E9E9E", fontWeight: "600" }}>Retake</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => { setPhotoUri(null); setPhotoBase64(null); }} style={{ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: "#FFF", borderRadius: 10, paddingVertical: 10, borderWidth: 1, borderColor: "#e8d9c3" }}>
                    <Ionicons name="trash-outline" size={16} color="#9E9E9E" />
                    <Text style={{ fontSize: 13, color: "#9E9E9E", fontWeight: "600" }}>Remove</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <View style={{ flexDirection: "row", gap: 10 }}>
                <TouchableOpacity onPress={() => pickPhoto(true)} style={{ flex: 1, backgroundColor: "#1A1A1A", borderRadius: 14, paddingVertical: 18, alignItems: "center", gap: 6 }}>
                  <Ionicons name="camera" size={28} color="#6b1a32" />
                  <Text style={{ color: "#FFF", fontSize: 13, fontWeight: "700" }}>Camera</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => pickPhoto(false)} style={{ flex: 1, backgroundColor: "#F5F5F5", borderRadius: 14, paddingVertical: 18, alignItems: "center", gap: 6 }}>
                  <Ionicons name="images-outline" size={28} color="#9E9E9E" />
                  <Text style={{ color: "#9E9E9E", fontSize: 13, fontWeight: "700" }}>Gallery</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>

          <FieldInput label={isEvent ? "Event Name *" : "Product Name *"} value={title} onChangeText={setTitle}
            placeholder={isEvent ? "e.g. Diwali Sale Weekend" : "e.g. Basmati Rice 10lb"} />

          {!isEvent && (
            <FieldInput label="Price ($)" value={price} onChangeText={setPrice} placeholder="9.99" keyboardType="decimal-pad" />
          )}

          {/* Category — deals only; events are always category "event" */}
          {!isEvent && (
            <View>
              <Text style={{ fontSize: 13, fontWeight: "600", color: "#1A1A1A", marginBottom: 8 }}>
                Category
              </Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {CATEGORIES.map((cat) => (
                  <TouchableOpacity
                    key={cat}
                    onPress={() => setCategory(cat)}
                    style={{
                      paddingHorizontal: 14,
                      paddingVertical: 8,
                      borderRadius: 20,
                      backgroundColor: category === cat ? "#6b1a32" : "#F5F5F5",
                    }}
                  >
                    <Text style={{ fontSize: 13, fontWeight: "600", color: category === cat ? "#FFF" : "#757575" }}>
                      {cat}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          )}

          <FieldInput label="Description" value={description} onChangeText={setDescription} placeholder="Optional details..." multiline height={90} />

          {/* Starts */}
          <View>
            <Text style={{ fontSize: 13, fontWeight: "600", color: "#1A1A1A", marginBottom: 8 }}>Starts</Text>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <TextInput value={startDate} onChangeText={setStartDate} placeholder="2026-07-11" placeholderTextColor="#BDBDBD"
                style={{ flex: 2, backgroundColor: "#F5F5F5", borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: "#1A1A1A", height: 48 }} />
              <TextInput value={startTime} onChangeText={setStartTime} placeholder="10:00" placeholderTextColor="#BDBDBD"
                style={{ flex: 1, backgroundColor: "#F5F5F5", borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: "#1A1A1A", height: 48, textAlign: "center" }} />
            </View>
            <Text style={{ fontSize: 11, color: "#9E9E9E", marginTop: 6 }}>Date (YYYY-MM-DD) · Time (HH:MM, 24-hour)</Text>
          </View>

          {/* Ends */}
          <View>
            <Text style={{ fontSize: 13, fontWeight: "600", color: "#1A1A1A", marginBottom: 8 }}>Ends</Text>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <TextInput value={endDate} onChangeText={setEndDate} placeholder="2026-07-18" placeholderTextColor="#BDBDBD"
                style={{ flex: 2, backgroundColor: "#F5F5F5", borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: "#1A1A1A", height: 48 }} />
              <TextInput value={endTime} onChangeText={setEndTime} placeholder="21:00" placeholderTextColor="#BDBDBD"
                style={{ flex: 1, backgroundColor: "#F5F5F5", borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: "#1A1A1A", height: 48, textAlign: "center" }} />
            </View>
            <Text style={{ fontSize: 11, color: "#9E9E9E", marginTop: 6 }}>Date (YYYY-MM-DD) · Time (HH:MM, 24-hour)</Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
      {photoAdjustNode}
    </SafeAreaView>
  );
}

function FieldInput({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType,
  multiline,
  height,
}: {
  label: string;
  value: string;
  onChangeText: (t: string) => void;
  placeholder?: string;
  keyboardType?: any;
  multiline?: boolean;
  height?: number;
}) {
  return (
    <View>
      <Text style={{ fontSize: 13, fontWeight: "600", color: "#1A1A1A", marginBottom: 8 }}>
        {label}
      </Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#BDBDBD"
        keyboardType={keyboardType ?? "default"}
        multiline={multiline}
        textAlignVertical={multiline ? "top" : "center"}
        style={{
          backgroundColor: "#F5F5F5",
          borderRadius: 12,
          paddingHorizontal: 14,
          paddingVertical: 12,
          fontSize: 15,
          color: "#1A1A1A",
          height: height ?? 48,
        }}
      />
    </View>
  );
}
