import AsyncStorage from "@react-native-async-storage/async-storage";

// Personal data cached on the device. Cleared on sign-out, account deletion,
// and when a different user signs in on the same device, so one user's
// savings/cart/addresses never leak into another account.
const PERSONAL_KEYS = ["@lk_saved_trips", "@livekaart_cart", "@livekaart_saved_addresses"];
const PERSONAL_PREFIXES = ["@livekaart_location"];

const LAST_USER_KEY = "@lk_last_user_id";

export async function clearLocalUserData(): Promise<void> {
  try {
    const allKeys = await AsyncStorage.getAllKeys();
    const toRemove = allKeys.filter(
      (k) => PERSONAL_KEYS.includes(k) || PERSONAL_PREFIXES.some((p) => k.startsWith(p))
    );
    if (toRemove.length) await AsyncStorage.multiRemove(toRemove);
  } catch {
    // best-effort: a failed cache clear must never block sign-out
  }
}

// Wipes stale local data when the signed-in user differs from the last one
// seen on this device, then records the current user.
export async function clearIfDifferentUser(userId: string): Promise<void> {
  try {
    const last = await AsyncStorage.getItem(LAST_USER_KEY);
    if (last && last !== userId) await clearLocalUserData();
    await AsyncStorage.setItem(LAST_USER_KEY, userId);
  } catch {
    // best-effort
  }
}
