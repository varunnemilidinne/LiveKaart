// Store screen data loader shared by the Stores list (prefetch on touch) and
// the store screen. One request per store at a time; a store opened recently
// shows instantly from memory and then refreshes quietly.

const API = "https://api.livekaart.com";
const WEB = "https://livekaart.com";

// A result this fresh is reused as-is (covers "prefetched on touch, opened on release").
const REUSE_MS = 15_000;
// A result this fresh is still shown instantly while a refresh runs.
const SHOW_MS = 5 * 60_000;

export type StoreCore = { store: any; deals: any[] };
type Entry<T> = { at: number; value: T };

const core = new Map<string, Entry<StoreCore>>();
const products = new Map<string, Entry<any[]>>();
const coreInflight = new Map<string, Promise<StoreCore | null>>();
const productsInflight = new Map<string, Promise<any[]>>();

function fresh<T>(e: Entry<T> | undefined, ms: number): T | undefined {
  return e && Date.now() - e.at < ms ? e.value : undefined;
}

/** Last known store + deals + products, if seen in the last few minutes. */
export function getRecentStore(id: string): { store: any; deals: any[]; products: any[] | null } | null {
  const c = fresh(core.get(id), SHOW_MS);
  if (!c) return null;
  return { store: c.store, deals: c.deals, products: fresh(products.get(id), SHOW_MS) ?? null };
}

/** Store details + deals. Returns null if the store does not exist or the network failed. */
export function loadStoreCore(id: string): Promise<StoreCore | null> {
  const reuse = fresh(core.get(id), REUSE_MS);
  if (reuse) return Promise.resolve(reuse);
  const running = coreInflight.get(id);
  if (running) return running;

  const p = Promise.all([
    fetch(`${API}/businesses/${id}`).then((r) => (r.ok ? r.json() : null)),
    fetch(`${API}/deals?business_id=${id}`).then((r) => (r.ok ? r.json() : [])),
  ])
    .then(([store, deals]) => {
      if (!store) return null;
      const value = { store, deals: Array.isArray(deals) ? deals : [] };
      core.set(id, { at: Date.now(), value });
      return value;
    })
    .catch(() => null)
    .finally(() => coreInflight.delete(id));
  coreInflight.set(id, p);
  return p;
}

/** The store's product catalog (served by the website API). */
export function loadStoreProducts(id: string, storeName: string): Promise<any[]> {
  const reuse = fresh(products.get(id), REUSE_MS);
  if (reuse) return Promise.resolve(reuse);
  const running = productsInflight.get(id);
  if (running) return running;

  const p = fetch(`${WEB}/api/products?business_id=${encodeURIComponent(id)}&store=${encodeURIComponent(storeName)}`)
    .then((r) => (r.ok ? r.json() : []))
    .then((list) => {
      const value = Array.isArray(list) ? list : [];
      products.set(id, { at: Date.now(), value });
      return value;
    })
    .catch(() => [] as any[])
    .finally(() => productsInflight.delete(id));
  productsInflight.set(id, p);
  return p;
}

/** Start loading a store before its screen opens (called when a finger touches the row). */
export function prefetchStore(id: string, storeName?: string) {
  loadStoreCore(id);
  if (storeName) loadStoreProducts(id, storeName);
}
