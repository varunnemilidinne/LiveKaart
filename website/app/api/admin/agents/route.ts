import { NextRequest, NextResponse } from 'next/server'
import { isAdminAuthed } from '@/app/lib/admin-auth'
import { supabaseAdmin } from '@/app/lib/supabase-admin'

const AGENT_NAMES = ['parse_flyer', 'deal_match', 'ai_product_fill', 'voice_search', 'text_search', 'tts'] as const
const AGENT_LABELS: Record<string, string> = {
  parse_flyer:     'Parse Flyer AI',
  deal_match:      'Deal Match Agent',
  ai_product_fill: 'AI Product Fill',
  voice_search:    'Voice Search',
  text_search:     'Text Search',
  tts:             'Text-to-Speech',
}

export async function GET(req: NextRequest) {
  if (!await isAdminAuthed(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const since28d = new Date(Date.now() - 28 * 86400000).toISOString()
  const since7d  = new Date(Date.now() -  7 * 86400000).toISOString()

  const { data: logs, error } = await supabaseAdmin
    .from('agent_logs')
    .select('agent_name,started_at,duration_ms,status,input_count,output_count,accepted_count,layer')
    .gte('started_at', since28d)
    .order('started_at', { ascending: true })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  const allLogs = logs ?? []

  // Per-agent summary stats
  const agents = AGENT_NAMES.map(name => {
    const all   = allLogs.filter(l => l.agent_name === name)
    const last7 = all.filter(l => l.started_at >= since7d)
    const ok    = all.filter(l => l.status === 'success')
    const withAcc = all.filter(l => (l.output_count ?? 0) > 0 && l.accepted_count != null)

    const accuracy_pct = withAcc.length
      ? Math.round(withAcc.reduce((s, l) => s + (l.accepted_count! / l.output_count! * 100), 0) / withAcc.length)
      : null

    return {
      name,
      label:          AGENT_LABELS[name],
      runs_28d:       all.length,
      runs_7d:        last7.length,
      success_rate:   all.length ? Math.round(ok.length / all.length * 100) : 0,
      avg_duration_ms: all.length
        ? Math.round(all.reduce((s, l) => s + (l.duration_ms ?? 0), 0) / all.length)
        : 0,
      accuracy_pct,
      total_processed: all.reduce((s, l) => s + (l.output_count ?? 0), 0),
    }
  })

  // Totals across all agents
  const totals = {
    runs_7d:         allLogs.filter(l => l.started_at >= since7d).length,
    runs_28d:        allLogs.length,
    overall_success: allLogs.length
      ? Math.round(allLogs.filter(l => l.status === 'success').length / allLogs.length * 100)
      : 0,
    total_processed: allLogs.reduce((s, l) => s + (l.output_count ?? 0), 0),
    overall_accuracy: (() => {
      const w = allLogs.filter(l => (l.output_count ?? 0) > 0 && l.accepted_count != null)
      return w.length
        ? Math.round(w.reduce((s, l) => s + (l.accepted_count! / l.output_count! * 100), 0) / w.length)
        : null
    })(),
  }

  // Daily series for last 28 days
  const days: string[] = []
  for (let i = 27; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000)
    days.push(d.toISOString().slice(0, 10))
  }

  const series = days.map(day => {
    const entry: Record<string, number | string | null> = { date: day.slice(5) } // MM-DD
    AGENT_NAMES.forEach(name => {
      const dayLogs = allLogs.filter(l => l.agent_name === name && l.started_at.startsWith(day))
      entry[name] = dayLogs.length
      const w = dayLogs.filter(l => (l.output_count ?? 0) > 0 && l.accepted_count != null)
      entry[`${name}_acc`] = w.length
        ? Math.round(w.reduce((s, l) => s + (l.accepted_count! / l.output_count! * 100), 0) / w.length)
        : null
    })
    return entry
  })

  return NextResponse.json({ agents, totals, series })
}
