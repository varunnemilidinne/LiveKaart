import { View, Text, TouchableOpacity, Dimensions } from "react-native";
import { memo, useState } from "react";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Deal, getPhotoUrl, expiryLabel, getCategoryStyle } from "../lib/api";
import { useCart } from "../lib/cart";
import { useAuth } from "../lib/auth";
import PhotoContributeButton from "./PhotoContributeButton";
import SignInPrompt from "./SignInPrompt";

const { width } = Dimensions.get("window");
const CARD_WIDTH = (width - 48) / 2;


interface Props {
  deal: Deal;
  onSave?: (deal: Deal) => void;
  saved?: boolean;
}

function DealCard({ deal, onSave, saved }: Props) {
  const router = useRouter();
  const { addItem, removeItem, isInCart } = useCart();
  const { session } = useAuth();
  const [showPrompt, setShowPrompt] = useState(false);
  const photoUrl = getPhotoUrl(deal.photo_url);
  const hasPhoto = !!photoUrl;
  const catStyle = getCategoryStyle(deal.category);
  const expiry = expiryLabel(deal.expiry_date);
  const isExpired = expiry === "Expired";
  const inCart = isInCart(deal.id);

  return (
    <TouchableOpacity
      activeOpacity={0.92}
      onPress={() => router.push(`/deal/${deal.id}`)}
      style={{
        width: CARD_WIDTH,
        backgroundColor: "#FFFFFF",
        borderRadius: 16,
        marginBottom: 16,
        boxShadow: "0 2px 8px rgba(0,0,0,0.08)",
        elevation: 3,
        overflow: "hidden",
      } as any}
    >
      {/* Image area */}
      <View style={{ position: "relative" }}>
        {hasPhoto ? (
          <Image
            source={{ uri: photoUrl! }}
            style={{ width: "100%", height: 130 }}
            contentFit="cover"
            transition={200}
          />
        ) : (
          <View style={{ width: "100%", height: 130, backgroundColor: "#f0e6d6", alignItems: "center", justifyContent: "center" }}>
            <View style={{ width: 52, height: 52, borderRadius: 14, backgroundColor: "#e8d9c3", alignItems: "center", justifyContent: "center", marginBottom: 6 }}>
              <Text style={{ fontSize: 18, fontWeight: "800", color: "#6b1a32" }}>
                {(deal.title || deal.category || "?").trim().split(" ").filter((w: string) => w.length > 0).slice(0, 2).map((w: string) => w[0]).join("").toUpperCase()}
              </Text>
            </View>
            <TouchableOpacity onPress={(e) => { e.stopPropagation(); }} style={{ marginTop: 2 }}>
              <PhotoContributeButton dealId={deal.id} dealTitle={deal.title} compact />
            </TouchableOpacity>
          </View>
        )}

        {/* Expiry badge */}
        <View style={{ position: "absolute", top: 8, left: 8, backgroundColor: isExpired ? "#9E9E9E" : "#6b1a32", borderRadius: 6, paddingHorizontal: 6, paddingVertical: 3 }}>
          <Text style={{ color: "#FFF", fontSize: 10, fontWeight: "700" }}>{expiry}</Text>
        </View>

        {/* Save button */}
        {onSave && (
          <TouchableOpacity
            onPress={() => session ? onSave(deal) : setShowPrompt(true)}
            style={{ position: "absolute", top: 6, right: 6, backgroundColor: "rgba(255,255,255,0.92)", borderRadius: 20, padding: 5 }}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons name={saved ? "heart" : "heart-outline"} size={16} color={saved ? "#6b1a32" : "#9E9E9E"} />
          </TouchableOpacity>
        )}

        {/* Camera overlay on existing photo */}
        {hasPhoto && (
          <TouchableOpacity
            onPress={(e) => { e.stopPropagation(); }}
            style={{ position: "absolute", bottom: 6, right: 6 }}
          >
            <PhotoContributeButton dealId={deal.id} dealTitle={deal.title} compact />
          </TouchableOpacity>
        )}
      </View>

      {/* Content */}
      <View style={{ padding: 10 }}>
        <Text style={{ fontSize: 13, fontWeight: "600", color: "#1A1A1A", marginBottom: 2 }} numberOfLines={2}>
          {deal.title}
        </Text>
        <Text style={{ fontSize: 11, color: "#9E9E9E", marginBottom: 6 }}>
          {deal.category}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 4 }}>
          {deal.price !== null ? (
            <Text style={{ fontSize: 16, fontWeight: "800", color: "#6b1a32" }}>
              ${Number(deal.price).toFixed(2)}
            </Text>
          ) : (
            <Text style={{ fontSize: 13, color: "#9E9E9E" }}>Price TBD</Text>
          )}
          <TouchableOpacity
            onPress={(e) => {
              e.stopPropagation();
              if (!session) { setShowPrompt(true); return; }
              inCart ? removeItem(deal.id) : addItem(deal);
            }}
            style={{ backgroundColor: inCart ? "#fde8e8" : "#6b1a32", borderRadius: 10, width: 30, height: 30, alignItems: "center", justifyContent: "center" }}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          >
            <Ionicons name={inCart ? "remove" : "add"} size={18} color={inCart ? "#c0392b" : "#FFF"} />
          </TouchableOpacity>
        </View>
      </View>
      <SignInPrompt visible={showPrompt} onClose={() => setShowPrompt(false)} />
    </TouchableOpacity>
  );
}

export default memo(DealCard);
