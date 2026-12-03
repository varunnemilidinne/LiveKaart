import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/app/lib/supabase-admin'
import { sendEmail } from '@/app/lib/email'

// Owner (or the app) checks their application status by email, so the app can
// show a "pending / approved" screen instead of a dead end after submitting.
export async function GET(req: NextRequest) {
  const email = new URL(req.url).searchParams.get('email')?.trim().toLowerCase()
  if (!email) return NextResponse.json({ error: 'email required' }, { status: 400 })
  const { data } = await supabaseAdmin
    .from('store_requests')
    .select('id, store_name, status, created_at, admin_notes')
    .eq('email', email)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  return NextResponse.json({ request: data ?? null })
}

export async function POST(req: NextRequest) {
  const body = await req.json()
  const { store_name, owner_name, email, phone, address, city, state, store_type, description,
          logo_url, website, latitude, longitude, terms_version, agreed_name } = body

  if (!store_name?.trim() || !owner_name?.trim() || !email?.trim()) {
    return NextResponse.json({ error: 'store_name, owner_name and email are required' }, { status: 400 })
  }

  const emailNorm = email.trim().toLowerCase()

  // Block a genuine duplicate: a still-pending application, OR an approved one
  // whose store STILL EXISTS. If the owner deleted their store, we must let them
  // re-apply — otherwise a stale request record locks them out forever.
  const { data: existing } = await supabaseAdmin
    .from('store_requests')
    .select('id, status, created_at')
    .eq('email', emailNorm)
    .in('status', ['pending', 'approved'])
    .gte('created_at', new Date(Date.now() - 7 * 86400000).toISOString())
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (existing?.status === 'pending') {
    return NextResponse.json(
      { error: 'You already have a pending application. Check your inbox in 24–48 hours.' },
      { status: 409 }
    )
  }

  if (existing?.status === 'approved') {
    // Only block if the approved store actually still exists.
    const { data: userRow } = await supabaseAdmin
      .from('users').select('id').eq('email', emailNorm).maybeSingle()
    let hasBusiness = false
    if (userRow) {
      const { data: biz } = await supabaseAdmin
        .from('businesses').select('id').eq('owner_user_id', userRow.id).limit(1).maybeSingle()
      hasBusiness = !!biz
    }
    if (hasBusiness) {
      return NextResponse.json({ error: 'This email already has an approved store account.' }, { status: 409 })
    }
    // Store was deleted — fall through and allow a fresh application.
  }

  const { data, error } = await supabaseAdmin
    .from('store_requests')
    .insert({
      store_name: store_name.trim(),
      owner_name: owner_name.trim(),
      email:      email.trim().toLowerCase(),
      phone:       phone?.trim() || null,
      address:     address?.trim() || null,
      city:        city?.trim() || null,
      state:       state?.trim() || null,
      store_type:  store_type?.trim() || null,
      description: description?.trim() || null,
      logo_url:    logo_url?.trim() || null,
      website:     website?.trim() || null,
      latitude:    typeof latitude === 'number' ? latitude : (parseFloat(latitude) || null),
      longitude:   typeof longitude === 'number' ? longitude : (parseFloat(longitude) || null),
      status: 'pending',
    })
    .select('id')
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Consent receipt — record exactly what was agreed to, by whom, and when. This
  // is the evidence that wins a dispute, so we keep IP + device + terms version.
  if (terms_version) {
    const ip = (req.headers.get('x-forwarded-for')?.split(',')[0] || req.headers.get('x-real-ip') || '').trim() || null
    const ua = req.headers.get('user-agent') || null
    const agreedName = (agreed_name || owner_name || '').trim() || null
    const emailNorm2 = email.trim().toLowerCase()
    await supabaseAdmin.from('listing_consents').insert({
      request_id: data.id, email: emailNorm2, agreed_name: agreedName,
      terms_version, ip, user_agent: ua,
    })
    // Email the applicant their receipt.
    const when = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
    sendEmail({
      to: email.trim(),
      subject: `Your LiveKaart listing agreement (v${terms_version})`,
      html: `
        <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:480px;margin:0 auto;background:#ffffff;">
          <div style="background:#6b1a32;padding:28px 32px;"><p style="margin:0;font-size:22px;font-weight:800;color:#ffffff;letter-spacing:-0.03em;">LiveKaart</p></div>
          <div style="padding:36px 32px;">
            <p style="margin:0 0 8px;font-size:20px;font-weight:700;color:#2c1810;">We received your store application</p>
            <p style="margin:0 0 18px;font-size:15px;color:#8b6e58;line-height:1.6;">This confirms that on <strong>${when}</strong> you agreed to the LiveKaart <strong>Listing Terms (v${terms_version})</strong> and Privacy Policy when submitting <strong>${store_name}</strong>${agreedName ? `, as ${agreedName}` : ''}.</p>
            <p style="margin:0 0 18px;font-size:15px;color:#8b6e58;line-height:1.6;">Our team reviews applications within 24 hours. We'll email you the moment your store is approved.</p>
            <a href="https://livekaart.com/list-your-store" style="display:inline-block;background:#6b1a32;color:#f0e6d6;padding:12px 24px;border-radius:12px;font-weight:700;text-decoration:none;font-size:14px;">View the Listing Terms</a>
          </div>
          <div style="border-top:1px solid #e8d9c3;padding:20px 32px;background:#fdfaf6;"><p style="margin:0;font-size:12px;color:#b0977e;">LiveKaart · noreply@livekaart.com</p></div>
        </div>`,
    }).catch(() => {})
  }

  return NextResponse.json({ id: data.id })
}
