import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  ActivityIndicator,
  Alert,
  Modal,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { supabase } from "../../lib/supabase";

type Mode = "login" | "signup";

export default function LoginScreen() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("login");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  // Shopper home address — for deals and events near you (website parity)
  const [homeCity, setHomeCity] = useState("");
  const [homeState, setHomeState] = useState("");
  const [homeZip, setHomeZip] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);

  // Passwordless sign-in via 6-digit code
  const [codeMode, setCodeMode] = useState(false);
  const [codeSent, setCodeSent] = useState(false);
  const [loginCode, setLoginCode] = useState("");

  // Signup confirmation via 6-digit code (no link, no leaving the app)
  const [signupAwaitingCode, setSignupAwaitingCode] = useState(false);
  const [signupCode, setSignupCode] = useState("");

  const verifySignupCode = async () => {
    if (signupCode.trim().length !== 6) { Alert.alert("Enter the 6-digit code"); return; }
    setLoading(true);
    const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: signupCode.trim(), type: "signup" });
    setLoading(false);
    if (error) { Alert.alert("Wrong or expired code", "Check the code from your email, or resend."); return; }
    router.replace("/");
  };

  const resendSignupCode = async () => {
    setLoading(true);
    const { error } = await supabase.auth.resend({ type: "signup", email: email.trim() });
    setLoading(false);
    Alert.alert(error ? "Error" : "Code sent", error ? error.message : `A new 6-digit code was sent to ${email.trim()}.`);
  };

  const sendLoginCode = async () => {
    if (!email.trim()) { Alert.alert("Enter your email first"); return; }
    setLoading(true);
    const { error } = await supabase.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: false } });
    setLoading(false);
    if (error) {
      const m = error.message.toLowerCase();
      Alert.alert(m.includes("not found") || m.includes("no user") ? "Account not found" : "Error",
        m.includes("not found") || m.includes("no user") ? `No account found for ${email.trim()}.` : error.message);
      return;
    }
    setCodeSent(true);
  };

  const verifyLoginCode = async () => {
    if (loginCode.trim().length !== 6) { Alert.alert("Enter the 6-digit code"); return; }
    setLoading(true);
    const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: loginCode.trim(), type: "email" });
    setLoading(false);
    if (error) { Alert.alert("Wrong or expired code", "Try again or resend."); return; }
    router.replace("/");
  };

  // In-app password reset via 6-digit code (scanner-proof, no magic link)
  const [resetOpen, setResetOpen] = useState(false);
  const [resetStep, setResetStep] = useState<"email" | "code" | "password">("email");
  const [resetEmail, setResetEmail] = useState("");
  const [resetCode, setResetCode] = useState("");
  const [resetPass, setResetPass] = useState("");
  const [resetLoading, setResetLoading] = useState(false);

  const openReset = () => {
    setResetEmail(email.trim());
    setResetStep("email");
    setResetCode(""); setResetPass("");
    setResetOpen(true);
  };

  const resetSendCode = async () => {
    if (!resetEmail.trim()) { Alert.alert("Enter your email"); return; }
    setResetLoading(true);
    const { error } = await supabase.auth.signInWithOtp({ email: resetEmail.trim(), options: { shouldCreateUser: false } });
    setResetLoading(false);
    if (error) {
      const m = error.message.toLowerCase();
      Alert.alert(m.includes("not found") || m.includes("no user") ? "Account not found" : "Error",
        m.includes("not found") || m.includes("no user")
          ? `No account found for ${resetEmail.trim()}.` : error.message);
      return;
    }
    setResetStep("code");
  };

  const resetVerifyCode = async () => {
    if (resetCode.trim().length !== 6) { Alert.alert("Enter the 6-digit code"); return; }
    setResetLoading(true);
    const { error } = await supabase.auth.verifyOtp({ email: resetEmail.trim(), token: resetCode.trim(), type: "email" });
    setResetLoading(false);
    if (error) { Alert.alert("Wrong or expired code", "Check the code or request a new one."); return; }
    setResetStep("password");
  };

  const resetSavePassword = async () => {
    if (resetPass.length < 8) { Alert.alert("Password must be at least 8 characters"); return; }
    setResetLoading(true);
    const { error } = await supabase.auth.updateUser({ password: resetPass });
    setResetLoading(false);
    if (error) { Alert.alert("Error", error.message); return; }
    setResetOpen(false);
    Alert.alert("Password updated", "You can now sign in with your new password.");
  };

  const handleSubmit = async () => {
    if (mode === "signup") {
      if (!name.trim()) { Alert.alert("Error", "Please enter your full name"); return; }
      if (!phone.trim()) { Alert.alert("Error", "Please enter your phone number"); return; }
      if (!email.trim()) { Alert.alert("Error", "Please enter your email"); return; }
      if (password.length < 8) { Alert.alert("Error", "Password must be at least 8 characters"); return; }
    } else {
      if (!email.trim() || !password.trim()) {
        Alert.alert("Error", "Please enter email and password");
        return;
      }
    }

    setLoading(true);
    try {
      if (mode === "login") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) {
          if (error.message.toLowerCase().includes("invalid login credentials")) {
            // Tell the user which part is wrong: unknown email vs bad password
            let exists = true;
            try {
              const r = await fetch(`https://api.livekaart.com/users/exists?email=${encodeURIComponent(email.trim())}`);
              if (r.ok) exists = (await r.json()).exists;
            } catch {}
            Alert.alert(
              exists ? "Wrong password" : "Account not found",
              exists
                ? "The password you entered is incorrect. Try again, or use Forgot Password."
                : `No account found for ${email.trim()}. Check the email or create a new account.`
            );
            return;
          }
          if (error.message.toLowerCase().includes("not confirmed")) {
            Alert.alert(
              "Confirm your email first",
              `Your account exists but the email was never confirmed. Send a 6-digit code to ${email}?`,
              [
                { text: "Cancel", style: "cancel" },
                {
                  text: "Send code",
                  onPress: async () => {
                    const { error: resendErr } = await supabase.auth.resend({ type: "signup", email });
                    if (resendErr) { Alert.alert("Error", resendErr.message); return; }
                    setSignupAwaitingCode(true); setSignupCode("");
                  },
                },
              ]
            );
            return;
          }
          throw error;
        }
        router.replace("/");
      } else {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: {
              name: name.trim(),
              phone: phone.trim(),
              role: "customer",
              home_city: homeCity.trim() || undefined,
              home_state: homeState.trim() || undefined,
              home_zip: homeZip.trim() || undefined,
            },
          },
        });
        if (error) throw error;
        // Supabase returns a fake success (user with no identities) when the
        // email is already registered — don't pretend a confirmation email went out.
        if (data?.user?.identities?.length === 0) {
          Alert.alert(
            "Account already exists",
            `${email} already has a LiveKaart account. Sign in instead, or use "Forgot password" if you can't remember it.`
          );
          setMode("login");
          return;
        }
        // Code-based confirmation: user enters the 6-digit code in the app,
        // never leaves for a browser or a magic link.
        setSignupAwaitingCode(true);
        setSignupCode("");
      }
    } catch (err: any) {
      Alert.alert("Error", err.message ?? "Something went wrong");
    } finally {
      setLoading(false);
    }
  };

  const inputRow = (
    icon: string,
    placeholder: string,
    value: string,
    onChangeText: (t: string) => void,
    options?: {
      keyboardType?: any;
      autoCapitalize?: any;
      autoComplete?: any;
      secureTextEntry?: boolean;
      suffix?: React.ReactNode;
    }
  ) => (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        backgroundColor: "#F5F5F5",
        borderRadius: 14,
        paddingHorizontal: 14,
        marginBottom: 16,
        height: 52,
      }}
    >
      <Ionicons name={icon as any} size={18} color="#9E9E9E" style={{ marginRight: 10 }} />
      <TextInput
        placeholder={placeholder}
        placeholderTextColor="#BDBDBD"
        value={value}
        onChangeText={onChangeText}
        keyboardType={options?.keyboardType ?? "default"}
        autoCapitalize={options?.autoCapitalize ?? "none"}
        autoComplete="off"
        textContentType="none"
        secureTextEntry={options?.secureTextEntry}
        style={{ flex: 1, fontSize: 15, letterSpacing: 0, color: "#1A1A1A", backgroundColor: "transparent", outlineWidth: 0, outlineStyle: "none" } as any}
      />
      {options?.suffix}
    </View>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#FFFFFF" }} edges={["top", "bottom"]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={{ flex: 1 }}
      >
        <ScrollView
          contentContainerStyle={{ flexGrow: 1 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Header */}
          <View style={{ paddingHorizontal: 24, paddingTop: 16, paddingBottom: 8 }}>
            <TouchableOpacity
              onPress={() => router.canGoBack() ? router.back() : router.replace("/(tabs)")}
              style={{
                width: 40, height: 40, borderRadius: 20,
                backgroundColor: "#F5F5F5",
                alignItems: "center", justifyContent: "center",
                marginBottom: 32,
              }}
            >
              <Ionicons name="close" size={20} color="#1A1A1A" />
            </TouchableOpacity>

            {/* Logo */}
            <View
              style={{
                width: 72, height: 72, borderRadius: 22,
                backgroundColor: "#6b1a32",
                alignItems: "center", justifyContent: "center",
                marginBottom: 24,
                shadowColor: "#6b1a32",
                shadowOffset: { width: 0, height: 6 },
                shadowOpacity: 0.3, shadowRadius: 12, elevation: 8,
              }}
            >
              <Text style={{ fontSize: 32, fontWeight: "900", color: "#f0e6d6" }}>L</Text>
            </View>

            <Text style={{ fontSize: 28, fontWeight: "900", color: "#1A1A1A", marginBottom: 6 }}>
              {signupAwaitingCode ? "Verify your email" : mode === "login" ? "Welcome back" : "Create your account"}
            </Text>
            <Text style={{ fontSize: 15, color: "#9E9E9E", marginBottom: 36 }}>
              {signupAwaitingCode
                ? `Enter the 6-digit code we sent to ${email}`
                : mode === "login"
                ? "Sign in to your LiveKaart account"
                : "Free forever. No credit card needed."}
            </Text>
          </View>

          {/* Form */}
          <View style={{ paddingHorizontal: 24, flex: 1 }}>

            {/* Signup-only fields */}
            {mode === "signup" && !signupAwaitingCode && (
              <>
                <Text style={{ fontSize: 13, fontWeight: "700", color: "#1A1A1A", marginBottom: 10 }}>
                  I want to...
                </Text>
                <View style={{ flexDirection: "row", gap: 12, marginBottom: 24 }}>
                  {/* Shop and Compare — selected (this screen is the shopper flow) */}
                  <View style={{
                    flex: 1, borderRadius: 16, borderWidth: 2, borderColor: "#6b1a32",
                    backgroundColor: "#fbf2f5", padding: 14, minHeight: 116, justifyContent: "center",
                  }}>
                    <Text style={{ fontSize: 14, fontWeight: "800", color: "#1A1A1A", textAlign: "center" }}>Shop and Compare</Text>
                    <Text style={{ fontSize: 11.5, color: "#8b6e58", textAlign: "center", marginTop: 4, lineHeight: 15 }}>Find the cheapest prices near me</Text>
                    <View style={{ alignSelf: "center", marginTop: 10, backgroundColor: "#6b1a32", borderRadius: 20, paddingHorizontal: 12, paddingVertical: 4 }}>
                      <Text style={{ color: "#fff", fontSize: 9.5, fontWeight: "800", letterSpacing: 0.5 }}>SELECTED</Text>
                    </View>
                  </View>
                  {/* List My Store — opens the store registration flow */}
                  <TouchableOpacity onPress={() => router.push("/auth/register-store")} style={{
                    flex: 1, borderRadius: 16, borderWidth: 1.5, borderColor: "#e8d9c3",
                    backgroundColor: "#fff", padding: 14, minHeight: 116, justifyContent: "center",
                  }}>
                    <Text style={{ fontSize: 14, fontWeight: "800", color: "#1A1A1A", textAlign: "center" }}>List My Store</Text>
                    <Text style={{ fontSize: 11.5, color: "#8b6e58", textAlign: "center", marginTop: 4, lineHeight: 15 }}>Post prices and reach customers</Text>
                  </TouchableOpacity>
                </View>

                <Text style={{ fontSize: 13, fontWeight: "800", color: "#1A1A1A", marginBottom: 14 }}>
                  Your account
                </Text>

                <Text style={{ fontSize: 13, fontWeight: "600", color: "#1A1A1A", marginBottom: 8 }}>
                  Full name
                </Text>
                {inputRow("person-outline", "Your full name", name, setName, {
                  autoCapitalize: "words",
                  autoComplete: "name",
                })}

                <Text style={{ fontSize: 13, fontWeight: "600", color: "#1A1A1A", marginBottom: 8 }}>
                  Phone number
                </Text>
                {inputRow("call-outline", "+1 (703) 000-0000", phone, setPhone, {
                  keyboardType: "phone-pad",
                  autoComplete: "tel",
                })}

                <Text style={{ fontSize: 13, fontWeight: "600", color: "#1A1A1A", marginBottom: 8 }}>
                  Home address <Text style={{ color: "#9E9E9E", fontWeight: "500" }}>— for deals near you</Text>
                </Text>
                <View style={{ flexDirection: "row", gap: 8, marginBottom: 16 }}>
                  <View style={{ flex: 2, flexDirection: "row", alignItems: "center", backgroundColor: "#F5F5F5", borderRadius: 14, paddingHorizontal: 14, height: 52 }}>
                    <TextInput placeholder="City" placeholderTextColor="#BDBDBD" value={homeCity} onChangeText={setHomeCity} autoCapitalize="words" style={{ flex: 1, fontSize: 15, color: "#1A1A1A", outlineWidth: 0, outlineStyle: "none" } as any} />
                  </View>
                  <View style={{ flex: 1, flexDirection: "row", alignItems: "center", backgroundColor: "#F5F5F5", borderRadius: 14, paddingHorizontal: 12, height: 52 }}>
                    <TextInput placeholder="State" placeholderTextColor="#BDBDBD" value={homeState} onChangeText={(t) => setHomeState(t.slice(0, 2).toUpperCase())} autoCapitalize="characters" maxLength={2} style={{ flex: 1, fontSize: 15, color: "#1A1A1A", outlineWidth: 0, outlineStyle: "none" } as any} />
                  </View>
                  <View style={{ flex: 1, flexDirection: "row", alignItems: "center", backgroundColor: "#F5F5F5", borderRadius: 14, paddingHorizontal: 12, height: 52 }}>
                    <TextInput placeholder="ZIP" placeholderTextColor="#BDBDBD" value={homeZip} onChangeText={(t) => setHomeZip(t.replace(/\D/g, "").slice(0, 5))} keyboardType="number-pad" style={{ flex: 1, fontSize: 15, color: "#1A1A1A", outlineWidth: 0, outlineStyle: "none" } as any} />
                  </View>
                </View>
              </>
            )}

            {/* Email */}
            {!signupAwaitingCode && (
              <>
                <Text style={{ fontSize: 13, fontWeight: "600", color: "#1A1A1A", marginBottom: 8 }}>
                  Email Address
                </Text>
                {inputRow("mail-outline", "you@example.com", email, setEmail, {
                  keyboardType: "email-address",
                  autoComplete: "email",
                })}
              </>
            )}

            {/* Signup email verification — enter the 6-digit code */}
            {signupAwaitingCode && (
              <>
                <Text style={{ fontSize: 13, fontWeight: "600", color: "#1A1A1A", marginBottom: 8 }}>
                  6-digit code
                </Text>
                {inputRow("keypad-outline", "000000", signupCode,
                  (v: string) => setSignupCode(v.replace(/\D/g, "").slice(0, 6)),
                  { keyboardType: "number-pad" })}
                <TouchableOpacity onPress={resendSignupCode} style={{ alignSelf: "flex-end", marginTop: -8, marginBottom: 16 }}>
                  <Text style={{ fontSize: 13, color: "#6b1a32", fontWeight: "600" }}>Resend code</Text>
                </TouchableOpacity>
              </>
            )}

            {/* Password — hidden when signing in with a code or verifying signup */}
            {!(mode === "login" && codeMode) && !signupAwaitingCode && (
              <>
                <Text style={{ fontSize: 13, fontWeight: "600", color: "#1A1A1A", marginBottom: 8 }}>
                  Password
                </Text>
                {inputRow(
                  "lock-closed-outline",
                  mode === "login" ? "••••••••" : "At least 8 characters",
                  password,
                  setPassword,
                  {
                    secureTextEntry: !showPass,
                    autoComplete: mode === "login" ? "current-password" : "new-password",
                    suffix: (
                      <TouchableOpacity onPress={() => setShowPass(!showPass)}>
                        <Ionicons
                          name={showPass ? "eye-off-outline" : "eye-outline"}
                          size={18}
                          color="#9E9E9E"
                        />
                      </TouchableOpacity>
                    ),
                  }
                )}
              </>
            )}

            {/* Code entry — sign in with a code */}
            {mode === "login" && codeMode && codeSent && (
              <>
                <Text style={{ fontSize: 13, fontWeight: "600", color: "#1A1A1A", marginBottom: 8 }}>
                  6-digit code sent to your email
                </Text>
                {inputRow("keypad-outline", "000000", loginCode,
                  (v: string) => setLoginCode(v.replace(/\D/g, "").slice(0, 6)),
                  { keyboardType: "number-pad" })}
              </>
            )}

            {/* Forgot password — only in password login mode */}
            {mode === "login" && !codeMode && (
              <TouchableOpacity
                onPress={openReset}
                style={{ alignSelf: "flex-end", marginBottom: 16, marginTop: -8 }}
              >
                <Text style={{ fontSize: 13, color: "#6b1a32", fontWeight: "600" }}>Forgot password?</Text>
              </TouchableOpacity>
            )}

            {/* Submit */}
            <TouchableOpacity
              onPress={signupAwaitingCode ? verifySignupCode : mode === "login" && codeMode ? (codeSent ? verifyLoginCode : sendLoginCode) : handleSubmit}
              disabled={loading}
              style={{
                backgroundColor: loading ? "#a85070" : "#6b1a32",
                borderRadius: 14,
                height: 54,
                alignItems: "center",
                justifyContent: "center",
                marginBottom: 12,
                marginTop: 12,
                shadowColor: "#6b1a32",
                shadowOffset: { width: 0, height: 4 },
                shadowOpacity: 0.25, shadowRadius: 8, elevation: 4,
              }}
            >
              {loading ? (
                <ActivityIndicator color="#f0e6d6" />
              ) : (
                <Text style={{ color: "#f0e6d6", fontSize: 16, fontWeight: "700" }}>
                  {signupAwaitingCode ? "Verify & continue"
                    : mode === "signup" ? "Create Shopper Account"
                    : codeMode ? (codeSent ? "Verify & sign in" : "Email me a code")
                    : "Sign In"}
                </Text>
              )}
            </TouchableOpacity>

            {/* Toggle mode */}
            <View style={{ flexDirection: "row", justifyContent: "center", gap: 4 }}>
              <Text style={{ fontSize: 14, color: "#9E9E9E" }}>
                {mode === "login" ? "Don't have an account?" : "Already have an account?"}
              </Text>
              <TouchableOpacity onPress={() => { setMode(mode === "login" ? "signup" : "login"); setName(""); setPhone(""); setSignupAwaitingCode(false); setSignupCode(""); }}>
                <Text style={{ fontSize: 14, fontWeight: "700", color: "#6b1a32" }}>
                  {mode === "login" ? "Sign up free" : "Sign In"}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Owner CTA */}
            <View
              style={{
                marginTop: 28,
                borderTopWidth: 1, borderTopColor: "#F5F5F5",
                paddingTop: 24, alignItems: "center",
              }}
            >
              <Text style={{ fontSize: 13, color: "#9E9E9E", marginBottom: 12 }}>
                Own a store?
              </Text>
              <TouchableOpacity
                onPress={() => router.replace("/auth/register-store")}
                style={{
                  flexDirection: "row", alignItems: "center", gap: 8,
                  backgroundColor: "#F5F5F5", borderRadius: 12,
                  paddingHorizontal: 20, paddingVertical: 13, width: "100%",
                  justifyContent: "center",
                }}
              >
                <Ionicons name="storefront-outline" size={18} color="#6b1a32" />
                <Text style={{ fontSize: 15, fontWeight: "700", color: "#1A1A1A" }}>
                  Register My Store
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* ── Password reset via 6-digit code ── */}
      <Modal visible={resetOpen} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setResetOpen(false)}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <SafeAreaView style={{ flex: 1, backgroundColor: "#fdfaf6" }} edges={["top"]}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: "#e8d9c3" }}>
              <TouchableOpacity onPress={() => setResetOpen(false)}>
                <Ionicons name="close" size={24} color="#8b6e58" />
              </TouchableOpacity>
              <Text style={{ fontSize: 16, fontWeight: "700", color: "#2c1810" }}>Reset Password</Text>
              <View style={{ width: 24 }} />
            </View>

            <ScrollView contentContainerStyle={{ padding: 24, gap: 18 }} keyboardShouldPersistTaps="handled">
              {resetStep === "email" && (
                <>
                  <Text style={{ fontSize: 14, color: "#8b6e58", lineHeight: 20 }}>Enter your email and we'll send a 6-digit code to verify it's you.</Text>
                  <TextInput value={resetEmail} onChangeText={setResetEmail} placeholder="you@example.com"
                    autoCapitalize="none" keyboardType="email-address" placeholderTextColor="#bdbdbd"
                    style={{ backgroundColor: "#fff", borderRadius: 10, borderWidth: 1.5, borderColor: "#e8d9c3", paddingHorizontal: 14, paddingVertical: 13, fontSize: 15, color: "#2c1810" }} />
                  <TouchableOpacity onPress={resetSendCode} disabled={resetLoading}
                    style={{ backgroundColor: "#6b1a32", borderRadius: 12, paddingVertical: 15, alignItems: "center" }}>
                    {resetLoading ? <ActivityIndicator color="#fff" /> : <Text style={{ color: "#fff", fontWeight: "700", fontSize: 15 }}>Send verification code</Text>}
                  </TouchableOpacity>
                </>
              )}
              {resetStep === "code" && (
                <>
                  <Text style={{ fontSize: 14, color: "#8b6e58", lineHeight: 20 }}>Enter the 6-digit code we sent to {resetEmail}. Check spam if you don't see it.</Text>
                  <TextInput value={resetCode} onChangeText={(t) => setResetCode(t.replace(/\D/g, "").slice(0, 6))}
                    placeholder="000000" keyboardType="number-pad" placeholderTextColor="#bdbdbd" maxLength={6}
                    style={{ backgroundColor: "#fff", borderRadius: 10, borderWidth: 1.5, borderColor: "#e8d9c3", paddingHorizontal: 14, paddingVertical: 13, fontSize: 22, letterSpacing: 8, textAlign: "center", color: "#2c1810" }} />
                  <TouchableOpacity onPress={resetVerifyCode} disabled={resetLoading}
                    style={{ backgroundColor: "#6b1a32", borderRadius: 12, paddingVertical: 15, alignItems: "center" }}>
                    {resetLoading ? <ActivityIndicator color="#fff" /> : <Text style={{ color: "#fff", fontWeight: "700", fontSize: 15 }}>Verify code</Text>}
                  </TouchableOpacity>
                  <TouchableOpacity onPress={resetSendCode} disabled={resetLoading} style={{ alignItems: "center" }}>
                    <Text style={{ color: "#6b1a32", fontWeight: "600", fontSize: 13 }}>Resend code</Text>
                  </TouchableOpacity>
                </>
              )}
              {resetStep === "password" && (
                <>
                  <Text style={{ fontSize: 14, color: "#8b6e58", lineHeight: 20 }}>Choose a new password (at least 8 characters).</Text>
                  <TextInput value={resetPass} onChangeText={setResetPass} placeholder="New password"
                    secureTextEntry autoCapitalize="none" placeholderTextColor="#bdbdbd"
                    style={{ backgroundColor: "#fff", borderRadius: 10, borderWidth: 1.5, borderColor: "#e8d9c3", paddingHorizontal: 14, paddingVertical: 13, fontSize: 15, color: "#2c1810" }} />
                  <TouchableOpacity onPress={resetSavePassword} disabled={resetLoading}
                    style={{ backgroundColor: "#6b1a32", borderRadius: 12, paddingVertical: 15, alignItems: "center" }}>
                    {resetLoading ? <ActivityIndicator color="#fff" /> : <Text style={{ color: "#fff", fontWeight: "700", fontSize: 15 }}>Update password</Text>}
                  </TouchableOpacity>
                </>
              )}
            </ScrollView>
          </SafeAreaView>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}
