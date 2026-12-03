import { NextRequest, NextResponse } from 'next/server'
import { getBusinessSession } from '@/app/lib/business-auth'
import { supabaseAdmin } from '@/app/lib/supabase-admin'
import OpenAI from 'openai'
import { instrumentOpenAI } from '@/app/lib/ops-ai'

const openai = instrumentOpenAI(new OpenAI({ apiKey: process.env.OPENAI_API_KEY }), '/api/business/parse-file')

const CATEGORIES_BY_STORE_TYPE: Record<string, string[]> = {
  bakery:        ['Sweets', 'Mithai', 'Bakery', 'Savories', 'Beverages', 'Gift Boxes', 'Seasonal'],
  halal_butcher: ['Lamb', 'Chicken', 'Beef', 'Goat', 'Seafood', 'Marinated', 'Other'],
  restaurant:    ['Starters', 'Mains', 'Bread', 'Desserts', 'Beverages', 'Combos'],
  home_based:    ['Homemade', 'Sweets', 'Savories', 'Pickles', 'Frozen', 'Catering'],
  mobile:        ["Today's Specials", 'Produce', 'Dairy', 'Spices'],
  grocery:       ['Produce', 'Dairy', 'Meat', 'Frozen', 'Bakery', 'Snacks', 'Beverages', 'Spices', 'Rice & Grains', 'Lentils', 'Oils', 'Household', 'Other'],
}
const DEFAULT_CATEGORIES = ['Produce', 'Dairy', 'Meat', 'Frozen', 'Bakery', 'Snacks', 'Beverages', 'Spices', 'Other']
const VALID_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'] as const
type ValidImageType = typeof VALID_IMAGE_TYPES[number]

// Snap any extracted category (from CSV, photo, or PDF) to a valid one for the
// store type — fixes wrong/misspelled categories deterministically (Diary→Dairy).
function levenshtein(a: string, b: string): number {
  const dp = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0]; dp[0] = i
    for (let j = 1; j <= b.length; j++) {
      const t = dp[j]; dp[j] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[j], dp[j - 1]); prev = t
    }
  }
  return dp[b.length]
}
function titleCase(s: string): string {
  return s.trim().replace(/\s+/g, ' ').split(' ')
    .map(w => (w ? w[0].toUpperCase() + w.slice(1) : w)).join(' ')
}
function snapCategory(raw: string, categories: string[]): string {
  const r = (raw || '').trim().toLowerCase()
  const fallback = categories.includes('Other') ? 'Other' : (categories[0] || 'Other')
  if (!r) return fallback
  let m = categories.find(c => c.toLowerCase() === r)                                   // exact
  if (m) return m
  m = categories.find(c => { const cl = c.toLowerCase(); return cl.includes(r) || r.includes(cl) })  // contains
  if (m) return m
  let best = '', bestD = 99                                                              // fuzzy typo-fix only
  for (const c of categories) { const d = levenshtein(r, c.toLowerCase()); if (d < bestD) { bestD = d; best = c } }
  if (bestD <= 2 && best) return best              // close typo (Diary->Dairy) -> snap to existing
  return titleCase(raw)                            // genuinely new category -> keep it as-is
}

// Deterministic CSV parser — handles quoted fields with commas/newlines.
function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = [], field = '', inQuotes = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (inQuotes) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++ } else inQuotes = false }
      else field += c
    } else if (c === '"') inQuotes = true
    else if (c === ',') { row.push(field); field = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(field); field = ''
      if (row.some(f => f.trim())) rows.push(row)
      row = []
    } else field += c
  }
  if (field !== '' || row.length) { row.push(field); if (row.some(f => f.trim())) rows.push(row) }
  return rows
}

