import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/app/lib/supabase-admin'

const CORS = { 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' }

const ALLOWED_AGENTS = ['voice_search', 'text_search', 'tts', 'parse_flyer', 'deal_match', 'ai_product_fill'] as const

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS })
}

export async function POST(req: NextRequest) {
  let body: any
  try { body = await req.json() } catch { return NextResponse.json({ error: 'invalid json' }, { status: 400 }) }

  const { agent_name, duration_ms, status, input_count, output_count, accepted_count, error_message, metadata } = body

  if (!ALLOWED_AGENTS.includes(agent_name)) {
    return NextResponse.json({ error: 'unknown agent' }, { status: 400 })
  }

  await supabaseAdmin.from('agent_logs').insert({
    agent_name,
    started_at:     new Date().toISOString(),
    duration_ms:    duration_ms ?? null,
    status:         status ?? 'success',
    input_count:    input_count ?? 1,
    output_count:   output_count ?? 0,
    accepted_count: accepted_count ?? null,
    layer:          1,
    error_message:  error_message ?? null,
    metadata:       metadata ?? {},
  })

  return NextResponse.json({ ok: true }, { headers: CORS })
}
