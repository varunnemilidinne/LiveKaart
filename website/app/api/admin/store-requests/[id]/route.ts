import { NextRequest, NextResponse } from 'next/server'
import { isAdminAuthed } from '@/app/lib/admin-auth'
import { supabaseAdmin, getAdminUserId } from '@/app/lib/supabase-admin'
import { sendEmail } from '@/app/lib/email'

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const params = await ctx.params
  if (!await isAdminAuthed(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json()
  const { action, admin_notes } = body // action: 'approve' | 'reject'

  if (!['approve', 'reject'].includes(action)) {
    return NextResponse.json({ error: 'action must be approve or reject' }, { status: 400 })
  }

  // Fetch the request
  const { data: request, error: fetchErr } = await supabaseAdmin
    .from('store_requests')
    .select('*')
    .eq('id', params.id)
    .single()

  if (fetchErr || !request) return NextResponse.json({ error: 'Request not found' }, { status: 404 })
  if (request.status !== 'pending') return NextResponse.json({ error: 'Request already reviewed' }, { status: 409 })

  if (action === 'reject') {
    const { error } = await supabaseAdmin
      .from('store_requests')
      .update({ status: 'rejected', admin_notes: admin_notes || null, reviewed_at: new Date().toISOString() })
      .eq('id', params.id)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    // Tell the applicant their store wasn't approved, why (if a note was given),
    // and that they can re-apply. Rejected requests don't block re-application.
    const rejectionEmailSent = await sendEmail({
      to: request.email,
      subject: `Update on your LiveKaart store application`,
      html: `
        <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:480px;margin:0 auto;background:#ffffff;">
          <div style="background:#6b1a32;padding:28px 32px;"><p style="margin:0;font-size:22px;font-weight:800;color:#ffffff;letter-spacing:-0.03em;">LiveKaart</p></div>
          <div style="padding:40px 32px;">
            <p style="margin:0 0 8px;font-size:22px;font-weight:700;color:#2c1810;">About your store application</p>
            <p style="margin:0 0 16px;font-size:15px;color:#8b6e58;line-height:1.6;">Thanks for applying to list <strong>${request.store_name}</strong> on LiveKaart. After reviewing it, we're not able to approve this application right now.</p>
            ${admin_notes ? `<div style="background:#fdf4f6;border:1px solid #eccdd6;border-radius:10px;padding:14px 16px;margin:0 0 20px;"><p style="margin:0;font-size:14px;color:#6b1a32;line-height:1.5;"><strong>Reason:</strong> ${admin_notes}</p></div>` : ''}
            <p style="margin:0 0 24px;font-size:15px;color:#8b6e58;line-height:1.6;">You're welcome to apply again with updated details anytime — it only takes a minute.</p>
            <a href="https://livekaart.com/list-your-store" style="display:inline-block;background:#6b1a32;color:#f0e6d6;padding:14px 28px;border-radius:12px;font-weight:700;text-decoration:none;font-size:15px;">Apply again</a>
          </div>
          <div style="border-top:1px solid #e8d9c3;padding:20px 32px;background:#fdfaf6;"><p style="margin:0;font-size:12px;color:#b0977e;">LiveKaart · noreply@livekaart.com</p></div>
        </div>`,
    })

    return NextResponse.json({ status: 'rejected', rejection_email_sent: rejectionEmailSent })
  }

  // --- APPROVE: invite user + create business ---
  let owner_user_id: string | undefined
  let inviteEmailSent = false

  try {
    const { data: invited, error: inviteErr } = await supabaseAdmin.auth.admin.inviteUserByEmail(
      request.email,
      {
        data: { name: request.owner_name, role: 'owner', store_name: request.store_name },
        redirectTo: 'https://livekaart.com/auth/confirmed',
      }
    )
    if (!inviteErr && invited.user) {
      owner_user_id = invited.user.id
      inviteEmailSent = true
      await supabaseAdmin.from('users').upsert(
        { id: invited.user.id, email: request.email, role: 'owner', name: request.owner_name },
        { onConflict: 'id' }
      )
    } else if (inviteErr) {
      // User already has an account — inviteUserByEmail sends NO email in this
      // case, so we notify them separately below. Find their user id.
      const { data: authList } = await supabaseAdmin.auth.admin.listUsers({ perPage: 1000 })
      const found = authList?.users.find(u => u.email === request.email)
      if (found) {
        owner_user_id = found.id
        // Make sure their role is owner so they land on the store portal.
        await supabaseAdmin.auth.admin.updateUserById(found.id, {
          user_metadata: { ...found.user_metadata, role: 'owner', store_name: request.store_name },
        }).catch(() => {})
      } else {
        const { data: existing } = await supabaseAdmin
          .from('users').select('id').eq('email', request.email).maybeSingle()
        if (existing) owner_user_id = existing.id
      }
    }
  } catch { /* non-fatal — still create the business */ }

  if (!owner_user_id) {
    try { owner_user_id = await getAdminUserId() } catch {}
  }

  // Ensure the app's `users` table has role=owner too — otherwise the API's
  // owner-only endpoints (/businesses/mine, etc.) reject the owner with 403.
  // Match by email to survive any auth/DB id drift (avoids the unique-email
  // conflict an id-based upsert would hit).
  await supabaseAdmin.from('users').update({ role: 'owner' }).eq('email', request.email)

  // Carry over the logo the owner uploaded at signup. Prefer the dedicated
  // logo_url column; fall back to the old "Logo: <url>" description convention.
  let logo_url: string | null = request.logo_url || null
  if (!logo_url && typeof request.description === 'string' && request.description.startsWith('Logo: ')) {
    logo_url = request.description.slice('Logo: '.length).trim() || null
  }

  const insertData: Record<string, unknown> = {
    id:         crypto.randomUUID(),
    name:       request.store_name,
    address:    request.address || null,
    city:       request.city    || null,
    phone:      request.phone   || null,
    website:    request.website || null,
    latitude:   request.latitude  ?? null,
    longitude:  request.longitude ?? null,
    store_type: request.store_type || null,
    logo_url:   logo_url,
    verified:   true,
    created_at: new Date().toISOString(),
  }
  if (owner_user_id) insertData.owner_user_id = owner_user_id

  const { error: bizErr } = await supabaseAdmin.from('businesses').insert(insertData)
  if (bizErr) return NextResponse.json({ error: `Business creation failed: ${bizErr.message}` }, { status: 500 })

  await supabaseAdmin
    .from('store_requests')
    .update({ status: 'approved', admin_notes: admin_notes || null, reviewed_at: new Date().toISOString() })
    .eq('id', params.id)

  // If the owner already had an account, the Supabase invite email never went
  // out — send a Resend approval notification so they know their store is live.
  let approvalEmailSent = false
  if (owner_user_id && !inviteEmailSent) {
    approvalEmailSent = await sendEmail({
      to: request.email,
      subject: `Your store "${request.store_name}" is approved on LiveKaart`,
      html: `
        <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:480px;margin:0 auto;background:#ffffff;">
          <div style="background:#6b1a32;padding:28px 32px;"><p style="margin:0;font-size:22px;font-weight:800;color:#ffffff;letter-spacing:-0.03em;">LiveKaart</p></div>
          <div style="padding:40px 32px;">
            <p style="margin:0 0 8px;font-size:22px;font-weight:700;color:#2c1810;">Your store is approved</p>
            <p style="margin:0 0 24px;font-size:15px;color:#8b6e58;line-height:1.6;"><strong>${request.store_name}</strong> is now live on LiveKaart. Log in to your owner dashboard to post deals and manage your store.</p>
            <a href="https://livekaart.com/login" style="display:inline-block;background:#6b1a32;color:#f0e6d6;padding:14px 28px;border-radius:12px;font-weight:700;text-decoration:none;font-size:15px;">Go to your dashboard</a>
          </div>
          <div style="border-top:1px solid #e8d9c3;padding:20px 32px;background:#fdfaf6;"><p style="margin:0;font-size:12px;color:#b0977e;">LiveKaart · noreply@livekaart.com</p></div>
        </div>`,
    })
  }

  return NextResponse.json({
    status: 'approved',
    invite_sent: inviteEmailSent,
    approval_email_sent: approvalEmailSent,
  })
}
