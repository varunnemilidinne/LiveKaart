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
import { useState, useEffect } from "react";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../../lib/api";
import { useAuth } from "../../../lib/auth";

const CATEGORIES = ["Vegetables", "Fruits", "Dairy", "Spices", "Rice & Grains", "Snacks", "Beverages", "Other"];

export default function EditDealScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { session } = useAuth();
  const queryClient = useQueryClient();

  const { data: deal, isLoading } = useQuery({
    queryKey: ["deal", id],
    queryFn: () => api.deals.get(id!),
    enabled: !!id,
  });

  const [title, setTitle] = useState("");
  const [price, setPrice] = useState("");
  const [category, setCategory] = useState("Other");
  const [description, setDescription] = useState("");
  const [expiry, setExpiry] = useState("");

  useEffect(() => {
    if (deal) {
      setTitle(deal.title);
      setPrice(deal.price !== null ? String(deal.price) : "");
      setCategory(deal.category ?? "Other");
      setDescription(deal.description ?? "");
      setExpiry(deal.expiry_date ?? "");
    }
  }, [deal]);

  const mutation = useMutation({
    mutationFn: () => {
      const form = new FormData();
      if (title.trim()) form.append("title", title.trim());
      if (category) form.append("category", category);
      if (expiry) form.append("expiry_date", expiry);
      if (price) form.append("price", price);
      if (description.trim()) form.append("description", description.trim());
      return api.deals.update(id!, form, session!.access_token);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["owner-deals"] });
      queryClient.invalidateQueries({ queryKey: ["deal", id] });
      if (router.canGoBack()) router.back(); else router.replace("/owner");
    },
    onError: (err: any) => {
      Alert.alert("Error", err.message ?? "Failed to update deal");
    },
  });

  if (isLoading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#FFF" }}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator size="large" color="#6b1a32" />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#FFFFFF" }} edges={["top", "bottom"]}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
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
            Edit Deal
          </Text>
          <TouchableOpacity
            onPress={() => {
              const today = new Date().toISOString().slice(0, 10);
              if (expiry.trim() && expiry.trim() < today) {
                Alert.alert("Check date", "The expiry date can't be in the past.");
                return;
              }
              mutation.mutate();
            }}
            disabled={mutation.isPending}
            style={{ backgroundColor: "#6b1a32", borderRadius: 10, paddingHorizontal: 18, paddingVertical: 10 }}
          >
            {mutation.isPending ? (
              <ActivityIndicator size="small" color="#FFF" />
            ) : (
              <Text style={{ color: "#FFF", fontWeight: "700", fontSize: 14 }}>Save</Text>
            )}
          </TouchableOpacity>
        </View>

        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 320 }}>
          <F label="Product Name" value={title} onChangeText={setTitle} placeholder="e.g. Basmati Rice 10lb" />
          <F label="Price ($)" value={price} onChangeText={setPrice} placeholder="9.99" keyboardType="decimal-pad" />

          <View>
            <Text style={{ fontSize: 13, fontWeight: "600", color: "#1A1A1A", marginBottom: 8 }}>Category</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {CATEGORIES.map((cat) => (
                <TouchableOpacity
                  key={cat}
                  onPress={() => setCategory(cat)}
                  style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: category === cat ? "#6b1a32" : "#F5F5F5" }}
                >
                  <Text style={{ fontSize: 13, fontWeight: "600", color: category === cat ? "#FFF" : "#757575" }}>{cat}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          <F label="Description" value={description} onChangeText={setDescription} placeholder="Optional details..." multiline height={90} />
          <F label="Expiry Date (YYYY-MM-DD)" value={expiry} onChangeText={setExpiry} placeholder="2026-07-11" />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function F({
  label, value, onChangeText, placeholder, keyboardType, multiline, height,
}: {
  label: string; value: string; onChangeText: (t: string) => void;
  placeholder?: string; keyboardType?: any; multiline?: boolean; height?: number;
}) {
  return (
    <View>
      <Text style={{ fontSize: 13, fontWeight: "600", color: "#1A1A1A", marginBottom: 8 }}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#BDBDBD"
        keyboardType={keyboardType ?? "default"}
        multiline={multiline}
        textAlignVertical={multiline ? "top" : "center"}
        style={{ backgroundColor: "#F5F5F5", borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: "#1A1A1A", height: height ?? 48 }}
      />
    </View>
  );
}
