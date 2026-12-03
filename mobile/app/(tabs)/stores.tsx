import {
  View, Text, FlatList, TouchableOpacity, ActivityIndicator,
  Linking, Platform, Alert, RefreshControl, TextInput,
} from "react-native";
import { Image } from "expo-image";
import { SafeAreaView } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { useState, useMemo, useCallback } from "react";
import { Ionicons } from "@expo/vector-icons";
import * as Location from "expo-location";
import { useRouter, useLocalSearchParams } from "expo-router";
import { api, Business } from "../../lib/api";
import { prefetchStore } from "../../lib/storeCache";
import { supabase } from "../../lib/supabase";

const FOOD_STORE_TYPES = new Set(["restaurant", "bakery", "home_based", "food_truck", "cafe"]);

function haversine(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 3958.8;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function openMaps(lat: number, lng: number, name: string) {
  const label = encodeURIComponent(name);
  const url = Platform.select({
    ios: `maps://?q=${label}&ll=${lat},${lng}`,
    android: `geo:${lat},${lng}?q=${lat},${lng}(${label})`,
  });
  Linking.openURL(url ?? `https://maps.google.com/?q=${lat},${lng}`).catch(() =>
    Linking.openURL(`https://maps.google.com/?q=${lat},${lng}`)
  );
}

const COLOR_PALETTE = [
  "#B71C1C","#1B5E20","#0D47A1","#E65100","#4E342E",
  "#4A148C","#880E4F","#00695C","#F57F17","#BF360C",
];
function nameToColor(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = name.charCodeAt(i) + ((h << 5) - h);
  return COLOR_PALETTE[Math.abs(h) % COLOR_PALETTE.length];
}
function getInitials(name: string): string {
  return name.split(" ").filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
}

interface StoreWithDist extends Business {
  distanceMiles: number | null;
  driveMinutes: number | null;
  dealCount: number;
}

export default function StoresScreen() {
  const router = useRouter();
  const { type } = useLocalSearchParams<{ type?: string }>();
  const foodOnly = type === "food";
  const groceryOnly = type === "grocery";
  const [userLoc,      setUserLoc]      = useState<{ lat: number; lng: number } | null>(null);
  const [locLoading,   setLocLoading]   = useState(false);
  const [search,       setSearch]       = useState("");
  const [zipInput,     setZipInput]     = useState("");
  const [zipLoading,   setZipLoading]   = useState(false);
  const [locLabel,     setLocLabel]     = useState<string | null>(null);
  const [showZipModal, setShowZipModal] = useState(false);

  const { data: businesses, isLoading, refetch, isRefetching } = useQuery({
    queryKey: ["businesses"],
    queryFn: () => api.businesses.list(),
    staleTime: 5 * 60 * 1000,
  });

  const { data: dealCountMap } = useQuery({
    queryKey: ["deal-counts"],
    queryFn: async () => {
      const { data } = await supabase
        .from("deals")
        .select("business_id")
        .not("business_id", "is", null);
      const map = new Map<string, number>();
      (data ?? []).forEach(({ business_id }) => {
        if (business_id) map.set(business_id, (map.get(business_id) ?? 0) + 1);
      });
      return map;
    },
    staleTime: 5 * 60 * 1000,
  });

  const stores: StoreWithDist[] = useMemo(() => {
    if (!businesses) return [];
    return businesses
      .filter((b) =>
        (!foodOnly || FOOD_STORE_TYPES.has(b.store_type ?? "")) &&
        (!groceryOnly || !FOOD_STORE_TYPES.has(b.store_type ?? "")) &&
        (!search ||
          b.name.toLowerCase().includes(search.toLowerCase()) ||
          (b.city ?? "").toLowerCase().includes(search.toLowerCase()))
      )
      .map((b) => {
        const dist = userLoc && b.latitude && b.longitude
          ? haversine(userLoc.lat, userLoc.lng, b.latitude, b.longitude) : null;
        return {
          ...b,
          distanceMiles: dist,
          driveMinutes: dist ? Math.round(dist * 1.35 / 28 * 60) : null,
          dealCount: dealCountMap?.get(b.id) ?? 0,
        };
      })
      .sort((a, b) => {
        if (a.distanceMiles !== null && b.distanceMiles !== null) return a.distanceMiles - b.distanceMiles;
        if (a.distanceMiles !== null) return -1;
        if (b.distanceMiles !== null) return 1;
        return a.name.localeCompare(b.name);
      });
  }, [businesses, dealCountMap, userLoc, search, foodOnly, groceryOnly]);

  const getLocation = async () => {
    setLocLoading(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        Alert.alert("Location needed", "Allow location in Settings or enter your ZIP code below.");
        setShowZipModal(true);
        return;
      }
      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setUserLoc({ lat: loc.coords.latitude, lng: loc.coords.longitude });
      setLocLabel("GPS");
    } catch {
      Alert.alert("Could not get location", "Try entering your ZIP code instead.");
      setShowZipModal(true);
    } finally {
      setLocLoading(false);
    }
  };

  const geocodeZipLocal = async (query: string) => {
    const q = query.trim();
    if (/^\d{5}$/.test(q)) {
      try {
        const res = await fetch(`https://api.zippopotam.us/us/${q}`);
        if (res.ok) {
          const data = await res.json();
          const p = data.places?.[0];
          if (p) return { lat: parseFloat(p.latitude), lng: parseFloat(p.longitude), label: `${p['place name']}, ${p['state abbreviation']} ${q}` };
        }
      } catch {}
    }
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=json&limit=1&countrycodes=us`, { headers: { 'Accept-Language': 'en' } });
      if (res.ok) {
        const results = await res.json();
        if (results[0]) return { lat: parseFloat(results[0].lat), lng: parseFloat(results[0].lon), label: results[0].display_name.split(',').slice(0, 3).join(',').trim() };
      }
    } catch {}
    return null;
  };

  const renderStore = useCallback(({ item: store, index }: { item: StoreWithDist; index: number }) => {
    const isNearest = index === 0 && userLoc !== null;
    const color     = nameToColor(store.name);
    const initials  = getInitials(store.name);

    return (
      <TouchableOpacity
        onPressIn={() => prefetchStore(store.id, store.name)}
        onPress={() => router.push(`/store/${store.id}`)}
        activeOpacity={0.85}
        style={{
          backgroundColor: "#fff",
          marginHorizontal: 16,
          marginBottom: 10,
          borderRadius: 16,
          padding: 14,
          flexDirection: "row",
          alignItems: "center",
          gap: 14,
          borderWidth: 1.5,
          borderColor: isNearest ? "#6b1a32" : "#e8d9c3",
          boxShadow: isNearest ? "0 3px 8px rgba(44,24,16,0.1)" : "0 1px 4px rgba(44,24,16,0.04)",
        } as any}
      >
        {/* Store logo */}
        <View style={{ width: 64, height: 64, borderRadius: 16, overflow: "hidden", backgroundColor: color + "18", borderWidth: 1, borderColor: "#e8d9c3" }}>
          {store.logo_url ? (
            <Image source={{ uri: store.logo_url }} style={{ width: 64, height: 64 }} contentFit="cover" />
          ) : (
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ fontSize: 20, fontWeight: "800", color }}>{initials}</Text>
            </View>
          )}
        </View>

        {/* Info */}
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <Text style={{ fontSize: 15, fontWeight: "700", color: "#2c1810" }} numberOfLines={1}>
              {store.name}
            </Text>
            {isNearest && (
              <View style={{ backgroundColor: "#6b1a32", borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 }}>
                <Text style={{ fontSize: 9, fontWeight: "800", color: "#f0e6d6", letterSpacing: 0.5 }}>NEAREST</Text>
              </View>
            )}
          </View>

          {store.distanceMiles !== null ? (
            <Text style={{ fontSize: 13, color: "#6b1a32", fontWeight: "600", marginTop: 3 }}>
              {store.distanceMiles.toFixed(1)} mi · {store.driveMinutes} min drive
            </Text>
          ) : store.address || store.city ? (
            <Text style={{ fontSize: 12, color: "#8b6e58", marginTop: 3 }} numberOfLines={1}>
              {[store.address, store.city].filter(Boolean).join(", ")}
            </Text>
          ) : null}

          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 6 }}>
            <View style={{ backgroundColor: "#f0e6d6", borderRadius: 20, paddingHorizontal: 10, paddingVertical: 3 }}>
              <Text style={{ fontSize: 11, color: "#8b6e58", fontWeight: "600" }}>
                {store.store_type === "restaurant" ? "Restaurant"
                  : store.store_type === "bakery" ? "Bakery"
                  : store.store_type === "home_based" ? "Home Kitchen"
                  : store.store_type === "food_truck" ? "Food Truck"
                  : store.store_type === "cafe" ? "Cafe"
                  : "Grocery"}
              </Text>
            </View>
            {store.dealCount > 0 && (
              <Text style={{ fontSize: 11, color: "#3d4e2a", fontWeight: "600" }}>
                {store.dealCount} deals
              </Text>
            )}
          </View>
        </View>

        {/* Navigate arrow */}
        {store.latitude && store.longitude && (
          <TouchableOpacity
            onPress={(e) => {
              e.stopPropagation();
              openMaps(store.latitude!, store.longitude!, store.name);
            }}
            style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: "#f0e6d6", alignItems: "center", justifyContent: "center" }}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons name="navigate-outline" size={18} color="#6b1a32" />
          </TouchableOpacity>
        )}
      </TouchableOpacity>
    );
  }, [userLoc, router]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#fdfaf6" }} edges={["top"]}>
      {/* Header */}
      <View style={{ backgroundColor: "#fff", paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: "#e8d9c3" }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            {router.canGoBack() && (
              <TouchableOpacity onPress={() => router.back()}>
                <Ionicons name="chevron-back" size={22} color="#6b1a32" />
              </TouchableOpacity>
            )}
            <Text style={{ fontSize: 20, fontWeight: "800", color: "#2c1810" }}>
              {foodOnly ? "Restaurants & food stores" : groceryOnly ? "Grocery stores" : "All stores near you"}
            </Text>
          </View>
          <View style={{ flexDirection: "row", gap: 6 }}>
            <TouchableOpacity
              onPress={getLocation}
              style={{ flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: userLoc ? "#f0fdf4" : "#f0e6d6", borderRadius: 20, paddingHorizontal: 12, paddingVertical: 7, borderWidth: 1, borderColor: userLoc ? "#d1fae5" : "#e8d9c3" }}
            >
              {locLoading
                ? <ActivityIndicator size="small" color="#6b1a32" />
                : <Ionicons name="location" size={14} color={userLoc ? "#3d4e2a" : "#6b1a32"} />
              }
              <Text style={{ fontSize: 12, fontWeight: "700", color: userLoc ? "#3d4e2a" : "#6b1a32" }}>
                {locLabel ?? (userLoc ? "Location on" : "Near me")}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setShowZipModal(!showZipModal)}
              style={{ flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "#f0e6d6", borderRadius: 20, paddingHorizontal: 10, paddingVertical: 7, borderWidth: 1, borderColor: "#e8d9c3" }}
            >
              <Ionicons name="pencil" size={12} color="#6b1a32" />
              <Text style={{ fontSize: 12, fontWeight: "700", color: "#6b1a32" }}>ZIP</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* ZIP / address input */}
        {showZipModal && (
          <View style={{ backgroundColor: "#fdfaf6", borderRadius: 14, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: "#e8d9c3" }}>
            <Text style={{ fontSize: 13, fontWeight: "700", color: "#2c1810", marginBottom: 8 }}>Enter your ZIP code or address</Text>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <TextInput
                placeholder="e.g. 22031 or Alexandria VA"
                placeholderTextColor="#b09880"
                value={zipInput}
                onChangeText={setZipInput}
                returnKeyType="go"
                style={{ flex: 1, backgroundColor: "#fff", borderRadius: 9, borderWidth: 1.5, borderColor: "#e8d9c3", paddingHorizontal: 12, paddingVertical: 8, fontSize: 14, color: "#2c1810" }}
                onSubmitEditing={async () => {
                  setZipLoading(true);
                  const r = await geocodeZipLocal(zipInput);
                  setZipLoading(false);
                  if (r) { setUserLoc({ lat: r.lat, lng: r.lng }); setLocLabel(r.label); setShowZipModal(false); setZipInput(""); }
                  else Alert.alert("Not found", "Try a 5-digit ZIP code.");
                }}
              />
              <TouchableOpacity
                onPress={async () => {
                  setZipLoading(true);
                  const r = await geocodeZipLocal(zipInput);
                  setZipLoading(false);
                  if (r) { setUserLoc({ lat: r.lat, lng: r.lng }); setLocLabel(r.label); setShowZipModal(false); setZipInput(""); }
                  else Alert.alert("Not found", "Try a 5-digit ZIP code.");
                }}
                disabled={zipLoading || !zipInput.trim()}
                style={{ backgroundColor: "#6b1a32", borderRadius: 9, paddingHorizontal: 16, alignItems: "center", justifyContent: "center", opacity: (!zipInput.trim() || zipLoading) ? 0.5 : 1 }}>
                {zipLoading ? <ActivityIndicator size="small" color="#f0e6d6" /> : <Text style={{ color: "#f0e6d6", fontWeight: "700" }}>Go</Text>}
              </TouchableOpacity>
            </View>
          </View>
        )}

        <View style={{ flexDirection: "row", alignItems: "center", backgroundColor: "#fafaf8", borderRadius: 12, borderWidth: 1.5, borderColor: "#e8d9c3", paddingHorizontal: 12, paddingVertical: 9, gap: 8 }}>
          <Ionicons name="search" size={16} color="#8b6e58" />
          <TextInput
            placeholder="Search by store name or city..."
            placeholderTextColor="#b09880"
            value={search}
            onChangeText={setSearch}
            style={{ flex: 1, fontSize: 14, color: "#2c1810" }}
          />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => setSearch("")}>
              <Ionicons name="close-circle" size={16} color="#b09880" />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {isLoading ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator size="large" color="#6b1a32" />
        </View>
      ) : (
        <FlatList
          data={stores}
          keyExtractor={(s) => s.id}
          renderItem={renderStore}
          contentContainerStyle={{ paddingTop: 14, paddingBottom: 32 }}
          showsVerticalScrollIndicator={false}
          removeClippedSubviews
          windowSize={5}
          maxToRenderPerBatch={8}
          initialNumToRender={10}
          refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor="#6b1a32" colors={["#6b1a32"]} />}
          ListHeaderComponent={
            <Text style={{ paddingHorizontal: 16, marginBottom: 10, fontSize: 12, color: "#8b6e58", fontStyle: "italic" }}>
              {stores.length} stores{userLoc ? " · sorted nearest first" : " · tap Near me to sort by distance"}
            </Text>
          }
          ListEmptyComponent={
            <View style={{ alignItems: "center", padding: 48 }}>
              <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: "#f0e6d6", alignItems: "center", justifyContent: "center", marginBottom: 14 }}>
                <Ionicons name="storefront-outline" size={32} color="#6b1a32" />
              </View>
              <Text style={{ fontSize: 16, fontWeight: "700", color: "#2c1810" }}>No stores found</Text>
              <Text style={{ fontSize: 13, color: "#8b6e58", marginTop: 6 }}>Try a different search</Text>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}
