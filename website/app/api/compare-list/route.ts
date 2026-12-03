import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/app/lib/supabase-admin'

// Always read fresh data — shopper pages must reflect owner updates immediately
export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'

function normalize(s: string): string {
  return s.toLowerCase()
    .replace(/\d+(\.\d+)?\s*(lb|kg|g|oz|ml|l|pk|pack|bunch|unit|units)\b/gi, '')
    .replace(/[^a-z\s]/g, '').replace(/\s+/g, ' ').trim()
}

// Levenshtein distance for fuzzy matching
function levenshtein(a: string, b: string): number {
  const m = a.length, n = b.length
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j)
  for (let i = 1; i <= m; i++) {
    let prev = dp[0]; dp[0] = i
    for (let j = 1; j <= n; j++) {
      const tmp = dp[j]
      dp[j] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[j], dp[j - 1])
      prev = tmp
    }
  }
  return dp[n]
}

// Soundex phonetic code — "baismatic" and "basmati" share same code
function soundex(s: string): string {
  const map: Record<string, string> = {
    b:'1',f:'1',p:'1',v:'1', c:'2',g:'2',j:'2',k:'2',q:'2',s:'2',x:'2',z:'2',
    d:'3',t:'3', l:'4', m:'5',n:'5', r:'6',
  }
  const str = s.replace(/[^a-z]/g, '')
  if (!str) return ''
  let code = str[0].toUpperCase(), prev = map[str[0]] ?? '0'
  for (let i = 1; i < str.length && code.length < 4; i++) {
    const c = map[str[i]] ?? '0'
    if (c !== '0' && c !== prev) code += c
    prev = c === '0' ? prev : c
  }
  return code.padEnd(4, '0')
}

