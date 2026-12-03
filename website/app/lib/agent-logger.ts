import { supabaseAdmin } from './supabase-admin'

export type AgentName = 'parse_flyer' | 'deal_match' | 'ai_product_fill' | 'voice_search' | 'text_search' | 'tts'

export async function logAgentRun(opts: {
  agent_name: AgentName
  started_at: Date
  duration_ms: number
  status?: 'success' | 'error' | 'partial'
  input_count?: number
  output_count?: number
  accepted_count?: number
  layer?: number
  error_message?: string
  metadata?: Record<string, unknown>
}) {
  try {
    await supabaseAdmin.from('agent_logs').insert({
      agent_name:     opts.agent_name,
      started_at:     opts.started_at.toISOString(),
      duration_ms:    opts.duration_ms,
      status:         opts.status ?? 'success',
      input_count:    opts.input_count ?? 0,
      output_count:   opts.output_count ?? 0,
      accepted_count: opts.accepted_count ?? null,
      layer:          opts.layer ?? 1,
      error_message:  opts.error_message ?? null,
      metadata:       opts.metadata ?? {},
    })
  } catch {
    // logging failures are non-fatal
  }
}
