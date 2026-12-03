import { TouchableOpacity, Text, View, Alert, ActivityIndicator } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useRouter } from "expo-router";
import { useAdjustPhoto } from "./AdjustPhotoModal";

interface Props {
  dealId: string;
  dealTitle: string;
  compact?: boolean;       // small inline button vs full banner
  onSuccess?: () => void;
}

export default function PhotoContributeButton({ dealId, dealTitle, compact, onSuccess }: Props) {
  const { session } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [uploading, setUploading] = useState(false);
  const { adjust: adjustPhoto, adjustNode: photoAdjustNode } = useAdjustPhoto(4 / 3);

  const pick = async (fromCamera: boolean) => {
    if (!session) {
      Alert.alert(
        "Sign in to contribute",
        "Create a free account to add photos and help other shoppers.",
        [
          { text: "Cancel", style: "cancel" },
          { text: "Sign in", onPress: () => router.push("/auth/login") },
        ]
      );
      return;
    }

    const perm = fromCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (perm.status !== "granted") {
      Alert.alert("Permission needed", fromCamera ? "Allow camera in Settings." : "Allow photos in Settings.");
      return;
    }

    const result = fromCamera
      ? await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.9 })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.9 });

    if (result.canceled || !result.assets?.[0]?.uri) return;
    const cropped = await adjustPhoto(result.assets[0].uri);
    if (!cropped?.uri) return;

    setUploading(true);
    try {
      const uri = cropped.uri;
      const ext = uri.split(".").pop()?.toLowerCase() ?? "jpg";
      const form = new FormData();
      form.append("photo", { uri, name: `product.${ext}`, type: `image/${ext}` } as any);

      // Use XHR — React Native's new fetch is strict about FormData file objects
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", `https://api.livekaart.com/deals/${dealId}/contribute-photo`);
        xhr.setRequestHeader("Authorization", `Bearer ${session!.access_token}`);
        xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Server error ${xhr.status}`)));
        xhr.onerror = () => reject(new Error("Network error — check your connection."));
        xhr.send(form);
      });

      // Invalidate so all screens showing this deal + same-title deals refresh
      queryClient.invalidateQueries({ queryKey: ["deals"] });
      queryClient.invalidateQueries({ queryKey: ["deal", dealId] });
      queryClient.invalidateQueries({ queryKey: ["shop-deals"] });
      queryClient.invalidateQueries({ queryKey: ["all-deals-checklist"] });

      Alert.alert("Thank you! 🙏", `Your photo for "${dealTitle}" is live. It's been applied to all stores carrying this product.`);
      onSuccess?.();
    } catch (e: any) {
      Alert.alert("Upload failed", e.message ?? "Please try again.");
    } finally {
      setUploading(false);
    }
  };

  const showOptions = () => {
    Alert.alert(
      "Add Product Photo",
      `Help shoppers by adding a photo for "${dealTitle}"`,
      [
        { text: "Take Photo", onPress: () => pick(true) },
        { text: "Choose from Gallery", onPress: () => pick(false) },
        { text: "Cancel", style: "cancel" },
      ]
    );
  };

  if (uploading) {
    return (
      <View style={compact ? styles.compactLoading : styles.bannerLoading}>
        <ActivityIndicator size="small" color="#6b1a32" />
        {!compact && <Text style={{ fontSize: 12, color: "#9E9E9E", marginLeft: 6 }}>Uploading...</Text>}
      </View>
    );
  }

  if (compact) {
    return (
      <>
        <TouchableOpacity onPress={showOptions} style={styles.compact} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Ionicons name="camera" size={13} color="#6b1a32" />
          <Text style={{ fontSize: 11, color: "#6b1a32", fontWeight: "700" }}>Add photo</Text>
        </TouchableOpacity>
        {photoAdjustNode}
      </>
    );
  }

  return (
    <>
      <TouchableOpacity onPress={showOptions} style={styles.banner} activeOpacity={0.8}>
        <View style={styles.bannerIcon}>
          <Ionicons name="camera-outline" size={22} color="#6b1a32" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 13, fontWeight: "700", color: "#1A1A1A" }}>Add a product photo</Text>
          <Text style={{ fontSize: 11, color: "#9E9E9E", marginTop: 1 }}>
            Help shoppers — your photo applies to all stores with this item
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={16} color="#BDBDBD" />
      </TouchableOpacity>
      {photoAdjustNode}
    </>
  );
}

const styles = {
  compact: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 3,
    backgroundColor: "#f0e6d6",
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  compactLoading: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    backgroundColor: "#F5F5F5",
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  banner: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    backgroundColor: "#f0e6d6",
    borderRadius: 14,
    padding: 14,
    gap: 12,
    borderWidth: 1,
    borderColor: "#e8d9c3",
  },
  bannerIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#FFFFFF",
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  bannerLoading: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    backgroundColor: "#F5F5F5",
    borderRadius: 14,
    padding: 14,
    gap: 8,
  },
};
