// Feature flags and staged rollouts, managed on livekaart.com/admin/ops (Flags tab).
// Usage:  if (await flag("new_voice_pipeline")) { ... }
// The answer is fixed for one app launch, and which side this launch saw is
// recorded so the dashboard can compare every metric with the flag on and off.
import { opsClient, opsSession, track } from "./ops";

const API = "https://api.livekaart.com";
let cache: Promise<Record<string, boolean>> | null = null;
const seen = new Set<string>();

function load(): Promise<Record<string, boolean>> {
  if (!cache) {
    const c = opsClient();
    cache = fetch(`${API}/ops/flags?u=${encodeURIComponent(opsSession())}&p=${c.platform}&v=${encodeURIComponent(c.version)}`)
      .then(r => (r.ok ? r.json() : { flags: {} })).then(d => d.flags || {}).catch(() => ({}));
  }
  return cache;
}

export async function flag(name: string): Promise<boolean> {
  const on = Boolean((await load())[name]);
  if (!seen.has(name)) { seen.add(name); try { track("flag", { n: name, m: { on } }); } catch {} }
  return on;
}
