import { trackScreen } from "../lib/ops"; // first: starts the crash and performance tracker
import "../global.css";
import { useEffect, useRef, useState } from "react";
import { View, Text, AppState, Animated, Easing, Dimensions } from "react-native";
import { Stack, useRouter, useSegments, usePathname } from "expo-router";
import { focusManager } from "@tanstack/react-query";
import { StatusBar } from "expo-status-bar";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import * as Linking from "expo-linking";
import { AuthProvider, useAuth } from "../lib/auth";
import { CartProvider } from "../lib/cart";
import { FavoritesProvider } from "../lib/favorites";
import { supabase } from "../lib/supabase";

const { width: SW, height: SH } = Dimensions.get("window");

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Serve cached data instantly and refresh in the background —
      // refetching everything on every tab visit made the app feel slow.
      staleTime: 5 * 60 * 1000,
      gcTime: 30 * 60 * 1000,
      refetchOnWindowFocus: false,
      refetchOnMount: true,
      retry: 1,
    },
  },
});


function SplashScreen() {
  const logoFade  = useRef(new Animated.Value(0)).current;
  const logoScale = useRef(new Animated.Value(0.82)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(logoFade, { toValue: 1, duration: 500, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.spring(logoScale, { toValue: 1, friction: 8, tension: 30, useNativeDriver: true }),
    ]).start();
  }, []);

  return (
    <View style={{ flex: 1, backgroundColor: "#fdfaf6", alignItems: "center", justifyContent: "center" }}>
      <StatusBar style="dark" />
      <Animated.Image
        source={require("../assets/beetroot.png")}
        style={{ width: 150, height: 150, resizeMode: "contain", opacity: logoFade, transform: [{ scale: logoScale }] }}
      />
    </View>
  );
}

function RootNavigator() {
  const { session, role, loading } = useAuth();
  const router = useRouter();
  const segments = useSegments();
  const [minTimeDone, setMinTimeDone] = useState(false);
  const [splashGone, setSplashGone] = useState(false);
  const splashFade = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    // Just a brief beetroot moment, then straight into the app
    const t = setTimeout(() => setMinTimeDone(true), 650);
    return () => clearTimeout(t);
  }, []);

  // When ready, fade the splash out gently over the home screen
  useEffect(() => {
    if (loading || !minTimeDone || splashGone) return;
    Animated.timing(splashFade, { toValue: 0, duration: 350, easing: Easing.out(Easing.quad), useNativeDriver: true }).start(() => setSplashGone(true));
  }, [loading, minTimeDone, splashGone]);

  useEffect(() => {
    // Keep the auth token refreshing while the app is in the foreground so a long
    // background doesn't leave an expired token (which would 401 the next request).
    supabase.auth.startAutoRefresh();
    const sub = AppState.addEventListener("change", (status) => {
      focusManager.setFocused(status === "active");
      if (status === "active") supabase.auth.startAutoRefresh();
      else supabase.auth.stopAutoRefresh();
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    const handleURL = async ({ url }: { url: string }) => {
      try {
        if (url.includes("access_token") || url.includes("type=recovery") || url.includes("type=signup")) {
          const { data } = await supabase.auth.getSessionFromUrl({ url });
          if (data?.session) router.replace("/");
        }
      } catch {}
    };
    const sub = Linking.addEventListener("url", handleURL);
    Linking.getInitialURL().then((url) => { if (url) handleURL({ url }); });
    return () => sub.remove();
  }, []);

  // Send owners to their dashboard once right after login, then let them move
  // freely between the shopper tabs ("Shop on LiveKaart") and the dashboard.
  const ownerLanded = useRef(false);
  useEffect(() => {
    if (loading) return;
    const inAuth = segments[0] === "auth";
    const inOwner = segments[0] === "owner";
    const inTabs = segments[0] === "(tabs)";
    if (!session) ownerLanded.current = false;
    if (!session && !inAuth && inOwner) router.replace("/auth/login");
    else if (session && role === "owner" && !ownerLanded.current && !inOwner && !inAuth && inTabs) {
      ownerLanded.current = true;
      router.replace("/owner");
    }
  }, [session, role, loading, segments]);

  // Home renders underneath while the splash fades away — a soft reveal
  // instead of a hard cut. Before auth resolves, the splash is all there is.
  if (loading && !splashGone) {
    return <SplashScreen />;
  }

  return (
    <View style={{ flex: 1 }}>
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="deal/[id]" options={{ presentation: "card" }} />
      <Stack.Screen name="store/[id]" options={{ presentation: "card" }} />
      <Stack.Screen name="auth/login" options={{ presentation: "modal" }} />
      <Stack.Screen name="auth/register-store" options={{ presentation: "modal" }} />
      <Stack.Screen name="owner" />
      <Stack.Screen name="privacy" options={{ presentation: "card" }} />
      <Stack.Screen name="terms" options={{ presentation: "card" }} />
      <Stack.Screen name="admin" options={{ presentation: "card" }} />
    </Stack>
    {!splashGone && (
      <Animated.View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, opacity: splashFade }}>
        <SplashScreen />
      </Animated.View>
    )}
    </View>
  );
}

function AppProviders({ children }: { children: React.ReactNode }) {
  const { session } = useAuth();
  return (
    <FavoritesProvider userId={session?.user?.id ?? null}>
      <CartProvider>
        {children}
      </CartProvider>
    </FavoritesProvider>
  );
}

export default function RootLayout() {
  const pathname = usePathname();
  useEffect(() => { trackScreen(pathname); }, [pathname]);
  return (
    <GestureHandlerRootView className="flex-1">
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <AppProviders>
            <StatusBar style="light" />
            <RootNavigator />
          </AppProviders>
        </AuthProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}
