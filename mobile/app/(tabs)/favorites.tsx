import { View, Text, FlatList, TouchableOpacity } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useAuth } from "../../lib/auth";
import { useFavorites } from "../../lib/favorites";
import DealCard from "../../components/DealCard";

export default function FavoritesScreen() {
  const router = useRouter();
  const { session } = useAuth();
  const { favorites, toggle } = useFavorites();

  if (!session) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#fdfaf6" }} edges={["top"]}>
        <View style={{ backgroundColor: "#FFF", paddingHorizontal: 16, paddingTop: 8, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: "#e8d9c3" }}>
          <Text style={{ fontSize: 22, fontWeight: "800", color: "#1A1A1A" }}>Saved</Text>
        </View>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 32 }}>
          <Ionicons name="heart-outline" size={56} color="#EBEBEB" />
          <Text style={{ fontSize: 18, fontWeight: "700", color: "#1A1A1A", marginTop: 16, marginBottom: 8 }}>Sign in to save deals</Text>
          <Text style={{ fontSize: 14, color: "#9E9E9E", textAlign: "center", marginBottom: 24 }}>Your saved deals sync across all your devices</Text>
          <TouchableOpacity onPress={() => router.push("/auth/login")} style={{ backgroundColor: "#6b1a32", borderRadius: 14, paddingHorizontal: 28, paddingVertical: 14 }}>
            <Text style={{ color: "#FFF", fontSize: 15, fontWeight: "700" }}>Sign In</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#fdfaf6" }} edges={["top"]}>
      <View style={{ backgroundColor: "#FFF", paddingHorizontal: 16, paddingTop: 8, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: "#e8d9c3", flexDirection: "row", alignItems: "center", gap: 10 }}>
        <TouchableOpacity onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/profile"))}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Ionicons name="chevron-back" size={24} color="#6b1a32" />
        </TouchableOpacity>
        <Text style={{ fontSize: 22, fontWeight: "800", color: "#1A1A1A" }}>
          {`Saved${favorites.length ? ` (${favorites.length})` : ""}`}
        </Text>
      </View>
      {!favorites.length ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 32 }}>
          <View style={{ width: 80, height: 80, borderRadius: 40, backgroundColor: "#f0e6d6", alignItems: "center", justifyContent: "center", marginBottom: 20 }}>
            <Ionicons name="heart" size={36} color="#6b1a32" />
          </View>
          <Text style={{ fontSize: 20, fontWeight: "700", color: "#1A1A1A", marginBottom: 8 }}>No saved deals yet</Text>
          <Text style={{ fontSize: 14, color: "#9E9E9E", textAlign: "center", lineHeight: 20, marginBottom: 24 }}>Tap the heart on any deal to save it here</Text>
          <TouchableOpacity onPress={() => router.replace("/")} style={{ backgroundColor: "#6b1a32", borderRadius: 14, paddingHorizontal: 28, paddingVertical: 14 }}>
            <Text style={{ color: "#FFF", fontSize: 15, fontWeight: "700" }}>Browse Deals</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={favorites}
          keyExtractor={(d) => d.id}
          numColumns={2}
          columnWrapperStyle={{ gap: 16, paddingHorizontal: 16 }}
          contentContainerStyle={{ paddingTop: 16, paddingBottom: 32 }}
          showsVerticalScrollIndicator={false}
          renderItem={({ item }) => (
            <DealCard deal={item} saved onSave={() => toggle(item)} />
          )}
        />
      )}
    </SafeAreaView>
  );
}
