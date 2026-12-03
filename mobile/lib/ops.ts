// Crash and performance tracker for the production health dashboard
// (livekaart.com/admin/ops). Import it first in app/_layout.tsx.
//
// Records: app start time, screen views and load times, JavaScript errors and
// crashes, every network call to the three backends (api.livekaart.com,
// livekaart.com/api, Supabase), voice timings, directions and call taps, and a
// heartbeat for "people online". Batches go to api.livekaart.com/ops/beacon
// every 5 seconds and when the app goes to the background.
//
// Observes only. Wrapped functions call the originals with the same arguments
// and return their results. The one addition: calls to api.livekaart.com carry
// x-lk-session / x-lk-client / x-lk-app-version / x-lk-trace headers so the
// server side of a request can be joined to the phone side. No personal data:
// a random id per app launch, screen paths, timings, error messages.

import { AppState, Linking, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { takeNativeCrashReports } from "../modules/lk-native-crash";

const API = "https://api.livekaart.com";
const ENDPOINT = `${API}/ops/beacon`;
const PENDING_KEY = "lk_ops_pending";
const T0 = Date.now();

type Ev = { k: string; n?: string; p?: string; st?: number; d?: number; v?: number; m?: Record<string, unknown>; t: number; tr?: string };

const rand = () => Math.random().toString(16).slice(2, 10) + Math.random().toString(16).slice(2, 10);
const SESSION = rand() + rand();
// Device model (Android exposes it to JavaScript; iOS needs a native module, so it is left out there)
// and OS version, for slicing crashes and slow calls by device.
const DEVICE = (() => {
  try {
    const c: any = (Platform as any).constants || {};
    return Platform.OS === "android" ? `${c.Brand ? String(c.Brand).replace(/^./, (x: string) => x.toUpperCase()) + " " : ""}${c.Model || ""}`.trim().slice(0, 40) : "";
  } catch { return ""; }
})();
const OS_NAME = `${Platform.OS === "ios" ? "iOS" : Platform.OS === "android" ? "Android" : Platform.OS} ${String(Platform.Version ?? "")}`.trim().slice(0, 40);
export const opsSession = () => SESSION;
export const opsClient = () => ({ platform: PLATFORM, version: VERSION });
const PLATFORM = Platform.OS === "ios" ? "ios" : Platform.OS === "android" ? "android" : "web";
const VERSION = (() => {
  try {
    const v = Constants.expoConfig?.version || "?";
    const b = Platform.OS === "ios" ? Constants.expoConfig?.ios?.buildNumber : Constants.expoConfig?.android?.versionCode;
    let upd = "";
    try { upd = (require("expo-updates").updateId || "").slice(0, 8); } catch {}
    return `${v}${b ? ` (${b})` : ""}${upd ? ` u${upd}` : ""}`;
  } catch { return "?"; }
})();

let queue: Ev[] = [];
let installed = false;
let started = false;
let origFetch: typeof fetch = fetch;
let currentPath = "/";
const voice = { start: 0, end: 0, pendingUntil: 0 };

export function track(k: string, e: Omit<Ev, "k" | "t"> = {}) {
  queue.push({ k, ...e, t: Date.now() });
  if (queue.length >= 50) flush();
}

export async function flush() {
  if (!queue.length) return;
  const batch = queue.splice(0, 60);
  try {
    await origFetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ s: SESSION, p: PLATFORM, v: VERSION, dv: DEVICE || undefined, os: OS_NAME, e: batch }),
    });
  } catch {
    if (queue.length < 500) queue.unshift(...batch); // offline: retry next flush
  }
}

