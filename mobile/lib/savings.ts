import AsyncStorage from "@react-native-async-storage/async-storage";

export interface SavedTrip {
  id: string;
  date: string;
  storeName: string;
  itemCount: number;
  totalPaid: number;
  totalSaved: number;
  items: { name: string; price: number; qty: number }[];
}

const KEY = "@lk_saved_trips";

export async function loadTrips(): Promise<SavedTrip[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export async function saveTrip(trip: Omit<SavedTrip, "id" | "date">): Promise<void> {
  try {
    const trips = await loadTrips();
    const newTrip: SavedTrip = {
      ...trip,
      id: Date.now().toString(36) + Math.random().toString(36).slice(2),
      date: new Date().toISOString(),
    };
    await AsyncStorage.setItem(KEY, JSON.stringify([newTrip, ...trips]));
  } catch {}
}

export async function deleteTrip(id: string): Promise<void> {
  try {
    const trips = await loadTrips();
    await AsyncStorage.setItem(KEY, JSON.stringify(trips.filter(t => t.id !== id)));
  } catch {}
}
