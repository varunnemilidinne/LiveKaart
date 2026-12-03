const API_BASE = "https://api.livekaart.com";

export interface Deal {
  id: string;
  title: string;
  description: string | null;
  price: number | null;
  category: string;
  business_id: string | null;
  store_name: string | null;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
  expiry_date: string;
  photo_url: string | null;
  submitted_by: string;
  source: string;
  status: string;
  created_at: string;
}

export interface Business {
  id: string;
  name: string;
  address: string | null;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
  logo_url: string | null;
  verified: boolean;
  created_at: string;
  store_type: string | null;
  phone: string | null;
}

async function apiFetch<T>(
  path: string,
  options?: RequestInit & { token?: string; isForm?: boolean }
): Promise<T> {
  const headers: Record<string, string> = {};
  if (!options?.isForm) {
    headers["Content-Type"] = "application/json";
  }
  if (options?.token) {
    headers["Authorization"] = `Bearer ${options.token}`;
  }
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: { ...headers, ...options?.headers },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail ?? res.statusText);
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}

export interface ParsedItem {
  title: string;
  price: number | null;
  category: string;
  description: string | null;
}

export interface UpsertItem {
  title: string;
  price: number | null;
  category: string;
  description: string | null;
  expiry_date: string;
}

export interface BatchUpsertResult {
  created: number;
  updated: number;
  items: Deal[];
}

export const api = {
  deals: {
    list: (params?: { q?: string; category?: string; business_id?: string }) => {
      const qs = new URLSearchParams();
      if (params?.q) qs.set("q", params.q);
      if (params?.category) qs.set("category", params.category);
      if (params?.business_id) qs.set("business_id", params.business_id);
      const query = qs.toString() ? `?${qs}` : "";
      return apiFetch<Deal[]>(`/deals${query}`);
    },
    get: (id: string) => apiFetch<Deal>(`/deals/${id}`),
    create: (form: FormData, token: string) =>
      apiFetch<Deal>("/deals", { method: "POST", body: form, token, isForm: true }),
    update: (id: string, form: FormData, token: string) =>
      apiFetch<Deal>(`/deals/${id}`, { method: "PATCH", body: form, token, isForm: true }),
    delete: (id: string, token: string) =>
      apiFetch<void>(`/deals/${id}`, { method: "DELETE", token }),
    parsePhoto: (form: FormData, token: string) =>
      apiFetch<ParsedItem[]>("/deals/parse-photo", { method: "POST", body: form, token, isForm: true }),
    parseFlyer: (imageUrl: string, token: string) =>
      apiFetch<{ deals: ParsedItem[]; count: number }>("/deals/parse-flyer", {
        method: "POST",
        body: JSON.stringify({ image_url: imageUrl }),
        token,
      }),
    bulkCreate: (deals: UpsertItem[], token: string) =>
      apiFetch<{ created: number; deal_ids: string[] }>("/deals/bulk", {
        method: "POST",
        body: JSON.stringify({ deals }),
        token,
      }),
    batchUpsert: (items: UpsertItem[], token: string, businessId?: string) =>
      apiFetch<BatchUpsertResult>(`/deals/batch-upsert${businessId ? `?business_id=${businessId}` : ""}`, {
        method: "POST",
        body: JSON.stringify(items),
        token,
      }),
    contributePhoto: (id: string, form: FormData, token: string) =>
      apiFetch<Deal>(`/deals/${id}/contribute-photo`, { method: "POST", body: form, token, isForm: true }),
  },
  favorites: {
    list: (token: string) => apiFetch<Deal[]>("/favorites", { token }),
    add: (dealId: string, token: string) => apiFetch<{ status: string }>(`/favorites/${dealId}`, { method: "POST", token }),
    remove: (dealId: string, token: string) => apiFetch<{ deleted: boolean }>(`/favorites/${dealId}`, { method: "DELETE", token }),
  },
  businesses: {
    list: () =>
      fetch("https://livekaart.com/api/businesses").then((r) => r.ok ? r.json() : []) as Promise<Business[]>,
    get: (id: string) => apiFetch<Business>(`/businesses/${id}`),
    getMine: (token: string) => apiFetch<Business>("/businesses/mine", { token }),
    apply: (
      data: { name: string; address?: string; city?: string; phone?: string; website?: string; latitude?: number; longitude?: number },
      token: string
    ) =>
      apiFetch<Business>("/businesses/apply", {
        method: "POST",
        body: JSON.stringify(data),
        token,
      }),
    update: (
      data: { name?: string; address?: string; city?: string; latitude?: number; longitude?: number; logo_url?: string },
      token: string
    ) =>
      apiFetch<Business>("/businesses/mine", {
        method: "PATCH",
        body: JSON.stringify(data),
        token,
      }),
    requestDeletion: (token: string, reason?: string) =>
      apiFetch<{ requested: boolean }>("/businesses/mine/request-deletion", {
        method: "POST",
        body: JSON.stringify({ reason }),
        token,
      }),
  },
  places: {
    autocomplete: (q: string) =>
      apiFetch<{ suggestions: { place_id: string; main: string; secondary: string; description: string }[] }>(
        `/stores/address-autocomplete?q=${encodeURIComponent(q)}`
      ),
    details: (placeId: string) =>
      apiFetch<{ address?: string; city?: string; state?: string; zip?: string; lat?: number; lng?: number }>(
        `/stores/place-details?place_id=${encodeURIComponent(placeId)}`
      ),
  },
  stores: {
    nearby: (lat: number, lng: number, radiusMiles = 15) =>
      apiFetch<{
        stores: {
          place_id: string;
          name: string;
          address: string;
          lat: number;
          lng: number;
          distance_miles: number;
          drive_minutes: number;
          is_open: boolean | null;
          logo_url: string | null;
        }[];
        count: number;
      }>(`/stores/nearby?lat=${lat}&lng=${lng}&radius_miles=${radiusMiles}`),
  },
  users: {
    me: (token: string) =>
      apiFetch<{ user: { role: string; id: string; email: string } }>("/users/me", { token }),
  },
};

