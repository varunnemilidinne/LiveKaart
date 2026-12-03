import { NextRequest, NextResponse } from 'next/server'
import { isAdminAuthed } from '@/app/lib/admin-auth'
import { supabaseAdmin } from '@/app/lib/supabase-admin'

export async function POST(req: NextRequest) {
  if (!await isAdminAuthed(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const form = await req.formData()
  const file = form.get('file') as File
  const bucket = (form.get('bucket') as string) || 'livekaart-public'
  if (!file) return NextResponse.json({ error: 'No file' }, { status: 400 })

  // Ensure bucket exists
  const { data: buckets } = await supabaseAdmin.storage.listBuckets()
  if (!buckets?.find(b => b.name === bucket)) {
    await supabaseAdmin.storage.createBucket(bucket, { public: true })
  }

  const folder = (form.get('folder') as string) || 'misc'
  const ext = file.name.split('.').pop()
  const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`
  const bytes = await file.arrayBuffer()

  const { error } = await supabaseAdmin.storage
    .from(bucket)
    .upload(path, bytes, { contentType: file.type, upsert: false })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  const { data: { publicUrl } } = supabaseAdmin.storage.from(bucket).getPublicUrl(path)
  return NextResponse.json({ url: publicUrl })
}
