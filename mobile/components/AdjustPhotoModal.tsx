import { useEffect, useRef, useState, useCallback } from "react";
import {
  View, Text, TouchableOpacity, Modal, ActivityIndicator,
  PanResponder, Dimensions, Image as RNImage,
} from "react-native";
import { SafeAreaView, SafeAreaProvider } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";

type Result = { uri: string; base64?: string };

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

// Promise-based photo cropper. Usage:
//   const { adjust, adjustNode } = useAdjustPhoto(1);
//   const cropped = await adjust(pickedUri);   // null if cancelled
//   ...render {adjustNode} once in the screen.
export function useAdjustPhoto(aspect = 1) {
  const [uri, setUri] = useState<string | null>(null);
  const [visible, setVisible] = useState(false);
  const resolver = useRef<((r: Result | null) => void) | null>(null);

  const adjust = useCallback((imageUri: string) => {
    return new Promise<Result | null>((resolve) => {
      resolver.current = resolve;
      setUri(imageUri);
      setVisible(true);
    });
  }, []);

  const finish = (r: Result | null) => {
    setVisible(false);
    setUri(null);
    resolver.current?.(r);
    resolver.current = null;
  };

  const adjustNode = (
    <AdjustPhotoModal
      visible={visible}
      imageUri={uri}
      aspect={aspect}
      onCancel={() => finish(null)}
      onDone={(r) => finish(r)}
    />
  );

  return { adjust, adjustNode };
}

