import { ScrollView, View, Text, TouchableOpacity } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";

// Listing Terms v1.0 — original first-pass draft covering the six items a
// listing platform needs. Pending review by counsel before launch.
const SECTIONS = [
  {
    title: "1. Authority to list",
    body: "By submitting a store to LiveKaart you represent that you are the owner or an authorized representative of that store, and that you have the right to list it and to submit the information and photos you provide. Listing a store you are not authorized to represent is prohibited and may be unlawful.",
  },
  {
    title: "2. Accurate information",
    body: "You agree that the information you submit — including the store name, address, contact details, hours, prices, and products — is accurate and current to the best of your knowledge, and that you will keep it up to date. You are responsible for the content you post.",
  },
  {
    title: "3. License to display",
    body: "You grant LiveKaart a non-exclusive, royalty-free license to host, display, reproduce, and distribute the store information, logo, and photos you submit, for the purpose of operating and promoting the LiveKaart service. You retain ownership of what you submit.",
  },
  {
    title: "4. Our discretion",
    body: "LiveKaart may review, edit, reformat, categorize, suspend, or remove any listing or submitted content at its sole discretion, at any time and for any reason, including inaccuracy, policy violations, or requests from a store. Listings are not guaranteed to appear or remain.",
  },
  {
    title: "5. No endorsement; not liable for stores",
    body: "A listing on LiveKaart is not an endorsement, certification, or recommendation of any store, and does not create a partnership or agency relationship. LiveKaart is a discovery and information service; it does not sell products, process payments, or fulfill orders, and is not responsible for the products, prices, conduct, or practices of any listed store. Transactions are solely between shoppers and stores.",
  },
  {
    title: "6. Claiming or reporting a listing",
    body: "If you own a store that is listed and want to claim, correct, or remove it — or if you believe a listing is inaccurate, was submitted without authorization, or infringes your rights — contact us at support@livekaart.com. We will review reports and take appropriate action, which may include correcting or removing the listing.",
  },
  {
    title: "7. Changes to these terms",
    body: "We may update these Listing Terms. When we make material changes, we will update the version and date below and may ask you to re-accept. Your continued use after an update means you accept the current version.",
  },
  {
    title: "8. Contact",
    body: "Questions about these Listing Terms? Contact support@livekaart.com.",
  },
];

export default function ListingTermsScreen() {
  const router = useRouter();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#fdfaf6" }} edges={["top"]}>
      <View style={{ backgroundColor: "#FFF", flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: "#e8d9c3", gap: 12 }}>
        <TouchableOpacity onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={24} color="#1A1A1A" />
        </TouchableOpacity>
        <Text style={{ fontSize: 18, fontWeight: "700", color: "#1A1A1A" }}>Listing Terms</Text>
      </View>
      <ScrollView contentContainerStyle={{ padding: 20 }} showsVerticalScrollIndicator={false}>
        <Text style={{ fontSize: 13, color: "#9E9E9E", marginBottom: 4 }}>Version 1.0 · July 2026</Text>
        <Text style={{ fontSize: 14, color: "#555", lineHeight: 22, marginBottom: 20 }}>
          These Listing Terms apply when you list a store on LiveKaart. Please read them before submitting your application.
        </Text>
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
