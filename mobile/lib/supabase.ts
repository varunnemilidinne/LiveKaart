import { createClient } from "@supabase/supabase-js";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const SUPABASE_URL = "https://kgyeftgpyjrlsgwndglt.supabase.co";
// Publishable key (public by design; RLS protects data). Replaced the legacy JWT anon key.
const SUPABASE_ANON_KEY =
  "sb_publishable_n-E9YyhX4h3AZ5Q0ulAcKg_TAkwH5Nq";

const ExpoSecureStoreAdapter = Platform.OS === "web"
  ? {
      getItem:    (key: string) => Promise.resolve(localStorage.getItem(key)),
      setItem:    (key: string, value: string) => Promise.resolve(void localStorage.setItem(key, value)),
      removeItem: (key: string) => Promise.resolve(void localStorage.removeItem(key)),
    }
  : {
      getItem:    (key: string) => SecureStore.getItemAsync(key),
      setItem:    (key: string, value: string) => SecureStore.setItemAsync(key, value),
      removeItem: (key: string) => SecureStore.deleteItemAsync(key),
    };

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage: ExpoSecureStoreAdapter,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
    flowType: "pkce",
  },
});