const ID = /\/(?:[0-9a-fA-F-]{32,36}|\d+)(?=\/|$)/g;
function classify(url: string): { backend: string; path: string } | null {
  const m = url.match(/^https?:\/\/([^/?#]+)([^?#]*)/);
  if (!m) return null;
  const [, host, rawPath] = m;
  const path = (rawPath || "/").replace(ID, "/{id}");
  if (host === "api.livekaart.com") return path.startsWith("/ops/") ? null : { backend: "fastapi", path };
  if ((host === "livekaart.com" || host === "www.livekaart.com") && path.startsWith("/api/")) return { backend: "next", path };
  if (host.endsWith(".supabase.co")) return { backend: "supabase", path };
  return null;
}

function withHeaders(init: RequestInit | undefined, extra: Record<string, string>): RequestInit {
  const h = init?.headers;
  let merged: Record<string, string> = {};
  if (h && typeof (h as Headers).forEach === "function" && !(Array.isArray(h))) (h as Headers).forEach((v, k) => { merged[k] = v; });
  else if (Array.isArray(h)) h.forEach(([k, v]) => { merged[k] = v; });
  else if (h) merged = { ...(h as Record<string, string>) };
  return { ...(init || {}), headers: { ...merged, ...extra } };
}

function installFetch() {
  origFetch = globalThis.fetch.bind(globalThis);
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : (input as Request).url;
    const c = classify(url);
    if (!c) return origFetch(input as any, init);
    const method = (init?.method || (typeof input === "object" && "method" in (input as any) ? (input as Request).method : "GET")).toUpperCase();
    const trace = rand();
    let useInit = init;
    if (c.backend === "fastapi" && typeof input === "string") {
      useInit = withHeaders(init, { "x-lk-session": SESSION, "x-lk-client": PLATFORM, "x-lk-app-version": VERSION, "x-lk-trace": trace, "x-lk-os": OS_NAME, ...(DEVICE ? { "x-lk-device": DEVICE } : {}) });
    }
    const t0 = Date.now();
    try {
      const res = await origFetch(input as any, useInit);
      const d = Date.now() - t0;
      track("fetch", { n: c.backend, p: c.path, st: res.status, d, m: { m: method }, tr: c.backend === "fastapi" ? trace : undefined });
      if (voice.pendingUntil > Date.now() && c.path === "/chat/speak") {
        voice.pendingUntil = 0;
        track("voice", { n: "api_ms", v: d });
        voiceAnswerAt = Date.now();
        if (!speakPatched && voice.end) track("voice", { n: "speech_to_audio", v: voiceAnswerAt - voice.end, m: { approx: true } });
      }
      return res;
    } catch (err) {
      track("fetch", { n: c.backend, p: c.path, st: 0, d: Date.now() - t0, m: { m: method, err: String(err).slice(0, 80) } });
      throw err;
    }
  }) as typeof fetch;
}

let voiceAnswerAt = 0;
let speakPatched = false;

function installVoice() {
  let mod: any = null;
  try { mod = require("expo-speech-recognition").ExpoSpeechRecognitionModule; } catch { return; }
  if (!mod || typeof mod.addListener !== "function") return;
  try {
    mod.addListener("start", () => { voice.start = Date.now(); voice.end = 0; track("voice", { n: "session" }); });
    mod.addListener("speechend", () => { voice.end = Date.now(); });
    mod.addListener("result", (e: any) => {
      if (e && e.isFinal === false) return;
      const now = Date.now();
      if (!voice.end) voice.end = now;
      track("voice", { n: "asr_ms", v: now - voice.end });
      voice.pendingUntil = now + 8000;
    });
    mod.addListener("nomatch", () => track("voice", { n: "nothing_heard" }));
    mod.addListener("error", (e: any) => {
      const code = String(e?.error || "");
      if (code === "no-speech" || code === "speech-timeout") track("voice", { n: "nothing_heard" });
      else if (code === "not-allowed") track("voice", { n: "mic_denied" });
      else track("voice", { n: "asr_error", m: { e: code.slice(0, 40) } });
    });
  } catch {}
  try {
    const origPerm = mod.requestPermissionsAsync?.bind(mod);
    if (origPerm) {
      mod.requestPermissionsAsync = async (...args: any[]) => {
        const r = await origPerm(...args);
        track("voice", { n: "mic_asked" });
        if (r?.status !== "granted") track("voice", { n: "mic_denied" });
        return r;
      };
    }
  } catch {}
  // First audio: wrap Speech.speak to chain an onStart callback. If the module
  // object is read-only, fall back to "answer ready" as the audio start.
  try {
    const Speech = require("expo-speech");
    const origSpeak = Speech.speak;
    const origStop = Speech.stop;
    const wrapped = (text: string, options: any = {}) => {
      const end = voice.end;
      return origSpeak(text, {
        ...options,
        onStart: (...a: any[]) => {
          if (end && Date.now() - end < 20000) track("voice", { n: "speech_to_audio", v: Date.now() - end });
          return options?.onStart?.(...a);
        },
        onError: (...a: any[]) => { track("voice", { n: "tts_fail" }); return options?.onError?.(...a); },
      });
    };
    Speech.speak = wrapped;
    speakPatched = Speech.speak === wrapped;
    if (speakPatched && origStop) {
      Speech.stop = (...a: any[]) => { if (voiceAnswerAt && Date.now() - voiceAnswerAt < 30000) track("voice", { n: "interrupted" }); voiceAnswerAt = 0; return origStop(...a); };
    }
  } catch { speakPatched = false; }
}

function installErrors() {
  const EU = (globalThis as any).ErrorUtils;
  if (!EU?.getGlobalHandler) return;
  const prev = EU.getGlobalHandler();
  EU.setGlobalHandler((error: any, isFatal?: boolean) => {
    try {
      const ev: Ev = { k: "error", n: String(error?.message || error).slice(0, 200), p: currentPath, m: { fatal: !!isFatal }, t: Date.now() };
      queue.push(ev);
      if (isFatal) {
        // The app is about to close: keep this crash for the next launch.
        AsyncStorage.setItem(PENDING_KEY, JSON.stringify({ s: SESSION, v: VERSION, e: queue.slice(-20) })).catch(() => {});
      }
    } catch {}
    return prev?.(error, isFatal);
  });
}

function installLinking() {
  try {
    const orig = Linking.openURL.bind(Linking);
    (Linking as any).openURL = (url: string) => {
      try {
        const store = (currentPath.match(/\/store\/([0-9a-fA-F-]{36})/) || [])[1];
        if (/maps\.google|google\.com\/maps|maps\.apple|geo:|comgooglemaps:|waze/.test(url)) track("action", { n: "directions", m: store ? { store } : undefined });
        else if (url.startsWith("tel:")) track("action", { n: "call_store", m: store ? { store } : undefined });
      } catch {}
      return orig(url);
    };
  } catch {}
}

async function sendPendingCrash() {
  try {
    const raw = await AsyncStorage.getItem(PENDING_KEY);
    if (!raw) return;
    await AsyncStorage.removeItem(PENDING_KEY);
    const p = JSON.parse(raw);
    await origFetch(ENDPOINT, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ s: p.s, p: PLATFORM, v: p.v, e: p.e }) });
  } catch {}
}