export async function POST(req: NextRequest) {
  const session = await getBusinessSession(req)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  // Get store_type from the business record
  const { data: biz } = await supabaseAdmin
    .from('businesses').select('store_type').eq('id', session.businessId).single()
  const storeType = biz?.store_type ?? ''

  const categories = CATEGORIES_BY_STORE_TYPE[storeType] ?? DEFAULT_CATEGORIES

  // Two entry points: the web portal POSTs multipart FormData with a File; the
  // mobile app POSTs JSON { image_base64, image_type } because React Native can't
  // reliably send a multipart file part.
  let base64: string
  let mimeType: string
  let fileName = 'pricelist'
  let bytes: ArrayBuffer | null = null

  if ((req.headers.get('content-type') || '').includes('application/json')) {
    const body = await req.json().catch(() => null)
    if (!body?.image_base64) return NextResponse.json({ error: 'No image provided' }, { status: 400 })
    base64 = String(body.image_base64)
    mimeType = String(body.image_type || 'image/jpeg')
    fileName = `pricelist.${mimeType.includes('png') ? 'png' : 'jpg'}`
  } else {
    const form = await req.formData()
    const file = form.get('file') as File
    if (!file) return NextResponse.json({ error: 'No file provided' }, { status: 400 })
    bytes = await file.arrayBuffer()
    base64 = Buffer.from(bytes).toString('base64')
    mimeType = file.type || 'application/octet-stream'
    fileName = file.name
  }

  // A structured CSV is parsed deterministically — no AI, so it's 100% accurate.
  if (bytes && (/\.csv$/i.test(fileName) || mimeType.includes('csv'))) {
    const rows = parseCsv(Buffer.from(bytes).toString('utf-8'))
    if (rows.length >= 2) {
      const header = rows[0].map(h => h.trim().toLowerCase())
      const idx = (names: string[]) => header.findIndex(h => names.includes(h))
      const iName = idx(['name', 'title', 'product', 'item'])
      const iPrice = idx(['price', 'cost', 'amount'])
      const iCat = idx(['category', 'cat', 'type'])
      const iBrand = idx(['brand', 'make'])
      const iUnit = idx(['unit', 'size', 'weight', 'qty', 'quantity'])
      const iDesc = idx(['description', 'desc', 'notes'])
      const defaultExpiry = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]
      const products = rows.slice(1)
        .filter(r => iName >= 0 && (r[iName] || '').trim())
        .map((r, i) => ({
          _id: i, _keep: true,
          title:       (r[iName] || '').trim(),
          price:       iPrice >= 0 ? (r[iPrice] || '').replace(/[^0-9.]/g, '') : '',
          category:    snapCategory(iCat >= 0 ? (r[iCat] || '') : '', categories),
          brand:       iBrand >= 0 ? (r[iBrand] || '').trim() : '',
          unit:        iUnit >= 0 ? (r[iUnit] || '').trim() : '',
          description: iDesc >= 0 ? (r[iDesc] || '').trim() : '',
          expiry_date: defaultExpiry,
        }))
      return NextResponse.json({ products, file_name: fileName, categories, source: 'csv' })
    }
  }

  const extractionPrompt = `You are a precise data extractor reading a store price list or product document.
Store type: ${storeType || 'general store'}
Valid categories: ${categories.join(', ')}

CRITICAL RULES — read every single row without skipping any:
1. Go through the document top to bottom, line by line or row by row.
2. Extract EVERY product/item you see — do not stop early, do not skip any row.
3. Count how many items you find before returning, and make sure your array has that exact count.
4. For each item extract:
   - title: the product name and variant (without repeating brand or weight if extracted separately)
   - price: the numeric sale/store price (use the rightmost or highlighted price if multiple; null if absent)
   - category: closest match from [${categories.join(', ')}]
   - brand: the brand/manufacturer name if visible (e.g. "Laxmi", "Deep", "Vadilal"; null if absent)
   - unit: ALL quantity info printed for the item, combined with " · " if there are several kinds —
     piece/pack counts, net weight, and volume. Examples: "10 pieces · 250 g (8.82 oz)",
     "4 lb", "10.58 OZ (300 g)", "12 pack · 1.2 kg", "500 ml", "6 ct". Copy numbers exactly as printed (null if absent)
   - description: any other useful info not captured above (empty string otherwise)

Return ONLY a raw JSON array — no markdown fences, no explanation, nothing else:
[{"title":"...","price":9.99,"category":"...","brand":"...","unit":"...","description":"..."},...]

If the document is empty or unreadable, return [].`

  try {
    let rawText = ''

    if (mimeType.startsWith('image/')) {
      const mediaType: ValidImageType = VALID_IMAGE_TYPES.includes(mimeType as ValidImageType)
        ? (mimeType as ValidImageType) : 'image/jpeg'
      const res = await openai.chat.completions.create({
        model: 'gpt-4o', max_tokens: 4096,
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
      const res = await (openai as any).responses.create({
        model: 'gpt-4o',
        input: [{
          role: 'user',
          content: [
            { type: 'input_text', text: extractionPrompt },
            { type: 'input_file', filename: fileName, file_data: `data:application/pdf;base64,${base64}` },
          ],
        }],
      })
      rawText = res.output_text ?? ''
    } else {
      const text = bytes ? Buffer.from(bytes).toString('utf-8') : ''
      const res = await openai.chat.completions.create({
        model: 'gpt-4o', max_tokens: 4096,
        messages: [{ role: 'user', content: `${extractionPrompt}\n\nDocument contents:\n${text.slice(0, 20000)}` }],
      })
      rawText = res.choices[0]?.message?.content ?? ''
    }

    const clean = rawText.replace(/```json\n?|\n?```/g, '').trim()
    let products: any[] = []
    try { products = JSON.parse(clean); if (!Array.isArray(products)) products = [] } catch { products = [] }

    const defaultExpiry = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]

    return NextResponse.json({
      products: products.map((p: any, i: number) => ({
        _id: i, _keep: true,
        title:       String(p.title || ''),
        price:       p.price != null ? String(p.price) : '',
        category:    snapCategory(String(p.category || ''), categories),
        brand:       p.brand ? String(p.brand) : '',
        unit:        p.unit ? String(p.unit) : '',
        description: String(p.description || ''),
        expiry_date: defaultExpiry,
      })),
      file_name: fileName,
      categories,
    })
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'AI parsing failed' }, { status: 500 })
  }
}
