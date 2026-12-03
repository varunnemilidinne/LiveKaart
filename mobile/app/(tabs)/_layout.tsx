import { Tabs } from "expo-router";
import { View, Text } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useCart } from "../../lib/cart";

type IconName = keyof typeof Ionicons.glyphMap;

function TabIcon({ name, focused, label, badge }: { name: IconName; focused: boolean; label: string; badge?: number }) {
  return (
    <View style={{ alignItems: "center", justifyContent: "center", paddingTop: 4 }}>
      <View>
        <Ionicons name={name} size={24} color={focused ? "#6b1a32" : "#9E9E9E"} />
        {badge != null && badge > 0 && (
          <View style={{ position: "absolute", top: -4, right: -6, backgroundColor: "#6b1a32", borderRadius: 8, minWidth: 16, height: 16, alignItems: "center", justifyContent: "center", paddingHorizontal: 3 }}>
            <Text style={{ color: "#FFF", fontSize: 9, fontWeight: "800" }}>{badge > 99 ? "99+" : badge}</Text>
          </View>
        )}
      </View>
      <Text style={{ fontSize: 10, marginTop: 2, fontWeight: "600", color: focused ? "#6b1a32" : "#9E9E9E" }}>{label}</Text>
    </View>
  );
}

export default function TabLayout() {
  const { totalCount } = useCart();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarShowLabel: false,
        tabBarStyle: { display: "none" },
      }}
    >
      <Tabs.Screen name="index"     options={{ tabBarIcon: ({ focused }) => <TabIcon name={focused ? "home" : "home-outline"}                           focused={focused} label="Home"    /> }} />
      <Tabs.Screen name="checklist" options={{ tabBarIcon: ({ focused }) => <TabIcon name={focused ? "list" : "list-outline"}                         focused={focused} label="List"    /> }} />
      <Tabs.Screen name="cart"      options={{ tabBarIcon: ({ focused }) => <TabIcon name={focused ? "stats-chart" : "stats-chart-outline"}           focused={focused} label="Compare" badge={totalCount} /> }} />
      <Tabs.Screen name="savings"   options={{ tabBarIcon: ({ focused }) => <TabIcon name={focused ? "trending-down" : "trending-down-outline"}       focused={focused} label="Savings" /> }} />
      <Tabs.Screen name="profile"   options={{ tabBarIcon: ({ focused }) => <TabIcon name={focused ? "person" : "person-outline"}                     focused={focused} label="Profile" /> }} />
      <Tabs.Screen name="stores"    options={{ href: null }} />
      <Tabs.Screen name="favorites" options={{ href: null }} />
      <Tabs.Screen name="shop"      options={{ href: null }} />
      <Tabs.Screen name="mystore"   options={{ href: null }} />
    </Tabs>
  );
}