// Synonym map: Indian names ↔ English names
const SYNONYMS: Record<string, string[]> = {
  aloo: ['potato', 'potatoes'], potato: ['aloo'], potatoes: ['aloo'],
  gobi: ['cauliflower'], cauliflower: ['gobi'],
  matar: ['peas', 'green peas'], peas: ['matar'],
  palak: ['spinach'], spinach: ['palak'],
  methi: ['fenugreek', 'fenugreek leaves'], fenugreek: ['methi'],
  jeera: ['cumin', 'cumin seeds'], cumin: ['jeera'],
  haldi: ['turmeric'], turmeric: ['haldi'],
  mirchi: ['chili', 'chilli', 'chile', 'pepper'], chili: ['mirchi'], chilli: ['mirchi'],
  dhaniya: ['coriander', 'cilantro'], coriander: ['dhaniya'], cilantro: ['dhaniya'],
  adrak: ['ginger'], ginger: ['adrak'],
  lehsun: ['garlic'], garlic: ['lehsun'],
  pyaz: ['onion', 'onions'], onion: ['pyaz'], onions: ['pyaz'],
  tamatar: ['tomato', 'tomatoes'], tomato: ['tamatar'], tomatoes: ['tamatar'],
  chana: ['chickpea', 'chickpeas', 'garbanzo'], chickpea: ['chana'], chickpeas: ['chana'],
  moong: ['mung', 'mung bean', 'green gram'], mung: ['moong'],
  urad: ['black gram', 'black lentil', 'black dal'],
  toor: ['pigeon pea', 'arhar', 'toor dal'],
  masoor: ['red lentil', 'red lentils', 'masoor dal'],
  rajma: ['kidney bean', 'kidney beans'], kidney: ['rajma'],
  atta: ['wheat flour', 'whole wheat flour'], wheat: ['atta'],
  maida: ['all purpose flour', 'white flour', 'plain flour'],
  besan: ['chickpea flour', 'gram flour'], gram: ['besan'],
  ghee: ['clarified butter'], butter: ['ghee'],
  chawal: ['rice'], rice: ['chawal'],
  bhindi: ['okra', 'ladies finger'], okra: ['bhindi'],
  karela: ['bitter gourd', 'bitter melon'],
  lauki: ['bottle gourd', 'calabash'],
  dal: ['lentil', 'lentils', 'dal'], lentil: ['dal'], lentils: ['dal'],
  paneer: ['cottage cheese', 'indian cheese'],
  imli: ['tamarind'], tamarind: ['imli'],
  kela: ['banana'], banana: ['kela'],
  seb: ['apple'], apple: ['seb'],
  aam: ['mango'], mango: ['aam'],
  nariyal: ['coconut'], coconut: ['nariyal'],
  basmati: ['basmati rice', 'long grain rice'],
  roti: ['chapati', 'chapatti', 'flatbread'],
  naan: ['flatbread', 'bread'],
  elaichi: ['cardamom'], cardamom: ['elaichi', 'yalakulu', 'elakulu'],
  laung: ['cloves'], cloves: ['laung', 'lavangalu'],
  dalchini: ['cinnamon'], cinnamon: ['dalchini', 'dalchina chakka'],
  kali: ['black pepper'], pepper: ['mirchi', 'kali', 'miriyalu'],
  sarson: ['mustard', 'mustard seeds'], mustard: ['sarson', 'aavalu'],
  til: ['sesame', 'sesame seeds'], sesame: ['til', 'nuvvulu'],
  saunf: ['fennel', 'fennel seeds'], fennel: ['saunf', 'sopu'],
  ajwain: ['carom seeds', 'caraway'], carom: ['ajwain', 'vamu', 'oma'],
  hing: ['asafoetida'], asafoetida: ['hing', 'inguva'],
  kesar: ['saffron'], saffron: ['kesar', 'kunkuma povu'],
  pudina: ['mint', 'mint leaves'], mint: ['pudina'],
  curry: ['kadi patta', 'curry leaves', 'karivepaku'],

  // Tamil names
  urulaikizhangu: ['potato', 'potatoes'], urulai: ['potato', 'potatoes'],
  thakkali: ['tomato', 'tomatoes'],
  vengayam: ['onion', 'onions'],
  poondu: ['garlic'],
  inji: ['ginger'],
  pachaimilagai: ['green chili', 'chili', 'chilli'],
  kothamalli: ['coriander', 'cilantro'],
  karuveppilai: ['curry leaves'],
  manjal: ['turmeric'],
  seeragam: ['cumin', 'cumin seeds'], jeeragam: ['cumin', 'cumin seeds'],
  kadugu: ['mustard', 'mustard seeds'],
  vendhayam: ['fenugreek'],
  ellu: ['sesame', 'sesame seeds'],
  keerai: ['spinach', 'greens'],
  vendaikkai: ['okra', 'ladies finger'],
  kathirikkai: ['eggplant', 'brinjal', 'aubergine'],
  pavakkai: ['bitter gourd', 'bitter melon'],
  peerkangai: ['ridge gourd'],
  pudalangai: ['snake gourd'],
  suraikai: ['bottle gourd'],
  vazhaikkai: ['raw banana', 'plantain'],
  vazhapazham: ['banana'],
  thengai: ['coconut'],
  arisi: ['rice'],
  paruppu: ['dal', 'lentil', 'lentils'],
  thuvaramparuppu: ['toor dal', 'pigeon pea'],
  kadalaiparuppu: ['chana dal', 'chickpea', 'chickpeas'],
  pasiparuppu: ['moong dal', 'mung', 'green gram'],
  ulundu: ['urad dal', 'black gram'],
  kondakadalai: ['chickpea', 'chickpeas'],
  godhumaimaavu: ['wheat flour', 'atta'],
  arisimaavu: ['rice flour'],
  kadalaimaavu: ['besan', 'chickpea flour', 'gram flour'],
  puli: ['tamarind'],
  mangai: ['raw mango', 'mango'],
  elakkai: ['cardamom'],
  kirambu: ['cloves'],
  pattai: ['cinnamon'],
  milagu: ['black pepper'],
  sombu: ['fennel', 'fennel seeds'], perunjeeragam: ['fennel'],
  omam: ['carom seeds', 'ajwain'],
  perungayam: ['asafoetida'],
  kumkumapoo: ['saffron'],
  murungakkai: ['drumstick', 'moringa'],
  poosanikai: ['pumpkin'],
  muttaikose: ['cabbage'],
  pookose: ['cauliflower'],
  pattani: ['peas', 'green peas'],
  avarakkai: ['broad beans', 'beans'],

  // Telugu names
  bangaladumpa: ['potato', 'potatoes'], urlagadda: ['potato', 'potatoes'],
  allam: ['ginger'], // Telugu for ginger
  velluli: ['garlic'], vellulli: ['garlic'],
  ullipaya: ['onion', 'onions'], ullipayalu: ['onion', 'onions'],
  tamata: ['tomato', 'tomatoes'],
  pacchimirchi: ['green chili', 'green chilli', 'chili'],
  kothimeera: ['coriander', 'cilantro'], kothimera: ['coriander', 'cilantro'],
  karivepaku: ['curry leaves'],
  pasupu: ['turmeric'],
  jeelakarra: ['cumin', 'cumin seeds'],
  aavalu: ['mustard', 'mustard seeds'],
  menthulu: ['fenugreek'],
  nuvvulu: ['sesame', 'sesame seeds'],
  palakura: ['spinach'],
  bendakaya: ['okra', 'ladies finger'],
  vankaya: ['eggplant', 'brinjal', 'aubergine'],
  kakarakaya: ['bitter gourd', 'bitter melon'],
  beerakaya: ['ridge gourd'],
  sorakaya: ['bottle gourd'],
  potlakaya: ['snake gourd'],
  gummadikaya: ['pumpkin'],
  munagakaya: ['drumstick', 'moringa'],
  aratikaya: ['raw banana', 'plantain'],
  aratipandu: ['banana'], aratipandu2: ['banana'],
  kobbari: ['coconut'],
  biyyam: ['rice'],
  pappu: ['dal', 'lentil', 'lentils'],
  kandipappu: ['toor dal', 'pigeon pea'],
  senagapappu: ['chana dal', 'chickpea', 'chickpeas'],
  pesarapappu: ['moong dal', 'mung', 'green gram'],
  minapappu: ['urad dal', 'black gram'],
  senagalu: ['chickpea', 'chickpeas'],
  godhuma: ['wheat', 'wheat flour'],
  godhumapindi: ['wheat flour', 'atta'],
  senagapindi: ['besan', 'chickpea flour', 'gram flour'],
  biyyampindi: ['rice flour'],
  chintapandu: ['tamarind'],
  mamidikaya: ['raw mango', 'mango'],
  mamidipandu: ['mango'],
  inguva: ['asafoetida'],
  vamu: ['carom seeds', 'ajwain'],
  miriyalu: ['black pepper'],
  lavangalu: ['cloves'],
  yalakulu: ['cardamom'],
}

