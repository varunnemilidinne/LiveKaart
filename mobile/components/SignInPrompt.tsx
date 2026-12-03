import { View, Text, TouchableOpacity, Modal, Pressable } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";

interface Props {
  visible: boolean;
  onClose: () => void;
  message?: string;
}

export default function SignInPrompt({ visible, onClose, message }: Props) {
  const router = useRouter();

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "flex-end" }} onPress={onClose}>
        <Pressable onPress={() => {}}>
          <View style={{ backgroundColor: "#fff", borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 28, paddingBottom: 40 }}>
            <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: "#f0e6d6", alignItems: "center", justifyContent: "center", alignSelf: "center", marginBottom: 16 }}>
              <Ionicons name="lock-closed-outline" size={26} color="#6b1a32" />
            </View>
            <Text style={{ fontSize: 18, fontWeight: "800", color: "#2c1810", textAlign: "center", marginBottom: 8 }}>
              Sign in to continue
            </Text>
            <Text style={{ fontSize: 14, color: "#8b6e58", textAlign: "center", marginBottom: 28, lineHeight: 20 }}>
              {message ?? "Create a free account to add items, save deals, and sync your cart across devices."}
            </Text>
            <TouchableOpacity
              onPress={() => { onClose(); router.push("/auth/login"); }}
              style={{ backgroundColor: "#6b1a32", borderRadius: 14, paddingVertical: 15, alignItems: "center", marginBottom: 12 }}
            >
              <Text style={{ color: "#fff", fontWeight: "800", fontSize: 15 }}>Sign in</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={onClose} style={{ paddingVertical: 10, alignItems: "center" }}>
              <Text style={{ color: "#8b6e58", fontWeight: "600", fontSize: 14 }}>Browse as guest</Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
