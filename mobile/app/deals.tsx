import { View, Text, ScrollView, TouchableOpacity, ActivityIndicator, Modal, Pressable, Dimensions } from "react-native";
import { Image } from "expo-image";
import { SafeAreaView } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { supabase } from "../lib/supabase";
import { Deal } from "../lib/api";

const { width: SCREEN_W } = Dimensions.get("window");
const H_PAD = 16;
const GAP = 12;
// Two cards on a phone, more columns on wider screens — keeps cards compact everywhere.
const COLS = Math.max(2, Math.floor(SCREEN_W / 220));
const CARD_W = Math.floor((SCREEN_W - H_PAD * 2 - GAP * (COLS - 1)) / COLS);
const IMG_H = Math.round(CARD_W * 0.6);

export default function DealsScreen() {
  const router = useRouter();
  const [activeDeal, setActiveDeal] = useState<{ photo_url: string; title: string } | null>(null);

  const { data: deals, isLoading } = useQuery({
    queryKey: ["all-deals"],
    queryFn: async () => {
      const today = new Date().toISOString().split("T")[0];
      const { data, error } = await supabase
        .from("deals")
        .select("id,title,description,price,category,business_id,store_name,city,photo_url,expiry_date")
        .eq("status", "approved")
        .gte("expiry_date", today)
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      // Everything except events — same rule the home screen uses.
      return (data ?? []).filter((d: any) => d.category !== "event") as Deal[];
    },
    staleTime: 60 * 1000,
  });

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#fdfaf6" }} edges={["top"]}>
      {/* Header */}
      <View style={{ backgroundColor: "#fff", paddingHorizontal: 16, paddingTop: 8, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: "#e8d9c3" }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <TouchableOpacity onPress={() => router.back()}>
            <Ionicons name="chevron-back" size={22} color="#6b1a32" />
          </TouchableOpacity>
          <View>
            <Text style={{ fontSize: 22, fontWeight: "800", color: "#1A1A1A" }}>Deals near you</Text>
            <Text style={{ fontSize: 13, color: "#9E9E9E", marginTop: 2 }}>Fresh grocery & restaurant deals</Text>
          </View>
        </View>
      </View>

      {isLoading ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator size="large" color="#6b1a32" />
        </View>
      ) : (deals ?? []).length === 0 ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 40 }}>
          <View style={{ width: 80, height: 80, borderRadius: 40, backgroundColor: "#f0e6d6", alignItems: "center", justifyContent: "center", marginBottom: 16 }}>
            <Ionicons name="pricetag-outline" size={38} color="#6b1a32" />
          </View>
          <Text style={{ fontSize: 18, fontWeight: "700", color: "#1A1A1A", marginBottom: 8, textAlign: "center" }}>No deals posted yet</Text>
          <Text style={{ fontSize: 14, color: "#9E9E9E", textAlign: "center", lineHeight: 22 }}>
            Check back soon — store owners post fresh deals every day.
          </Text>
        </View>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: GAP, padding: H_PAD, paddingBottom: 40 }}>
            {(deals ?? []).map((deal: any) => (
              <TouchableOpacity
                key={deal.id}
                activeOpacity={0.88}
                onPress={() => {
                  if (deal.photo_url) setActiveDeal({ photo_url: deal.photo_url, title: deal.title });
                  else if (deal.business_id) router.push(`/store/${deal.business_id}`);
                }}
                style={{ width: CARD_W, backgroundColor: "#fff", borderRadius: 16, overflow: "hidden", borderWidth: 1.5, borderColor: "#e8d9c3" }}
              >
                <View style={{ backgroundColor: "#6b1a32", paddingHorizontal: 14, paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <View style={{ backgroundColor: "rgba(255,255,255,0.2)", borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2 }}>
                    <Text style={{ color: "#f0e6d6", fontSize: 10, fontWeight: "800", letterSpacing: 0.5 }}>DEAL</Text>
                  </View>
                  <Text style={{ color: "#f0e6d6", fontSize: 13, fontWeight: "700", flex: 1 }} numberOfLines={1}>{deal.title}</Text>
                </View>
                {deal.photo_url && (
                  <Image source={{ uri: deal.photo_url }} style={{ width: "100%", height: IMG_H }} contentFit="cover" />
                )}
                <View style={{ padding: 12 }}>
                  {deal.price != null && (
                    <Text style={{ fontSize: 16, fontWeight: "800", color: "#6b1a32", marginBottom: 2 }}>
                      ${Number(deal.price).toFixed(2)}
                    </Text>
                  )}
                  {deal.store_name && (
                    <Text style={{ fontSize: 11, color: "#8b6e58" }} numberOfLines={1}>{deal.store_name}</Text>
                  )}
                  {deal.city && (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 3 }}>
                      <Ionicons name="location-outline" size={11} color="#b8a894" />
                      <Text style={{ fontSize: 11, color: "#9E9E9E" }} numberOfLines={1}>{deal.city}</Text>
                    </View>
                  )}
                </View>
              </TouchableOpacity>
            ))}
          </View>
        </ScrollView>
      )}

      {/* Photo modal — same as home / events screens */}
      <Modal visible={!!activeDeal} transparent animationType="fade" onRequestClose={() => setActiveDeal(null)}>
        <Pressable style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.85)", alignItems: "center", justifyContent: "center", padding: 24 }} onPress={() => setActiveDeal(null)}>
          <View style={{ backgroundColor: "#fff", borderRadius: 20, overflow: "hidden", width: "100%", maxWidth: 400 }}>
            <TouchableOpacity
              onPress={() => setActiveDeal(null)}
              style={{ position: "absolute", top: 12, right: 12, zIndex: 10, backgroundColor: "rgba(0,0,0,0.4)", borderRadius: 16, width: 32, height: 32, alignItems: "center", justifyContent: "center" }}
            >
              <Ionicons name="close" size={18} color="#fff" />
            </TouchableOpacity>
            {activeDeal?.photo_url && (
              <Image source={{ uri: activeDeal.photo_url }} style={{ width: "100%", height: 300 }} contentFit="contain" />
            )}
            <View style={{ padding: 16 }}>
              <Text style={{ fontSize: 16, fontWeight: "700", color: "#1A1A1A", textAlign: "center" }}>{activeDeal?.title}</Text>
            </View>
          </View>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}