function expandWord(word: string): string[] {
  return [word, ...(SYNONYMS[word] ?? [])]
}

// Checks if qWord roughly matches a substring of pWord (catches "basim" in "basmati")
function substringFuzzyMatch(qWord: string, pWord: string): boolean {
  if (qWord.length < 5 || pWord.length < qWord.length + 2) return false
  const maxDist = 2
  for (let i = 0; i <= pWord.length - qWord.length; i++) {
    if (levenshtein(qWord, pWord.slice(i, i + qWord.length)) <= maxDist) return true
  }
  return false
}

function fuzzyWordMatch(qWord: string, pWords: string[]): boolean {
  // Exact / substring
  if (pWords.some(w => w.includes(qWord) || qWord.includes(w))) return true
  // Phonetic (Soundex)
  if (qWord.length >= 4) {
    const qs = soundex(qWord)
    if (pWords.some(w => w.length >= 4 && soundex(w) === qs)) return true
  }
  // Fuzzy (Levenshtein)
  const maxDist = qWord.length >= 7 ? 2 : qWord.length >= 5 ? 1 : 0
  if (maxDist > 0 && pWords.some(w => Math.abs(w.length - qWord.length) <= maxDist + 1 && levenshtein(qWord, w) <= maxDist)) return true
  // Substring fuzzy (catches truncated words like "basim" → "basmati")
  if (pWords.some(w => substringFuzzyMatch(qWord, w))) return true
  return false
}

function matchesQuery(query: string, productName: string): boolean {
  const qWords = normalize(query).split(' ').filter(w => w.length > 2)
  const pWords = normalize(productName).split(' ').filter(Boolean)
  const pText  = pWords.join(' ')
  return qWords.length > 0 && qWords.every(qw => {
    // Try each synonym expansion of this word
    return expandWord(qw).some(variant => {
      if (variant.includes(' ')) {
        // Multi-word synonym (e.g. "clarified butter", "chickpea flour",
        // "basmati rice"): require the FULL phrase to appear. Matching on a
        // single shared generic word was the bug that mapped ghee→Butter
        // Chicken, besan→Rice Flour, and basmati→Rice Flour.
        return pText.includes(variant)
      }
      // Single word: exact-in-text or fuzzy word match
      if (pText.includes(variant)) return true
      return fuzzyWordMatch(variant, pWords)
    })
  })
}

