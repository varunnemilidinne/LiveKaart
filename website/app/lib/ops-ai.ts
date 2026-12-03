// Records every AI model call made by the website's own server routes on the
// production health dashboard (/admin/ops): model, route, time, token counts
// and errors. Never the prompt or the answer. Sent to the API's /ops/ai with
// CRON_SECRET, awaited (capped at 2 s) because Vercel freezes the function
// once the response is sent. Never throws and never changes the call's result.
//
// Usage: const openai = instrumentOpenAI(new OpenAI({...}), '/api/tts')

const API = (process.env.OPS_API_URL || process.env.BACKEND_URL || 'https://api.livekaart.com').replace(/\/$/, '')

type Call = {
  model?: string; route: string; ms: number; provider: 'openai' | 'anthropic'
  in?: number; out?: number; error?: string; stop?: string
}

async function send(call: Call): Promise<void> {
  const secret = process.env.CRON_SECRET
  if (!secret) return
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), 2000)
  try {
    await fetch(`${API}/ops/ai`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secret}` },
      body: JSON.stringify({ calls: [call] }),
      signal: ctl.signal,
    })
  } catch {
    // monitoring must never break the feature
  } finally {
    clearTimeout(timer)
  }
}

function usageOf(r: any): { in?: number; out?: number } {
  const u = r?.usage || {}
  return { in: u.input_tokens ?? u.prompt_tokens, out: u.output_tokens ?? u.completion_tokens }
}

function stopOf(r: any): string | undefined {
  return r?.choices?.[0]?.finish_reason ?? r?.stop_reason ?? r?.status ?? undefined
}

function wrap(target: any, route: string, provider: Call['provider']) {
  const orig = target?.create
  if (typeof orig !== 'function' || orig.__opsWrapped) return
  const wrapped = async function (this: any, params: any, ...rest: any[]) {
    const t0 = Date.now()
    try {
      const r = await orig.call(this ?? target, params, ...rest)
      await send({ model: params?.model, route, ms: Date.now() - t0, provider, ...usageOf(r), stop: stopOf(r) })
      return r
    } catch (e: any) {
      await send({ model: params?.model, route, ms: Date.now() - t0, provider, error: String(e?.status ?? e?.name ?? 'error').slice(0, 80) })
      throw e
    }
  }
  ;(wrapped as any).__opsWrapped = true
  target.create = wrapped
}

export function instrumentOpenAI<T>(client: T, route: string): T {
  const c: any = client
  wrap(c?.chat?.completions, route, 'openai')
  wrap(c?.responses, route, 'openai')
  return client
}

export function instrumentAnthropic<T>(client: T, route: string): T {
  wrap((client as any)?.messages, route, 'anthropic')
  return client
}
