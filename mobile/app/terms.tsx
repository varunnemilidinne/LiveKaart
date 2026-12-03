import { ScrollView, View, Text, TouchableOpacity } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";

const SECTIONS = [
  { title: "1. Acceptance", body: "By using LiveKaart you agree to these terms. If you don't agree, please don't use the app." },
  { title: "2. Store Owners", body: "Store owners are responsible for the accuracy of prices they post. Posting false prices intentionally may result in account suspension. LiveKaart is not responsible for price discrepancies between the app and in-store." },
  { title: "3. Customers", body: "Prices in the app are provided by store owners and community contributors. Always confirm prices in-store before purchase. LiveKaart does not guarantee price accuracy." },
  { title: "4. Photo Contributions", body: "You may only upload photos you own or have rights to. Do not upload photos containing personal information, offensive content, or copyrighted material." },
  { title: "5. Prohibited Conduct", body: "You may not post fake deals, spam, scrape the app, or use automated tools. Violations may result in immediate account termination." },
  { title: "6. Intellectual Property", body: "The LiveKaart name, logo, and app design are owned by LiveKaart. User-submitted deal information remains the property of the submitter." },
  { title: "7. Limitation of Liability", body: "LiveKaart is provided 'as is'. We are not liable for any damages arising from use of the app, including incorrect pricing information." },
  { title: "8. Changes to Terms", body: "We may update these terms with notice via the app. Continued use after changes means you accept the new terms." },
  { title: "9. Contact", body: "Questions? Contact us at support@livekaart.com" },
];

export default function TermsScreen() {
  const router = useRouter();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#fdfaf6" }} edges={["top"]}>
      <View style={{ backgroundColor: "#FFF", flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: "#e8d9c3", gap: 12 }}>
        <TouchableOpacity onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={24} color="#1A1A1A" />
        </TouchableOpacity>
        <Text style={{ fontSize: 18, fontWeight: "700", color: "#1A1A1A" }}>Terms of Service</Text>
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