const CATEGORY_COLORS: Record<string, { bg: string; emoji: string }> = {
  rice_grains: { bg: "#f0e6d6", emoji: "" },
  lentils_dal: { bg: "#f0e6d6", emoji: "" },
  produce:     { bg: "#f0e6d6", emoji: "" },
  spices:      { bg: "#f0e6d6", emoji: "" },
  dairy:       { bg: "#f0e6d6", emoji: "" },
  halal_meat:  { bg: "#f0e6d6", emoji: "" },
  frozen:      { bg: "#f0e6d6", emoji: "" },
  snacks:      { bg: "#f0e6d6", emoji: "" },
  beverages:   { bg: "#f0e6d6", emoji: "" },
  other:       { bg: "#f0e6d6", emoji: "" },
};

export function getCategoryStyle(category: string): { bg: string; emoji: string } {
  return CATEGORY_COLORS[category] ?? CATEGORY_COLORS.other;
}

export function getPhotoUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (path.startsWith("http")) return path;
  return `https://kgyeftgpyjrlsgwndglt.supabase.co/storage/v1/object/public/deal-photos/${path}`;
}

// Keep getImageUrl as alias for backwards compat within this codebase
export const getImageUrl = getPhotoUrl;

export function discountPercent(price: number, original: number): number {
  return Math.round(((original - price) / original) * 100);
}

export function expiryLabel(expiry_date: string): string {
  const days = Math.ceil(
    (new Date(expiry_date).getTime() - Date.now()) / (1000 * 60 * 60 * 24)
  );
  if (days < 0) return "Expired";
  if (days === 0) return "Expires today";
  if (days === 1) return "Expires tomorrow";
  if (days > 730) return "No expiry";
  return `Expires in ${days}d`;
}
