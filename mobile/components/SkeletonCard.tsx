import { useEffect, useRef } from "react";
import { View, Animated, Dimensions, Platform } from "react-native";

const { width: SCREEN_W } = Dimensions.get("window");
const CARD_W = Math.floor((SCREEN_W - 16 * 2 - 12) / 2);

export function SkeletonBox({ width, height, radius = 8, style }: { width: number | string; height: number; radius?: number; style?: any }) {
  const anim = useRef(new Animated.Value(0.4)).current;

  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(anim, { toValue: 1, duration: 700, useNativeDriver: Platform.OS !== "web" }),
        Animated.timing(anim, { toValue: 0.4, duration: 700, useNativeDriver: Platform.OS !== "web" }),
      ])
    ).start();
  }, []);

  return (
    <Animated.View
      style={[{ width, height, borderRadius: radius, backgroundColor: "#e8d9c3", opacity: anim }, style]}
    />
  );
}

export function SkeletonDealCard() {
  return (
    <View style={{ width: CARD_W, backgroundColor: "#fff", borderRadius: 16, marginBottom: 16, overflow: "hidden", borderWidth: 1, borderColor: "#f0e6d6" }}>
      <SkeletonBox width="100%" height={130} radius={0} />
      <View style={{ padding: 10, gap: 6 }}>
        <SkeletonBox width="80%" height={12} />
        <SkeletonBox width="50%" height={10} />
        <SkeletonBox width="40%" height={16} />
      </View>
    </View>
  );
}

export function SkeletonStoreCard() {
  return (
    <View style={{ width: 150, backgroundColor: "#fff", borderRadius: 16, borderWidth: 1.5, borderColor: "#f0e6d6", padding: 14 }}>
      <SkeletonBox width={60} height={60} radius={12} />
      <View style={{ marginTop: 10, gap: 6 }}>
        <SkeletonBox width="80%" height={12} />
        <SkeletonBox width="60%" height={10} />
        <SkeletonBox width="40%" height={11} />
      </View>
    </View>
  );
}

export function SkeletonRow({ count = 3, Card }: { count?: number; Card: () => JSX.Element }) {
  return (
    <View style={{ flexDirection: "row", paddingHorizontal: 16, gap: 10, paddingBottom: 6 }}>
      {Array.from({ length: count }).map((_, i) => <Card key={i} />)}
    </View>
  );
}
