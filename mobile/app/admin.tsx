import { View, Text, FlatList, TouchableOpacity, ActivityIndicator, Alert } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useAuth } from "../lib/auth";

const API_BASE = "https://api.livekaart.com";

export default function AdminScreen() {
  const { session, role } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();

  const { data: businesses, isLoading } = useQuery({
    queryKey: ["admin-businesses"],
    queryFn: async () => {
      const res = await fetch(`${API_BASE}/businesses`, { headers: { Authorization: `Bearer ${session!.access_token}` } });
      return res.json();
    },
    enabled: !!session && role === "admin",
  });

  const approve = useMutation({
    mutationFn: async ({ id, verified }: { id: string; verified: boolean }) => {
      const res = await fetch(`${API_BASE}/businesses/${id}/verify`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session!.access_token}` },
        body: JSON.stringify({ verified }),
      });
      if (!res.ok) throw new Error("Failed");
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin-businesses"] }),
    onError: () => Alert.alert("Error", "Could not update store status."),
  });

  if (role !== "admin") {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#fdfaf6" }} edges={["top"]}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <Ionicons name="lock-closed" size={48} color="#EBEBEB" />
          <Text style={{ fontSize: 16, color: "#9E9E9E", marginTop: 12 }}>Admin access required</Text>
        </View>
      </SafeAreaView>
    );
  }

  const pending = (businesses ?? []).filter((b: any) => !b.verified);
  const approved = (businesses ?? []).filter((b: any) => b.verified);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#fdfaf6" }} edges={["top"]}>
      <View style={{ backgroundColor: "#FFF", flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: "#e8d9c3", gap: 12 }}>
        <TouchableOpacity onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={24} color="#1A1A1A" />
        </TouchableOpacity>
        <Text style={{ fontSize: 18, fontWeight: "700", color: "#1A1A1A" }}>Admin — Stores</Text>
        {pending.length > 0 && (
          <View style={{ backgroundColor: "#6b1a32", borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3, marginLeft: "auto" }}>
            <Text style={{ color: "#FFF", fontSize: 12, fontWeight: "800" }}>{pending.length} pending</Text>
          </View>
        )}
      </View>

      {isLoading ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator size="large" color="#6b1a32" />
        </View>
      ) : (
        <FlatList
          data={[...pending, ...approved]}
          keyExtractor={(b) => b.id}
          contentContainerStyle={{ padding: 16, gap: 10 }}
          ListHeaderComponent={pending.length > 0 ? (
            <Text style={{ fontSize: 13, color: "#6b1a32", fontWeight: "700", marginBottom: 4 }}>
              {pending.length} stores awaiting approval
            </Text>
          ) : null}
          renderItem={({ item: b }) => (
            <View style={{ backgroundColor: "#FFF", borderRadius: 14, padding: 14, borderLeftWidth: 4, borderLeftColor: b.verified ? "#4CAF50" : "#FF9800" }}>
              <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 15, fontWeight: "700", color: "#1A1A1A" }}>{b.name}</Text>
                  <Text style={{ fontSize: 12, color: "#9E9E9E", marginTop: 2 }}>{b.address}, {b.city}</Text>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6 }}>
                    <View style={{ backgroundColor: b.verified ? "#E8F5E9" : "#FFF3E0", borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 }}>
                      <Text style={{ fontSize: 11, fontWeight: "700", color: b.verified ? "#4CAF50" : "#FF9800" }}>
                        {b.verified ? "Approved" : "Pending"}
                      </Text>
                    </View>
                  </View>
                </View>
                <View style={{ gap: 8 }}>
                  {!b.verified && (
                    <TouchableOpacity
                      onPress={() => approve.mutate({ id: b.id, verified: true })}
                      style={{ backgroundColor: "#4CAF50", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 }}
                    >
                      <Text style={{ color: "#FFF", fontSize: 13, fontWeight: "700" }}>Approve</Text>
                    </TouchableOpacity>
                  )}
                  {b.verified && (
                    <TouchableOpacity
                      onPress={() => Alert.alert("Revoke?", `Remove ${b.name} from verified stores?`, [
                        { text: "Cancel", style: "cancel" },
                        { text: "Revoke", style: "destructive", onPress: () => approve.mutate({ id: b.id, verified: false }) },
                      ])}
                      style={{ backgroundColor: "#F5F5F5", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 }}
                    >
                      <Text style={{ color: "#9E9E9E", fontSize: 13, fontWeight: "700" }}>Revoke</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            </View>
          )}
        />
      )}
    </SafeAreaView>
  );
}
