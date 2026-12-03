import { View, Text, TextInput, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRef, useState } from "react";
import { api } from "../lib/api";

type Suggestion = { place_id: string; main: string; secondary: string; description: string };

// Address input with Google Places suggestions as you type. onSelect gives the
// chosen street + city so callers can fill both fields.
export function AddressAutocomplete({
  value,
  onChangeText,
  onSelect,
  placeholder,
  style,
}: {
  value: string;
  onChangeText: (t: string) => void;
  onSelect?: (r: { address: string; city: string; state?: string; zip?: string; lat?: number; lng?: number }) => void;
  placeholder?: string;
  style?: any;
}) {
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const timer = useRef<any>(null);
  const skipNext = useRef(false);

  const onType = (t: string) => {
    onChangeText(t);
    if (skipNext.current) { skipNext.current = false; return; }
    if (timer.current) clearTimeout(timer.current);
    if (t.trim().length < 3) { setSuggestions([]); setOpen(false); return; }
    timer.current = setTimeout(async () => {
      try {
        const res = await api.places.autocomplete(t.trim());
        setSuggestions(res.suggestions || []);
        setOpen((res.suggestions || []).length > 0);
      } catch {
        setSuggestions([]);
        setOpen(false);
      }
    }, 300);
  };

  const pick = async (s: Suggestion) => {
    const fallbackCity = (s.secondary || "").split(",")[0].trim();
    skipNext.current = true;
    onChangeText(s.main || s.description);
    setSuggestions([]);
    setOpen(false);
    // Resolve the full address (state, zip, coordinates) from the place id.
    if (s.place_id) {
      try {
        const d = await api.places.details(s.place_id);
        onSelect?.({
          address: d.address || s.main || s.description,
          city: d.city || fallbackCity,
          state: d.state,
          zip: d.zip,
          lat: d.lat,
          lng: d.lng,
        });
        if (d.address) onChangeText(d.address);
        return;
      } catch { /* fall back to the prediction text */ }
    }
    onSelect?.({ address: s.main || s.description, city: fallbackCity });
  };

  return (
    <View>
      <TextInput
        value={value}
        onChangeText={onType}
        placeholder={placeholder}
        placeholderTextColor="#BDBDBD"
        autoCapitalize="words"
        style={style}
      />
      {open && suggestions.length > 0 && (
        <View style={{ backgroundColor: "#fff", borderRadius: 10, borderWidth: 1, borderColor: "#e8d9c3", marginTop: 6, overflow: "hidden" }}>
          {suggestions.map((s, i) => (
            <TouchableOpacity
              key={s.place_id || String(i)}
              onPress={() => pick(s)}
              style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 11, borderBottomWidth: i < suggestions.length - 1 ? 1 : 0, borderBottomColor: "#f1e9db" }}
            >
              <Ionicons name="location-outline" size={16} color="#8b6e58" />
              <Text style={{ flex: 1, fontSize: 14 }} numberOfLines={1}>
                <Text style={{ fontWeight: "700", color: "#1A1A1A" }}>{s.main}</Text>
                {!!s.secondary && <Text style={{ color: "#8b6e58" }}>  {s.secondary.replace(/,?\s*USA$/, "")}</Text>}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
    </View>
  );
}
