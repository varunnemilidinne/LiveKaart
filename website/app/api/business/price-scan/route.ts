import { NextRequest, NextResponse } from 'next/server'
import { getBusinessSession } from '@/app/lib/business-auth'
import { supabaseAdmin } from '@/app/lib/supabase-admin'
import OpenAI from 'openai'
import { instrumentOpenAI } from '@/app/lib/ops-ai'

const openai = instrumentOpenAI(new OpenAI({ apiKey: process.env.OPENAI_API_KEY }), '/api/business/price-scan')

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
  const session = await getBusinessSession(req)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    const { image_base64, image_type } = await req.json()
    if (!image_base64) return NextResponse.json({ error: 'image_base64 required' }, { status: 400 })

    const { data: products, error: prodErr } = await supabaseAdmin
      .from('products')
      .select('id, name, price, category')
      .eq('business_id', session.businessId)
      .neq('name', '__cover__')
      .eq('in_stock', true)

    if (prodErr) return NextResponse.json({ error: prodErr.message }, { status: 500 })

    // Use the same OpenAI vision model the (working) catalog import uses.
    const mediaType = image_type || 'image/jpeg'
    const b64 = String(image_base64).replace(/^data:[^,]+,/, '')

    const res = await openai.chat.completions.create({
      model: 'gpt-4o',
      max_tokens: 2048,
      messages: [{
        role: 'user',
        content: [
          {
            type: 'text',
            text: `This is a store price list or product board. Extract every product name and price you can read.\n\nReturn ONLY a valid JSON array with no other text, markdown, or explanation:\n[{"name": "product name exactly as written", "price": 3.99}, ...]\n\nRules:\n- price must be a number only (no $ sign, no /lb suffix)\n- if price shows per lb or per kg, use that unit price as-is\n- skip any item where the price is unclear or unreadable\n- include all items you can clearly read`,
          },
          { type: 'image_url', image_url: { url: `data:${mediaType};base64,${b64}` } },
        ],
      }],
    })

    const text = res.choices[0]?.message?.content ?? ''
    let extracted: { name: string; price: number }[] = []
    const jsonMatch = text.match(/\[[\s\S]*?\]/)
    if (jsonMatch) { try { extracted = JSON.parse(jsonMatch[0]) } catch { extracted = [] } }

    if (extracted.length === 0) {
      return NextResponse.json({ error: 'Could not read any prices from this image. Try a clearer photo.' }, { status: 422 })
    }

    const results = extracted.map(item => {
      let bestMatch: any = null; let bestScore = 0
      for (const product of (products || [])) {
        const score = matchScore(item.name, product.name)
        if (score > bestScore && score >= 0.35) { bestScore = score; bestMatch = product }
      }
      return {
        extracted_name: item.name, new_price: Number(item.price),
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
