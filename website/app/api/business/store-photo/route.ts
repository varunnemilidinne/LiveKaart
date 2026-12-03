import { NextRequest, NextResponse } from 'next/server'
import { getBusinessSession } from '@/app/lib/business-auth'
import { supabaseAdmin } from '@/app/lib/supabase-admin'

const BUCKET = 'deal-photos'

export async function GET(req: NextRequest) {
  const session = await getBusinessSession(req)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const prefix = `store-gallery/${session.businessId}/`
  const { data, error } = await supabaseAdmin.storage.from(BUCKET).list(prefix)
  if (error) return NextResponse.json({ photos: [] })

  const photos = (data ?? [])
    .filter(f => f.name !== '.emptyFolderPlaceholder')
    .map(f => {
      const path = `${prefix}${f.name}`
      const { data: { publicUrl } } = supabaseAdmin.storage.from(BUCKET).getPublicUrl(path)
      return { url: publicUrl, path }
    })

  return NextResponse.json({ photos })
}

export async function POST(req: NextRequest) {
  const session = await getBusinessSession(req)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const form = await req.formData()
  const file = form.get('file') as File
  if (!file) return NextResponse.json({ error: 'No file' }, { status: 400 })

  const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg'
  const path = `store-gallery/${session.businessId}/${Date.now()}.${ext}`
  const bytes = await file.arrayBuffer()

  const { error } = await supabaseAdmin.storage
    .from(BUCKET)
    .upload(path, Buffer.from(bytes), { contentType: file.type || 'image/jpeg', upsert: false })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  const { data: { publicUrl } } = supabaseAdmin.storage.from(BUCKET).getPublicUrl(path)
  return NextResponse.json({ url: publicUrl, path })
}

export async function DELETE(req: NextRequest) {
  const session = await getBusinessSession(req)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { path } = await req.json()
  // Security: only allow deleting paths that belong to this business
  if (!path || !path.startsWith(`store-gallery/${session.businessId}/`)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const { error } = await supabaseAdmin.storage.from(BUCKET).remove([path])
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
