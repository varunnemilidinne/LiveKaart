import { useState, useCallback, useRef } from "react";
import * as Speech from "expo-speech";

// expo-speech-recognition is a native module. In environments where it isn't
// linked (Expo Go, web), requiring it throws and would crash the whole app on
// launch. Load it defensively and fall back to no-op stubs so every other
// screen keeps working; the voice button simply does nothing when unavailable.
let _speech: any = null;
try {
  _speech = require("expo-speech-recognition");
} catch {}

const ExpoSpeechRecognitionModule = _speech?.ExpoSpeechRecognitionModule ?? {
  stop: () => {},
  start: () => {},
  isRecognitionAvailable: async () => false,
  requestPermissionsAsync: async () => ({ status: "denied" }),
};

const useSpeechRecognitionEvent: (event: string, handler: (e: any) => void) => void =
  _speech?.useSpeechRecognitionEvent ?? (() => {});

export type VoiceState = "idle" | "listening" | "thinking" | "speaking";

type Deal = { title: string; price: string; store: string; category: string };
type ActionResult = { executed: boolean; action?: string; item?: string; deal_id?: string };

interface UseVoiceOptions {
  userId?: string | null;
  sessionId?: string | null;
  accessToken?: string | null;
  lat?: number | null;
  lng?: number | null;
  onDeals: (deals: Deal[], transcript: string) => void;
  onAction?: (result: ActionResult) => void;
}

const API     = "https://api.livekaart.com";
const LOG_API = "https://livekaart.com/api/log";

function logEvent(payload: Record<string, unknown>) {
  fetch(LOG_API, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  }).catch(() => {});
}

export function useVoice({ userId, sessionId, accessToken, lat, lng, onDeals, onAction }: UseVoiceOptions) {
  const [voiceState, setVoiceState] = useState<VoiceState>("idle");
  const [transcript, setTranscript] = useState("");

  const latRef       = useRef(lat);
  const lngRef       = useRef(lng);
  const userIdRef    = useRef(userId);
  const sessionIdRef = useRef(sessionId);
  const tokenRef     = useRef(accessToken);
  const onDealsRef   = useRef(onDeals);
  const onActionRef  = useRef(onAction);
  latRef.current       = lat;
  lngRef.current       = lng;
  userIdRef.current    = userId;
  sessionIdRef.current = sessionId;
  tokenRef.current     = accessToken;
  onDealsRef.current   = onDeals;
  onActionRef.current  = onAction;

  const stop = useCallback(() => {
    Speech.stop();
    try { ExpoSpeechRecognitionModule.stop(); } catch {}
    setVoiceState("idle");
  }, []);

  useSpeechRecognitionEvent("result", async (event: any) => {
    const text: string =
      event.results?.[0]?.[0]?.transcript ||
      event.results?.[0]?.transcript ||
      "";
    if (!text) return;

    const speechConfidence: number = event.results?.[0]?.[0]?.confidence ?? 1;
    const queryStart = Date.now();

    setTranscript(text);
    setVoiceState("thinking");

    try {
      // Use /chat/speak for full AI intelligence: spoken summary + deal chips + actions
      // The API takes the shopper from the verified login token, never from the body.
      const res = await fetch(`${API}/chat/speak`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(tokenRef.current ? { Authorization: `Bearer ${tokenRef.current}` } : {}) },
        body: JSON.stringify({
          message:    text,
          lat:        latRef.current ?? null,
          lng:        lngRef.current ?? null,
          session_id: sessionIdRef.current ?? null,
        }),
      });
      const data = await res.json();
      const deals: Deal[] = Array.isArray(data.deals) ? data.deals : [];
      const duration_ms = Date.now() - queryStart;

      logEvent({
        agent_name:   "voice_search",
        duration_ms,
        status:       deals.length > 0 ? "success" : "partial",
        input_count:  1,
        output_count: deals.length,
        metadata: {
          speech_confidence: Math.round(speechConfidence * 100),
          has_results:       deals.length > 0,
          action_executed:   data.action?.executed ?? false,
          query_length:      text.length,
        },
      });

      onDealsRef.current(deals, text);
      if (data.action?.executed && onActionRef.current) onActionRef.current(data.action);

      // Use the AI-generated spoken response (much better than the old manual construction)
      const spoken: string =
        data.spoken ||
        (deals.length
          ? `Found ${deals.length} deal${deals.length > 1 ? "s" : ""}. ${deals.slice(0, 2).map((d) => `${d.title} at ${d.store} for ${d.price}`).join(", then ")}.`
          : "I couldn't find any deals for that. Try a different search.");

      setVoiceState("speaking");
      Speech.speak(spoken, {
        language: "en-US",
        rate: 0.92,
        pitch: 1.0,
        onDone:  () => setVoiceState("idle"),
        onError: () => setVoiceState("idle"),
      });
    } catch {
      logEvent({ agent_name: "voice_search", status: "error", input_count: 1, output_count: 0 });
      setVoiceState("idle");
    }
  });

  useSpeechRecognitionEvent("error", () => setVoiceState("idle"));

  useSpeechRecognitionEvent("end", () => {
    setVoiceState((prev) => (prev === "listening" ? "idle" : prev));
  });

  const start = useCallback(async () => {
    if (voiceState === "speaking") { stop(); return; }
    if (voiceState !== "idle") return;

    try {
      const available = await ExpoSpeechRecognitionModule.isRecognitionAvailable();
      if (!available) return;

      const { status } = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (status !== "granted") return;

      ExpoSpeechRecognitionModule.start({
        lang: "en-US",
        interimResults: false,
        maxAlternatives: 1,
      });
      setVoiceState("listening");
    } catch {
      setVoiceState("idle");
    }
  }, [voiceState, stop]);

  return { voiceState, transcript, start, stop };
}
