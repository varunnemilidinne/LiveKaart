import { View, Text, ScrollView, TouchableOpacity, Alert } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useState, useCallback } from "react";
import { useFocusEffect, useRouter } from "expo-router";
import { loadTrips, deleteTrip, SavedTrip } from "../../lib/savings";

function formatDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export default function SavingsScreen() {
  const router = useRouter();
  const [trips, setTrips] = useState<SavedTrip[]>([]);

  useFocusEffect(
    useCallback(() => {
      loadTrips().then(setTrips);
    }, [])
  );

  const totalSavedAllTime = trips.reduce((s, t) => s + t.totalSaved, 0);

  const handleDelete = (trip: SavedTrip) => {
    Alert.alert("Delete list?", `Remove "${trip.storeName}" from your history?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete", style: "destructive",
        onPress: async () => {
          await deleteTrip(trip.id);
          setTrips(prev => prev.filter(t => t.id !== trip.id));
        },
      },
    ]);
  };

  if (trips.length === 0) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#fdfaf6" }} edges={["top"]}>
        <View style={{ backgroundColor: "#FFFFFF", paddingHorizontal: 16, paddingTop: 8, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: "#e8d9c3" }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            {router.canGoBack() && (
              <TouchableOpacity onPress={() => router.back()}>
                <Ionicons name="chevron-back" size={22} color="#6b1a32" />
              </TouchableOpacity>
            )}
            <View>
              <Text style={{ fontSize: 22, fontWeight: "800", color: "#1A1A1A" }}>My Savings</Text>
              <Text style={{ fontSize: 13, color: "#9E9E9E", marginTop: 2 }}>Your saved lists</Text>
            </View>
          </View>
        </View>

        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 40 }}>
          <View style={{ width: 88, height: 88, borderRadius: 44, backgroundColor: "#f0e6d6", alignItems: "center", justifyContent: "center", marginBottom: 20 }}>
            <Ionicons name="trending-down-outline" size={42} color="#6b1a32" />
          </View>
          <Text style={{ fontSize: 20, fontWeight: "700", color: "#1A1A1A", marginBottom: 10, textAlign: "center" }}>
            No savings recorded yet
          </Text>
          <Text style={{ fontSize: 14, color: "#9E9E9E", textAlign: "center", lineHeight: 22 }}>
            Build your list, compare stores, pick the cheapest one, then tap "Save List" — your savings will appear here every time you shop.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#fdfaf6" }} edges={["top"]}>
      {/* Header */}
      <View style={{ backgroundColor: "#FFFFFF", paddingHorizontal: 16, paddingTop: 8, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: "#e8d9c3" }}>
        <Text style={{ fontSize: 22, fontWeight: "800", color: "#1A1A1A" }}>My Savings</Text>
        <Text style={{ fontSize: 13, color: "#9E9E9E", marginTop: 2 }}>Your saved lists</Text>
      </View>

      {/* Total saved banner */}
      <View style={{ backgroundColor: "#6b1a32", marginHorizontal: 16, marginTop: 16, borderRadius: 16, padding: 18, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <View>
          <Text style={{ fontSize: 13, color: "rgba(240,230,214,0.75)", fontWeight: "600" }}>Total saved all time</Text>
          <Text style={{ fontSize: 32, fontWeight: "900", color: "#f0e6d6", marginTop: 2 }}>
            ${totalSavedAllTime.toFixed(2)}
          </Text>
        </View>
        <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: "rgba(255,255,255,0.12)", alignItems: "center", justifyContent: "center" }}>
          <Ionicons name="wallet-outline" size={28} color="#f0e6d6" />
        </View>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, paddingTop: 12, paddingBottom: 40 }}>
        <Text style={{ fontSize: 13, fontWeight: "700", color: "#9E9E9E", letterSpacing: 0.5, marginBottom: 10, textTransform: "uppercase" }}>
          {trips.length} list{trips.length !== 1 ? "s" : ""}
        </Text>

        {trips.map((trip) => (
          <View
            key={trip.id}
            style={{ backgroundColor: "#FFFFFF", borderRadius: 16, marginBottom: 12, padding: 16, boxShadow: "0 1px 4px rgba(0,0,0,0.05)" } as any}
          >
            {/* Top row */}
            <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 10 }}>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 4 }}>
                  <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: "#f0e6d6", alignItems: "center", justifyContent: "center" }}>
                    <Ionicons name="storefront-outline" size={16} color="#6b1a32" />
                  </View>
                  <Text style={{ fontSize: 16, fontWeight: "800", color: "#1A1A1A" }} numberOfLines={1}>
                    {trip.storeName}
                  </Text>
                </View>
                <Text style={{ fontSize: 12, color: "#9E9E9E", marginLeft: 40 }}>{formatDate(trip.date)}</Text>
              </View>

              {/* Saved badge + delete */}
              <View style={{ alignItems: "flex-end", gap: 6 }}>
                <View style={{ backgroundColor: "#f0fdf4", borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, alignItems: "center", borderWidth: 1, borderColor: "#d1fae5" }}>
                  <Text style={{ fontSize: 10, fontWeight: "700", color: "#16a34a", letterSpacing: 0.3 }}>SAVED</Text>
                  <Text style={{ fontSize: 18, fontWeight: "900", color: "#16a34a" }}>
                    ${trip.totalSaved.toFixed(2)}
                  </Text>
                </View>
                <TouchableOpacity onPress={() => handleDelete(trip)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                  <Ionicons name="trash-outline" size={16} color="#BDBDBD" />
                </TouchableOpacity>
              </View>
            </View>

            {/* Divider */}
            <View style={{ height: 1, backgroundColor: "#f0e6d6", marginBottom: 10 }} />

            {/* Stats row */}
            <View style={{ flexDirection: "row", gap: 0 }}>
              <View style={{ flex: 1, alignItems: "center" }}>
                <Text style={{ fontSize: 18, fontWeight: "800", color: "#1A1A1A" }}>{trip.itemCount}</Text>
                <Text style={{ fontSize: 11, color: "#9E9E9E", marginTop: 1 }}>items</Text>
              </View>
              <View style={{ width: 1, backgroundColor: "#f0e6d6" }} />
              <View style={{ flex: 1, alignItems: "center" }}>
                <Text style={{ fontSize: 18, fontWeight: "800", color: "#6b1a32" }}>${trip.totalPaid.toFixed(2)}</Text>
                <Text style={{ fontSize: 11, color: "#9E9E9E", marginTop: 1 }}>you paid</Text>
              </View>
              <View style={{ width: 1, backgroundColor: "#f0e6d6" }} />
              <View style={{ flex: 1, alignItems: "center" }}>
                <Text style={{ fontSize: 18, fontWeight: "800", color: "#16a34a" }}>${(trip.totalPaid + trip.totalSaved).toFixed(2)}</Text>
                <Text style={{ fontSize: 11, color: "#9E9E9E", marginTop: 1 }}>orig. price</Text>
              </View>
            </View>

            {/* Items preview */}
            {trip.items.length > 0 && (
              <View style={{ marginTop: 10, backgroundColor: "#fdfaf6", borderRadius: 10, padding: 10 }}>
                {trip.items.slice(0, 3).map((item, i) => (
                  <Text key={i} style={{ fontSize: 12, color: "#6b4e3a", marginBottom: i < Math.min(trip.items.length, 3) - 1 ? 3 : 0 }} numberOfLines={1}>
                    · {item.name} ×{item.qty} — ${(item.price * item.qty).toFixed(2)}
                  </Text>
                ))}
                {trip.items.length > 3 && (
                  <Text style={{ fontSize: 11, color: "#9E9E9E", marginTop: 3 }}>
                    + {trip.items.length - 3} more item{trip.items.length - 3 !== 1 ? "s" : ""}
                  </Text>
                )}
              </View>
            )}
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
