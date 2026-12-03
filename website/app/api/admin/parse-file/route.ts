import { NextRequest, NextResponse } from 'next/server'
import { isAdminAuthed } from '@/app/lib/admin-auth'
import OpenAI from 'openai'
import { instrumentOpenAI } from '@/app/lib/ops-ai'

const openai = instrumentOpenAI(new OpenAI({ apiKey: process.env.OPENAI_API_KEY }), '/api/admin/parse-file')

const CATEGORIES_BY_STORE_TYPE: Record<string, string[]> = {
  bakery:       ['Sweets', 'Mithai', 'Bakery', 'Savories', 'Beverages', 'Gift Boxes', 'Seasonal'],
  halal_butcher:['Lamb', 'Chicken', 'Beef', 'Goat', 'Seafood', 'Marinated', 'Other'],
  restaurant:   ['Starters', 'Mains', 'Bread', 'Desserts', 'Beverages', 'Combos'],
  home_based:   ['Homemade', 'Sweets', 'Savories', 'Pickles', 'Frozen', 'Catering'],
  mobile:       ["Today's Specials", 'Produce', 'Dairy', 'Spices'],
  grocery:      ['Produce', 'Dairy', 'Meat', 'Frozen', 'Bakery', 'Snacks', 'Beverages', 'Spices', 'Rice & Grains', 'Lentils', 'Oils', 'Household', 'Other'],
}
const DEFAULT_CATEGORIES = ['Produce', 'Dairy', 'Meat', 'Frozen', 'Bakery', 'Snacks', 'Beverages', 'Spices', 'Other']

const VALID_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'] as const
type ValidImageType = typeof VALID_IMAGE_TYPES[number]

export async function POST(req: NextRequest) {
  if (!await isAdminAuthed(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const form = await req.formData()
  const file = form.get('file') as File
  const storeType = (form.get('store_type') as string) || ''

  if (!file) return NextResponse.json({ error: 'No file provided' }, { status: 400 })

  const categories = CATEGORIES_BY_STORE_TYPE[storeType] ?? DEFAULT_CATEGORIES
  const bytes = await file.arrayBuffer()
  const base64 = Buffer.from(bytes).toString('base64')
  const mimeType = file.type || 'application/octet-stream'

  const extractionPrompt = `You are extracting product listings from a store document.
Store type: ${storeType || 'general store'}
Categories to use: ${categories.join(', ')}

Extract ALL products or items with their prices. For each item return:
- title: the product name and variant (without repeating brand or weight if extracted separately)
- price: numeric price (null if not shown)
- category: one of [${categories.join(', ')}] — pick closest match
- brand: brand/manufacturer name if visible (e.g. "Laxmi", "Deep", "Vadilal"; null if absent)
- unit: ALL quantity info printed, combined with " · " if several kinds — piece/pack counts, net weight,
  volume. Examples: "10 pieces · 250 g (8.82 oz)", "4 lb", "12 pack · 1.2 kg", "500 ml" (null if absent)
- description: any other useful info (empty string if none)

Return ONLY a valid JSON array, no markdown, no extra text:
[{"title":"...","price":9.99,"category":"...","brand":"...","unit":"...","description":"..."}]

If nothing found, return [].`

  try {
    let rawText = ''

    if (mimeType.startsWith('image/')) {
      const mediaType: ValidImageType = VALID_IMAGE_TYPES.includes(mimeType as ValidImageType)
        ? (mimeType as ValidImageType)
        : 'image/jpeg'

      const res = await openai.chat.completions.create({
        model: 'gpt-4o-mini',
        max_tokens: 2048,
        messages: [{
          role: 'user',
          content: [
            { type: 'text', text: extractionPrompt },
            { type: 'image_url', image_url: { url: `data:${mediaType};base64,${base64}`, detail: 'high' } },
          ],
        }],
      })
      rawText = res.choices[0]?.message?.content ?? ''

    } else if (mimeType === 'application/pdf') {
      // Use OpenAI Responses API which natively supports PDF files
      const res = await (openai as any).responses.create({
        model: 'gpt-4o-mini',
        input: [{
          role: 'user',
          content: [
            { type: 'input_text', text: extractionPrompt },
            { type: 'input_file', filename: file.name, file_data: `data:application/pdf;base64,${base64}` },
          ],
        }],
      })
      rawText = res.output_text ?? ''

    } else {
      // Text-based files: CSV, TXT, JSON, etc.
      const text = Buffer.from(bytes).toString('utf-8')
      const res = await openai.chat.completions.create({
        model: 'gpt-4o-mini',
        max_tokens: 2048,
        messages: [{
          role: 'user',
          content: `${extractionPrompt}\n\nFile contents:\n${text.slice(0, 12000)}`,
        }],
      })
      rawText = res.choices[0]?.message?.content ?? ''
    }

    const clean = rawText.replace(/```json\n?|\n?```/g, '').trim()
    let products: any[] = []
    try { products = JSON.parse(clean); if (!Array.isArray(products)) products = [] }
    catch { products = [] }

    return NextResponse.json({
      products: products.map((p: any, i: number) => ({
        _id:         i,
        _keep:       true,
        title:       String(p.title || ''),
        price:       p.price != null ? String(p.price) : '',
        category:    String(p.category || categories[0] || 'Other'),
        brand:       p.brand ? String(p.brand) : '',
        unit:        p.unit ? String(p.unit) : '',
        description: String(p.description || ''),
        expiry_date: '',
      })),
      file_name: file.name,
      file_type: mimeType.startsWith('image/') ? 'image' : mimeType === 'application/pdf' ? 'pdf' : 'text',
      categories,
    })
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'AI parsing failed' }, { status: 500 })
  }
}
