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

function substringFuzzyMatch(qWord: string, pWord: string): boolean {
  if (qWord.length < 5 || pWord.length < qWord.length + 2) return false
  const maxDist = 2
  for (let i = 0; i <= pWord.length - qWord.length; i++) {
    if (levenshtein(qWord, pWord.slice(i, i + qWord.length)) <= maxDist) return true
  }
  return false
}

export function normalize(s: string): string {
  return s.toLowerCase()
    .replace(/\d+(\.\d+)?\s*(lb|kg|g|oz|ml|l|pk|pack|bunch|unit|units)\b/gi, '')
    .replace(/[^a-z\s]/g, '').replace(/\s+/g, ' ').trim()
}

const SYNONYMS: Record<string, string[]> = {
  // Hindi/Urdu
  aloo: ['potato'], potato: ['aloo'], potatoes: ['aloo'],
  gobi: ['cauliflower'], cauliflower: ['gobi'],
  matar: ['peas', 'green peas'], peas: ['matar'],
  palak: ['spinach'], spinach: ['palak'],
  methi: ['fenugreek'], fenugreek: ['methi'],
  jeera: ['cumin'], cumin: ['jeera'],
  haldi: ['turmeric'], turmeric: ['haldi'],
  mirchi: ['chili', 'chilli'], chili: ['mirchi'], chilli: ['mirchi'],
  dhaniya: ['coriander', 'cilantro'], coriander: ['dhaniya'], cilantro: ['dhaniya'],
  adrak: ['ginger'], ginger: ['adrak'],
  lehsun: ['garlic'], garlic: ['lehsun'],
  pyaz: ['onion'], onion: ['pyaz'], onions: ['pyaz'],
  tamatar: ['tomato'], tomato: ['tamatar'], tomatoes: ['tamatar'],
  chana: ['chickpea', 'chickpeas'], chickpea: ['chana'], chickpeas: ['chana'],
  moong: ['mung', 'green gram'], mung: ['moong'],
  urad: ['black gram'],
  toor: ['pigeon pea', 'toor dal'],
  masoor: ['red lentil'],
  rajma: ['kidney bean', 'kidney beans'],
  atta: ['wheat flour'], wheat: ['atta'],
  maida: ['all purpose flour'],
  besan: ['chickpea flour', 'gram flour'],
  ghee: ['clarified butter'],
  chawal: ['rice'], rice: ['chawal'],
  bhindi: ['okra'], okra: ['bhindi'],
  karela: ['bitter gourd'],
  lauki: ['bottle gourd'],
  dal: ['lentil', 'lentils'], lentil: ['dal'], lentils: ['dal'],
  paneer: ['cottage cheese'],
  imli: ['tamarind'], tamarind: ['imli'],
  kela: ['banana'], banana: ['kela'],
  aam: ['mango'], mango: ['aam'],
  nariyal: ['coconut'], coconut: ['nariyal'],
  basmati: ['basmati rice'],
  elaichi: ['cardamom'], cardamom: ['elaichi'],
  laung: ['cloves'], cloves: ['laung'],
  dalchini: ['cinnamon'], cinnamon: ['dalchini'],
  sarson: ['mustard'], mustard: ['sarson'],
  til: ['sesame'], sesame: ['til'],
  saunf: ['fennel'], fennel: ['saunf'],
  ajwain: ['carom seeds'],
  hing: ['asafoetida'], asafoetida: ['hing'],
  kesar: ['saffron'], saffron: ['kesar'],
  pudina: ['mint'], mint: ['pudina'],

  // Telugu
  bangaladumpa: ['potato'], urulai: ['potato'],
  allam: ['ginger'],
  velluli: ['garlic'], vellulli: ['garlic'],
  ullipaya: ['onion'], ullipayalu: ['onion'],
  thakkali: ['tomato'], tamata: ['tomato'],
  kothimeera: ['coriander'], kothimera: ['coriander'],
  karivepaku: ['curry leaves'],
  pasupu: ['turmeric'],
  jeelakarra: ['cumin'],
  aavalu: ['mustard'],
  menthulu: ['fenugreek'],
  nuvvulu: ['sesame'],
  palakura: ['spinach'],
  bendakaya: ['okra'],
  vankaya: ['eggplant', 'brinjal'],
  kakarakaya: ['bitter gourd'],
  beerakaya: ['ridge gourd'],
  sorakaya: ['bottle gourd'],
  vazhaikkai: ['plantain', 'raw banana'],
  kobbari: ['coconut'],
  biyyam: ['rice'],
  pappu: ['dal', 'lentil'],
  kandipappu: ['toor dal'],
  senagapappu: ['chana dal', 'chickpea'],
  pesarapappu: ['moong dal'],
  minapappu: ['urad dal'],
  senagalu: ['chickpea'],
  godhumapindi: ['wheat flour'],
  senagapindi: ['besan', 'gram flour'],
  chintapandu: ['tamarind'],
  mamidikaya: ['mango'],
  elakkai: ['cardamom'],
  miriyalu: ['black pepper'],
  lavangalu: ['cloves'],
  yalakulu: ['cardamom'],
  inguva: ['asafoetida'],
  vamu: ['carom seeds'],
  munagakaya: ['drumstick', 'moringa'],
  vendaikkai: ['okra'],

  // Tamil
  urulaikizhangu: ['potato'],
  vengayam: ['onion'],
  poondu: ['garlic'],
  inji: ['ginger'],
  kothamalli: ['coriander', 'cilantro'],
  karuveppilai: ['curry leaves'],
  manjal: ['turmeric'],
  seeragam: ['cumin'], jeeragam: ['cumin'],
  kadugu: ['mustard'],
  vendhayam: ['fenugreek'],
  ellu: ['sesame'],
  keerai: ['spinach'],
  kathirikkai: ['eggplant', 'brinjal'],
  pavakkai: ['bitter gourd'],
  peerkangai: ['ridge gourd'],
  suraikai: ['bottle gourd'],
  thengai: ['coconut'],
  arisi: ['rice'],
  paruppu: ['dal', 'lentil'],
  thuvaramparuppu: ['toor dal'],
  kadalaiparuppu: ['chana dal'],
  pasiparuppu: ['moong dal'],
  ulundu: ['urad dal'],
  kondakadalai: ['chickpea'],
  godhumaimaavu: ['wheat flour'],
  kadalaimaavu: ['besan', 'gram flour'],
  puli: ['tamarind'],
  mangai: ['mango'],
  milagu: ['black pepper'],
  sombu: ['fennel'],
  omam: ['carom seeds'],
  perungayam: ['asafoetida'],
  murungakkai: ['drumstick', 'moringa'],
  pattani: ['peas'],
  muttaikose: ['cabbage'],
  pookose: ['cauliflower'],
}

// Returns all search terms to try for a given query (original + synonyms)
export function expandQuery(query: string): string[] {
  const norm = normalize(query)
  const terms = new Set<string>([norm])
  const words = norm.split(' ').filter(w => w.length > 1)

  // Check full phrase
  if (SYNONYMS[norm]) SYNONYMS[norm].forEach(s => terms.add(s))

  // Check each word
  for (const word of words) {
    if (SYNONYMS[word]) SYNONYMS[word].forEach(s => terms.add(s))
  }

  return Array.from(terms)
}

// Returns the best single English search term for an API query
export function toEnglishQuery(query: string): string {
  if (!query.trim()) return query
  const norm = normalize(query)

  // If full phrase is a known non-English term, return its first synonym
  const phraseMatch = SYNONYMS[norm]
  if (phraseMatch) return phraseMatch[0]

  // Check word by word and replace known terms
  const words = norm.split(' ')
  const expanded = words.map(w => (SYNONYMS[w] ? SYNONYMS[w][0] : w))
  return expanded.join(' ')
}