async function sendNativeCrashes() {
  // Crashes, freezes and hangs from earlier runs, read from iOS MetricKit or Android's exit records.
  const reports = await takeNativeCrashReports();
  for (const r of reports.slice(0, 20)) {
    queue.push({ k: "crash", n: r.kind, p: "", t: Math.round(r.ts) || Date.now(), m: { reason: String(r.reason || "").slice(0, 200), app: r.version || "" } });
  }
  if (reports.length) flush();
}

export function installOps() {
  if (installed) return;
  installed = true;
  try { installFetch(); } catch {}
  try { installErrors(); } catch {}
  try { installVoice(); } catch {}
  try { installLinking(); } catch {}
  setInterval(() => { if (AppState.currentState === "active") track("beat"); }, 15000);
  setInterval(flush, 5000);
  AppState.addEventListener("change", (s) => { if (s === "active") track("beat"); else flush(); });
  sendPendingCrash();
  sendNativeCrashes().catch(() => {});
}

/** Call from the root layout with the current route path. */
export function trackScreen(path: string) {
  if (!path) return;
  const t0 = Date.now();
  if (!started) {
    started = true;
    requestAnimationFrame(() => track("start", { v: Date.now() - T0, m: { speak_timing: speakPatched ? "onStart" : "answer_ready" } }));
    track("beat");
  }
  currentPath = path;
  // Two frames after the route changes is when the new screen has drawn.
  requestAnimationFrame(() => requestAnimationFrame(() => track("screen", { p: path, d: Date.now() - t0 })));
}

installOps();
