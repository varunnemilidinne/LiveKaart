'use client'
import { useState } from 'react'
import { supabase } from '../lib/supabase'

export default function DeleteAccountPage() {
  const [step, setStep] = useState<'confirm' | 'deleted' | 'error'>('confirm')
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  async function handleDelete() {
    setLoading(true)
    setErrorMsg('')
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) {
        // Not logged in — send email request instead
        window.location.href = 'mailto:support@livekaart.com?subject=Account%20Deletion%20Request&body=Please%20delete%20my%20LiveKaart%20account%20and%20all%20associated%20data.'
        return
      }
      const res = await fetch('/api/account/delete', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ userId: session.user.id }),
      })
      if (!res.ok) throw new Error(await res.text())
      await supabase.auth.signOut()
      setStep('deleted')
    } catch (e: unknown) {
      setErrorMsg(e instanceof Error ? e.message : 'Something went wrong.')
      setStep('error')
    } finally {
      setLoading(false)
    }
  }

  if (step === 'deleted') {
    return (
      <main className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
        <div className="max-w-md w-full bg-white rounded-2xl shadow p-8 text-center">
          <h1 className="text-2xl font-bold text-gray-900 mb-3">Account deleted</h1>
          <p className="text-gray-600 mb-6">
            Your account and personal data have been permanently removed from LiveKaart.
          </p>
          <a href="/" className="text-green-600 underline text-sm">Return to home</a>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
      <div className="max-w-md w-full bg-white rounded-2xl shadow p-8">
        <h1 className="text-2xl font-bold text-gray-900 mb-2">Delete your account</h1>
        <p className="text-gray-600 text-sm mb-6">
          Deleting your account will permanently remove all your data from LiveKaart,
          including your saved cart, deal history, and profile information.
          This action cannot be undone.
        </p>

        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 mb-6 text-sm text-amber-800">
          If you are not logged in, clicking the button below will open an email
          to <strong>support@livekaart.com</strong> with a pre-filled deletion request.
          We will process your request within 30 days.
        </div>

        {step === 'error' && (
          <p className="text-red-600 text-sm mb-4">{errorMsg}</p>
        )}

        <button
          onClick={handleDelete}
          disabled={loading}
          className="w-full bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-semibold py-3 rounded-xl transition"
        >
          {loading ? 'Deleting...' : 'Permanently delete my account'}
        </button>

        <a href="/" className="block text-center text-sm text-gray-500 mt-4 hover:underline">
          Cancel
        </a>
      </div>
    </main>
  )
}
