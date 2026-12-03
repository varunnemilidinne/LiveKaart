import {
  View,
  Text,
  TextInput,
  ScrollView,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
  Animated,
  Dimensions,
  Modal,
  StatusBar,
  Linking,
  AppState,
  Platform,
} from "react-native";
import { Image } from "expo-image";
import { SafeAreaView } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { useState, useEffect, useRef, useMemo } from "react";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { api, Business, Deal } from "../../lib/api";
import { supabase } from "../../lib/supabase";
import { useAuth } from "../../lib/auth";
import { useCart } from "../../lib/cart";
import { useFavorites } from "../../lib/favorites";
import DealCard from "../../components/DealCard";
import { AddressAutocomplete } from "../../components/AddressAutocomplete";
import { SkeletonStoreCard, SkeletonDealCard } from "../../components/SkeletonCard";
import SignInPrompt from "../../components/SignInPrompt";
import * as Location from "expo-location";
import { useVoice } from "../../hooks/useVoice";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { prefetchStore } from "../../lib/storeCache";

const LOCATION_KEY = "@livekaart_location";
const SAVED_ADDRESSES_KEY = "@livekaart_saved_addresses";

// Rotating AI search prompts — cycle so shoppers see the different things they
// can ask (recipes, deals, prices).
const AI_PLACEHOLDERS = [
  "a butter chicken recipe",
  "cheapest basmati rice near me",
  "best paneer deals this week",
  "what's on sale nearby",
  "a quick chana masala recipe",
  "halal meat deals near me",
  "sweets for Diwali",
];

const { width: SCREEN_W } = Dimensions.get("window");
const CARD_W = Math.floor((SCREEN_W - 16 * 2 - 12) / 2);

const FOOD_STORE_TYPES = new Set(["restaurant", "bakery", "home_based", "food_truck", "cafe"]);

type Chip = { label: string; key: string | undefined };

const STORE_TYPE_CHIPS: Chip[] = [
  { label: "All", key: undefined },
  { label: "Indian", key: "indian" },
  { label: "Halal", key: "halal" },
  { label: "Bakery", key: "bakery" },
];

const DEALS_NEAR_CHIPS: Chip[] = [
  { label: "All", key: undefined },
  { label: "Grocery", key: "grocery" },
  { label: "Restaurant", key: "restaurant" },
];

const EVENT_CHIPS: Chip[] = [
  { label: "All", key: undefined },
  { label: "Sales", key: "sale" },
  { label: "Festivals", key: "festival" },
  { label: "Tastings", key: "tasting" },
  { label: "Community", key: "community" },
];

const FOOD_CHIPS: Chip[] = [
  { label: "All", key: undefined },
  { label: "Restaurants", key: "restaurant" },
  { label: "Sweets", key: "bakery" },
  { label: "Cloud Kitchen", key: "home_based" },
  { label: "Food Trucks", key: "food_truck" },
];

const DEAL_CATEGORY_CHIPS: Chip[] = [
  { label: "All", key: undefined },
  { label: "Produce", key: "produce" },
  { label: "Dairy", key: "dairy" },
  { label: "Meat", key: "meat" },
  { label: "Halal Meat", key: "halal_meat" },
  { label: "Frozen", key: "frozen" },
  { label: "Bakery", key: "bakery" },
  { label: "Snacks", key: "snacks" },
  { label: "Beverages", key: "beverages" },
  { label: "Breakfast", key: "breakfast" },
  { label: "Rice", key: "rice_grains" },
  { label: "Dal", key: "lentils_dal" },
  { label: "Spices", key: "spices" },
  { label: "Oils", key: "oils_condiments" },
  { label: "Household", key: "household" },
  { label: "Bulk", key: "bulk" },
];

const CATEGORY_LABEL_MAP: Record<string, string> = {
  produce: "Produce", dairy: "Dairy", meat: "Meat", halal_meat: "Halal Meat",
  frozen: "Frozen", bakery: "Bakery", snacks: "Snacks", beverages: "Beverages",
  breakfast: "Breakfast", rice_grains: "Rice", lentils_dal: "Dal",
  spices: "Spices", oils_condiments: "Oils", household: "Household", bulk: "Bulk",
};

function categoryLabel(key: string): string {
  return CATEGORY_LABEL_MAP[key] ?? key;
}