function percentileTier(value: number, sorted: number[]): 'low' | 'mid' | 'high' {
  if (sorted.length <= 1) return 'low'
  if (sorted.length === 2) return value <= sorted[0] ? 'low' : 'high'
  const p33 = sorted[Math.ceil(0.33 * sorted.length) - 1]
  const p66 = sorted[Math.ceil(0.66 * sorted.length) - 1]
  return value <= p33 ? 'low' : value <= p66 ? 'mid' : 'high'
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}))
  const items: string[] = body.items ?? []
  if (items.length === 0) return NextResponse.json({ items: [], results: [] })

  const today = new Date().toISOString().split('T')[0]

  // Fetch stores, products, deals in parallel
  const [{ data: allStores }, { data: allProducts }, { data: allDeals }] = await Promise.all([
    supabaseAdmin.from('businesses').select('id, name, logo_url, address, city, latitude, longitude, store_type'),
    supabaseAdmin.from('products')
      .select('id, name, price, unit, business_id')
      .eq('in_stock', true).neq('name', '__cover__'),
    supabaseAdmin.from('deals')
      .select('id, title, price, business_id, store_name')
      .eq('status', 'approved').gte('expiry_date', today).not('price', 'is', null),
  ])

  if (!allStores) return NextResponse.json({ items, results: [] })

  // Restaurants serve prepared dishes (Butter Naan, Egg Fried Rice), not
  // grocery ingredients — exclude them from a shopping-list price comparison.
  const EXCLUDED_STORE_TYPES = new Set(['restaurant'])
  const stores = allStores.filter(s => !EXCLUDED_STORE_TYPES.has((s.store_type ?? '').toLowerCase()))

  const storeById = new Map(stores.map(s => [s.id, s]))
  const storeByName = new Map(stores.map(s => [s.name.toLowerCase().trim(), s]))

  // For each query, build: storeId → best match
  const queryMatches: {
    query: string
    byStore: Map<string, { productName: string; price: number; source: 'product' | 'deal' }>
  }[] = []

  for (const query of items) {
    const byStore = new Map<string, { productName: string; price: number; source: 'product' | 'deal' }>()

    for (const p of allProducts ?? []) {
      if (!p.business_id || !matchesQuery(query, p.name)) continue
      const cur = byStore.get(p.business_id)
      if (!cur || Number(p.price) < cur.price)
        byStore.set(p.business_id, { productName: p.name, price: Number(p.price), source: 'product' })
    }

    for (const d of allDeals ?? []) {
      if (!matchesQuery(query, d.title)) continue
      const store = storeById.get(d.business_id) ?? storeByName.get((d.store_name ?? '').toLowerCase().trim())
      if (!store) continue
      const cur = byStore.get(store.id)
      if (!cur || Number(d.price) < cur.price)
        byStore.set(store.id, { productName: d.title, price: Number(d.price), source: 'deal' })
    }

    queryMatches.push({ query, byStore })
  }

  // Per-item percentile tiers (across all stores that carry that item)
  const itemTierFn = new Map<string, (v: number) => 'low' | 'mid' | 'high'>()
  for (const { query, byStore } of queryMatches) {
    const sorted = Array.from(byStore.values()).map(m => m.price).sort((a, b) => a - b)
    itemTierFn.set(query, (v: number) => percentileTier(v, sorted))
  }

  // Build per-store result
  const storeResults = stores.map(store => {
    const matched: { itemQuery: string; productName: string; price: number; tier: 'low' | 'mid' | 'high'; source: 'product' | 'deal' }[] = []
    const missing: string[] = []

    for (const { query, byStore } of queryMatches) {
      const m = byStore.get(store.id)
      if (m) {
        matched.push({ itemQuery: query, productName: m.productName, price: m.price, tier: itemTierFn.get(query)!(m.price), source: m.source })
      } else {
        missing.push(query)
      }
    }

    return { storeId: store.id, storeName: store.name, logo_url: store.logo_url, address: store.address ?? null, city: store.city ?? null, latitude: store.latitude ?? null, longitude: store.longitude ?? null, matched, missing, total: matched.reduce((s, m) => s + m.price, 0) }
  }).filter(r => r.matched.length > 0)

  // Merge accidental same-name store rows so one store never shows twice
  const byName = new Map<string, typeof storeResults[number]>()
  for (const r of storeResults) {
    const key = r.storeName.toLowerCase().trim()
    const existing = byName.get(key)
    if (!existing) { byName.set(key, r); continue }
    const seen = new Set(existing.matched.map(m => m.itemQuery))
    for (const m of r.matched) if (!seen.has(m.itemQuery)) existing.matched.push(m)
    existing.missing = existing.missing.filter(q => !existing.matched.some(m => m.itemQuery === q))
    existing.total = existing.matched.reduce((s, m) => s + m.price, 0)
    if (!existing.logo_url && r.logo_url) existing.logo_url = r.logo_url
  }
  const merged = Array.from(byName.values())

  // Rank by availability first (most of your list in one trip), then price.
  // A store with 1 of 6 items must never outrank a store with 5 of 6.
  const totals = merged.map(r => r.total).sort((a, b) => a - b)
  const final = merged
    .map(r => ({ ...r, totalTier: percentileTier(r.total, totals) }))
    .sort((a, b) => (b.matched.length - a.matched.length) || (a.total - b.total))

  return NextResponse.json({ items, results: final }, {
    headers: {
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    },
  })
}

export async function OPTIONS() {
  return new NextResponse(null, {
    headers: {
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    },
  })
}
