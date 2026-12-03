import { NextRequest } from 'next/server'
import OpenAI from 'openai'
import { logAgentRun } from '@/app/lib/agent-logger'
import { supabaseAdmin } from '@/app/lib/supabase-admin'
import { instrumentOpenAI } from '@/app/lib/ops-ai'

const openai = instrumentOpenAI(new OpenAI({ apiKey: process.env.OPENAI_API_KEY }), '/api/tts')

export async function POST(req: NextRequest) {
  const started_at = new Date()

  // Only allow requests from livekaart.com (or localhost in dev)
  const origin = req.headers.get('origin') ?? ''
  const referer = req.headers.get('referer') ?? ''
  const allowedOrigins = ['https://livekaart.com', 'http://localhost:3000', 'http://localhost:3001']
  const isAllowed = allowedOrigins.some(o => origin.startsWith(o) || referer.startsWith(o))
  if (!isAllowed && process.env.NODE_ENV === 'production') {
    return new Response('Forbidden', { status: 403 })
  }

  // Each call is billed by OpenAI, so only signed-in shoppers can use it
  const auth = req.headers.get('authorization') ?? ''
  if (!auth.startsWith('Bearer ')) return new Response('Unauthorized', { status: 401 })
  const { data: { user }, error: authErr } = await supabaseAdmin.auth.getUser(auth.slice(7))
  if (authErr || !user) return new Response('Unauthorized', { status: 401 })

  try {
    const { text } = await req.json()
    if (!text?.trim()) {
      return new Response('No text', { status: 400 })
    }
    // Hard cap at 500 chars to prevent billing abuse
    const safeText = text.slice(0, 500)

    if (!process.env.OPENAI_API_KEY) {
      return new Response('OPENAI_API_KEY not configured', { status: 500 })
    }

    const response = await openai.chat.completions.create({
      model: 'gpt-audio-1.5',
      modalities: ['text', 'audio'],
      audio: { voice: 'sage', format: 'wav' },
      messages: [{ role: 'user', content: safeText }],
      store: false,
    } as any)

    const audioData = (response.choices[0].message as any).audio?.data
    if (!audioData) throw new Error('No audio in response')
    const buffer = Buffer.from(audioData, 'base64')
    const duration_ms = Date.now() - started_at.getTime()

    logAgentRun({
      agent_name:  'tts' as any,
      started_at,
      duration_ms,
      status:      'success',
      input_count:  1,
      output_count: buffer.length,
      metadata:    { chars: text.length, bytes: buffer.length },
    })

    return new Response(buffer, {
      headers: {
        'Content-Type': 'audio/wav',
        'Content-Length': String(buffer.length),
        'Cache-Control': 'no-store',
      },
    })
  } catch (err: any) {
    const duration_ms = Date.now() - started_at.getTime()
    logAgentRun({ agent_name: 'tts' as any, started_at, duration_ms, status: 'error', error_message: err?.message })
    console.error('[TTS] error:', err?.message ?? err)
    return new Response(
      JSON.stringify({ error: err?.message ?? 'TTS failed' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    )
  }
}
