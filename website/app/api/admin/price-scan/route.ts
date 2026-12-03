import { NextRequest, NextResponse } from 'next/server'
import { isAdminAuthed } from '@/app/lib/admin-auth'
import { supabaseAdmin } from '@/app/lib/supabase-admin'
import Anthropic from '@anthropic-ai/sdk'
import { instrumentAnthropic } from '@/app/lib/ops-ai'

const anthropic = instrumentAnthropic(new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY }), '/api/admin/price-scan')

// Fuzzy match score between extracted name and a product name
function matchScore(extracted: string, product: string): number {
  const a = extracted.toLowerCase().replace(/[^a-z0-9\s]/g, '').trim()
  const b = product.toLowerCase().replace(/[^a-z0-9\s]/g, '').trim()
  if (a === b) return 1
  if (b.includes(a) || a.includes(b)) return 0.9
  const words = a.split(/\s+/).filter(w => w.length > 2)
  if (words.length === 0) return 0
  const matched = words.filter(w => b.includes(w)).length
  return matched / Math.max(words.length, 1)
}

export async function POST(req: NextRequest) {
  if (!await isAdminAuthed(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    const { image_base64, image_type, store_id } = await req.json()
    if (!image_base64 || !store_id) {
      return NextResponse.json({ error: 'image_base64 and store_id required' }, { status: 400 })
    }

    // Fetch current products for this store
    const { data: products, error: prodErr } = await supabaseAdmin
      .from('products')
      .select('id, name, price, category')
      .eq('business_id', store_id)
      .neq('name', '__cover__')
      .eq('in_stock', true)

    if (prodErr) return NextResponse.json({ error: prodErr.message }, { status: 500 })

    // Call Claude vision to extract prices from the image
    const mediaType = (image_type || 'image/jpeg') as 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif'
    const message = await anthropic.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 2048,
      messages: [{
        role: 'user',
        content: [
          {
            type: 'image',
            source: { type: 'base64', media_type: mediaType, data: image_base64 },
          },
          {
            type: 'text',
            text: `This is a store price list or product board. Extract every product name and price you can read.

Return ONLY a valid JSON array with no other text, markdown, or explanation:
[{"name": "product name exactly as written", "price": 3.99}, ...]

Rules:
- price must be a number only (no $ sign, no /lb suffix)
- if price shows per lb or per kg, use that unit price as-is
- skip any item where the price is unclear or unreadable
- include all items you can clearly read`,
          },
        ],
      }],
    })

    // Parse Claude's response
    let extracted: { name: string; price: number }[] = []
    const text = message.content[0].type === 'text' ? message.content[0].text : ''
    const jsonMatch = text.match(/\[[\s\S]*?\]/)
    if (jsonMatch) {
      try { extracted = JSON.parse(jsonMatch[0]) } catch { extracted = [] }
    }

    if (extracted.length === 0) {
      return NextResponse.json({ error: 'Could not read any prices from this image. Try a clearer photo.' }, { status: 422 })
    }

    // Match each extracted item to existing products
    const results = extracted.map(item => {
      let bestMatch: any = null
      let bestScore = 0

      for (const product of (products || [])) {
        const score = matchScore(item.name, product.name)
        if (score > bestScore && score >= 0.35) {
          bestScore = score
          bestMatch = product
        }
      }

      return {
        extracted_name: item.name,
        new_price: Number(item.price),
        matched_product_id:   bestMatch?.id   ?? null,
        matched_product_name: bestMatch?.name ?? null,
        current_price:        bestMatch ? Number(bestMatch.price) : null,
        category:             bestMatch?.category ?? null,
        match_confidence:     Math.round(bestScore * 100),
      }
    })

    return NextResponse.json({ results, total_products: (products || []).length })
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Price scan failed' }, { status: 500 })
  }
}
