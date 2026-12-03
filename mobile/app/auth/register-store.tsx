import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Alert,
  Modal,
  Image,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useMutation } from "@tanstack/react-query";
import * as ImagePicker from "expo-image-picker";
import { supabase } from "../../lib/supabase";
import { api } from "../../lib/api";
import { AddressAutocomplete } from "../../components/AddressAutocomplete";
import { uploadBase64Image } from "../../lib/imageUpload";
import { useAdjustPhoto } from "../../components/AdjustPhotoModal";

type Step = "form" | "code" | "status";

const STORE_TYPES = ["Grocery", "Restaurant", "Bakery", "Halal Meat", "Sweets & Desserts", "Home Kitchen", "Other"];
const TERMS_VERSION = "1.0";

export default function RegisterStoreScreen() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("form");

  // Account fields
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);

  // Store fields
  const [storeName, setStoreName] = useState("");
  const [city, setCity] = useState("");
  const [address, setAddress] = useState("");
  const [stateField, setStateField] = useState("");
  const [zip, setZip] = useState("");
  const [storePhone, setStorePhone] = useState("");
  const [website, setWebsite] = useState("");
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [storeType, setStoreType] = useState("");
  const [typeOpen, setTypeOpen] = useState(false);
  const [logoUri, setLogoUri] = useState<string | null>(null);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [logoUploading, setLogoUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [resendNote, setResendNote] = useState("");
  const [agreed, setAgreed] = useState(false);

  const { adjust: adjustLogo, adjustNode: logoAdjustNode } = useAdjustPhoto(1);
  const pickLogo = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) { Alert.alert("Permission needed", "Allow photo access to upload a logo."); return; }
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.9 });
    if (res.canceled || !res.assets?.[0]?.uri) return;
    const cropped = await adjustLogo(res.assets[0].uri);
    if (!cropped?.base64) return;
    setLogoUri(cropped.uri);
    setLogoUploading(true);
    try {
      const path = await uploadBase64Image("deal-photos", "logos", cropped.base64, cropped.uri);
      setLogoUrl(supabase.storage.from("deal-photos").getPublicUrl(path).data.publicUrl);
    } catch {
      Alert.alert("Upload failed", "Could not upload the logo. You can add it later in Store Info.");
      setLogoUri(null);
    } finally { setLogoUploading(false); }
  };

  const [token, setToken] = useState<string | null>(null);
  const [accountLoading, setAccountLoading] = useState(false);
  const [signupCode, setSignupCode] = useState("");

  const verifyOwnerCode = async () => {
    setErrorMsg("");
    if (signupCode.trim().length !== 6) { setErrorMsg("Enter the 6-digit code."); return; }
    setAccountLoading(true);
    const { data, error } = await supabase.auth.verifyOtp({ email: email.trim(), token: signupCode.trim(), type: "signup" });
    setAccountLoading(false);
    if (error) { setErrorMsg("Wrong or expired code. Check the code from your email, or tap Resend."); return; }
    if (data.session) { setToken(data.session.access_token); storeMutation.mutate(); }
  };

  const resendOwnerCode = async () => {
    setErrorMsg(""); setResendNote("");
    setAccountLoading(true);
    const { error } = await supabase.auth.resend({ type: "signup", email: email.trim() });
    setAccountLoading(false);
    if (error) setErrorMsg(error.message || "Could not resend the code. Try again in a minute.");
    else setResendNote(`A new 6-digit code was sent to ${email.trim()}.`);
  };

  const storeMutation = useMutation({
    // Submit to the SAME queue the website uses (store_requests table) so the
    // application shows up in the admin "Store Requests" page for approval.
    mutationFn: async () => {
      const res = await fetch("https://livekaart.com/api/store-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          store_name: storeName.trim(),
          owner_name: name.trim(),
          email: email.trim(),
          phone: storePhone.trim() || undefined,
          address: [address.trim(), zip.trim()].filter(Boolean).join(" ") || undefined,
          city: city.trim() || undefined,
          state: stateField.trim() || undefined,
          store_type: storeType.trim() || undefined,
          logo_url: logoUrl || undefined,
          website: website.trim() || undefined,
          latitude: lat.trim() ? parseFloat(lat) : undefined,
          longitude: lng.trim() ? parseFloat(lng) : undefined,
          terms_version: TERMS_VERSION,
          agreed_name: name.trim(),
        }),
      });
      if (!res.ok) {
        const e = await res.json().catch(() => ({} as any));
        throw new Error(e.error || "Could not submit store application");
      }
      return res.json();
    },
    onSuccess: () => {
      setStep("status");
    },
    onError: (err: any) => {
      setErrorMsg(err.message ?? "Could not submit store application. Check your connection and try again.");
    },
  });

  // Single combined form: validate everything, create/sign-in the account, then
  // either send the OTP (unconfirmed email) or submit the request straight away.
  const handleVerifyAndSubmit = async () => {
    setErrorMsg("");
    if (!name.trim()) { setErrorMsg("Your name is required."); return; }
    if (!phone.trim()) { setErrorMsg("Phone number is required."); return; }
    if (!email.trim()) { setErrorMsg("Email is required."); return; }
    if (password.length < 6) { setErrorMsg("Password must be at least 6 characters."); return; }
    if (!storeName.trim()) { setErrorMsg("Store name is required."); return; }
    if (!storeType.trim()) { setErrorMsg("Please choose a business type."); return; }
    if (!city.trim()) { setErrorMsg("City is required."); return; }
    if (!agreed) { setErrorMsg("Please confirm you're authorized and agree to the terms."); return; }
    if (logoUploading) { setErrorMsg("Please wait for the logo to finish uploading."); return; }

    setAccountLoading(true);
    try {
      // Owner may already have an account — try sign in first.
      const { data: signInData } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (signInData.session) {
        setToken(signInData.session.access_token);
        storeMutation.mutate();
        return;
      }

      const { data: signUpData, error: signUpErr } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        // Applicants start as shoppers; owner role is granted only on approval.
        options: { data: { name: name.trim(), phone: phone.trim(), role: "customer" } },
      });
      if (signUpErr) throw signUpErr;

      // No identities => email already exists and the password was wrong.
      if (signUpData?.user?.identities?.length === 0) {
        setErrorMsg("This email already has an account. Enter the correct password to continue.");
        return;
      }

      if (!signUpData.session) {
        // Email needs confirming — collect the 6-digit code, then submit.
        setSignupCode("");
        setStep("code");
        return;
      }

      setToken(signUpData.session.access_token);
      storeMutation.mutate();
    } catch (err: any) {
      setErrorMsg(err.message ?? "Something went wrong. Please try again.");
    } finally {
      setAccountLoading(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#FFFFFF" }} edges={["top", "bottom"]}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={{ flexGrow: 1 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {step === "status" ? (
            <View style={{ paddingHorizontal: 28, paddingTop: 44, alignItems: "center" }}>
              <View style={{ width: 78, height: 78, borderRadius: 39, backgroundColor: "#e2f4e9", alignItems: "center", justifyContent: "center", marginBottom: 18 }}>
                <Ionicons name="checkmark" size={42} color="#16884b" />
              </View>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#fbeed3", borderRadius: 20, paddingHorizontal: 12, paddingVertical: 5, marginBottom: 14 }}>
                <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: "#b9760a" }} />
                <Text style={{ fontSize: 12, fontWeight: "800", color: "#b9760a" }}>Pending review</Text>
              </View>
              <Text style={{ fontSize: 23, fontWeight: "900", color: "#1A1A1A", marginBottom: 8, textAlign: "center" }}>Application submitted</Text>
              <Text style={{ fontSize: 14, color: "#8b6e58", textAlign: "center", lineHeight: 21, marginBottom: 24 }}>
                Your store "{storeName.trim()}" is under review. We review applications within 24 hours and will email {email.trim()} the moment you're approved — then your owner dashboard unlocks.
              </Text>
              <View style={{ width: "100%", marginBottom: 24 }}>
                {[
                  { label: "Submitted", sub: "Just now", state: "done" },
                  { label: "Under review", sub: "In progress", state: "current" },
                  { label: "Approved & live", sub: "Pending", state: "todo" },
                ].map((s, i, arr) => (
                  <View key={s.label} style={{ flexDirection: "row", gap: 12 }}>
                    <View style={{ alignItems: "center" }}>
                      <View style={{ width: 20, height: 20, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: s.state === "done" ? "#16884b" : s.state === "current" ? "#e0a300" : "#eadfce" }}>
                        {s.state === "done" ? <Ionicons name="checkmark" size={12} color="#fff" /> : s.state === "current" ? <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: "#fff" }} /> : null}
                      </View>
                      {i < arr.length - 1 && <View style={{ width: 2, flex: 1, minHeight: 18, backgroundColor: s.state === "done" ? "#16884b" : "#eadfce", marginVertical: 2 }} />}
                    </View>
                    <View style={{ paddingBottom: 16 }}>
                      <Text style={{ fontSize: 13.5, fontWeight: "800", color: s.state === "todo" ? "#b09880" : "#1A1A1A" }}>{s.label}</Text>
                      <Text style={{ fontSize: 11.5, color: "#8b6e58" }}>{s.sub}</Text>
                    </View>
                  </View>
                ))}
              </View>
              <TouchableOpacity onPress={() => router.replace("/")} style={{ backgroundColor: "#6b1a32", borderRadius: 14, height: 54, width: "100%", alignItems: "center", justifyContent: "center" }}>
                <Text style={{ color: "#fff", fontSize: 16, fontWeight: "700" }}>Start shopping on LiveKaart</Text>
              </TouchableOpacity>
            </View>
          ) : (
          <>
          {/* Header */}
          <View style={{ paddingHorizontal: 24, paddingTop: 16 }}>
            <TouchableOpacity
              onPress={() => (step === "code" ? setStep("form") : (router.canGoBack() ? router.back() : router.replace("/(tabs)")))}
              style={{
                width: 40, height: 40, borderRadius: 20,
                backgroundColor: "#F5F5F5",
                alignItems: "center", justifyContent: "center",
                marginBottom: 32,
              }}
            >
              <Ionicons name={step === "code" ? "arrow-back" : "close"} size={20} color="#1A1A1A" />
            </TouchableOpacity>

            {/* Logo chip — same as the shopper signup, so switching cards feels seamless */}
            <View
              style={{
                width: 72, height: 72, borderRadius: 22,
                backgroundColor: "#6b1a32",
                alignItems: "center", justifyContent: "center",
                marginBottom: 24,
                shadowColor: "#6b1a32", shadowOffset: { width: 0, height: 6 },
                shadowOpacity: 0.3, shadowRadius: 12, elevation: 8,
              }}
            >
              <Text style={{ fontSize: 32, fontWeight: "900", color: "#f0e6d6" }}>L</Text>
            </View>

            <Text style={{ fontSize: 28, fontWeight: "900", color: "#1A1A1A", marginBottom: 6 }}>
              {step === "code" ? "Verify your email" : "List your store"}
            </Text>
            <Text style={{ fontSize: 15, color: "#9E9E9E", marginBottom: 24, lineHeight: 22 }}>
              {step === "code"
                ? `Enter the 6-digit code we sent to ${email}.`
                : "Free forever. Reach shoppers near you."}
            </Text>

            {/* "I want to..." cards — shown on both the account and store pages
                so the whole owner flow keeps one consistent layout */}
            {step === "form" && (
              <>
                <Text style={{ fontSize: 13, fontWeight: "700", color: "#1A1A1A", marginBottom: 10 }}>
                  I want to...
                </Text>
                <View style={{ flexDirection: "row", gap: 12, marginBottom: 22 }}>
                  <TouchableOpacity onPress={() => router.replace("/auth/login")} style={{
                    flex: 1, borderRadius: 16, borderWidth: 1.5, borderColor: "#e8d9c3",
                    backgroundColor: "#fff", padding: 14, minHeight: 116, justifyContent: "center",
                  }}>
                    <Text style={{ fontSize: 14, fontWeight: "800", color: "#1A1A1A", textAlign: "center" }}>Shop and Compare</Text>
                    <Text style={{ fontSize: 11.5, color: "#8b6e58", textAlign: "center", marginTop: 4, lineHeight: 15 }}>Find the cheapest prices near me</Text>
                  </TouchableOpacity>
                  <View style={{
                    flex: 1, borderRadius: 16, borderWidth: 2, borderColor: "#3d4e2a",
                    backgroundColor: "#eef4e8", padding: 14, minHeight: 116, justifyContent: "center",
                  }}>
                    <Text style={{ fontSize: 14, fontWeight: "800", color: "#1A1A1A", textAlign: "center" }}>List My Store</Text>
                    <Text style={{ fontSize: 11.5, color: "#8b6e58", textAlign: "center", marginTop: 4, lineHeight: 15 }}>Post prices and reach customers</Text>
                    <View style={{ alignSelf: "center", marginTop: 10, backgroundColor: "#3d4e2a", borderRadius: 20, paddingHorizontal: 12, paddingVertical: 4 }}>
                      <Text style={{ color: "#fff", fontSize: 9.5, fontWeight: "800", letterSpacing: 0.5 }}>SELECTED</Text>
                    </View>
                  </View>
                </View>
              </>
            )}
          </View>

          {/* ── Combined form: Your info ── */}
          {step === "form" && (
            <View style={{ paddingHorizontal: 24, gap: 14 }}>
              {errorMsg ? (
                <View style={{ backgroundColor: "#fdecef", borderRadius: 10, padding: 12, borderWidth: 1, borderColor: "#f3c2cd" }}>
                  <Text style={{ color: "#b3123f", fontSize: 13, fontWeight: "600" }}>{errorMsg}</Text>
                </View>
              ) : null}
              <Text style={{ fontSize: 15, fontWeight: "800", color: "#3d4e2a" }}>Your info</Text>
              <Field
                label="Your Full Name *"
                value={name}
                onChangeText={setName}
                placeholder="Your full name"
                autoCapitalize="words"
                icon="person-outline"
              />
              <Field
                label="Phone Number *"
                value={phone}
                onChangeText={setPhone}
                placeholder="+1 (703) 000-0000"
                keyboardType="phone-pad"
                icon="call-outline"
              />
              <Field
                label="Email Address"
                value={email}
                onChangeText={setEmail}
                placeholder="you@example.com"
                keyboardType="email-address"
                autoCapitalize="none"
                icon="mail-outline"
              />
              <Field
                label="Password"
                value={password}
                onChangeText={setPassword}
                placeholder="Min. 6 characters"
                secureTextEntry={!showPass}
                icon="lock-closed-outline"
                rightIcon={
                  <TouchableOpacity onPress={() => setShowPass(!showPass)}>
                    <Ionicons name={showPass ? "eye-off-outline" : "eye-outline"} size={18} color="#9E9E9E" />
                  </TouchableOpacity>
                }
              />
            </View>
          )}

          {/* ── Step 1b: Email verification via 6-digit code ── */}
          {step === "code" && (
            <View style={{ paddingHorizontal: 24, gap: 14 }}>
              {errorMsg ? (
                <View style={{ backgroundColor: "#fdecef", borderRadius: 10, padding: 12, borderWidth: 1, borderColor: "#f3c2cd" }}>
                  <Text style={{ color: "#b3123f", fontSize: 13, fontWeight: "600" }}>{errorMsg}</Text>
                </View>
              ) : null}
              <Field
                label="6-digit code"
                value={signupCode}
                onChangeText={(v: string) => { setErrorMsg(""); setResendNote(""); setSignupCode(v.replace(/\D/g, "").slice(0, 6)); }}
                placeholder="000000"
                keyboardType="number-pad"
                icon="keypad-outline"
              />
              <TouchableOpacity
                onPress={verifyOwnerCode}
                disabled={accountLoading || storeMutation.isPending}
                style={{
                  marginTop: 8, backgroundColor: (accountLoading || storeMutation.isPending) ? "#a87090" : "#6b1a32",
                  borderRadius: 14, height: 54, alignItems: "center", justifyContent: "center",
                  shadowColor: "#6b1a32", shadowOffset: { width: 0, height: 4 },
                  shadowOpacity: 0.25, shadowRadius: 8, elevation: 4,
                }}
              >
                {(accountLoading || storeMutation.isPending)
                  ? <ActivityIndicator color="#FFF" />
                  : <Text style={{ color: "#FFF", fontSize: 16, fontWeight: "700" }}>Verify &amp; Submit</Text>}
              </TouchableOpacity>
              <TouchableOpacity onPress={resendOwnerCode} disabled={accountLoading} style={{ alignSelf: "center", marginTop: 2 }}>
                <Text style={{ fontSize: 14, fontWeight: "700", color: "#6b1a32" }}>Resend code</Text>
              </TouchableOpacity>
              {resendNote ? (
                <Text style={{ fontSize: 13, color: "#3d4e2a", fontWeight: "600", textAlign: "center", marginTop: 2 }}>{resendNote}</Text>
              ) : null}
            </View>
          )}

          {/* ── Step 2: Store details ── */}
          {step === "form" && (
            <View style={{ paddingHorizontal: 24, gap: 14, marginTop: 10 }}>
              <Text style={{ fontSize: 15, fontWeight: "800", color: "#3d4e2a", marginBottom: 2 }}>
                Your store
              </Text>

              {/* Store logo */}
              <View>
                <Text style={{ fontSize: 13, fontWeight: "600", color: "#1A1A1A", marginBottom: 8 }}>
                  Store logo <Text style={{ color: "#9E9E9E", fontWeight: "500" }}>(optional)</Text>
                </Text>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                  <TouchableOpacity onPress={pickLogo} disabled={logoUploading} style={{ width: 64, height: 64, borderRadius: 14, borderWidth: 1.5, borderStyle: "dashed", borderColor: "#e8d9c3", backgroundColor: "#faf6ee", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
                    {logoUploading ? <ActivityIndicator color="#b89b74" /> : logoUri ? <Image source={{ uri: logoUri }} style={{ width: "100%", height: "100%" }} /> : <Ionicons name="cloud-upload-outline" size={22} color="#b89b74" />}
                  </TouchableOpacity>
                  <View>
                    <TouchableOpacity onPress={pickLogo} style={{ borderWidth: 1.5, borderColor: "#e8d9c3", borderRadius: 10, paddingHorizontal: 16, paddingVertical: 10 }}>
                      <Text style={{ fontSize: 14, fontWeight: "700", color: "#1A1A1A" }}>{logoUri ? "Change logo" : "Upload logo"}</Text>
                    </TouchableOpacity>
                    <Text style={{ fontSize: 11, color: "#9E9E9E", marginTop: 6 }}>PNG, JPG up to 5 MB</Text>
                  </View>
                </View>
              </View>

              <Field
                label="Store name *"
                value={storeName}
                onChangeText={setStoreName}
                placeholder="e.g. Patel Brothers, India Bazaar"
                icon="storefront-outline"
              />

              {/* Business type */}
              <View>
                <Text style={{ fontSize: 13, fontWeight: "600", color: "#1A1A1A", marginBottom: 8 }}>Business type</Text>
                <TouchableOpacity onPress={() => setTypeOpen(true)} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: "#F5F5F5", borderRadius: 14, paddingHorizontal: 14, height: 52 }}>
                  <Text style={{ fontSize: 15, color: storeType ? "#1A1A1A" : "#BDBDBD" }}>{storeType || "Select business type..."}</Text>
                  <Ionicons name="chevron-down" size={18} color="#9E9E9E" />
                </TouchableOpacity>
              </View>

              <View>
                <Text style={{ fontSize: 13, fontWeight: "600", color: "#1A1A1A", marginBottom: 8 }}>Street address</Text>
                <AddressAutocomplete
                  value={address}
                  onChangeText={setAddress}
                  onSelect={(r) => {
                    setAddress(r.address);
                    if (r.city) setCity(r.city);
                    if (r.state) setStateField(r.state);
                    if (r.zip) setZip(r.zip);
                    if (r.lat != null) setLat(String(r.lat));
                    if (r.lng != null) setLng(String(r.lng));
                  }}
                  placeholder="Start typing your address…"
                  style={{ backgroundColor: "#F5F5F5", borderRadius: 14, paddingHorizontal: 14, height: 52, fontSize: 15, color: "#1A1A1A" } as any}
                />
              </View>

              {/* City / State / ZIP */}
              <View>
                <Text style={{ fontSize: 13, fontWeight: "600", color: "#1A1A1A", marginBottom: 8 }}>City, State, ZIP *</Text>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <View style={{ flex: 2, backgroundColor: "#F5F5F5", borderRadius: 14, paddingHorizontal: 14, height: 52, justifyContent: "center" }}>
                    <TextInput value={city} onChangeText={setCity} placeholder="City" placeholderTextColor="#BDBDBD" autoCapitalize="words" style={{ fontSize: 15, color: "#1A1A1A", outlineWidth: 0, outlineStyle: "none" } as any} />
                  </View>
                  <View style={{ flex: 1, backgroundColor: "#F5F5F5", borderRadius: 14, paddingHorizontal: 12, height: 52, justifyContent: "center" }}>
                    <TextInput value={stateField} onChangeText={(t) => setStateField(t.slice(0, 2).toUpperCase())} placeholder="State" placeholderTextColor="#BDBDBD" autoCapitalize="characters" maxLength={2} style={{ fontSize: 15, color: "#1A1A1A", outlineWidth: 0, outlineStyle: "none" } as any} />
                  </View>
                  <View style={{ flex: 1, backgroundColor: "#F5F5F5", borderRadius: 14, paddingHorizontal: 12, height: 52, justifyContent: "center" }}>
                    <TextInput value={zip} onChangeText={(t) => setZip(t.replace(/\D/g, "").slice(0, 5))} placeholder="ZIP" placeholderTextColor="#BDBDBD" keyboardType="number-pad" style={{ fontSize: 15, color: "#1A1A1A", outlineWidth: 0, outlineStyle: "none" } as any} />
                  </View>
                </View>
              </View>

              <Field
                label="Store phone (optional)"
                value={storePhone}
                onChangeText={setStorePhone}
                placeholder="+1 (703) 000-0000"
                keyboardType="phone-pad"
                icon="call-outline"
              />
              <Field
                label="Website (optional)"
                value={website}
                onChangeText={setWebsite}
                placeholder="https://yourstore.com"
                keyboardType="url"
                autoCapitalize="none"
                icon="globe-outline"
              />

              {errorMsg ? (
                <View style={{ backgroundColor: "#fdecef", borderRadius: 12, padding: 12, marginTop: 4 }}>
                  <Text style={{ color: "#b3123f", fontSize: 13, fontWeight: "600" }}>{errorMsg}</Text>
                </View>
              ) : null}

              {/* Free-to-list note */}
              <View style={{ backgroundColor: "#e5f0e0", borderRadius: 14, padding: 14, marginTop: 4 }}>
                <Text style={{ fontSize: 13, color: "#3d4e2a", fontWeight: "600", textAlign: "center" }}>
                  100% free to list. No commission. Our team reviews applications within 24 hours.
                </Text>
              </View>

              {/* Legal consent — the affirmative tap is the legal act */}
              <TouchableOpacity onPress={() => setAgreed(!agreed)} activeOpacity={0.8}
                style={{ flexDirection: "row", gap: 10, alignItems: "flex-start", marginTop: 4 }}>
                <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 2, marginTop: 1, borderColor: agreed ? "#3d4e2a" : "#c9b896", backgroundColor: agreed ? "#3d4e2a" : "transparent", alignItems: "center", justifyContent: "center" }}>
                  {agreed && <Ionicons name="checkmark" size={14} color="#fff" />}
                </View>
                <Text style={{ flex: 1, fontSize: 12.5, color: "#5a4a3a", lineHeight: 18 }}>
                  I confirm I'm authorized to represent this store and that the information is accurate. I agree to the{" "}
                  <Text style={{ color: "#6b1a32", fontWeight: "700" }} onPress={() => router.push("/listing-terms")}>Listing Terms</Text>
                  {" "}and{" "}
                  <Text style={{ color: "#6b1a32", fontWeight: "700" }} onPress={() => router.push("/privacy")}>Privacy Policy</Text>.
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handleVerifyAndSubmit}
                disabled={accountLoading || storeMutation.isPending || !agreed}
                style={{
                  marginTop: 4,
                  backgroundColor: (accountLoading || storeMutation.isPending || !agreed) ? "#a7b096" : "#3d4e2a",
                  borderRadius: 14, height: 54,
                  alignItems: "center", justifyContent: "center",
                  shadowColor: "#3d4e2a", shadowOffset: { width: 0, height: 4 },
                  shadowOpacity: 0.25, shadowRadius: 8, elevation: 4,
                }}
              >
                {(accountLoading || storeMutation.isPending)
                  ? <ActivityIndicator color="#FFF" />
                  : <Text style={{ color: "#FFF", fontSize: 16, fontWeight: "700" }}>Verify &amp; Submit</Text>}
              </TouchableOpacity>

              <View style={{ flexDirection: "row", justifyContent: "center", gap: 4, marginTop: 4, marginBottom: 8 }}>
                <Text style={{ fontSize: 14, color: "#9E9E9E" }}>Already have an account?</Text>
                <TouchableOpacity onPress={() => router.push("/auth/login")}>
                  <Text style={{ fontSize: 14, fontWeight: "700", color: "#6b1a32" }}>Sign in</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
          </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Business type picker */}
      <Modal visible={typeOpen} transparent animationType="fade" onRequestClose={() => setTypeOpen(false)}>
        <TouchableOpacity activeOpacity={1} onPress={() => setTypeOpen(false)} style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.35)", justifyContent: "flex-end" }}>
          <View style={{ backgroundColor: "#fff", borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingTop: 8, paddingBottom: 34 }}>
            <Text style={{ fontSize: 15, fontWeight: "800", color: "#1A1A1A", textAlign: "center", paddingVertical: 14 }}>Business type</Text>
            {STORE_TYPES.map((t) => (
              <TouchableOpacity key={t} onPress={() => { setStoreType(t); setTypeOpen(false); }} style={{ paddingVertical: 15, paddingHorizontal: 24, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <Text style={{ fontSize: 15, color: "#1A1A1A" }}>{t}</Text>
                {storeType === t && <Ionicons name="checkmark" size={18} color="#3d4e2a" />}
              </TouchableOpacity>
            ))}
          </View>
        </TouchableOpacity>
      </Modal>
      {logoAdjustNode}
    </SafeAreaView>
  );
}

