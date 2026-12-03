'use client'
import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'

const S = { fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' }
const F = { fontFamily: 'Georgia, serif' }

const TIER_COLOR = { low: '#16a34a', mid: '#b45309', high: '#dc2626' }

interface SavingsEntry {
  id: string
  store_id: string
  store_name: string
  logo_url: string | null
  items: { name: string; price: number; tier: 'low' | 'mid' | 'high' }[]
  total: number
  total_tier: 'low' | 'mid' | 'high'
  saved_at: string
}

export default function SavingsPage() {
  const [history, setHistory] = useState<SavingsEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (!session) { window.location.href = '/login'; return }
      const { data } = await supabase
        .from('user_savings_history')
        .select('*')
        .eq('user_id', session.user.id)
        .order('saved_at', { ascending: false })
      setHistory((data as SavingsEntry[]) ?? [])
      setLoading(false)
    })
  }, [])

  const deleteEntry = async (id: string) => {
    setDeletingId(id)
    await supabase.from('user_savings_history').delete().eq('id', id)
    setHistory(prev => prev.filter(e => e.id !== id))
    setDeletingId(null)
  }

  return (
    <div style={{ minHeight: '100vh', background: '#f9f5f0', ...S }}>
      {/* Header */}
      <div style={{ background: '#fff', borderBottom: '1px solid #e8d9c3', padding: '0 16px', display: 'flex', alignItems: 'center', height: 52, position: 'sticky', top: 0, zIndex: 40 }}>
        <a href="/" style={{ display: 'flex', alignItems: 'center', gap: 4, color: '#6b1a32', fontWeight: 700, fontSize: '0.88rem', textDecoration: 'none', padding: '6px 10px 6px 0' }}>
          <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round"/></svg>
          Back
        </a>
        <h1 style={{ flex: 1, fontWeight: 800, fontSize: '1rem', color: '#1a1a1a', margin: 0, marginLeft: 8 }}>Savings History</h1>
        {history.length > 0 && (
          <span style={{ fontSize: '0.75rem', color: '#8b6e58', fontWeight: 600 }}>{history.length} saved</span>
        )}
      </div>

      <div style={{ maxWidth: 680, margin: '0 auto', padding: '20px 16px' }}>
        {loading && (
          <div style={{ textAlign: 'center', padding: '60px 0' }}>
            <div style={{ width: 28, height: 28, border: '2.5px solid #e8d9c3', borderTop: '2.5px solid #6b1a32', borderRadius: '50%', animation: 'spin 0.8s linear infinite', margin: '0 auto' }} />
          </div>
        )}

        {!loading && history.length === 0 && (
          <div style={{ textAlign: 'center', padding: '80px 20px' }}>
            <div style={{ width: 60, height: 60, borderRadius: '50%', background: '#f0e6d6', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
              <svg width="26" height="26" fill="none" stroke="#8b6e58" strokeWidth="1.6" viewBox="0 0 24 24"><path d="M19 21l-7-5-7 5V5a2 2 0 012-2h10a2 2 0 012 2z" strokeLinecap="round" strokeLinejoin="round"/></svg>
            </div>
            <p style={{ color: '#1a1a1a', fontWeight: 700, fontSize: '1rem', margin: '0 0 6px' }}>No savings history yet</p>
            <p style={{ color: '#8b6e58', fontSize: '0.85rem', margin: 0, lineHeight: 1.5 }}>Compare prices in the cart and tap<br />"Save & Go to store" to record a trip.</p>
          </div>
        )}

        {!loading && history.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {history.map(entry => {
              const date = new Date(entry.saved_at)
              const dateStr = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
              const timeStr = date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
              return (
                <div key={entry.id} style={{ background: '#fff', border: '1px solid #e8d9c3', borderRadius: 14, overflow: 'hidden', boxShadow: '0 1px 4px rgba(0,0,0,0.04)' }}>
                  {/* Store header */}
                  <a href={`/store/${entry.store_id}`} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', textDecoration: 'none', background: '#fdfaf6' }}>
                    <div style={{ width: 44, height: 44, borderRadius: 10, background: '#f0e6d6', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', flexShrink: 0 }}>
                      {entry.logo_url
                        ? <img src={entry.logo_url} alt={entry.store_name} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                        : <span style={{ fontSize: '0.78rem', fontWeight: 800, color: '#6b1a32' }}>{entry.store_name.slice(0, 2).toUpperCase()}</span>}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ ...F, fontWeight: 700, fontSize: '0.95rem', color: '#1a1a1a', margin: 0 }}>{entry.store_name}</p>
                      <p style={{ ...S, fontSize: '0.72rem', color: '#8b6e58', margin: '2px 0 0' }}>{dateStr} · {timeStr}</p>
                    </div>
                    <p style={{ ...S, fontWeight: 800, fontSize: '1.05rem', color: '#1a1a1a', margin: 0, flexShrink: 0 }}>${Number(entry.total).toFixed(2)}</p>
                    <svg width="14" height="14" fill="none" stroke="#c0a898" strokeWidth="2" viewBox="0 0 24 24" style={{ flexShrink: 0 }}><path d="M9 18l6-6-6-6" strokeLinecap="round"/></svg>
                  </a>

                  {/* Items compared */}
                  {entry.items.length > 0 && (
                    <div style={{ padding: '10px 16px', borderTop: '1px solid #f0e6d6' }}>
                      <p style={{ ...S, fontSize: '0.68rem', color: '#8b6e58', margin: '0 0 7px', textTransform: 'uppercase', letterSpacing: '0.08em', fontWeight: 600 }}>Items compared</p>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {entry.items.map((item, i) => (
                          <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '4px 10px', borderRadius: 20, background: '#f9f5f0', border: '1px solid #e8d9c3', fontSize: '0.78rem', color: '#1a1a1a', ...S }}>
                            {item.name}
                            {item.price ? <span style={{ fontSize: '0.68rem', fontWeight: 700, color: TIER_COLOR[item.tier as 'low' | 'mid' | 'high'] }}>${Number(item.price).toFixed(2)}</span> : null}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Actions */}
                  <div style={{ display: 'flex', borderTop: '1px solid #f0e6d6' }}>
                    <a href={`/store/${entry.store_id}`}
                      style={{ flex: 1, padding: '10px', textAlign: 'center', fontSize: '0.8rem', fontWeight: 700, color: '#6b1a32', textDecoration: 'none', ...S }}>
                      Go to store →
                    </a>
                    <button onClick={() => deleteEntry(entry.id)} disabled={deletingId === entry.id}
                      style={{ padding: '10px 16px', background: 'none', border: 'none', borderLeft: '1px solid #f0e6d6', cursor: 'pointer', fontSize: '0.75rem', color: '#b09880', ...S }}>
                      {deletingId === entry.id ? '…' : 'Remove'}
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
