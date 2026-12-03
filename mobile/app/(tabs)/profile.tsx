import {
  View,
  Text,
  TouchableOpacity,
  Alert,
  ScrollView,
  Modal,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useState, useEffect } from "react";
import { useRouter } from "expo-router";
import { useAuth } from "../../lib/auth";
import { supabase } from "../../lib/supabase";

const API_BASE = "https://api.livekaart.com";

function MenuItem({
  icon,
  label,
  onPress,
  danger,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  danger?: boolean;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.7}
      style={{
        flexDirection: "row",
        alignItems: "center",
        paddingVertical: 16,
        paddingHorizontal: 16,
        gap: 14,
        borderBottomWidth: 1,
        borderBottomColor: "#F5F5F5",
        backgroundColor: "#FFFFFF",
      }}
    >
      <View
        style={{
          width: 36,
          height: 36,
          borderRadius: 10,
          backgroundColor: danger ? "#FFF0F0" : "#f0e6d6",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Ionicons name={icon} size={18} color={danger ? "#EF4444" : "#6b1a32"} />
      </View>
      <Text style={{ flex: 1, fontSize: 15, fontWeight: "500", color: danger ? "#EF4444" : "#1A1A1A" }}>
        {label}
      </Text>
      {!danger && <Ionicons name="chevron-forward" size={16} color="#BDBDBD" />}
    </TouchableOpacity>
  );
}

export default function ProfileScreen() {
  const { session, role, signOut } = useAuth();
  const router = useRouter();

  const meta = session?.user?.user_metadata ?? {};
  const displayName = meta.name || session?.user?.email?.split("@")[0] || "User";
  const initials = displayName.split(" ").filter(Boolean).slice(0, 2).map((w: string) => w[0]).join("").toUpperCase();

  // Edit modal state
  const [editVisible, setEditVisible] = useState(false);
  const [name, setName] = useState<string>(meta.name ?? "");
  const [phone, setPhone] = useState<string>(meta.phone ?? "");
  const [street, setStreet] = useState<string>(meta.home_street ?? "");
  const [city, setCity] = useState<string>(meta.home_city ?? "");
  const [addrState, setAddrState] = useState<string>(meta.home_state ?? "");
  const [zip, setZip] = useState<string>(meta.home_zip ?? "");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Store application status — so an owner who applied can always see where their
  // request stands (pending / approved / rejected) after leaving the submit screen.
  const [storeApp, setStoreApp] = useState<{ store_name?: string; status?: string; admin_notes?: string | null } | null>(null);
  useEffect(() => {
    const email = session?.user?.email;
    if (!email) { setStoreApp(null); return; }
    let alive = true;
    fetch(`https://livekaart.com/api/store-request?email=${encodeURIComponent(email)}`)
      .then((r) => r.json())
      .then((d) => { if (alive) setStoreApp(d?.request ?? null); })
      .catch(() => { if (alive) setStoreApp(null); });
    return () => { alive = false; };
  }, [session?.user?.email]);

  const handleSave = async () => {
    if (!session) return;
    setSaving(true);
    setSaveError(null);
    setSaved(false);
    try {
      const { error } = await supabase.auth.updateUser({
        data: {
          name: name.trim(),
          phone: phone.trim(),
          home_street: street.trim(),
          home_city: city.trim(),
          home_state: addrState.trim().toUpperCase().slice(0, 2),
          home_zip: zip.trim().replace(/\D/g, "").slice(0, 5),
        },
      });
      if (error) throw error;
      setSaved(true);
      setTimeout(() => { setSaved(false); setEditVisible(false); }, 1500);
    } catch (err: any) {
      setSaveError(err.message ?? "Could not save. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      "Delete Account",
      "This permanently deletes your account and all your data. This cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete Forever",
          style: "destructive",
          onPress: async () => {
            if (!session) return;
            try {
              const res = await fetch(`${API_BASE}/users/me`, {
                method: "DELETE",
                headers: { Authorization: `Bearer ${session.access_token}` },
              });
              if (!res.ok) throw new Error("Request failed");
              await signOut();
            } catch {
              Alert.alert("Error", "Could not delete your account. Please try again.");
            }
          },
        },
      ]
    );
  };

  if (!session) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#fdfaf6" }} edges={["top"]}>
        <View style={{ backgroundColor: "#FFFFFF", paddingHorizontal: 16, paddingTop: 8, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: "#e8d9c3" }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            {router.canGoBack() && (
              <TouchableOpacity onPress={() => router.back()}>
                <Ionicons name="chevron-back" size={22} color="#6b1a32" />
              </TouchableOpacity>
            )}
            <Text style={{ fontSize: 20, fontWeight: "800", color: "#2c1810" }}>My Account</Text>
          </View>
        </View>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 32 }}>
          <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: "#6b1a32", alignItems: "center", justifyContent: "center", marginBottom: 20 }}>
            <Ionicons name="person" size={32} color="#f0e6d6" />
          </View>
          <Text style={{ fontSize: 20, fontWeight: "700", color: "#2c1810", marginBottom: 8 }}>Sign in to LiveKaart</Text>
          <Text style={{ fontSize: 14, color: "#8b6e58", textAlign: "center", marginBottom: 32 }}>
            Save deals, track your favorite stores, and compare prices
          </Text>
          <TouchableOpacity
            onPress={() => router.push("/auth/login")}
            style={{ backgroundColor: "#6b1a32", borderRadius: 12, paddingVertical: 14, width: "100%", marginBottom: 10 }}
          >
            <Text style={{ color: "#f0e6d6", fontSize: 15, fontWeight: "700", textAlign: "center" }}>Log in</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => router.push("/auth/register-store")}
            style={{ backgroundColor: "transparent", borderRadius: 12, paddingVertical: 14, width: "100%", borderWidth: 1.5, borderColor: "#e8d9c3", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 }}
          >
            <Ionicons name="storefront-outline" size={16} color="#6b1a32" />
            <Text style={{ color: "#6b1a32", fontSize: 15, fontWeight: "600" }}>Sign up — it's free</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#fdfaf6" }} edges={["top"]}>
      <View style={{ backgroundColor: "#FFFFFF", paddingHorizontal: 16, paddingTop: 8, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: "#e8d9c3" }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <TouchableOpacity onPress={() => router.back()}>
            <Ionicons name="chevron-back" size={22} color="#6b1a32" />
          </TouchableOpacity>
          <Text style={{ fontSize: 22, fontWeight: "800", color: "#1A1A1A" }}>Profile</Text>
        </View>
      </View>

      <ScrollView showsVerticalScrollIndicator={false}>
        {/* Tappable user card — opens edit modal */}
        <TouchableOpacity
          onPress={() => setEditVisible(true)}
          activeOpacity={0.8}
          style={{ backgroundColor: "#fff", margin: 16, borderRadius: 16, padding: 20, flexDirection: "row", alignItems: "center", gap: 14, borderWidth: 1, borderColor: "#e8d9c3" }}
        >
          <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: "#6b1a32", alignItems: "center", justifyContent: "center" }}>
            <Text style={{ fontSize: 20, fontWeight: "800", color: "#f0e6d6" }}>{initials}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 16, fontWeight: "700", color: "#2c1810" }}>{displayName}</Text>
            <Text style={{ fontSize: 13, color: "#8b6e58", marginTop: 2 }}>{session.user.email}</Text>
            {role && (
              <View style={{ marginTop: 6, backgroundColor: role === "owner" ? "#f0e6d6" : "#f0fdf4", borderRadius: 9999, paddingHorizontal: 10, paddingVertical: 3, alignSelf: "flex-start", borderWidth: 1, borderColor: "#e8d9c3" }}>
                <Text style={{ fontSize: 11, fontWeight: "700", color: role === "owner" ? "#6b1a32" : "#3d4e2a" }}>
                  {role === "owner" ? "Store Owner" : "Shopper"}
                </Text>
              </View>
            )}
          </View>
          <Ionicons name="pencil-outline" size={18} color="#8b6e58" />
        </TouchableOpacity>

        {/* Store application status — visible until approved */}
        {storeApp && storeApp.status === "pending" && (
          <View style={{ backgroundColor: "#fff", marginHorizontal: 16, marginBottom: 16, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: "#f0dcae" }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: "#fbeed3", alignItems: "center", justifyContent: "center" }}>
                <Ionicons name="hourglass-outline" size={18} color="#b9760a" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 15, fontWeight: "800", color: "#1A1A1A" }}>Store application</Text>
                <Text style={{ fontSize: 12, fontWeight: "700", color: "#b9760a" }}>Pending review</Text>
              </View>
            </View>
            <Text style={{ fontSize: 13, color: "#8b6e58", lineHeight: 19, marginTop: 10 }}>
              {storeApp.store_name ? `"${storeApp.store_name}" is under review. ` : ""}We review applications within 24 hours and email you the moment you're approved — then your owner dashboard unlocks.
            </Text>
          </View>
        )}
        {storeApp && storeApp.status === "rejected" && (
          <View style={{ backgroundColor: "#fff", marginHorizontal: 16, marginBottom: 16, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: "#f3c2cd" }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: "#fdecef", alignItems: "center", justifyContent: "center" }}>
                <Ionicons name="close-circle-outline" size={18} color="#b3123f" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 15, fontWeight: "800", color: "#1A1A1A" }}>Store application</Text>
                <Text style={{ fontSize: 12, fontWeight: "700", color: "#b3123f" }}>Not approved</Text>
              </View>
            </View>
            {storeApp.admin_notes ? (
              <Text style={{ fontSize: 13, color: "#8b6e58", lineHeight: 19, marginTop: 10 }}>Reason: {storeApp.admin_notes}</Text>
            ) : null}
            <TouchableOpacity onPress={() => router.push("/auth/register-store")}
              style={{ marginTop: 12, backgroundColor: "#6b1a32", borderRadius: 10, paddingVertical: 11, alignItems: "center" }}>
              <Text style={{ color: "#fff", fontSize: 14, fontWeight: "700" }}>Apply again</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Menu */}
        <View style={{ backgroundColor: "#FFFFFF", borderRadius: 16, marginHorizontal: 16, marginBottom: 16, overflow: "hidden", boxShadow: "0 2px 4px rgba(0,0,0,0.04)" } as any}>
          {role === "admin" && (
            <MenuItem icon="shield" label="Admin Panel" onPress={() => router.push("/admin")} />
          )}
          {role === "owner" && (
            <MenuItem icon="storefront" label="Owner Dashboard" onPress={() => router.push("/owner")} />
          )}
          <MenuItem icon="heart" label="Saved Deals" onPress={() => router.replace("/favorites")} />
          <MenuItem icon="wallet-outline" label="My Savings History" onPress={() => router.push("/(tabs)/savings")} />
          <MenuItem icon="shield-checkmark" label="Privacy Policy" onPress={() => router.push("/privacy")} />
          <MenuItem icon="document-text" label="Terms of Service" onPress={() => router.push("/terms")} />
        </View>

        <View style={{ backgroundColor: "#FFFFFF", borderRadius: 16, marginHorizontal: 16, marginBottom: 32, overflow: "hidden" }}>
          <MenuItem icon="log-out" label="Sign Out" onPress={signOut} danger />
          <MenuItem icon="trash" label="Delete My Account" onPress={handleDeleteAccount} danger />
        </View>
      </ScrollView>

      {/* ── Edit Profile Modal ─────────────────────────────────────── */}
      <Modal
        visible={editVisible}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setEditVisible(false)}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: "#f5f0eb" }} edges={["top"]}>
          <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
            {/* Modal header */}
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, paddingVertical: 14, backgroundColor: "#fff", borderBottomWidth: 1, borderBottomColor: "#e8d9c3" }}>
              <Text style={{ fontSize: 17, fontWeight: "800", color: "#2c1810" }}>Edit Profile</Text>
              <TouchableOpacity onPress={() => setEditVisible(false)} style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: "#f0e6d6", alignItems: "center", justifyContent: "center" }}>
                <Ionicons name="close" size={18} color="#6b1a32" />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 48 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">

              {/* Avatar row */}
              <View style={{ flexDirection: "row", alignItems: "center", gap: 14, marginBottom: 24 }}>
                <View style={{ width: 60, height: 60, borderRadius: 30, backgroundColor: "#6b1a32", alignItems: "center", justifyContent: "center" }}>
                  <Text style={{ fontSize: 22, fontWeight: "900", color: "#f0e6d6" }}>{initials}</Text>
                </View>
                <View>
                  <Text style={{ fontSize: 18, fontWeight: "800", color: "#2c1810" }}>{displayName}</Text>
                  <Text style={{ fontSize: 13, color: "#8b6e58", marginTop: 2 }}>{session.user.email}</Text>
                </View>
              </View>

              {/* Profile details card */}
              <View style={{ backgroundColor: "#fff", borderRadius: 16, borderWidth: 1.5, borderColor: "#e8d9c3", padding: 20, marginBottom: 16 }}>
                <Text style={{ fontSize: 16, fontWeight: "800", color: "#2c1810", marginBottom: 18 }}>Profile details</Text>

                {/* Full name */}
                <Text style={{ fontSize: 13, fontWeight: "700", color: "#2c1810", marginBottom: 6 }}>Full name</Text>
                <TextInput
                  value={name}
                  onChangeText={setName}
                  placeholder="Your full name"
                  placeholderTextColor="#c0a898"
                  style={{ backgroundColor: "#fff", borderRadius: 10, borderWidth: 1.5, borderColor: "#e8d9c3", paddingHorizontal: 14, paddingVertical: 11, fontSize: 15, color: "#2c1810", marginBottom: 16, outlineWidth: 0, outlineStyle: "none" } as any}
                />

                {/* Phone */}
                <Text style={{ fontSize: 13, fontWeight: "700", color: "#2c1810", marginBottom: 6 }}>Phone number</Text>
                <TextInput
                  value={phone}
                  onChangeText={setPhone}
                  placeholder="+1 (703) 000-0000"
                  placeholderTextColor="#c0a898"
                  keyboardType="phone-pad"
                  style={{ backgroundColor: "#fff", borderRadius: 10, borderWidth: 1.5, borderColor: "#e8d9c3", paddingHorizontal: 14, paddingVertical: 11, fontSize: 15, color: "#2c1810", marginBottom: 16, outlineWidth: 0, outlineStyle: "none" } as any}
                />

                {/* Home address */}
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 8 }}>
                  <Text style={{ fontSize: 13, fontWeight: "700", color: "#2c1810" }}>Home address</Text>
                  <Text style={{ fontSize: 12, color: "#6b1a32" }}>— for deals near you</Text>
                </View>
                <TextInput
                  value={street}
                  onChangeText={setStreet}
                  placeholder="Street address"
                  placeholderTextColor="#c0a898"
                  style={{ backgroundColor: "#fff", borderRadius: 10, borderWidth: 1.5, borderColor: "#e8d9c3", paddingHorizontal: 14, paddingVertical: 11, fontSize: 15, color: "#2c1810", marginBottom: 8, outlineWidth: 0, outlineStyle: "none" } as any}
                />
                <View style={{ flexDirection: "row", gap: 8, marginBottom: 16 }}>
                  <TextInput
                    value={city}
                    onChangeText={setCity}
                    placeholder="City"
                    placeholderTextColor="#c0a898"
                    style={{ flex: 3, backgroundColor: "#fff", borderRadius: 10, borderWidth: 1.5, borderColor: "#e8d9c3", paddingHorizontal: 12, paddingVertical: 11, fontSize: 15, color: "#2c1810", outlineWidth: 0, outlineStyle: "none" } as any}
                  />
                  <TextInput
                    value={addrState}
                    onChangeText={(t) => setAddrState(t.toUpperCase().slice(0, 2))}
                    placeholder="VA"
                    placeholderTextColor="#c0a898"
                    maxLength={2}
                    style={{ flex: 1.2, backgroundColor: "#fff", borderRadius: 10, borderWidth: 1.5, borderColor: "#e8d9c3", paddingHorizontal: 8, paddingVertical: 11, fontSize: 15, color: "#2c1810", textAlign: "center", outlineWidth: 0, outlineStyle: "none" } as any}
                  />
                  <TextInput
                    value={zip}
                    onChangeText={(t) => setZip(t.replace(/\D/g, "").slice(0, 5))}
                    placeholder="ZIP"
                    placeholderTextColor="#c0a898"
                    keyboardType="numeric"
                    maxLength={5}
                    style={{ flex: 1.5, backgroundColor: "#fff", borderRadius: 10, borderWidth: 1.5, borderColor: "#e8d9c3", paddingHorizontal: 8, paddingVertical: 11, fontSize: 15, color: "#2c1810", textAlign: "center", outlineWidth: 0, outlineStyle: "none" } as any}
                  />
                </View>

                {/* Email (read-only) */}
                <Text style={{ fontSize: 13, fontWeight: "700", color: "#2c1810", marginBottom: 6 }}>Email address</Text>
                <TextInput
                  value={session.user.email ?? ""}
                  editable={false}
                  style={{ backgroundColor: "#fafaf8", borderRadius: 10, borderWidth: 1.5, borderColor: "#e8d9c3", paddingHorizontal: 14, paddingVertical: 11, fontSize: 15, color: "#9E9E9E", marginBottom: 4, outlineWidth: 0, outlineStyle: "none" } as any}
                />
                <Text style={{ fontSize: 12, color: "#8b6e58", marginBottom: 20 }}>Email cannot be changed</Text>

                {saveError && (
                  <View style={{ backgroundColor: "#fef2f2", borderRadius: 10, padding: 12, marginBottom: 14, borderWidth: 1, borderColor: "#fecaca" }}>
                    <Text style={{ fontSize: 13, color: "#dc2626" }}>{saveError}</Text>
                  </View>
                )}

                <TouchableOpacity
                  onPress={handleSave}
                  disabled={saving}
                  style={{ backgroundColor: saved ? "#3d4e2a" : saving ? "#a87090" : "#6b1a32", borderRadius: 12, height: 52, alignItems: "center", justifyContent: "center" }}
                >
                  {saving
                    ? <ActivityIndicator color="#fff" />
                    : <Text style={{ color: "#fff", fontSize: 16, fontWeight: "700" }}>{saved ? "Saved!" : "Save changes"}</Text>
                  }
                </TouchableOpacity>
              </View>
            </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}
