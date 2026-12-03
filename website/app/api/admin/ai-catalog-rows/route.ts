import { NextRequest, NextResponse } from 'next/server'
import { isAdminAuthed } from '@/app/lib/admin-auth'
import OpenAI from 'openai'
import { instrumentOpenAI } from '@/app/lib/ops-ai'

const openai = instrumentOpenAI(new OpenAI({ apiKey: process.env.OPENAI_API_KEY }), '/api/admin/ai-catalog-rows')

const CATALOG_CATEGORIES = [
  'Rice & Grains', 'Dal & Lentils', 'Spices', 'Flours', 'Oils & Ghee',
  'Snacks', 'Frozen', 'Beverages', 'Dairy', 'Fresh Produce',
  'Pooja Items', 'Household', 'Meat & Seafood', 'Pickles & Condiments',
  'Sweets & Desserts', 'Bread & Bakery', 'Canned & Jarred', 'Baby & Kids',
  'Personal Care', 'Utensils & Cookware', 'Other',
]

const PROMPT = `You are extracting a product catalog from a document, spreadsheet, or image.

Extract EVERY product listed. For each product return EXACTLY these fields:
- name: product name (without brand, without size/weight)
- brand: brand name if shown (empty string if not shown)
- category: pick the closest from [${CATALOG_CATEGORIES.join(', ')}]
- unit: size or weight like "10 lb", "500g", "1 L", "12 oz" — empty string if not shown
- price: numeric price as a number, 0 if not visible

Return ONLY a valid JSON array, no markdown fences, no extra text:
[{"name":"...","brand":"...","category":"...","unit":"...","price":0.00}]

If you cannot extract any products, return [].`

const VALID_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'] as const
type ValidImageType = typeof VALID_IMAGE_TYPES[number]

export async function POST(req: NextRequest) {
  if (!await isAdminAuthed(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    const form = await req.formData()
    const file = form.get('file') as File
    if (!file) return NextResponse.json({ error: 'No file provided' }, { status: 400 })

    const bytes = await file.arrayBuffer()
    const base64 = Buffer.from(bytes).toString('base64')
    const mimeType = file.type || 'application/octet-stream'

    let rawText = ''

    if (mimeType.startsWith('image/')) {
      const mediaType: ValidImageType = VALID_IMAGE_TYPES.includes(mimeType as ValidImageType)
        ? (mimeType as ValidImageType)
        : 'image/jpeg'

      const res = await openai.chat.completions.create({
        model: 'gpt-4o',
        max_tokens: 4096,
        messages: [{
          role: 'user',
          content: [
            { type: 'text', text: PROMPT },
            { type: 'image_url', image_url: { url: `data:${mediaType};base64,${base64}`, detail: 'high' } },
          ],
        }],
      })
      rawText = res.choices[0]?.message?.content ?? ''

    } else if (mimeType === 'application/pdf') {
      const res = await (openai as any).responses.create({
        model: 'gpt-4o-mini',
        input: [{
          role: 'user',
          content: [
            { type: 'input_text', text: PROMPT },
            { type: 'input_file', filename: file.name, file_data: `data:application/pdf;base64,${base64}` },
          ],
        }],
      })
      rawText = res.output_text ?? ''

    } else {
      // CSV, TSV, TXT, XLSX-as-text
      const text = Buffer.from(bytes).toString('utf-8')
      const res = await openai.chat.completions.create({
        model: 'gpt-4o-mini',
        max_tokens: 4096,
        messages: [{
          role: 'user',
          content: `${PROMPT}\n\nFile contents:\n${text.slice(0, 16000)}`,
        }],
      })
      rawText = res.choices[0]?.message?.content ?? ''
    }

    const clean = rawText.replace(/```json\n?|\n?```/g, '').trim()
    let parsed: any[] = []
    try {
      parsed = JSON.parse(clean)
      if (!Array.isArray(parsed)) parsed = []
    } catch {
      parsed = []
    }

    const rows = parsed.map((p: any) => ({
      name:     String(p.name     || '').trim(),
      brand:    String(p.brand    || '').trim(),
      category: String(p.category || 'Other').trim(),
      unit:     String(p.unit     || '').trim(),
      price:    p.price != null ? String(p.price) : '',
    })).filter((r: any) => r.name)

    return NextResponse.json({ rows })
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'AI extraction failed' }, { status: 500 })
  }
}
