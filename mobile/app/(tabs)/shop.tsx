import {
  View,
  Text,
  TextInput,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { useState, useMemo } from "react";
import { Ionicons } from "@expo/vector-icons";
import { api, Deal } from "../../lib/api";
import { SkeletonDealCard } from "../../components/SkeletonCard";
import { useCart } from "../../lib/cart";
import { useRouter } from "expo-router";
import { toEnglishQuery } from "../../lib/search";

const CATEGORIES = [
  { key: "all",        label: "All" },
  { key: "rice_grains", label: "Rice & Grains" },
  { key: "lentils_dal", label: "Dal" },
  { key: "produce",    label: "Produce" },
  { key: "spices",     label: "Spices" },
  { key: "dairy",      label: "Dairy" },
  { key: "halal_meat", label: "Halal Meat" },
  { key: "frozen",     label: "Frozen" },
  { key: "snacks",     label: "Snacks" },
  { key: "other",      label: "Other" },
];

interface ProductGroup {
  title: string;
  category: string;
  deals: Deal[];          // sorted cheapest first
  cheapest: Deal;
  mostExpensive: Deal;
}

function groupByTitle(deals: Deal[]): ProductGroup[] {
  const map = new Map<string, Deal[]>();
  for (const d of deals) {
    const key = d.title.trim().toLowerCase();
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(d);
  }
  const groups: ProductGroup[] = [];
  map.forEach((ds) => {
    const sorted = [...ds].sort((a, b) => (a.price ?? 999) - (b.price ?? 999));
    groups.push({
      title: sorted[0].title,
      category: sorted[0].category,
      deals: sorted,
      cheapest: sorted[0],
      mostExpensive: sorted[sorted.length - 1],
    });
  });
  return groups.sort((a, b) => a.title.localeCompare(b.title));
}

function savingsPct(cheap: number, expensive: number) {
  if (expensive <= cheap) return 0;
  return Math.round(((expensive - cheap) / expensive) * 100);
}

export default function ShopScreen() {
  const router = useRouter();
  const { addItem, isInCart } = useCart();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [expandedTitle, setExpandedTitle] = useState<string | null>(null);

  const apiQuery = toEnglishQuery(search);

  const { data: deals, isLoading, refetch, isRefetching } = useQuery({
    queryKey: ["shop-deals", apiQuery, category],
    queryFn: () =>
      api.deals.list({
        q: apiQuery || undefined,
        category: category === "all" ? undefined : category,
      }),
    staleTime: 2 * 60 * 1000,
  });

  const groups = useMemo(() => groupByTitle(deals ?? []), [deals]);

  const renderGroup = ({ item: group }: { item: ProductGroup }) => {
    const isExpanded = expandedTitle === group.title;
    const savings = savingsPct(
      group.cheapest.price ?? 0,
      group.mostExpensive.price ?? 0
    );
    const cheapestInCart = isInCart(group.cheapest.id);

    return (
      <View style={{ marginHorizontal: 16, marginBottom: 12, backgroundColor: "#FFFFFF", borderRadius: 16, boxShadow: "0 2px 8px rgba(0,0,0,0.06)" } as any}>
        {/* Product row */}
        <TouchableOpacity
          onPress={() => setExpandedTitle(isExpanded ? null : group.title)}
          activeOpacity={0.85}
          style={{ padding: 14, flexDirection: "row", alignItems: "center", gap: 12 }}
        >
          {/* Category icon */}
          <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: "#f0e6d6", alignItems: "center", justifyContent: "center" }}>
            <Text style={{ fontSize: 22 }}>{categoryEmoji(group.category)}</Text>
          </View>

          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 14, fontWeight: "700", color: "#1A1A1A", marginBottom: 2 }} numberOfLines={2}>
              {group.title}
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Text style={{ fontSize: 13, fontWeight: "800", color: "#6b1a32" }}>
                {group.cheapest.price !== null ? `$${Number(group.cheapest.price).toFixed(2)}` : "—"}
              </Text>
              {group.deals.length > 1 && (
                <>
                  <Text style={{ fontSize: 12, color: "#BDBDBD" }}>–</Text>
                  <Text style={{ fontSize: 12, color: "#BDBDBD" }}>
                    ${Number(group.mostExpensive.price).toFixed(2)}
                  </Text>
                  {savings >= 5 && (
                    <View style={{ backgroundColor: "#E8F5E9", borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 }}>
                      <Text style={{ fontSize: 10, fontWeight: "800", color: "#388E3C" }}>Save {savings}%</Text>
                    </View>
                  )}
                </>
              )}
            </View>
            <Text style={{ fontSize: 11, color: "#9E9E9E", marginTop: 2 }}>
              {group.deals.length} store{group.deals.length !== 1 ? "s" : ""} · cheapest at {group.cheapest.store_name}
            </Text>
          </View>

          <View style={{ alignItems: "center", gap: 8 }}>
            {/* Add cheapest */}
            <TouchableOpacity
              onPress={(e) => {
                e.stopPropagation();
                if (!cheapestInCart) addItem(group.cheapest);
              }}
              style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: cheapestInCart ? "#f0e6d6" : "#6b1a32", alignItems: "center", justifyContent: "center" }}
            >
              <Ionicons name={cheapestInCart ? "checkmark" : "add"} size={20} color={cheapestInCart ? "#6b1a32" : "#FFF"} />
            </TouchableOpacity>
            <Ionicons name={isExpanded ? "chevron-up" : "chevron-down"} size={14} color="#BDBDBD" />
          </View>
        </TouchableOpacity>

        {/* Expanded: all stores */}
        {isExpanded && (
          <View style={{ borderTopWidth: 1, borderTopColor: "#F5F5F5" }}>
            <View style={{ paddingHorizontal: 14, paddingTop: 10, paddingBottom: 4 }}>
              <Text style={{ fontSize: 11, fontWeight: "700", color: "#9E9E9E", textTransform: "uppercase", letterSpacing: 0.5 }}>
                Price at each store
              </Text>
            </View>
            {group.deals.map((deal, idx) => {
              const inCart = isInCart(deal.id);
              const isCheapest = idx === 0;
              return (
                <View
                  key={deal.id}
                  style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 10, backgroundColor: isCheapest ? "#FFF8F5" : "#FFF", borderTopWidth: idx === 0 ? 0 : 0.5, borderTopColor: "#F0F0F0" }}
                >
                  {isCheapest && (
                    <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: "#4CAF50", marginRight: 8 }} />
                  )}
                  {!isCheapest && <View style={{ width: 6, marginRight: 8 }} />}

                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 13, fontWeight: "600", color: "#1A1A1A" }} numberOfLines={1}>
                      {deal.store_name}
                    </Text>
                    <Text style={{ fontSize: 11, color: "#9E9E9E" }}>{deal.city}</Text>
                  </View>

                  <Text style={{ fontSize: 15, fontWeight: "800", color: isCheapest ? "#4CAF50" : "#1A1A1A", marginRight: 12 }}>
                    {deal.price !== null ? `$${Number(deal.price).toFixed(2)}` : "—"}
                  </Text>

                  <TouchableOpacity
                    onPress={() => { if (!inCart) addItem(deal); }}
                    style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: inCart ? "#f0e6d6" : isCheapest ? "#6b1a32" : "#F5F5F5", alignItems: "center", justifyContent: "center" }}
                  >
                    <Ionicons name={inCart ? "checkmark" : "add"} size={16} color={inCart ? "#6b1a32" : isCheapest ? "#FFF" : "#9E9E9E"} />
                  </TouchableOpacity>
                </View>
              );
            })}
            <TouchableOpacity
              onPress={() => { if (!cheapestInCart) addItem(group.cheapest); }}
              style={{ margin: 12, backgroundColor: cheapestInCart ? "#F5F5F5" : "#6b1a32", borderRadius: 12, paddingVertical: 12, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 }}
            >
              <Ionicons name={cheapestInCart ? "checkmark-circle" : "flash"} size={16} color={cheapestInCart ? "#9E9E9E" : "#FFF"} />
              <Text style={{ fontSize: 14, fontWeight: "700", color: cheapestInCart ? "#9E9E9E" : "#FFF" }}>
                {cheapestInCart ? "Added cheapest" : `Add cheapest · $${Number(group.cheapest.price).toFixed(2)} at ${group.cheapest.store_name}`}
              </Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    );
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#fdfaf6" }} edges={["top"]}>
      {/* Header */}
      <View style={{ backgroundColor: "#FFFFFF", paddingHorizontal: 16, paddingTop: 8, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: "#e8d9c3" }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 10 }}>
          {router.canGoBack() && (
            <TouchableOpacity onPress={() => router.back()}>
              <Ionicons name="chevron-back" size={22} color="#6b1a32" />
            </TouchableOpacity>
          )}
          <Text style={{ fontSize: 22, fontWeight: "800", color: "#1A1A1A" }}>Shop & Compare</Text>
        </View>
        {/* Search */}
        <View style={{ flexDirection: "row", alignItems: "center", backgroundColor: "#F5F5F5", borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, gap: 8 }}>
          <Ionicons name="search" size={18} color="#9E9E9E" />
          <TextInput
            placeholder="Search basmati rice, toor dal, okra..."
            placeholderTextColor="#BDBDBD"
            value={search}
            onChangeText={setSearch}
            style={{ flex: 1, fontSize: 15, color: "#1A1A1A" }}
            returnKeyType="search"
          />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => setSearch("")}>
              <Ionicons name="close-circle" size={18} color="#BDBDBD" />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Category chips */}
      <FlatList
        data={CATEGORIES}
        horizontal
        showsHorizontalScrollIndicator={false}
        keyExtractor={(c) => c.key}
        contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 10, gap: 8 }}
        style={{ backgroundColor: "#FFFFFF", maxHeight: 56, flexGrow: 0 }}
        renderItem={({ item: cat }) => (
          <TouchableOpacity
            onPress={() => setCategory(cat.key)}
            style={{ paddingHorizontal: 14, paddingVertical: 7, borderRadius: 20, backgroundColor: category === cat.key ? "#6b1a32" : "#F5F5F5" }}
          >
            <Text style={{ fontSize: 13, fontWeight: "600", color: category === cat.key ? "#FFF" : "#757575" }}>
              {cat.label}
            </Text>
          </TouchableOpacity>
        )}
      />

      {/* Results */}
      {isLoading ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", paddingHorizontal: 16, paddingTop: 16, gap: 12, justifyContent: "space-between" }}>
          {[0, 1, 2, 3, 4, 5].map((i) => <SkeletonDealCard key={i} />)}
        </View>
      ) : groups.length === 0 ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 32 }}>
          <Ionicons name="search-outline" size={56} color="#EBEBEB" />
          <Text style={{ fontSize: 18, fontWeight: "700", color: "#1A1A1A", marginTop: 16 }}>No products found</Text>
          <Text style={{ fontSize: 14, color: "#9E9E9E", marginTop: 6, textAlign: "center" }}>Try a different search</Text>
        </View>
      ) : (
        <FlatList
          data={groups}
          keyExtractor={(g) => g.title}
          renderItem={renderGroup}
          contentContainerStyle={{ paddingTop: 12, paddingBottom: 32 }}
          showsVerticalScrollIndicator={false}
          removeClippedSubviews
          windowSize={7}
          maxToRenderPerBatch={10}
          initialNumToRender={12}
          refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor="#6b1a32" colors={["#6b1a32"]} />}
          ListHeaderComponent={
            <Text style={{ paddingHorizontal: 16, marginBottom: 10, fontSize: 13, color: "#9E9E9E" }}>
              {groups.length} products · tap to compare prices across stores
            </Text>
          }
        />
      )}
    </SafeAreaView>
  );
}

function categoryEmoji(cat: string): string {
  const map: Record<string, string> = {
    rice_grains: "🌾",
    lentils_dal: "🫘",
    produce: "🥬",
    spices: "🌶️",
    dairy: "🥛",
    halal_meat: "🍗",
    frozen: "🧊",
    snacks: "🍿",
    beverages: "🧃",
    other: "🛒",
  };
  return map[cat] ?? "🛒";
}
