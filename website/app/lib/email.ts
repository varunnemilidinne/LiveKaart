import { Resend } from 'resend'

const resend = new Resend(process.env.RESEND_API_KEY)

export async function sendEmail({ to, subject, html }: { to: string; subject: string; html: string }) {
  if (!process.env.RESEND_API_KEY) {
    console.log('[email] RESEND_API_KEY not set — skipping email to', to, '|', subject)
    return true
  }
  const { error } = await resend.emails.send({
    from: 'LiveKaart <noreply@livekaart.com>',
    to,
    subject,
    html,
  })
  if (error) console.error('[email] failed:', error)
  return !error
}
