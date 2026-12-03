import { NextRequest, NextResponse } from 'next/server'

async function imageExists(url: string): Promise<boolean> {
  try {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 3000)
    // Use Range header to download only 1 byte — HEAD is unreliable on OFV CDN
    const res = await fetch(url, {
      method: 'GET',
      headers: { Range: 'bytes=0-0' },
      signal: ctrl.signal,
    })
    clearTimeout(timer)
    // 200 or 206 (partial content) both mean image exists
    return res.status === 200 || res.status === 206
  } catch {
    return false
  }
}

export async function GET(req: NextRequest) {
  const query = req.nextUrl.searchParams.get('q')
  if (!query) return NextResponse.json({ url: null })

  try {
    const apiUrl = `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(query)}&search_simple=1&action=process&json=1&page_size=8&fields=product_name,image_front_url,image_url,brands`
    const res = await fetch(apiUrl, {
      headers: { 'User-Agent': 'LiveKaart/1.0 (https://livekaart.com)' },
      next: { revalidate: 86400 },
    })

    if (!res.ok) return NextResponse.json({ url: null })
    const data = await res.json()

    const products: any[] = data.products ?? []

    for (const p of products) {
      const candidate = p.image_front_url ?? p.image_url
      if (!candidate) continue
      const ok = await imageExists(candidate)
      if (ok) {
        return NextResponse.json({ url: candidate, name: p.product_name, brand: p.brands })
      }
    }

    return NextResponse.json({ url: null })
  } catch {
    return NextResponse.json({ url: null })
  }
}
