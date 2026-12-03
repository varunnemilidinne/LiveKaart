import { NextRequest, NextResponse } from 'next/server'
import { logAgentRun } from '@/app/lib/agent-logger'

const API    = process.env.BACKEND_URL  ?? 'https://api.livekaart.com'
const SECRET = process.env.CRON_SECRET  ?? ''

export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization") ?? "";
  if (!SECRET || auth !== `Bearer ${SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const started_at = new Date()

  try {
    const res  = await fetch(`${API}/agents/smart-suggest`, {
      method:  'POST',
      headers: { Authorization: `Bearer ${SECRET}`, 'Content-Type': 'application/json' },
      body:    JSON.stringify({}),
    })
    const data = await res.json()
    const duration_ms = Date.now() - started_at.getTime()

    logAgentRun({
      agent_name:   'deal_match',
      started_at,
      duration_ms,
      status:       res.ok ? 'success' : 'error',
      input_count:  data.users_scanned  ?? 0,
      output_count: data.matches_found  ?? 0,
      accepted_count: data.notifications_sent ?? null,
      layer:        1,
      metadata:     { backend_status: res.status },
    })

    return NextResponse.json(data)
  } catch (e: any) {
    const duration_ms = Date.now() - started_at.getTime()
    logAgentRun({ agent_name: 'deal_match', started_at, duration_ms, status: 'error', error_message: e.message })
    return NextResponse.json({ error: e.message }, { status: 500 })
  }
}