async function geocodeZip(query: string): Promise<{ lat: number; lng: number; label: string } | null> {
  const q = query.trim();
  if (!q) return null;
  if (/^\d{5}$/.test(q)) {
    try {
      const res = await fetch(`https://api.zippopotam.us/us/${q}`);
      if (res.ok) {
        const data = await res.json();
        const p = data.places?.[0];
        if (p) return { lat: parseFloat(p.latitude), lng: parseFloat(p.longitude), label: `${p["place name"]}, ${p["state abbreviation"]} ${q}` };
      }
    } catch {}
  }
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=json&limit=1&countrycodes=us`, { headers: { "Accept-Language": "en" } });
    if (res.ok) {
      const results = await res.json();
      if (results[0]) return { lat: parseFloat(results[0].lat), lng: parseFloat(results[0].lon), label: results[0].display_name.split(",").slice(0, 3).join(",").trim() };
    }
  } catch {}
  return null;
}

function nameToColor(name: string): string {
  const palette = ["#B71C1C", "#1B5E20", "#0D47A1", "#E65100", "#4E342E", "#4A148C", "#880E4F", "#00695C", "#F57F17", "#BF360C"];
  let h = 0;
  for (let i = 0; i < name.length; i++) h = name.charCodeAt(i) + ((h << 5) - h);
  return palette[Math.abs(h) % palette.length];
}

function getInitials(name: string): string {
  return name.split(" ").filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
}

function haversine(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 3958.8;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function StoreLogo({ name, logoUrl, size = 44, square = false }: { name: string; logoUrl?: string | null; size?: number; square?: boolean }) {
  const color = nameToColor(name);
  const [imgFailed, setImgFailed] = useState(false);
  const radius = square ? Math.round(size * 0.22) : size / 2;
  return (
    <View style={{ width: size, height: size, borderRadius: radius, backgroundColor: logoUrl && !imgFailed ? "#fdf6f8" : color + "18", alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#e8d9c3", overflow: "hidden" }}>
      {logoUrl && !imgFailed ? (
        <Image source={{ uri: logoUrl }} style={{ width: size * 0.82, height: size * 0.82 }} contentFit="contain" onError={() => setImgFailed(true)} />
      ) : (
        <Text style={{ fontSize: size * 0.3, fontWeight: "900", color }}>{getInitials(name)}</Text>
      )}
    </View>
  );
}

function ChipRow({ chips, active, onSelect }: {
  chips: Chip[];
  active: string | undefined;
  onSelect: (k: string | undefined) => void;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 8, paddingVertical: 10 }}>
      {chips.map((c) => (
        <TouchableOpacity
          key={c.label}
          onPress={() => onSelect(c.key)}
          style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 9999, backgroundColor: active === c.key ? "#6b1a32" : "#fff", borderWidth: 1.5, borderColor: active === c.key ? "#6b1a32" : "#e8d9c3" }}
        >
          <Text style={{ fontSize: 12, fontWeight: "600", color: active === c.key ? "#f0e6d6" : "#8b6e58" }}>{c.label}</Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
}

function SectionHeader({ title, subtitle, onShowAll }: { title: string; subtitle?: string; onShowAll?: () => void }) {
  return (
    <View style={{ paddingHorizontal: 16, paddingTop: 24, paddingBottom: 2 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text style={{ fontSize: 18, fontWeight: "800", color: "#2c1810" }}>{title}</Text>
        {onShowAll && (
          <TouchableOpacity onPress={onShowAll} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Text style={{ fontSize: 13, color: "#6b1a32", fontWeight: "600" }}>Show all</Text>
          </TouchableOpacity>
        )}
      </View>
      {subtitle ? <Text style={{ fontSize: 12, color: "#8b6e58", fontStyle: "italic", marginTop: 2 }}>{subtitle}</Text> : null}
    </View>
  );
}

function Divider() {
  return <View style={{ height: 1, backgroundColor: "#e8d9c3", marginHorizontal: 16, marginTop: 20 }} />;
}

export default function HomeScreen() {
  const router = useRouter();
  const { session, role } = useAuth();
  const [activeCategory, setActiveCategory] = useState<string | undefined>(undefined);
  const [activeStoreId, setActiveStoreId] = useState<string | undefined>(undefined);
  const [search, setSearch] = useState("");
  const [userLat, setUserLat] = useState<number | null>(null);
  const [userLng, setUserLng] = useState<number | null>(null);
  const [voiceDeals, setVoiceDeals] = useState<any[]>([]);
  const [voiceMode, setVoiceMode] = useState(false);
  const [aiMode, setAiMode] = useState(false);
  const [aiPhIdx, setAiPhIdx] = useState(0);
  useEffect(() => {
    if (!aiMode) { setAiPhIdx(0); return; }
    const t = setInterval(() => setAiPhIdx((i) => (i + 1) % AI_PLACEHOLDERS.length), 1400);
    return () => clearInterval(t);
  }, [aiMode]);
  const [aiLoading, setAiLoading] = useState(false);
  const [showAiSignIn, setShowAiSignIn] = useState(false);
  const [aiAnswer, setAiAnswer] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<{ products: any[]; deals: any[] } | null>(null);
  const [actionToast, setActionToast] = useState<string | null>(null);
  const [zipInput, setZipInput] = useState("");
  const [zipLoading, setZipLoading] = useState(false);
  const [locationLabel, setLocationLabel] = useState<string | null>(null);
  const [showLocationPanel, setShowLocationPanel] = useState(false);
  const [zipInputVisible, setZipInputVisible] = useState(false);
  const [storeTypeFilter, setStoreTypeFilter] = useState<string | undefined>(undefined);
  const [dealsNearFilter, setDealsNearFilter] = useState<string | undefined>(undefined);
  const [eventFilter, setEventFilter] = useState<string | undefined>(undefined);
  const [foodFilter, setFoodFilter] = useState<string | undefined>(undefined);
  const [realDistances, setRealDistances] = useState<Record<string, { distanceMi: number; driveMinutes: number }>>({});
  const [savedAddresses, setSavedAddresses] = useState<{ lat: number; lng: number; label: string }[]>([]);
  const [activeFlyerUrl, setActiveFlyerUrl] = useState<string | null>(null);
  const [activeEvent, setActiveEvent] = useState<{ photo_url: string; title: string } | null>(null);
  const [locationDenied, setLocationDenied] = useState(false);
  const pulseAnim = useRef(new Animated.Value(1)).current;

  const { totalCount: cartCount, addItem: addCartItem } = useCart();
  const { isFavorited, toggle: toggleFavorite } = useFavorites();

  const { voiceState } = useVoice({
    userId: session?.user?.id ?? null,
    accessToken: session?.access_token ?? null,
    lat: userLat,
    lng: userLng,
    onDeals: (deals, text) => { setSearch(text); setVoiceDeals(deals); setVoiceMode(true); },
    onAction: (result) => {
      if (result.executed) {
        const msg = result.action === "added_to_list" ? `Added "${result.item}" to your list`
          : result.action === "saved_deal" ? "Deal saved to favorites" : null;
        if (msg) { setActionToast(msg); setTimeout(() => setActionToast(null), 3000); }
      }
    },
  });

  const handleNormalSearch = async (q: string) => {
    if (!q.trim() || q.trim().length < 2) { setSearchResults(null); return; }
    try {
      const res = await fetch(`https://livekaart.com/api/search-suggest?q=${encodeURIComponent(q.trim())}`);
      const data = await res.json();
      setSearchResults(data);
    } catch {}
  };

  const handleAiSearch = async (query: string) => {
    if (!query.trim()) return;
    if (!session) { setShowAiSignIn(true); return; }
    setAiLoading(true);
    setAiAnswer(null);
    setVoiceDeals([]);
    try {
      // The API takes the shopper from the verified login token, never from the body.
      const res = await fetch("https://api.livekaart.com/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}) },
        body: JSON.stringify({ message: query, lat: userLat, lng: userLng }),
      });
      const data = await res.json();
      let parsed: any = data.answer;
      if (typeof parsed === "string") { try { parsed = JSON.parse(parsed); } catch { parsed = { message: parsed }; } }
      if (Array.isArray(parsed) && parsed.length > 0) {
        setVoiceDeals(parsed); setVoiceMode(true); setAiAnswer(null);
      } else if (parsed?.deals?.length > 0) {
        setVoiceDeals(parsed.deals); setVoiceMode(true); setAiAnswer(parsed.message ?? null);
      } else if (parsed?.message) {
        setAiAnswer(parsed.message);
      } else {
        setAiAnswer("No results found.");
      }
    } catch {
      setAiAnswer("Something went wrong. Try again.");
    } finally {
      setAiLoading(false);
    }
  };

  useEffect(() => {
    if (voiceState === "listening") {
      Animated.loop(Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.3, duration: 500, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 500, useNativeDriver: true }),
      ])).start();
    } else { pulseAnim.stopAnimation(); pulseAnim.setValue(1); }
  }, [voiceState]);

  const LOCATION_ASKED_KEY = "@lk_location_asked";

  // Persisted keys are namespaced per user so one account's location can
  // never leak into another account on the same device.
  const locationKey = session?.user?.id ? `${LOCATION_KEY}:${session.user.id}` : LOCATION_KEY;
  const savedAddressesKey = session?.user?.id ? `${SAVED_ADDRESSES_KEY}:${session.user.id}` : SAVED_ADDRESSES_KEY;

  // Load persisted location and saved address list — only for authenticated users
  useEffect(() => {
    if (!session?.user?.id) return;
    // Drop any location saved under the old shared (non-namespaced) keys.
    AsyncStorage.removeItem(LOCATION_KEY);
    AsyncStorage.removeItem(SAVED_ADDRESSES_KEY);
    AsyncStorage.getItem(locationKey).then((raw) => {
      if (!raw) return;
      try {
        const { lat, lng, label } = JSON.parse(raw);
        if (lat && lng) { setUserLat(lat); setUserLng(lng); }
        if (label) setLocationLabel(label);
      } catch {}
    });
    AsyncStorage.getItem(savedAddressesKey).then((raw) => {
      if (!raw) return;
      try { setSavedAddresses(JSON.parse(raw)); } catch {}
    });
  }, [session?.user?.id]);

  const addToSavedAddresses = async (lat: number, lng: number, label: string) => {
    const raw = await AsyncStorage.getItem(savedAddressesKey);
    let existing: { lat: number; lng: number; label: string }[] = [];
    try { if (raw) existing = JSON.parse(raw); } catch {}
    if (existing.find((a) => a.label === label)) {
      setSavedAddresses(existing);
      return;
    }
    const next = [...existing, { lat, lng, label }];
    await AsyncStorage.setItem(savedAddressesKey, JSON.stringify(next));
    setSavedAddresses(next);
  };

  // Fetch a fresh fix and overwrite whatever stale persisted location we had.
  // Falls back to the OS's last-known position if a live fix fails, so the
  // label never silently stays frozen on an old address.
  const applyFreshPosition = async () => {
    let loc = null;
    try {
      loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    } catch {
      try { loc = await Location.getLastKnownPositionAsync(); } catch {}
    }
    if (!loc) return;
    setUserLat(loc.coords.latitude);
    setUserLng(loc.coords.longitude);
    let label = "Current location";
    try {
      const geo = await Location.reverseGeocodeAsync({ latitude: loc.coords.latitude, longitude: loc.coords.longitude });
      if (geo[0]) {
        const parts = [geo[0].streetNumber, geo[0].street, geo[0].city].filter(Boolean);
        if (parts.length) label = parts.join(", ");
      }
    } catch {}
    setLocationLabel(label);
  };

  // Fallback location: the Home address the user saved in their profile.
  // Geocode it and use it as their location so we don't nag for GPS when
  // they've already told us where they are. Returns true if it worked.
  const applyProfileAddress = async (): Promise<boolean> => {
    const meta: any = session?.user?.user_metadata ?? {};
    const parts = [meta.home_street, meta.home_city, meta.home_state, meta.home_zip].filter(Boolean);
    if (parts.length === 0) return false;
    try {
      const results = await Location.geocodeAsync(parts.join(", "));
      if (results && results[0]) {
        setUserLat(results[0].latitude);
        setUserLng(results[0].longitude);
        const label = [meta.home_street, meta.home_city].filter(Boolean).join(", ") || "Home";
        setLocationLabel(label);
        addToSavedAddresses(results[0].latitude, results[0].longitude, label);
        setLocationDenied(false);
        return true;
      }
    } catch {}
    return false;
  };

  // Every app open: if permission already granted, silently refresh GPS.
  // If never asked, show the dialog once. If denied, fall back to the
  // profile Home address; only show the Settings banner if neither exists.
  const refreshGPS = async () => {
    try {
      const { status: existing } = await Location.getForegroundPermissionsAsync();
      if (existing === "granted") {
        setLocationDenied(false);
        await applyFreshPosition();
        return;
      }
      const asked = await AsyncStorage.getItem(LOCATION_ASKED_KEY);
      if (asked) {
        if (await applyProfileAddress()) return;
        setLocationDenied(true);
        return;
      }
      await AsyncStorage.setItem(LOCATION_ASKED_KEY, "1");
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        if (await applyProfileAddress()) return;
        setLocationDenied(true);
        return;
      }
      setLocationDenied(false);
      await applyFreshPosition();
    } catch {}
  };

  useEffect(() => {
    refreshGPS();
    // Re-check when user returns from Settings app
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") refreshGPS();
    });
    return () => sub.remove();
  }, []);

  const handleGPS = async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") return;
      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setUserLat(loc.coords.latitude);
      setUserLng(loc.coords.longitude);
      let label = "Current location";
      const geo = await Location.reverseGeocodeAsync({ latitude: loc.coords.latitude, longitude: loc.coords.longitude });
      if (geo[0]) {
        const parts = [geo[0].streetNumber, geo[0].street, geo[0].city].filter(Boolean);
        label = parts.join(", ");
      }
      setLocationLabel(label);
      addToSavedAddresses(loc.coords.latitude, loc.coords.longitude, label);
      setShowLocationPanel(false);
      setZipInputVisible(false);
    } catch {}
  };

  const handleZipSubmit = async () => {
    setZipLoading(true);
    const r = await geocodeZip(zipInput);
    setZipLoading(false);
    if (r) {
      setUserLat(r.lat);
      setUserLng(r.lng);
      setLocationLabel(r.label);
      addToSavedAddresses(r.lat, r.lng, r.label);
      setShowLocationPanel(false);
      setZipInputVisible(false);
      setZipInput("");
    }
  };

  // Persist location for authenticated users only
  useEffect(() => {
    if (userLat && userLng && session?.user?.id) {
      AsyncStorage.setItem(locationKey, JSON.stringify({ lat: userLat, lng: userLng, label: locationLabel }));
    }
  }, [userLat, userLng, locationLabel, session?.user?.id]);

  // Clear in-memory location when user signs out (persisted copies are
  // per-user, so they can't leak into whoever signs in next)
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        setUserLat(null);
        setUserLng(null);
        setLocationLabel(null);
        setSavedAddresses([]);
        AsyncStorage.removeItem(LOCATION_KEY);
        AsyncStorage.removeItem(SAVED_ADDRESSES_KEY);
        AsyncStorage.removeItem(LOCATION_ASKED_KEY);
      }
    });
    return () => subscription.unsubscribe();
  }, []);

  const { data: businesses } = useQuery({
    queryKey: ["businesses"],
    queryFn: () => api.businesses.list(),
    staleTime: 5 * 60 * 1000,
  });

  const { data: flyers } = useQuery({
    queryKey: ["flyers"],
    queryFn: async () => {
      const today = new Date().toISOString().split("T")[0];
      const { data } = await supabase
        .from("store_flyers")
        .select("id, image_url, title, store_name")
        .gte("valid_until", today)
        .order("created_at", { ascending: false });
      return (data ?? []) as { id: string; image_url: string; title: string | null; store_name: string | null }[];
    },
    staleTime: 5 * 60 * 1000,
  });

  // Fetch real driving distances from Google Distance Matrix for enrolled stores
  useEffect(() => {
    if (!userLat || !userLng || !businesses?.length) return;
    const stores = businesses.filter((b) => b.latitude != null && b.longitude != null);
    if (stores.length === 0) return;
    fetch("https://livekaart.com/api/distance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        originLat: userLat,
        originLng: userLng,
        destinations: stores.map((b) => ({ lat: b.latitude!, lng: b.longitude! })),
      }),
    })
      .then((r) => r.json())
      .then((d) => {
        if (!d.results) return;
        const map: Record<string, { distanceMi: number; driveMinutes: number }> = {};
        d.results.forEach((r: any, i: number) => {
          if (r.distanceMi != null) map[stores[i].id] = { distanceMi: r.distanceMi, driveMinutes: r.driveMinutes };
        });
        setRealDistances(map);
      })
      .catch(() => {});
  }, [userLat, userLng, businesses?.length]);

  const { data: allDeals, isLoading, refetch, isRefetching } = useQuery({
    queryKey: ["deals", search, activeCategory, activeStoreId],
    queryFn: async () => {
      const today = new Date().toISOString().split("T")[0];
      let q = supabase
        .from("deals")
        .select("id,title,description,price,category,business_id,store_name,city,latitude,longitude,expiry_date,photo_url,submitted_by,source,status,created_at")
        .eq("status", "approved")
        .gte("expiry_date", today)
        .order("created_at", { ascending: false })
        .limit(200);
      if (!voiceMode && search) q = q.or(`title.ilike.%${search}%,store_name.ilike.%${search}%`);
      if (activeCategory) q = q.eq("category", activeCategory);
      if (activeStoreId) q = q.eq("business_id", activeStoreId);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as Deal[];
    },
    staleTime: 60 * 1000,
    enabled: !voiceMode,
  });

  const lastLoggedSearch = useRef("");
  useEffect(() => {
    if (voiceMode || isLoading || !search.trim()) return;
    if (search === lastLoggedSearch.current) return;
    lastLoggedSearch.current = search;
    const count = allDeals?.length ?? 0;
    fetch("https://livekaart.com/api/log", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        agent_name: "text_search",
        status: count > 0 ? "success" : "partial",
        input_count: 1,
        output_count: count,
        metadata: { has_results: count > 0, query_length: search.trim().length, category_filter: activeCategory ?? null },
      }),
    }).catch(() => {});
  }, [allDeals, search, voiceMode, isLoading, activeCategory]);

  const rawDeals = voiceMode ? voiceDeals : (allDeals ?? []);

  const events = useMemo(() => rawDeals.filter((d: any) => d.category === "event"), [rawDeals]);
  const deals = useMemo(() => rawDeals.filter((d: any) => d.category !== "event"), [rawDeals]);

  const bizMap = useMemo(
    () => (businesses ?? []).reduce((acc, b) => { acc[b.id] = b; return acc; }, {} as Record<string, Business>),
    [businesses]
  );

  const groceryStores = useMemo(
    () => (businesses ?? []).filter((b) => !FOOD_STORE_TYPES.has(b.store_type ?? "")),
    [businesses]
  );
  const foodStores = useMemo(
    () => (businesses ?? []).filter((b) => FOOD_STORE_TYPES.has(b.store_type ?? "")),
    [businesses]
  );
  const filteredFoodStores = useMemo(
    () => foodFilter ? foodStores.filter((b) => b.store_type === foodFilter) : foodStores,
    [foodStores, foodFilter]
  );

  type StoreGroup = {
    businessId: string | null;
    name: string;
    city: string | null;
    logoUrl: string | null;
    dealCount: number;
    categories: Set<string>;
    distMi: number | null;
    driveMin: number | null;
  };

  const dealGroups = useMemo(() => {
    const map = (deals as Deal[]).reduce((acc, deal) => {
      const key = deal.business_id ?? `name_${deal.store_name}`;
      if (!acc[key]) {
        const biz = deal.business_id ? bizMap[deal.business_id] : null;
        let distMi: number | null = null;
        let driveMin: number | null = null;
        if (biz && realDistances[biz.id]) {
          distMi = realDistances[biz.id].distanceMi;
          driveMin = realDistances[biz.id].driveMinutes;
        } else if (userLat && userLng && biz?.latitude && biz?.longitude) {
          distMi = haversine(userLat, userLng, biz.latitude, biz.longitude);
          driveMin = Math.round((distMi * 1.35 / 28) * 60);
        }
        acc[key] = {
          businessId: deal.business_id,
          name: deal.store_name ?? "Unknown Store",
          city: biz?.city ?? null,
          logoUrl: biz?.logo_url ?? null,
          dealCount: 0,
          categories: new Set<string>(),
          distMi,
          driveMin,
        };
      }
      acc[key].dealCount++;
      acc[key].categories.add(deal.category);
      return acc;
    }, {} as Record<string, StoreGroup>);
    return Object.values(map).sort((a, b) => (a.distMi ?? 999) - (b.distMi ?? 999));
  }, [deals, bizMap, realDistances, userLat, userLng]);

  const filteredDealGroups = useMemo(
    () => dealsNearFilter
      ? dealGroups.filter((g) => {
          if (!g.businessId) return dealsNearFilter === "grocery";
          const biz = bizMap[g.businessId];
          if (!biz) return false;
          if (dealsNearFilter === "grocery") return !FOOD_STORE_TYPES.has(biz.store_type ?? "");
          if (dealsNearFilter === "restaurant") return FOOD_STORE_TYPES.has(biz.store_type ?? "");
          return true;
        })
      : dealGroups,
    [dealGroups, dealsNearFilter, bizMap]
  );

  const localStores = useMemo(
    () => (businesses ?? []).map((b) => ({ id: b.id, name: b.name, city: b.city, logoUrl: b.logo_url })),
    [businesses]
  );

  function foodTypeLabel(storeType: string | null): { label: string; bg: string; color: string } {
    switch (storeType) {
      case "restaurant":  return { label: "Restaurant",   bg: "#fef3c7", color: "#92400e" };
      case "bakery":      return { label: "Bakery",       bg: "#f0fdf4", color: "#15803d" };
      case "home_based":  return { label: "Home Kitchen", bg: "#eff6ff", color: "#1d4ed8" };
      case "food_truck":  return { label: "Food Truck",   bg: "#fdf4ff", color: "#7e22ce" };
      case "cafe":        return { label: "Cafe",         bg: "#fff7ed", color: "#c2410c" };
      default:            return { label: "Food",         bg: "#f0e6d6", color: "#6b1a32" };
    }
  }

  function storeTypeLabel(storeType: string | null): string {
    switch (storeType) {
      case "restaurant":  return "Restaurant";
      case "bakery":      return "Bakery";
      case "home_based":  return "Home Kitchen";
      case "food_truck":  return "Food Truck";
      case "cafe":        return "Cafe";
      default:            return "Local Grocery";
    }
  }

  const filteredAllStores = useMemo(
    () => storeTypeFilter
      ? (businesses ?? []).filter((b) => {
          const n = b.name.toLowerCase();
          if (storeTypeFilter === "indian")
            return n.includes("india") || n.includes("desi") || n.includes("patel") || n.includes("bazar") || n.includes("bazaar") || n.includes("spice") || n.includes("masala");
          if (storeTypeFilter === "halal")
            return n.includes("halal") || b.store_type === "halal";
          if (storeTypeFilter === "bakery")
            return b.store_type === "bakery" || n.includes("bakery") || n.includes("sweets") || n.includes("cake");
          return true;
        })
      : (businesses ?? []),
    [businesses, storeTypeFilter]
  );

  const sortedGroceryStores = useMemo(
    () => [...groceryStores].sort((a, b) => {
      const dA = realDistances[a.id]?.distanceMi ?? (userLat && userLng && a.latitude && a.longitude ? haversine(userLat, userLng, a.latitude, a.longitude) : 999);
      const dB = realDistances[b.id]?.distanceMi ?? (userLat && userLng && b.latitude && b.longitude ? haversine(userLat, userLng, b.latitude, b.longitude) : 999);
      return dA - dB;
    }),
    [groceryStores, realDistances, userLat, userLng]
  );

  const dealsNearFiltered = useMemo(() => {
    const base = deals as Deal[];
    if (!dealsNearFilter) return base;
    if (dealsNearFilter === "grocery") {
      return base.filter((d) => {
        if (!d.business_id) return true;
        const biz = bizMap[d.business_id];
        return biz ? !FOOD_STORE_TYPES.has(biz.store_type ?? "") : true;
      });
    }
    if (dealsNearFilter === "restaurant") {
      return base.filter((d) => {
        if (!d.business_id) return false;
        const biz = bizMap[d.business_id];
        return biz ? FOOD_STORE_TYPES.has(biz.store_type ?? "") : false;
      });
    }
    return base;
  }, [deals, dealsNearFilter, bizMap]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#fdfaf6" }} edges={["top"]}>

      {/* ── HEADER ──────────────────────────────────────────────────────── */}
      <View style={{ backgroundColor: "#fff", paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: "#e8d9c3" }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
          <View>
            <Text style={{ fontSize: 22, fontWeight: "800", color: "#2c1810", letterSpacing: -0.5 }}>
              Live<Text style={{ color: "#6b1a32" }}>Kaart</Text>
            </Text>
            <Text style={{ fontSize: 12, color: "#8b6e58", marginTop: 1 }}>Live grocery deals</Text>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            {role === "owner" && (
              <TouchableOpacity
                onPress={() => router.push("/owner")}
                style={{ flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: "#6b1a32", borderRadius: 20, paddingHorizontal: 12, height: 38 }}
              >
                <Ionicons name="storefront" size={15} color="#fff" />
                <Text style={{ fontSize: 12.5, fontWeight: "700", color: "#fff" }}>My Store</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              onPress={() => router.push("/cart")}
              style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: "#f0e6d6", alignItems: "center", justifyContent: "center" }}
            >
              <View>
                <Ionicons name="cart" size={19} color="#6b1a32" />
                {cartCount > 0 && (
                  <View style={{ position: "absolute", top: -5, right: -7, backgroundColor: "#6b1a32", borderRadius: 8, minWidth: 16, height: 16, alignItems: "center", justifyContent: "center", paddingHorizontal: 3 }}>
                    <Text style={{ color: "#fff", fontSize: 9, fontWeight: "800" }}>{cartCount > 99 ? "99+" : cartCount}</Text>
                  </View>
                )}
              </View>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => router.push(session ? "/profile" : "/auth/login")}
              style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: "#f0e6d6", alignItems: "center", justifyContent: "center" }}
            >
              <Ionicons name="person" size={19} color="#6b1a32" />
            </TouchableOpacity>
          </View>
        </View>

        {/* Location pill — shows saved address, tap to change */}
        <TouchableOpacity
          onPress={() => { setShowLocationPanel(!showLocationPanel); setZipInputVisible(false); }}
          style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 10, alignSelf: "flex-start", backgroundColor: locationLabel ? "#f0fdf4" : "#fdf0f4", borderRadius: 20, paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1, borderColor: locationLabel ? "#d1fae5" : "#e8d9c3", maxWidth: "80%" }}
        >
          <Ionicons name="location" size={13} color={locationLabel ? "#3d4e2a" : "#6b1a32"} />
          <Text style={{ fontSize: 12, fontWeight: "700", color: locationLabel ? "#3d4e2a" : "#6b1a32", flexShrink: 1 }} numberOfLines={1}>
            {locationLabel ?? "Set your location"}
          </Text>
          <Ionicons name={showLocationPanel ? "chevron-up" : "chevron-down"} size={11} color={locationLabel ? "#3d4e2a" : "#6b1a32"} />
        </TouchableOpacity>

        {showLocationPanel && (
          <View style={{ backgroundColor: "#fff", borderRadius: 12, borderWidth: 1, borderColor: "#e8d9c3", marginBottom: 10, overflow: "hidden", boxShadow: "0 2px 6px rgba(0,0,0,0.07)" } as any}>
            {/* Saved addresses list */}
            {savedAddresses.map((addr, i) => (
              <TouchableOpacity
                key={i}
                onPress={() => {
                  setUserLat(addr.lat);
                  setUserLng(addr.lng);
                  setLocationLabel(addr.label);
                  setShowLocationPanel(false);
                  setZipInputVisible(false);
                }}
                style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: "#f0ebe3" }}
              >
                <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: addr.label === locationLabel ? "#6b1a32" : "#f0e6d6", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                  <Text style={{ fontSize: 10, fontWeight: "800", color: addr.label === locationLabel ? "#f0e6d6" : "#6b1a32" }}>{i + 1}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 10, fontWeight: "600", color: "#8b6e58", marginBottom: 1 }}>Address {i + 1}</Text>
                  <Text style={{ fontSize: 13, fontWeight: addr.label === locationLabel ? "700" : "400", color: "#2c1810" }} numberOfLines={1}>{addr.label}</Text>
                </View>
                {addr.label === locationLabel && <Ionicons name="checkmark" size={15} color="#6b1a32" />}
                <TouchableOpacity
                  onPress={() => {
                    const next = savedAddresses.filter((_, j) => j !== i);
                    setSavedAddresses(next);
                    AsyncStorage.setItem(savedAddressesKey, JSON.stringify(next)).catch(() => {});
                  }}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  style={{ padding: 4 }}
                >
                  <Ionicons name="trash-outline" size={16} color="#c9a89a" />
                </TouchableOpacity>
              </TouchableOpacity>
            ))}
            {/* Add address row */}
            <TouchableOpacity
              onPress={() => setZipInputVisible(!zipInputVisible)}
              style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: "#f0ebe3" }}
            >
              <Ionicons name="pencil-outline" size={16} color="#6b1a32" />
              <Text style={{ fontSize: 14, fontWeight: "600", color: "#2c1810", flex: 1 }}>Add address / new one</Text>
              <Ionicons name={zipInputVisible ? "chevron-up" : "chevron-forward"} size={14} color="#b09880" />
            </TouchableOpacity>
            {zipInputVisible && (
              <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8, paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: "#f0ebe3", backgroundColor: "#fdfaf6" }}>
                <View style={{ flex: 1 }}>
                  <AddressAutocomplete
                    value={zipInput}
                    onChangeText={setZipInput}
                    onSelect={(r) => setZipInput([r.address, r.city].filter(Boolean).join(", "))}
                    placeholder="Start typing an address or ZIP…"
                    style={{ backgroundColor: "#fff", borderRadius: 9, borderWidth: 1.5, borderColor: "#e8d9c3", paddingHorizontal: 12, paddingVertical: 8, fontSize: 14, color: "#2c1810", height: 40, outlineWidth: 0, outlineStyle: "none" } as any}
                  />
                </View>
                <TouchableOpacity
                  onPress={handleZipSubmit}
                  disabled={zipLoading || !zipInput.trim()}
                  style={{ height: 40, backgroundColor: "#6b1a32", borderRadius: 9, paddingHorizontal: 14, alignItems: "center", justifyContent: "center", opacity: !zipInput.trim() || zipLoading ? 0.5 : 1 }}
                >
                  {zipLoading ? <ActivityIndicator size="small" color="#f0e6d6" /> : <Text style={{ color: "#f0e6d6", fontWeight: "700", fontSize: 14 }}>Add</Text>}
                </TouchableOpacity>
              </View>
            )}
            {/* Current location row */}
            <TouchableOpacity
              onPress={handleGPS}
              style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 14 }}
            >
              <Ionicons name="location" size={16} color="#3d4e2a" />
              <Text style={{ fontSize: 14, fontWeight: "600", color: "#2c1810" }}>Current location</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Search bar */}
        <View style={{ flexDirection: "row", alignItems: "center", backgroundColor: aiMode ? "#fdf6f8" : "#f9f9f9", borderRadius: 12, borderWidth: 1.5, borderColor: aiMode ? "#6b1a32" : "#e0e0e0", paddingHorizontal: 12, paddingVertical: 9, gap: 8 }}>
          {aiLoading
            ? <ActivityIndicator size="small" color="#6b1a32" />
            : <Ionicons name="search" size={16} color={aiMode ? "#6b1a32" : "#999"} />
          }
          <TextInput
            placeholder={voiceState === "listening" ? "Listening..." : aiMode ? `Ask me anything — ${AI_PLACEHOLDERS[aiPhIdx]}` : "Search stores, products, deals..."}
            placeholderTextColor={voiceState === "listening" ? "#dc2626" : aiMode ? "#a0607a" : "#aaa"}
            value={search}
            onChangeText={(t) => {
              setSearch(t);
              if (voiceMode) { setVoiceMode(false); setVoiceDeals([]); }
              if (!aiMode) { handleNormalSearch(t); }
              else { setSearchResults(null); }
            }}
            style={{ flex: 1, fontSize: 14, color: "#333", outlineWidth: 0, outlineStyle: "none" } as any}
            returnKeyType="search"
            onSubmitEditing={() => { if (aiMode) handleAiSearch(search); }}
          />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => { setSearch(""); setVoiceMode(false); setVoiceDeals([]); setAiAnswer(null); setSearchResults(null); }}>
              <Ionicons name="close-circle" size={17} color="#b09880" />
            </TouchableOpacity>
          )}
          {/* AI Mode toggle */}
          <TouchableOpacity
            onPress={() => { setAiMode(!aiMode); setAiAnswer(null); setSearch(""); setVoiceDeals([]); setVoiceMode(false); setSearchResults(null); }}
            style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 9999, backgroundColor: aiMode ? "#6b1a32" : "#f0e6d6" }}
          >
            <Ionicons name="sparkles" size={11} color={aiMode ? "#fff" : "#6b1a32"} />
            <Text style={{ fontSize: 11, fontWeight: "700", color: aiMode ? "#fff" : "#6b1a32" }}>AI</Text>
          </TouchableOpacity>
        </View>

        {/* AI mode — answer bubble + inline deal cards (spinner lives in the search bar) */}
        {aiMode && !aiLoading && (voiceDeals.length > 0 || aiAnswer) && (
          <View style={{ backgroundColor: "#fdf6f8", borderRadius: 12, padding: 14, marginTop: 8, borderWidth: 1, borderColor: "#e8d9c3" }}>
            {(
              <>
                <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10, marginBottom: voiceDeals.length > 0 ? 12 : 0 }}>
                  <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: "#6b1a32", alignItems: "center", justifyContent: "center", flexShrink: 0, marginTop: 1 }}>
                    <Ionicons name="sparkles" size={12} color="#f0e6d6" />
                  </View>
                  <Text style={{ fontSize: 14, color: "#2c1810", lineHeight: 22, flex: 1 }}>
                    {aiAnswer ?? (voiceDeals.length > 0 ? "Here are the results I found." : "")}
                  </Text>
                </View>
                {voiceDeals.length > 0 && (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                    {voiceDeals.map((deal: any, i: number) => {
                      const raw = typeof deal.price === "string" ? deal.price : deal.price != null ? `$${Number(deal.price).toFixed(2)}` : "";
                      const [priceMain, ...unitParts] = raw.split("/");
                      const unit = unitParts.join("/").trim();
                      return (
                      <View key={i} style={{ width: 160, backgroundColor: "#fff", borderRadius: 12, borderWidth: 1.5, borderColor: "#e8d9c3", padding: 12 }}>
                        <View style={{ flexDirection: "row", alignItems: "baseline", gap: 4, marginBottom: 4 }}>
                          <Text style={{ fontWeight: "800", fontSize: 17, color: "#6b1a32" }} numberOfLines={1} adjustsFontSizeToFit>
                            {priceMain || "Price not listed"}
                          </Text>
                          {!!unit && <Text style={{ fontSize: 11, color: "#8b6e58" }} numberOfLines={1}>/{unit}</Text>}
                        </View>
                        <Text style={{ fontWeight: "600", fontSize: 12, color: "#1a1a1a", lineHeight: 16 }} numberOfLines={2}>{deal.title ?? deal.item}</Text>
                        <Text style={{ fontSize: 11, color: "#8b6e58", marginTop: 3 }}>{deal.store ?? deal.store_name}</Text>
                        {deal.category && (
                          <View style={{ backgroundColor: "#fdf4e7", borderWidth: 1, borderColor: "#e8d9c3", borderRadius: 9999, paddingHorizontal: 8, paddingVertical: 2, marginTop: 6, alignSelf: "flex-start" }}>
                            <Text style={{ fontSize: 10, color: "#5a3e2b" }}>{deal.category}</Text>
                          </View>
                        )}
                        <TouchableOpacity
                          onPress={() => {
                            const priceNum = parseFloat(String(deal.price ?? "").replace(/[^0-9.]/g, "")) || null;
                            addCartItem({
                              id: `ai-${(deal.title ?? deal.item ?? "item")}-${(deal.store ?? deal.store_name ?? "")}`,
                              title: deal.title ?? deal.item ?? "Item",
                              price: priceNum,
                              category: deal.category ?? "other",
                              store_name: deal.store ?? deal.store_name ?? null,
                            } as any);
                            setActionToast(`Added "${deal.title ?? deal.item}" to cart`);
                            setTimeout(() => setActionToast(null), 2500);
                          }}
                          style={{ position: "absolute", bottom: 8, right: 8, width: 26, height: 26, borderRadius: 13, backgroundColor: "#6b1a32", alignItems: "center", justifyContent: "center" }}
                        >
                          <Text style={{ color: "#fff", fontSize: 16, fontWeight: "700", lineHeight: 18 }}>+</Text>
                        </TouchableOpacity>
                      </View>
                      );
                    })}
                  </ScrollView>
                )}
              </>
            )}
          </View>
        )}
      </View>

      {/* Location denied banner — hidden once the user has a saved/preferred
          address or a manual location, since they no longer need GPS */}
      {locationDenied && savedAddresses.length === 0 && userLat == null && (
        <View style={{ backgroundColor: "#fffbeb", borderBottomWidth: 1, borderBottomColor: "#fde68a", paddingHorizontal: 16, paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Ionicons name="location-outline" size={18} color="#92400e" />
          <Text style={{ flex: 1, fontSize: 13, color: "#92400e", fontWeight: "500" }}>
            Enable location to see deals near you
          </Text>
          <TouchableOpacity
            onPress={() => {
              // openSettings is native-only; guard so web preview doesn't crash
              if (Platform.OS !== "web" && typeof Linking.openSettings === "function") {
                Linking.openSettings();
              }
            }}
            style={{ backgroundColor: "#92400e", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6 }}
          >
            <Text style={{ color: "#fff", fontSize: 12, fontWeight: "700" }}>Open Settings</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Voice state banner */}
      {voiceState !== "idle" && (
        <View style={{ backgroundColor: voiceState === "listening" ? "#fef2f2" : "#fdfaf6", paddingHorizontal: 16, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: "#e8d9c3", flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: voiceState === "listening" ? "#dc2626" : "#6b1a32" }} />
          <Text style={{ fontSize: 13, color: voiceState === "listening" ? "#dc2626" : "#6b1a32", fontWeight: "600" }}>
            {voiceState === "listening" ? "Listening — speak now" : voiceState === "thinking" ? "Finding deals..." : "Speaking — tap mic to stop"}
          </Text>
        </View>
      )}

      {/* Action toast */}
      {actionToast && (
        <View style={{ backgroundColor: "#1a1a1a", marginHorizontal: 16, marginTop: 8, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Ionicons name="checkmark-circle" size={16} color="#4ade80" />
          <Text style={{ color: "#fff", fontSize: 13, fontWeight: "500", flex: 1 }}>{actionToast}</Text>
        </View>
      )}

      <FlatList
        data={[] as Deal[]}
        keyExtractor={(item) => item.id}
        numColumns={2}
        columnWrapperStyle={{ gap: 12, paddingHorizontal: 16 }}
        contentContainerStyle={{ paddingBottom: 32 }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor="#6b1a32" colors={["#6b1a32"]} />}
        renderItem={({ item }) => (
          <DealCard deal={item} saved={isFavorited(item.id)} onSave={toggleFavorite} />
        )}
        ListHeaderComponent={
          <View>

            {/* ── NORMAL SEARCH RESULTS ────────────────────────────────────── */}
            {!aiMode && searchResults && (searchResults.products.length > 0 || searchResults.deals.length > 0) && (
              <View style={{ paddingBottom: 4 }}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingTop: 20, paddingBottom: 8 }}>
                  <Text style={{ fontSize: 18, fontWeight: "800", color: "#2c1810" }}>Search results</Text>
                  <TouchableOpacity onPress={() => { setSearchResults(null); setSearch(""); }}>
                    <Text style={{ fontSize: 13, color: "#6b1a32", fontWeight: "600" }}>Clear</Text>
                  </TouchableOpacity>
                </View>
                {searchResults.products.length > 0 && (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 10, paddingBottom: 10 }}>
                    {searchResults.products.map((p: any) => (
                      <TouchableOpacity key={p.id} activeOpacity={0.85} onPressIn={() => p.business_id && prefetchStore(p.business_id)} onPress={() => p.business_id && router.push(`/store/${p.business_id}`)}
                        style={{ width: 140, backgroundColor: "#fff", borderRadius: 14, borderWidth: 1.5, borderColor: "#e8d9c3", overflow: "hidden" }}>
                        {p.photo_url && (
                          <View style={{ height: 88, backgroundColor: "#fdfaf6" }}>
                            <Image source={{ uri: p.photo_url }} style={{ width: "100%", height: "100%" }} contentFit="contain" />
                          </View>
                        )}
                        <View style={{ padding: 10 }}>
                          <Text style={{ fontWeight: "800", fontSize: 15, color: "#6b1a32" }}>${p.price}{p.unit ? ` / ${p.unit}` : ""}</Text>
                          <Text style={{ fontWeight: "600", fontSize: 12, color: "#1a1a1a", marginTop: 2 }} numberOfLines={2}>{p.name}</Text>
                          <Text style={{ fontSize: 11, color: "#8b6e58", marginTop: 2 }}>{p.store_name}</Text>
                        </View>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                )}
                {searchResults.deals.length > 0 && (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 10, paddingBottom: 10 }}>
                    {searchResults.deals.map((d: any) => (
                      <TouchableOpacity key={d.id} activeOpacity={0.85} onPressIn={() => d.business_id && prefetchStore(d.business_id)} onPress={() => d.business_id && router.push(`/store/${d.business_id}`)}
                        style={{ width: 140, backgroundColor: "#fff", borderRadius: 14, borderWidth: 1.5, borderColor: "#e8d9c3", overflow: "hidden" }}>
                        {d.photo_url && (
                          <View style={{ height: 88, backgroundColor: "#fdfaf6" }}>
                            <Image source={{ uri: d.photo_url }} style={{ width: "100%", height: "100%" }} contentFit="contain" />
                          </View>
                        )}
                        <View style={{ padding: 10 }}>
                          <Text style={{ fontWeight: "800", fontSize: 15, color: "#6b1a32" }}>${d.price}</Text>
                          <Text style={{ fontWeight: "600", fontSize: 12, color: "#1a1a1a", marginTop: 2 }} numberOfLines={2}>{d.title}</Text>
                          <Text style={{ fontSize: 11, color: "#8b6e58", marginTop: 2 }}>{d.store_name}</Text>
                        </View>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                )}
                <View style={{ height: 1, backgroundColor: "#e8d9c3", marginHorizontal: 16, marginTop: 8 }} />
              </View>
            )}

            {/* ── ALL STORES ──────────────────────────────────────────────── */}
            <SectionHeader
              title="All Stores"
              subtitle={`Closest to you · ${(businesses ?? []).length} store${(businesses ?? []).length !== 1 ? "s" : ""}`}
              onShowAll={() => router.push("/stores")}
            />
            <ChipRow chips={STORE_TYPE_CHIPS} active={storeTypeFilter} onSelect={(k) => setStoreTypeFilter(k)} />
            {filteredAllStores.length === 0 ? (
              <View style={{ alignItems: "center", paddingVertical: 28, paddingHorizontal: 32 }}>
                <Text style={{ fontSize: 14, color: "#8b6e58", textAlign: "center" }}>No stores found.</Text>
              </View>
            ) : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 10, paddingBottom: 6 }}>
                {filteredAllStores.map((store) => (
                  <TouchableOpacity
                    key={store.id}
                    onPressIn={() => prefetchStore(store.id, store.name)}
                    onPress={() => router.push(`/store/${store.id}`)}
                    activeOpacity={0.8}
                    style={{ width: 150, backgroundColor: "#fff", borderRadius: 16, borderWidth: 1.5, borderColor: "#e8d9c3", padding: 14 }}
                  >
                    <StoreLogo name={store.name} logoUrl={store.logo_url} size={60} square />
                    <View style={{ marginTop: 10 }}>
                      <Text style={{ fontSize: 14, fontWeight: "700", color: "#1a1a1a", marginBottom: 2 }} numberOfLines={1}>{store.name}</Text>
                      <Text style={{ fontSize: 11, color: "#8b6e58", marginBottom: 4 }} numberOfLines={1}>{storeTypeLabel(store.store_type)}</Text>
                      {(() => {
                        const real = realDistances[store.id];
                        if (real) return <Text style={{ fontSize: 11, color: "#555", marginBottom: 6 }} numberOfLines={1}>{real.distanceMi.toFixed(1)} mi · {real.driveMinutes} min</Text>;
                        if (userLat && userLng && store.latitude && store.longitude) {
                          const d = haversine(userLat, userLng, store.latitude, store.longitude);
                          return <Text style={{ fontSize: 11, color: "#555", marginBottom: 6 }} numberOfLines={1}>{d.toFixed(1)} mi · {Math.round((d * 1.35 / 28) * 60)} min</Text>;
                        }
                        return store.city ? <Text style={{ fontSize: 11, color: "#8b6e58", marginBottom: 6 }} numberOfLines={1}>{store.city}</Text> : <View style={{ marginBottom: 6 }} />;
                      })()}
                      <View style={{ backgroundColor: "#f0fdf4", borderRadius: 20, paddingHorizontal: 10, paddingVertical: 3, alignSelf: "flex-start", borderWidth: 1, borderColor: "#d1fae5" }}>
                        <Text style={{ fontSize: 10, fontWeight: "700", color: "#15803d" }}>Live prices</Text>
                      </View>
                    </View>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            )}

            <Divider />

            {/* ── GROCERY STORES ──────────────────────────────────────────── */}
            <SectionHeader
              title="Grocery Stores"
              subtitle={`Near you · ${groceryStores.length} store${groceryStores.length !== 1 ? "s" : ""}`}
              onShowAll={() => router.push("/stores?type=grocery")}
            />
            {!businesses ? (
              <View style={{ flexDirection: "row", paddingHorizontal: 16, gap: 10, paddingBottom: 6 }}>
                {[0, 1, 2].map((i) => <SkeletonStoreCard key={i} />)}
              </View>
            ) : sortedGroceryStores.length === 0 ? (
              <View style={{ alignItems: "center", paddingVertical: 28, paddingHorizontal: 32 }}>
                <Text style={{ fontSize: 14, color: "#8b6e58", textAlign: "center" }}>No grocery stores found.</Text>
              </View>
            ) : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 10, paddingBottom: 6 }}>
                {sortedGroceryStores.map((store) => (
                  <TouchableOpacity
                    key={store.id}
                    onPressIn={() => prefetchStore(store.id, store.name)}
                    onPress={() => router.push(`/store/${store.id}`)}
                    activeOpacity={0.8}
                    style={{ width: 150, backgroundColor: "#fff", borderRadius: 16, borderWidth: 1.5, borderColor: "#e8d9c3", padding: 14 }}
                  >
                    <StoreLogo name={store.name} logoUrl={store.logo_url} size={60} square />
                    <View style={{ marginTop: 10 }}>
                      <Text style={{ fontSize: 14, fontWeight: "700", color: "#1a1a1a", marginBottom: 2 }} numberOfLines={1}>{store.name}</Text>
                      <Text style={{ fontSize: 11, color: "#8b6e58", marginBottom: 4 }} numberOfLines={1}>Local Grocery</Text>
                      {(() => {
                        const real = realDistances[store.id];
                        if (real) return <Text style={{ fontSize: 11, color: "#555", marginBottom: 6 }} numberOfLines={1}>{real.distanceMi.toFixed(1)} mi · {real.driveMinutes} min</Text>;
                        if (userLat && userLng && store.latitude && store.longitude) {
                          const d = haversine(userLat, userLng, store.latitude, store.longitude);
                          return <Text style={{ fontSize: 11, color: "#555", marginBottom: 6 }} numberOfLines={1}>{d.toFixed(1)} mi · {Math.round((d * 1.35 / 28) * 60)} min</Text>;
                        }
                        return store.city ? <Text style={{ fontSize: 11, color: "#8b6e58", marginBottom: 6 }} numberOfLines={1}>{store.city}</Text> : <View style={{ marginBottom: 6 }} />;
                      })()}
                      <View style={{ backgroundColor: "#f0fdf4", borderRadius: 20, paddingHorizontal: 10, paddingVertical: 3, alignSelf: "flex-start", borderWidth: 1, borderColor: "#d1fae5" }}>
                        <Text style={{ fontSize: 10, fontWeight: "700", color: "#15803d" }}>Live prices</Text>
                      </View>
                    </View>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            )}

            <Divider />

            {/* ── DEALS NEAR YOU ──────────────────────────────────────────── */}
            <SectionHeader title="Deals near you" onShowAll={() => router.push("/deals")} />
            <ChipRow chips={DEALS_NEAR_CHIPS} active={dealsNearFilter} onSelect={(k) => setDealsNearFilter(k)} />
            {isLoading ? (
              <View style={{ flexDirection: "row", paddingHorizontal: 16, gap: 10, paddingBottom: 6 }}>
                {[0, 1, 2].map((i) => <SkeletonStoreCard key={i} />)}
              </View>
            ) : dealsNearFiltered.length === 0 ? (
              <View style={{ alignItems: "center", paddingVertical: 28, paddingHorizontal: 32 }}>
                <Text style={{ fontSize: 14, color: "#8b6e58", textAlign: "center" }}>No deals found near you yet.</Text>
              </View>
            ) : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 12, paddingBottom: 6 }}>
                {dealsNearFiltered.slice(0, 12).map((deal) => (
                  <TouchableOpacity
                    key={deal.id}
                    activeOpacity={0.88}
                    onPress={() => {
                      if (deal.photo_url) {
                        setActiveEvent({ photo_url: deal.photo_url, title: deal.title });
                      } else if (deal.business_id) {
                        router.push(`/store/${deal.business_id}`);
                      }
                    }}
                    style={{ width: 200, backgroundColor: "#fff", borderRadius: 16, overflow: "hidden", borderWidth: 1.5, borderColor: "#e8d9c3" }}
                  >
                    <View style={{ backgroundColor: "#6b1a32", paddingHorizontal: 14, paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <View style={{ backgroundColor: "rgba(255,255,255,0.2)", borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2 }}>
                        <Text style={{ color: "#f0e6d6", fontSize: 10, fontWeight: "800", letterSpacing: 0.5 }}>DEAL</Text>
                      </View>
                      <Text style={{ color: "#f0e6d6", fontSize: 13, fontWeight: "700", flex: 1 }} numberOfLines={1}>{deal.title}</Text>
                    </View>
                    {deal.photo_url && (
                      <Image source={{ uri: deal.photo_url }} style={{ width: "100%", height: 90 }} contentFit="cover" />
                    )}
                    <View style={{ padding: 12 }}>
                      {deal.price != null && (
                        <Text style={{ fontSize: 16, fontWeight: "800", color: "#6b1a32", marginBottom: 2 }}>
                          ${Number(deal.price).toFixed(2)}
                        </Text>
                      )}
                      {deal.store_name && (
                        <Text style={{ fontSize: 11, color: "#8b6e58" }}>{deal.store_name}</Text>
                      )}
                    </View>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            )}

            <Divider />

            {/* ── EVENTS ──────────────────────────────────────────────────── */}
            <SectionHeader title="Events" onShowAll={() => router.push("/events")} />
            <ChipRow chips={EVENT_CHIPS} active={eventFilter} onSelect={(k) => setEventFilter(k)} />
            {events.length === 0 ? (
              <View style={{ alignItems: "center", paddingVertical: 32, paddingHorizontal: 32 }}>
                <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: "#f0e6d6", alignItems: "center", justifyContent: "center", marginBottom: 12 }}>
                  <Ionicons name="calendar-outline" size={30} color="#6b1a32" />
                </View>
                <Text style={{ fontSize: 15, fontWeight: "700", color: "#2c1810", marginBottom: 4 }}>No events posted yet</Text>
                <Text style={{ fontSize: 12, color: "#8b6e58", textAlign: "center" }}>Store owners can post festivals, sales days, and cooking demos.</Text>
              </View>
            ) : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 12, paddingBottom: 6 }}>
                {events.map((ev: any) => {
                  const timeline = (ev.description || "").split("\n")[0] || "";
                  return (
                    <TouchableOpacity
                      key={ev.id}
                      activeOpacity={0.88}
                      onPress={() => ev.photo_url && setActiveEvent({ photo_url: ev.photo_url, title: ev.title })}
                      style={{ width: 240, backgroundColor: "#fff", borderRadius: 16, overflow: "hidden", borderWidth: 1.5, borderColor: "#e8d9c3" }}
                    >
                      <View style={{ backgroundColor: "#6b1a32", paddingHorizontal: 14, paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 8 }}>
                        <View style={{ backgroundColor: "rgba(255,255,255,0.2)", borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2 }}>
                          <Text style={{ color: "#f0e6d6", fontSize: 10, fontWeight: "800", letterSpacing: 0.5 }}>EVENT</Text>
                        </View>
                        <Text style={{ color: "#f0e6d6", fontSize: 13, fontWeight: "700", flex: 1 }} numberOfLines={1}>{ev.title}</Text>
                      </View>
                      {ev.photo_url && <Image source={{ uri: ev.photo_url }} style={{ width: "100%", height: 100 }} contentFit="cover" />}
                      <View style={{ padding: 12 }}>
                        {timeline ? <Text style={{ fontSize: 12, color: "#6b1a32", fontWeight: "600", marginBottom: 4 }}>{timeline}</Text> : null}
                        {ev.store_name && <Text style={{ fontSize: 12, color: "#8b6e58" }}>{ev.store_name}</Text>}
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            )}

            <Divider />

            {/* ── FOOD FACTORY ────────────────────────────────────────────── */}
            <SectionHeader title="Food Factory" subtitle="Restaurants, bakeries & home kitchens" onShowAll={() => router.push("/stores?type=food")} />
            <ChipRow chips={FOOD_CHIPS} active={foodFilter} onSelect={(k) => setFoodFilter(k)} />
            {!businesses ? (
              <View style={{ flexDirection: "row", paddingHorizontal: 16, gap: 10, paddingBottom: 6 }}>
                {[0, 1, 2].map((i) => <SkeletonStoreCard key={i} />)}
              </View>
            ) : foodStores.length === 0 ? (
              <View style={{ alignItems: "center", paddingVertical: 32, paddingHorizontal: 32 }}>
                <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: "#f0e6d6", alignItems: "center", justifyContent: "center", marginBottom: 12 }}>
                  <Ionicons name="restaurant-outline" size={30} color="#6b1a32" />
                </View>
                <Text style={{ fontSize: 15, fontWeight: "700", color: "#2c1810", marginBottom: 4 }}>Coming soon</Text>
                <Text style={{ fontSize: 12, color: "#8b6e58", textAlign: "center" }}>Restaurants, bakeries and home kitchens will appear here.</Text>
              </View>
            ) : filteredFoodStores.length === 0 ? (
              <View style={{ alignItems: "center", paddingVertical: 28, paddingHorizontal: 32 }}>
                <Text style={{ fontSize: 14, color: "#8b6e58", textAlign: "center" }}>No results for this filter.</Text>
              </View>
            ) : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 10, paddingBottom: 6 }}>
                {filteredFoodStores.map((store) => {
                  const { label, bg, color } = foodTypeLabel(store.store_type);
                  return (
                    <TouchableOpacity
                      key={store.id}
                      onPressIn={() => prefetchStore(store.id, store.name)}
                      onPress={() => router.push(`/store/${store.id}`)}
                      activeOpacity={0.8}
                      style={{ width: 150, backgroundColor: "#fff", borderRadius: 16, borderWidth: 1.5, borderColor: "#e8d9c3", padding: 14 }}
                    >
                      <StoreLogo name={store.name} logoUrl={store.logo_url} size={60} square />
                      <View style={{ marginTop: 10 }}>
                        <Text style={{ fontSize: 14, fontWeight: "700", color: "#1a1a1a", marginBottom: 3 }} numberOfLines={1}>{store.name}</Text>
                        {(() => {
                          const real = realDistances[store.id];
                          if (real) return <Text style={{ fontSize: 12, color: "#555", marginBottom: 8 }} numberOfLines={1}>{real.distanceMi.toFixed(1)} mi · {real.driveMinutes} min</Text>;
                          if (userLat && userLng && store.latitude && store.longitude) {
                            const d = haversine(userLat, userLng, store.latitude, store.longitude);
                            return <Text style={{ fontSize: 12, color: "#555", marginBottom: 8 }} numberOfLines={1}>{d.toFixed(1)} mi · {Math.round((d * 1.35 / 28) * 60)} min</Text>;
                          }
                          return store.city ? <Text style={{ fontSize: 12, color: "#8b6e58", marginBottom: 8 }} numberOfLines={1}>{store.city}</Text> : <View style={{ marginBottom: 8 }} />;
                        })()}
                        <View style={{ backgroundColor: bg, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 3, alignSelf: "flex-start" }}>
                          <Text style={{ fontSize: 10, fontWeight: "700", color }}>{label}</Text>
                        </View>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            )}

            <Divider />

            {/* ── OWNER BANNER ────────────────────────────────────────────── */}
            {!session && (
              <TouchableOpacity
                onPress={() => router.push("/auth/register-store")}
                style={{ marginHorizontal: 16, marginTop: 18, marginBottom: 4, backgroundColor: "#f0e6d6", borderRadius: 14, padding: 14, flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderColor: "#e8d9c3" }}
              >
                <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: "#6b1a32", alignItems: "center", justifyContent: "center" }}>
                  <Ionicons name="storefront" size={20} color="#f0e6d6" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 14, fontWeight: "700", color: "#2c1810" }}>Own a desi grocery store?</Text>
                  <Text style={{ fontSize: 12, color: "#8b6e58", marginTop: 2 }}>List your prices free — tap to register</Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color="#6b1a32" />
              </TouchableOpacity>
            )}

            {/* ── FLYERS ──────────────────────────────────────────────────── */}
            <SectionHeader title="Flyers" subtitle="Weekly ads from local chains" />
            {!flyers || flyers.length === 0 ? (
              <View style={{ alignItems: "center", paddingVertical: 40, paddingHorizontal: 32, marginBottom: 16 }}>
                <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: "#f0e6d6", alignItems: "center", justifyContent: "center", marginBottom: 12 }}>
                  <Ionicons name="newspaper-outline" size={30} color="#6b1a32" />
                </View>
                <Text style={{ fontSize: 15, fontWeight: "700", color: "#2c1810", marginBottom: 4 }}>No flyers yet</Text>
                <Text style={{ fontSize: 12, color: "#8b6e58", textAlign: "center" }}>Weekly ads and deal posters from local chains will appear here.</Text>
              </View>
            ) : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 12, paddingBottom: 16, paddingTop: 4 }}>
                {flyers.map((flyer) => (
                  <TouchableOpacity
                    key={flyer.id}
                    activeOpacity={0.85}
                    onPress={() => setActiveFlyerUrl(flyer.image_url)}
                    style={{ width: 200, borderRadius: 14, overflow: "hidden", borderWidth: 1.5, borderColor: "#e8d9c3", backgroundColor: "#fff" }}
                  >
                    <Image
                      source={{ uri: flyer.image_url }}
                      style={{ width: 200, height: 130 }}
                      contentFit="cover"
                    />
                    {(flyer.store_name || flyer.title) && (
                      <View style={{ paddingHorizontal: 12, paddingVertical: 8 }}>
                        {flyer.store_name && (
                          <Text style={{ fontSize: 12, fontWeight: "700", color: "#2c1810" }} numberOfLines={1}>{flyer.store_name}</Text>
                        )}
                        {flyer.title && <Text style={{ fontSize: 11, color: "#8b6e58", marginTop: 1 }} numberOfLines={1}>{flyer.title}</Text>}
                      </View>
                    )}
                  </TouchableOpacity>
                ))}
              </ScrollView>
            )}

          </View>
        }
      />

      {/* ── EVENT LIGHTBOX ──────────────────────────────────────────────── */}
      <Modal
        visible={activeEvent !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setActiveEvent(null)}
      >
        <TouchableOpacity
          style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.7)", alignItems: "center", justifyContent: "center", padding: 24 }}
          activeOpacity={1}
          onPress={() => setActiveEvent(null)}
        >
          {/* Stop tap propagation so ScrollView gets pinch gestures */}
          <TouchableOpacity activeOpacity={1} onPress={() => {}} style={{ backgroundColor: "#fff", borderRadius: 16, overflow: "hidden", width: Math.min(SCREEN_W - 48, 400) }}>
            <TouchableOpacity
              onPress={() => setActiveEvent(null)}
              style={{ position: "absolute", top: 10, right: 10, zIndex: 10, width: 30, height: 30, borderRadius: 15, backgroundColor: "rgba(0,0,0,0.5)", alignItems: "center", justifyContent: "center" }}
            >
              <Ionicons name="close" size={18} color="#fff" />
            </TouchableOpacity>
            {activeEvent && (
              <>
                <ScrollView
                  maximumZoomScale={4}
                  minimumZoomScale={1}
                  centerContent
                  showsVerticalScrollIndicator={false}
                  showsHorizontalScrollIndicator={false}
                  style={{ width: Math.min(SCREEN_W - 48, 400), height: Math.min(SCREEN_W - 48, 400) }}
                >
                  <Image
                    source={{ uri: activeEvent.photo_url }}
                    style={{ width: Math.min(SCREEN_W - 48, 400), height: Math.min(SCREEN_W - 48, 400) }}
                    contentFit="contain"
                  />
                </ScrollView>
                <View style={{ paddingVertical: 8, alignItems: "center", flexDirection: "row", justifyContent: "center", gap: 4 }}>
                  <Ionicons name="search-outline" size={12} color="#bbb" />
                  <Text style={{ fontSize: 11, color: "#bbb" }}>Pinch to zoom</Text>
                </View>
                {activeEvent.title ? (
                  <View style={{ paddingHorizontal: 14, paddingBottom: 14 }}>
                    <Text style={{ fontSize: 14, fontWeight: "700", color: "#2c1810", textAlign: "center" }}>
                      {activeEvent.title}
                    </Text>
                  </View>
                ) : null}
              </>
            )}
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* ── FLYER LIGHTBOX ──────────────────────────────────────────────── */}
      <Modal
        visible={activeFlyerUrl !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setActiveFlyerUrl(null)}
      >
        <StatusBar hidden />
        <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.95)", alignItems: "center", justifyContent: "center" }}>
          <TouchableOpacity
            onPress={() => setActiveFlyerUrl(null)}
            style={{ position: "absolute", top: 48, right: 20, zIndex: 10, width: 36, height: 36, borderRadius: 18, backgroundColor: "rgba(255,255,255,0.15)", alignItems: "center", justifyContent: "center" }}
          >
            <Ionicons name="close" size={22} color="#fff" />
          </TouchableOpacity>
          {activeFlyerUrl && (
            <Image
              source={{ uri: activeFlyerUrl }}
              style={{ width: SCREEN_W, height: SCREEN_W * 1.4 }}
              contentFit="contain"
            />
          )}
        </View>
      </Modal>

      <SignInPrompt
        visible={showAiSignIn}
        onClose={() => setShowAiSignIn(false)}
        message="Sign in free to ask the AI anything — compare prices, find deals, plan your shopping."
      />

    </SafeAreaView>
  );
}
