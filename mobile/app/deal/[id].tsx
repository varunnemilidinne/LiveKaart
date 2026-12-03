import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Share,
  Linking,
  Modal,
  StatusBar,
  Dimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { api, getPhotoUrl, expiryLabel } from "../../lib/api";
import PhotoContributeButton from "../../components/PhotoContributeButton";
import { prefetchStore } from "../../lib/storeCache";

const { width: SW, height: SH } = Dimensions.get("window");

export default function DealDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [photoOpen, setPhotoOpen] = useState(false);

  const { data: deal, isLoading } = useQuery({
    queryKey: ["deal", id],
    queryFn: () => api.deals.get(id!),
    enabled: !!id,
  });

  const { data: store } = useQuery({
    queryKey: ["store", deal?.business_id],
    queryFn: () => api.businesses.get(deal!.business_id!),
    enabled: !!deal?.business_id,
  });

  if (isLoading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#fdfaf6" }}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator size="large" color="#6b1a32" />
        </View>
      </SafeAreaView>
    );
  }

  if (!deal) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#fdfaf6" }}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ color: "#9E9E9E" }}>Deal not found</Text>
        </View>
      </SafeAreaView>
    );
  }

  const imageUrl = getPhotoUrl(deal.photo_url);
  const expiry = expiryLabel(deal.expiry_date);
  const hasRealPhoto = !!deal.photo_url;

  const handleDirections = () => {
    const address = store?.address ?? deal.city;
    if (address) {
      Linking.openURL(`https://maps.google.com/?q=${encodeURIComponent(address)}`);
    }
  };

  const handleShare = async () => {
    await Share.share({
      message: `Check out ${deal.title}${deal.price !== null ? ` for $${Number(deal.price).toFixed(2)}` : ""} at ${deal.store_name ?? store?.name ?? "a store near you"} on DesiDeals!`,
    });
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#fdfaf6" }} edges={["top"]}>

      {/* Full-screen photo lightbox */}
      <Modal visible={photoOpen} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setPhotoOpen(false)}>
        <View style={{ flex: 1, backgroundColor: "#000", alignItems: "center", justifyContent: "center" }}>
          <StatusBar hidden />
          {imageUrl && (
            <Image source={{ uri: imageUrl }} style={{ width: SW, height: SH * 0.85 }} contentFit="contain" />
          )}
          <TouchableOpacity
            onPress={() => setPhotoOpen(false)}
            style={{ position: "absolute", top: 52, right: 20, width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(255,255,255,0.15)", alignItems: "center", justifyContent: "center" }}
          >
            <Ionicons name="close" size={24} color="#fff" />
          </TouchableOpacity>
        </View>
      </Modal>

      <ScrollView showsVerticalScrollIndicator={false}>
        {/* Image — tap to open full screen */}
        <TouchableOpacity activeOpacity={hasRealPhoto ? 0.85 : 1} onPress={() => hasRealPhoto && setPhotoOpen(true)}>
          <View style={{ position: "relative" }}>
            {imageUrl ? (
              <Image source={{ uri: imageUrl }} style={{ width: "100%", height: 280 }} contentFit="cover" />
            ) : (
              <View style={{ width: "100%", height: 280, backgroundColor: "#f0e6d6", alignItems: "center", justifyContent: "center" }}>
                <Ionicons name="pricetag-outline" size={64} color="#c9a87c" />
              </View>
            )}
            {/* Back + Share overlay */}
            <View
              style={{
                position: "absolute",
                top: 16,
                left: 16,
                right: 16,
                flexDirection: "row",
                justifyContent: "space-between",
              }}
            >
              <TouchableOpacity
                onPress={() => router.back()}
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 20,
                  backgroundColor: "rgba(255,255,255,0.92)",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Ionicons name="arrow-back" size={20} color="#1A1A1A" />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleShare}
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 20,
                  backgroundColor: "rgba(255,255,255,0.92)",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Ionicons name="share-outline" size={20} color="#1A1A1A" />
              </TouchableOpacity>
            </View>
            {/* Expiry badge */}
            <View
              style={{
                position: "absolute",
                bottom: 16,
                left: 16,
                backgroundColor: expiry === "Expired" ? "#9E9E9E" : "#6b1a32",
                borderRadius: 8,
                paddingHorizontal: 10,
                paddingVertical: 5,
              }}
            >
              <Text style={{ color: "#FFF", fontSize: 13, fontWeight: "700" }}>
                {expiry}
              </Text>
            </View>
            {hasRealPhoto && (
              <View style={{ position: "absolute", bottom: 16, right: 16, backgroundColor: "rgba(0,0,0,0.45)", borderRadius: 8, paddingHorizontal: 9, paddingVertical: 5, flexDirection: "row", alignItems: "center", gap: 4 }}>
                <Ionicons name="expand-outline" size={13} color="#fff" />
                <Text style={{ color: "#fff", fontSize: 11, fontWeight: "600" }}>Tap to expand</Text>
              </View>
            )}
          </View>
        </TouchableOpacity>

        {/* Content card */}
        <View
          style={{
            backgroundColor: "#FFFFFF",
            borderTopLeftRadius: 24,
            borderTopRightRadius: 24,
            marginTop: -20,
            padding: 20,
            paddingBottom: 32,
            shadowColor: "#000",
            shadowOffset: { width: 0, height: -4 },
            shadowOpacity: 0.06,
            shadowRadius: 12,
            elevation: 6,
          }}
        >
          {/* Category badge */}
          <View
            style={{
              backgroundColor: "#f0e6d6",
              borderRadius: 6,
              paddingHorizontal: 10,
              paddingVertical: 4,
              alignSelf: "flex-start",
              marginBottom: 10,
            }}
          >
            <Text style={{ fontSize: 12, fontWeight: "600", color: "#6b1a32" }}>
              {deal.category}
            </Text>
          </View>

          <Text style={{ fontSize: 22, fontWeight: "800", color: "#1A1A1A", marginBottom: 8 }}>
            {deal.title}
          </Text>

          {/* Pricing */}
          {deal.price !== null && (
            <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8, marginBottom: 16 }}>
              <Text style={{ fontSize: 36, fontWeight: "900", color: "#6b1a32" }}>
                {`$${Number(deal.price).toFixed(2)}`}
              </Text>
            </View>
          )}

          {!!deal.city && (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 16 }}>
              <Ionicons name="location-outline" size={14} color="#9E9E9E" />
              <Text style={{ fontSize: 13, color: "#757575" }}>{deal.city}</Text>
            </View>
          )}

          {!!deal.description && (
            <>
              <Text style={{ fontSize: 16, fontWeight: "700", color: "#1A1A1A", marginBottom: 8 }}>
                About
              </Text>
              <Text style={{ fontSize: 14, color: "#757575", lineHeight: 22, marginBottom: 20 }}>
                {deal.description}
              </Text>
            </>
          )}

          {/* Photo contribution */}
          <View style={{ marginBottom: 20 }}>
            <PhotoContributeButton dealId={deal.id} dealTitle={deal.title} />
          </View>

          {/* Divider */}
          <View style={{ height: 1, backgroundColor: "#F5F5F5", marginBottom: 20 }} />

          {/* Store info */}
          {store && (
            <TouchableOpacity
              onPressIn={() => prefetchStore(store.id, store.name)}
              onPress={() => router.push(`/store/${store.id}`)}
              activeOpacity={0.85}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 12,
                backgroundColor: "#fdfaf6",
                borderRadius: 14,
                padding: 14,
                marginBottom: 20,
              }}
            >
              <View
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 12,
                  backgroundColor: "#f0e6d6",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Ionicons name="storefront" size={22} color="#6b1a32" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 15, fontWeight: "700", color: "#1A1A1A" }}>
                  {store.name}
                </Text>
                {!!store.address && (
                  <Text style={{ fontSize: 12, color: "#9E9E9E", marginTop: 2 }} numberOfLines={1}>
                    {store.address}
                  </Text>
                )}
              </View>
              <Ionicons name="chevron-forward" size={16} color="#BDBDBD" />
            </TouchableOpacity>
          )}

          {/* CTA buttons */}
          <View style={{ gap: 12 }}>
            {!!(store?.address || deal.city) && (
              <TouchableOpacity
                onPress={handleDirections}
                style={{
                  backgroundColor: "#6b1a32",
                  borderRadius: 14,
                  paddingVertical: 16,
                  alignItems: "center",
                  flexDirection: "row",
                  justifyContent: "center",
                  gap: 8,
                }}
              >
                <Ionicons name="navigate" size={18} color="#FFF" />
                <Text style={{ color: "#FFF", fontSize: 16, fontWeight: "700" }}>
                  Get Directions
                </Text>
              </TouchableOpacity>
            )}
            {!!store && (
              <TouchableOpacity
                onPressIn={() => prefetchStore(store.id, store.name)}
                onPress={() => router.push(`/store/${store.id}`)}
                style={{
                  backgroundColor: "#f0e6d6",
                  borderRadius: 14,
                  paddingVertical: 16,
                  alignItems: "center",
                  flexDirection: "row",
                  justifyContent: "center",
                  gap: 8,
                }}
              >
                <Ionicons name="storefront-outline" size={18} color="#6b1a32" />
                <Text style={{ color: "#6b1a32", fontSize: 16, fontWeight: "700" }}>
                  View All Store Deals
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
