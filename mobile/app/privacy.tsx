import { ScrollView, View, Text, TouchableOpacity } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";

const SECTIONS = [
  {
    title: "Information We Collect",
    body: "We collect your email address when you create an account. Store owners provide business name, address, and product pricing. Customers may optionally share location to find nearby stores.",
  },
  {
    title: "How We Use Your Information",
    body: "Your email is used for authentication only. Location data is used solely to calculate store distances — it is never stored on our servers. Deal prices and store information are shared publicly to help shoppers compare prices.",
  },
  {
    title: "Data Sharing",
    body: "We do not sell your personal information. Store information and deal prices are visible to all users. We do not share your email or location with third parties.",
  },
  {
    title: "Photos You Upload",
    body: "Product photos you contribute are stored securely and displayed publicly to help other shoppers identify products. You retain copyright but grant LiveKaart a license to display them.",
  },
  {
    title: "Data Retention",
    body: "You can download all your data or delete your account at any time from Profile → Download My Data or Delete Account. Deletion removes all personal information within 30 days.",
  },
  {
    title: "Contact Us",
    body: "Questions about your privacy? Email us at privacy@livekaart.com",
  },
];

export default function PrivacyScreen() {
  const router = useRouter();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#fdfaf6" }} edges={["top"]}>
      <View style={{ backgroundColor: "#FFF", flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: "#e8d9c3", gap: 12 }}>
        <TouchableOpacity onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={24} color="#1A1A1A" />
        </TouchableOpacity>
        <Text style={{ fontSize: 18, fontWeight: "700", color: "#1A1A1A" }}>Privacy Policy</Text>
      </View>
      <ScrollView contentContainerStyle={{ padding: 20 }} showsVerticalScrollIndicator={false}>
        <Text style={{ fontSize: 13, color: "#9E9E9E", marginBottom: 20 }}>Last updated: June 2026</Text>
        {SECTIONS.map((s) => (
          <View key={s.title} style={{ marginBottom: 24 }}>
            <Text style={{ fontSize: 16, fontWeight: "700", color: "#1A1A1A", marginBottom: 8 }}>{s.title}</Text>
            <Text style={{ fontSize: 14, color: "#555", lineHeight: 22 }}>{s.body}</Text>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
