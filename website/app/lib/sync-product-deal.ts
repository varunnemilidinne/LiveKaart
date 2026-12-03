import { supabaseAdmin } from './supabase-admin'

// Maps product categories (human-readable) → deal categories (snake_case)
const CAT_MAP: Record<string, string> = {
  'Rice & Grains':       'rice_grains',
  'Dal & Lentils':       'lentils_dal',
  'Spices':              'spices',
  'Flours':              'other',
  'Oils & Ghee':         'oils_condiments',
  'Snacks':              'snacks',
  'Frozen':              'frozen',
  'Beverages':           'beverages',
  'Dairy':               'dairy',
  'Fresh Produce':       'produce',
  'Pooja Items':         'other',
  'Household':           'household',
  'Meat & Seafood':      'meat',
  'Pickles & Condiments':'oils_condiments',
  'Sweets & Desserts':   'snacks',
  'Bread & Bakery':      'bakery',
  'Canned & Jarred':     'other',
  'Baby & Kids':         'other',
  'Personal Care':       'household',
  'Utensils & Cookware': 'household',
}

function dealExpiry() {
  const d = new Date()
  d.setDate(d.getDate() + 30)
  return d.toISOString().slice(0, 10)
}

type ProductPayload = {
  store_name: string
  name: string
  category: string
  price: number
  description?: string | null
  brand?: string | null
  unit?: string | null
  photo_url?: string | null
  business_id?: string | null
  in_stock?: boolean
}

export async function syncProductToDeal(product: ProductPayload) {
  const dealCategory = CAT_MAP[product.category] ?? 'other'

  // Build description from brand + unit if no explicit description
  const desc = product.description?.trim() ||
    [product.brand, product.unit].filter(Boolean).join(' · ') ||
    null

  // Look up business for city/lat/lng
  let city: string | null = null
  let latitude: number | null = null
  let longitude: number | null = null

  if (product.business_id) {
    const { data: biz } = await supabaseAdmin
      .from('businesses')
      .select('city, latitude, longitude')
      .eq('id', product.business_id)
      .maybeSingle()
    if (biz) { city = biz.city; latitude = biz.latitude; longitude = biz.longitude }
  }

  if (!product.in_stock) {
    // Mark any existing product-sourced deal as expired
    await supabaseAdmin
      .from('deals')
      .update({ status: 'expired', expiry_date: new Date().toISOString().slice(0, 10) })
      .eq('source', 'product')
      .eq('store_name', product.store_name)
      .eq('title', product.name)
    return
  }

  const dealRow = {
    title:       product.name,
    price:       product.price,
    category:    dealCategory,
    description: desc,
    store_name:  product.store_name,
    business_id: product.business_id ?? null,
    photo_url:   product.photo_url ?? null,
    city,
    latitude,
    longitude,
    source:      'product',
    status:      'approved',
    expiry_date: dealExpiry(),
  }

  // Find existing deal for this product and update, or insert new
  const { data: existing } = await supabaseAdmin
    .from('deals')
    .select('id')
    .eq('source', 'product')
    .eq('store_name', product.store_name)
    .eq('title', product.name)
    .maybeSingle()

  if (existing) {
    await supabaseAdmin.from('deals').update(dealRow).eq('id', existing.id)
  } else {
    await supabaseAdmin.from('deals').insert({ ...dealRow, id: crypto.randomUUID() })
  }
}

export async function removeProductDeal(store_name: string, title: string) {
  await supabaseAdmin
    .from('deals')
    .delete()
    .eq('source', 'product')
    .eq('store_name', store_name)
    .eq('title', title)
}
