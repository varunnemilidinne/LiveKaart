import { View, Text, ScrollView, TouchableOpacity, ActivityIndicator, Modal, Pressable } from "react-native";
import { Image } from "expo-image";
import { SafeAreaView } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { supabase } from "../lib/supabase";
import { Deal } from "../lib/api";

const CHIPS = [
  { label: "All",       key: undefined },
  { label: "Sales",     key: "sale" },
  { label: "Festivals", key: "festival" },
  { label: "Tastings",  key: "tasting" },
  { label: "Community", key: "community" },
];

export default function EventsScreen() {
  const router = useRouter();
  const [filter, setFilter] = useState<string | undefined>(undefined);
  const [activeEvent, setActiveEvent] = useState<{ photo_url: string; title: string } | null>(null);

  const { data: events, isLoading } = useQuery({
    queryKey: ["all-events"],
    queryFn: async () => {
      const today = new Date().toISOString().split("T")[0];
      const { data, error } = await supabase
        .from("deals")
        .select("id,title,description,photo_url,store_name,city,expiry_date,category")
        .eq("status", "approved")
        .eq("category", "event")
        .gte("expiry_date", today)
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return (data ?? []) as Deal[];
    },
    staleTime: 60 * 1000,
  });

  const filtered = filter
    ? (events ?? []).filter((e: any) => (e.description ?? "").toLowerCase().includes(filter))
    : (events ?? []);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#fdfaf6" }} edges={["top"]}>
      {/* Header */}
      <View style={{ backgroundColor: "#fff", paddingHorizontal: 16, paddingTop: 8, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: "#e8d9c3" }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <TouchableOpacity onPress={() => router.back()}>
            <Ionicons name="chevron-back" size={22} color="#6b1a32" />
          </TouchableOpacity>
          <View>
            <Text style={{ fontSize: 22, fontWeight: "800", color: "#1A1A1A" }}>Events</Text>
            <Text style={{ fontSize: 13, color: "#9E9E9E", marginTop: 2 }}>Festivals, sales & community events</Text>
          </View>
        </View>
      </View>

      {/* Filter chips */}
      <View style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: "#f0e6d6" }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 8, flexDirection: "row", alignItems: "center" }}>
          {CHIPS.map((chip) => {
            const active = filter === chip.key;
            return (
              <TouchableOpacity
                key={chip.label}
                onPress={() => setFilter(chip.key)}
                style={{ paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, backgroundColor: active ? "#6b1a32" : "#fff", borderWidth: 1.5, borderColor: active ? "#6b1a32" : "#e8d9c3" }}
              >
                <Text style={{ fontSize: 13, fontWeight: "600", color: active ? "#fff" : "#6b4e3a" }}>{chip.label}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {isLoading ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator size="large" color="#6b1a32" />
        </View>
      ) : filtered.length === 0 ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 40 }}>
          <View style={{ width: 80, height: 80, borderRadius: 40, backgroundColor: "#f0e6d6", alignItems: "center", justifyContent: "center", marginBottom: 16 }}>
            <Ionicons name="calendar-outline" size={38} color="#6b1a32" />
          </View>
          <Text style={{ fontSize: 18, fontWeight: "700", color: "#1A1A1A", marginBottom: 8, textAlign: "center" }}>No events posted yet</Text>
          <Text style={{ fontSize: 14, color: "#9E9E9E", textAlign: "center", lineHeight: 22 }}>
            Store owners can post festivals, sales days, and cooking demos.
          </Text>
        </View>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }}>
          {filtered.map((ev: any) => {
            const timeline = (ev.description || "").split("\n")[0] || "";
            return (
              <TouchableOpacity
                key={ev.id}
                activeOpacity={0.88}
                onPress={() => ev.photo_url && setActiveEvent({ photo_url: ev.photo_url, title: ev.title })}
                style={{ backgroundColor: "#fff", borderRadius: 16, overflow: "hidden", borderWidth: 1.5, borderColor: "#e8d9c3" }}
              >
                <View style={{ backgroundColor: "#6b1a32", paddingHorizontal: 16, paddingVertical: 12, flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <View style={{ backgroundColor: "rgba(255,255,255,0.2)", borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 }}>
                    <Text style={{ color: "#f0e6d6", fontSize: 10, fontWeight: "800", letterSpacing: 0.5 }}>EVENT</Text>
                  </View>
                  <Text style={{ color: "#f0e6d6", fontSize: 15, fontWeight: "700", flex: 1 }} numberOfLines={1}>{ev.title}</Text>
                </View>
                {ev.photo_url && (
                  <Image source={{ uri: ev.photo_url }} style={{ width: "100%", height: 200 }} contentFit="cover" />
                )}
                <View style={{ padding: 14 }}>
                  {timeline ? <Text style={{ fontSize: 13, color: "#6b1a32", fontWeight: "600", marginBottom: 6 }}>{timeline}</Text> : null}
                  {ev.store_name && (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      <Ionicons name="storefront-outline" size={13} color="#9E9E9E" />
                      <Text style={{ fontSize: 13, color: "#8b6e58" }}>{ev.store_name}</Text>
                    </View>
                  )}
                  {ev.city && (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 }}>
                      <Ionicons name="location-outline" size={13} color="#9E9E9E" />
                      <Text style={{ fontSize: 12, color: "#9E9E9E" }}>{ev.city}</Text>
                    </View>
                  )}
                </View>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}

      {/* Photo modal — same as home screen */}
      <Modal visible={!!activeEvent} transparent animationType="fade" onRequestClose={() => setActiveEvent(null)}>
        <Pressable style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.85)", alignItems: "center", justifyContent: "center", padding: 24 }} onPress={() => setActiveEvent(null)}>
          <View style={{ backgroundColor: "#fff", borderRadius: 20, overflow: "hidden", width: "100%", maxWidth: 400 }}>
            <TouchableOpacity
              onPress={() => setActiveEvent(null)}
              style={{ position: "absolute", top: 12, right: 12, zIndex: 10, backgroundColor: "rgba(0,0,0,0.4)", borderRadius: 16, width: 32, height: 32, alignItems: "center", justifyContent: "center" }}
            >
              <Ionicons name="close" size={18} color="#fff" />
            </TouchableOpacity>
            {activeEvent?.photo_url && (
              <Image source={{ uri: activeEvent.photo_url }} style={{ width: "100%", height: 300 }} contentFit="contain" />
            )}
            <View style={{ padding: 16 }}>
              <Text style={{ fontSize: 16, fontWeight: "700", color: "#1A1A1A", textAlign: "center" }}>{activeEvent?.title}</Text>
            </View>
          </View>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}
