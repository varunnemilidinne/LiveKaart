import { NextRequest, NextResponse } from 'next/server'
import { isAdminAuthed } from '@/app/lib/admin-auth'
import { logAgentRun } from '@/app/lib/agent-logger'
import OpenAI from 'openai'
import { instrumentOpenAI } from '@/app/lib/ops-ai'

const openai = instrumentOpenAI(new OpenAI({ apiKey: process.env.OPENAI_API_KEY }), '/api/admin/ai-product-fill')

const CATEGORIES = [
  'Rice & Grains', 'Dal & Lentils', 'Spices', 'Flours', 'Oils & Ghee',
  'Snacks', 'Frozen', 'Beverages', 'Dairy', 'Fresh Produce',
  'Pooja Items', 'Household', 'Meat & Seafood', 'Pickles & Condiments',
  'Sweets & Desserts', 'Bread & Bakery', 'Canned & Jarred', 'Baby & Kids',
  'Personal Care', 'Utensils & Cookware',
]

export async function POST(req: NextRequest) {
  if (!await isAdminAuthed(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { imageUrl } = await req.json()
  if (!imageUrl) return NextResponse.json({ error: 'imageUrl required' }, { status: 400 })

  const started_at = new Date()

  try {
    const response = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [{
        role: 'user',
        content: [
          {
            type: 'text',
            text: `Analyze this Indian/South Asian grocery product image and extract product details.
Return ONLY a valid JSON object with exactly these fields:
{
  "name": "full product name as shown on label",
  "brand": "brand name (empty string if not visible)",
  "category": "one of: ${CATEGORIES.join(' | ')}",
  "unit": "size or weight like 2 lb, 500g, 1L, 30 pc (empty string if not visible)",
  "price": 0
}
No markdown, no extra text, just the JSON.`,
          },
          {
            type: 'image_url',
            image_url: { url: imageUrl, detail: 'low' },
          },
        ],
      }],
      max_tokens: 300,
    })

    const duration_ms = Date.now() - started_at.getTime()
    const raw = response.choices[0].message.content ?? '{}'
    const clean = raw.replace(/```json\n?|\n?```/g, '').trim()

    try {
      const data = JSON.parse(clean)
      const result = {
        name:     String(data.name     ?? ''),
        brand:    String(data.brand    ?? ''),
        category: String(data.category ?? ''),
        unit:     String(data.unit     ?? ''),
        price:    Number(data.price    ?? 0),
      }
      const fieldsFilledCount = Object.values(result).filter(v => v !== '' && v !== 0).length

      logAgentRun({
        agent_name: 'ai_product_fill',
        started_at,
        duration_ms,
        status: 'success',
        input_count: 1,
        output_count: fieldsFilledCount,
        layer: 1,
      })

      return NextResponse.json(result)
    } catch {
      logAgentRun({ agent_name: 'ai_product_fill', started_at, duration_ms, status: 'error', input_count: 1, output_count: 0, error_message: 'JSON parse failed' })
      return NextResponse.json({ name: '', brand: '', category: '', unit: '', price: 0 })
    }
  } catch (e: any) {
    const duration_ms = Date.now() - started_at.getTime()
    logAgentRun({ agent_name: 'ai_product_fill', started_at, duration_ms, status: 'error', input_count: 1, output_count: 0, error_message: e.message })
    return NextResponse.json({ error: 'AI call failed' }, { status: 500 })
  }
}