function Field({
  label, value, onChangeText, placeholder, keyboardType, autoCapitalize,
  secureTextEntry, icon, rightIcon,
}: {
  label: string; value: string; onChangeText: (t: string) => void;
  placeholder?: string; keyboardType?: any; autoCapitalize?: any;
  secureTextEntry?: boolean; icon: keyof typeof Ionicons.glyphMap;
  rightIcon?: React.ReactNode;
}) {
  return (
    <View>
      <Text style={{ fontSize: 13, fontWeight: "600", color: "#1A1A1A", marginBottom: 8 }}>
        {label}
      </Text>
      <View
        style={{
          flexDirection: "row", alignItems: "center",
          backgroundColor: "#F5F5F5", borderRadius: 14,
          paddingHorizontal: 14, height: 52,
        }}
      >
        <Ionicons name={icon} size={18} color="#9E9E9E" style={{ marginRight: 10 }} />
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor="#BDBDBD"
          keyboardType={keyboardType ?? "default"}
          autoCapitalize={autoCapitalize ?? "words"}
          secureTextEntry={secureTextEntry}
          style={{ flex: 1, fontSize: 15, color: "#1A1A1A", outlineWidth: 0, outlineStyle: "none" } as any}
        />
        {rightIcon}
      </View>
    </View>
  );
}