function AdjustPhotoModal({
  visible, imageUri, aspect, onCancel, onDone,
}: {
  visible: boolean;
  imageUri: string | null;
  aspect: number;
  onCancel: () => void;
  onDone: (r: Result) => void;
}) {
  const screenW = Dimensions.get("window").width;
  const FRAME_W = Math.min(screenW - 48, 360);
  const FRAME_H = FRAME_W / aspect;

  const [nat, setNat] = useState<{ w: number; h: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [tx, setTx] = useState(0);
  const [ty, setTy] = useState(0);
  const [saving, setSaving] = useState(false);

  // contain = whole image fits the frame (zoom 1); cover = fills it. Zoom ranges
  // from contain up past cover, so the owner can shrink to show the whole photo
  // (nothing cut off) or zoom in to crop tighter. Defaults to filled.
  const containScale = nat ? Math.min(FRAME_W / nat.w, FRAME_H / nat.h) : 1;
  const coverScale = nat ? Math.max(FRAME_W / nat.w, FRAME_H / nat.h) : 1;
  const baseScale = containScale;
  const zMax = nat ? Math.max(3, (coverScale / containScale) * 2.5) : 3;

  // Refs so the (once-created) PanResponders read live values.
  const zoomRef = useRef(1); zoomRef.current = zoom;
  const txRef = useRef(0); txRef.current = tx;
  const tyRef = useRef(0); tyRef.current = ty;
  const natRef = useRef<{ w: number; h: number } | null>(null); natRef.current = nat;
  const zMaxRef = useRef(3); zMaxRef.current = zMax;
  const startTx = useRef(0); const startTy = useRef(0);
  const trackW = useRef(FRAME_W);

  useEffect(() => {
    if (!visible || !imageUri) return;
    setZoom(1); setTx(0); setTy(0); setNat(null);
    RNImage.getSize(
      imageUri,
      (w, h) => {
        setNat({ w, h });
        const contain = Math.min(FRAME_W / w, FRAME_H / h);
        const cover = Math.max(FRAME_W / w, FRAME_H / h);
        setZoom(contain > 0 ? cover / contain : 1); // start filled, but able to zoom out
      },
      () => setNat({ w: FRAME_W, h: FRAME_H })
    );
  }, [visible, imageUri]);

  const clampTranslate = (x: number, y: number, z: number) => {
    const n = natRef.current;
    if (!n) return { x: 0, y: 0 };
    const s = Math.min(FRAME_W / n.w, FRAME_H / n.h) * z;
    const maxTx = Math.max(0, (n.w * s - FRAME_W) / 2);
    const maxTy = Math.max(0, (n.h * s - FRAME_H) / 2);
    return { x: clamp(x, -maxTx, maxTx), y: clamp(y, -maxTy, maxTy) };
  };

  const applyZoom = (z: number) => {
    const zz = clamp(z, 1, zMaxRef.current);
    const c = clampTranslate(txRef.current, tyRef.current, zz);
    setZoom(zz); setTx(c.x); setTy(c.y);
  };

  // Ref-stored so the once-created slider PanResponder always calls the latest.
  const sliderHandler = useRef<(x: number) => void>(() => {});
  sliderHandler.current = (x: number) => applyZoom(1 + (x / trackW.current) * (zMaxRef.current - 1));

  const imagePan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => { startTx.current = txRef.current; startTy.current = tyRef.current; },
      onPanResponderMove: (_, g) => {
        const c = clampTranslate(startTx.current + g.dx, startTy.current + g.dy, zoomRef.current);
        setTx(c.x); setTy(c.y);
      },
    })
  ).current;

  const sliderPan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (e) => sliderHandler.current(e.nativeEvent.locationX),
      onPanResponderMove: (e) => sliderHandler.current(e.nativeEvent.locationX),
    })
  ).current;

  const s = baseScale * zoom;
  const Dw = nat ? nat.w * s : FRAME_W;
  const Dh = nat ? nat.h * s : FRAME_H;

  const handleUse = async () => {
    if (!nat || !imageUri) { if (imageUri) onDone({ uri: imageUri }); return; }
    setSaving(true);
    try {
      let cropX = (Dw / 2 - FRAME_W / 2 - tx) / s;
      let cropY = (Dh / 2 - FRAME_H / 2 - ty) / s;
      // When zoomed out past the frame the crop would exceed the image — cap it.
      let cropW = Math.min(FRAME_W / s, nat.w);
      let cropH = Math.min(FRAME_H / s, nat.h);
      cropX = clamp(cropX, 0, Math.max(0, nat.w - cropW));
      cropY = clamp(cropY, 0, Math.max(0, nat.h - cropH));
      // Lazy-load the native cropper so the screen still renders where the module
      // isn't available (e.g. the web preview); there we fall back to the full image.
      const IM = require("expo-image-manipulator");
      const res = await IM.manipulateAsync(
        imageUri,
        [{ crop: { originX: Math.round(cropX), originY: Math.round(cropY), width: Math.round(cropW), height: Math.round(cropH) } }],
        { compress: 0.85, format: IM.SaveFormat?.JPEG ?? "jpeg", base64: true }
      );
      onDone({ uri: res.uri, base64: res.base64 });
    } catch {
      onDone({ uri: imageUri });
    } finally { setSaving(false); }
  };

  // Use the original image, but still re-encode to get base64 so every caller
  // gets a consistent { uri, base64 } (base64 is the reliable RN upload path).
  const handleFull = async () => {
    if (!imageUri) return;
    try {
      const IM = require("expo-image-manipulator");
      const res = await IM.manipulateAsync(imageUri, [], { compress: 0.85, format: IM.SaveFormat?.JPEG ?? "jpeg", base64: true });
      onDone({ uri: res.uri, base64: res.base64 });
    } catch {
      onDone({ uri: imageUri });
    }
  };

  const thumbX = ((zoom - 1) / (zMax - 1)) * trackW.current;

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onCancel}>
      <SafeAreaProvider>
      <SafeAreaView style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.95)" }} edges={["top", "bottom"]}>
        {/* Header */}
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 18, paddingVertical: 14 }}>
          <TouchableOpacity onPress={onCancel} style={{ backgroundColor: "rgba(255,255,255,0.14)", borderRadius: 9999, paddingHorizontal: 18, paddingVertical: 8 }}>
            <Text style={{ color: "#fff", fontWeight: "700", fontSize: 14 }}>Cancel</Text>
          </TouchableOpacity>
          <Text style={{ color: "#fff", fontWeight: "800", fontSize: 15 }}>Adjust Photo</Text>
          <TouchableOpacity onPress={handleUse} disabled={saving || !nat} style={{ backgroundColor: "#6b1a32", borderRadius: 9999, paddingHorizontal: 18, paddingVertical: 8, opacity: saving || !nat ? 0.6 : 1 }}>
            {saving ? <ActivityIndicator size="small" color="#fff" /> : <Text style={{ color: "#fff", fontWeight: "800", fontSize: 14 }}>Use Photo</Text>}
          </TouchableOpacity>
        </View>

        {/* Crop frame */}
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <View
            {...imagePan.panHandlers}
            style={{ width: FRAME_W, height: FRAME_H, borderRadius: aspect === 1 ? 14 : 10, borderWidth: 2, borderColor: "rgba(255,255,255,0.85)", overflow: "hidden", backgroundColor: "#111" }}
          >
            {nat && imageUri ? (
              <Image
                source={{ uri: imageUri }}
                contentFit="fill"
                style={{ position: "absolute", width: Dw, height: Dh, left: FRAME_W / 2 - Dw / 2 + tx, top: FRAME_H / 2 - Dh / 2 + ty }}
              />
            ) : (
              <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}><ActivityIndicator color="#fff" /></View>
            )}
          </View>
          <Text style={{ color: "rgba(255,255,255,0.5)", fontSize: 12, marginTop: 14 }}>Drag to reposition · slide to zoom</Text>
        </View>

        {/* Zoom slider */}
        <View style={{ paddingHorizontal: 24, paddingBottom: 10, flexDirection: "row", alignItems: "center", gap: 14 }}>
          <Ionicons name="remove" size={20} color="rgba(255,255,255,0.7)" />
          <View
            {...sliderPan.panHandlers}
            onLayout={(e) => { trackW.current = e.nativeEvent.layout.width; }}
            style={{ flex: 1, height: 34, justifyContent: "center" }}
          >
            <View style={{ height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.25)" }}>
              <View style={{ position: "absolute", height: 4, borderRadius: 2, backgroundColor: "#6b1a32", width: Math.max(0, thumbX) }} />
            </View>
            <View style={{ position: "absolute", left: clamp(thumbX - 9, 0, trackW.current - 18), width: 18, height: 18, borderRadius: 9, backgroundColor: "#fff" }} />
          </View>
          <Ionicons name="add" size={22} color="rgba(255,255,255,0.7)" />
        </View>

        {/* Use full image */}
        <View style={{ alignItems: "center", paddingBottom: 8, paddingTop: 4 }}>
          <TouchableOpacity onPress={handleFull} style={{ backgroundColor: "rgba(255,255,255,0.12)", borderRadius: 9999, paddingHorizontal: 22, paddingVertical: 11 }}>
            <Text style={{ color: "#fff", fontWeight: "700", fontSize: 14 }}>Use full image (no crop)</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}
