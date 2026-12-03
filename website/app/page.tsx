'use client'

import { useState, useMemo, useEffect, useRef } from 'react'
import Image from 'next/image'
import { DEALS, Store, Deal } from './data/stores'
import { supabase } from './lib/supabase'
import Logo from './components/Logo'
import StoreLogo from './components/StoreLogo'
import CartDrawer from './components/CartDrawer'
import ProductImage from './components/ProductImage'
import { useCart } from './context/CartContext'
import { useLocation, navigateToStore, haversine, estimateDriveMinutes, geocodeAddress } from './hooks/useLocation'

function LogoTile({ name, color, bg, initials, logoUrl }: { name: string; color: string; bg: string; initials: string; logoUrl?: string | null }) {
  const [imgFailed, setImgFailed] = useState(false)
  return (
    <div style={{ width: 72, height: 72, borderRadius: 18, background: bg, border: '1.5px solid #e8d9c3', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', transition: 'border-color 0.15s, box-shadow 0.15s' }}
      onMouseEnter={e => { (e.currentTarget as HTMLElement).style.borderColor = '#6b1a32'; (e.currentTarget as HTMLElement).style.boxShadow = '0 4px 14px rgba(107,26,50,0.15)' }}
      onMouseLeave={e => { (e.currentTarget as HTMLElement).style.borderColor = '#e8d9c3'; (e.currentTarget as HTMLElement).style.boxShadow = 'none' }}>
      {logoUrl && !imgFailed
        ? <img src={logoUrl} alt={name} style={{ width: '80%', height: '80%', objectFit: 'contain' }} onError={() => setImgFailed(true)} />
        : <span style={{ fontSize: 22, fontWeight: 900, color }}>{initials}</span>
      }
    </div>
  )
}

function pct(price: number, orig: number) {
  return Math.round(((orig - price) / orig) * 100)
}

const DEAL_CATS = ['All', 'Produce', 'Dairy', 'Meat', 'Halal Meat', 'Seafood', 'Frozen', 'Bakery', 'Snacks', 'Beverages', 'Breakfast', 'Rice', 'Dal', 'Spices', 'Pasta', 'Oils', 'Household', 'Bulk']
const NAV = ['Home', 'Stores', 'Deals', 'Offers', 'Flyers']

const STORE_CATEGORIES = [
  { key: 'produce',     label: 'Produce',       sub: 'Vegetables & Fruits'   },
  { key: 'dairy',       label: 'Dairy',         sub: 'Milk, Cheese, Yogurt'  },
  { key: 'meat',        label: 'Meat',          sub: 'Beef, Pork, Poultry'   },
  { key: 'halal_meat',  label: 'Halal Meat',    sub: 'Certified Halal'       },
  { key: 'seafood',     label: 'Seafood',        sub: 'Fish & Shellfish'      },
  { key: 'frozen',      label: 'Frozen',        sub: 'Frozen Foods'          },
  { key: 'bakery',      label: 'Bakery',        sub: 'Bread & Pastries'      },
  { key: 'snacks',      label: 'Snacks',        sub: 'Chips & Cookies'       },
  { key: 'beverages',   label: 'Beverages',     sub: 'Juice, Soda, Water'    },
  { key: 'breakfast',   label: 'Breakfast',     sub: 'Cereal & Oats'         },
  { key: 'rice_grains', label: 'Rice & Grains', sub: 'Basmati & Brown Rice'  },
  { key: 'lentils_dal', label: 'Dal & Lentils', sub: 'Chana, Moong, Masoor'  },
  { key: 'spices',      label: 'Spices',        sub: 'Masala & Herbs'        },
  { key: 'pasta',       label: 'Pasta',         sub: 'Noodles & Spaghetti'   },
  { key: 'oils',        label: 'Oils & Sauces', sub: 'Olive Oil, Soy Sauce'  },
  { key: 'household',   label: 'Household',     sub: 'Cleaning & Paper'      },
  { key: 'bulk',        label: 'Bulk',          sub: 'Large Quantities'      },
]

const CATEGORIES_BY_STORE_TYPE: Record<string, typeof STORE_CATEGORIES> = {
  bakery: [
    { key: 'sweets',    label: 'Sweets',      sub: 'Mithai & Indian'    },
    { key: 'mithai',    label: 'Mithai',      sub: 'Traditional Sweets' },
    { key: 'bakery',    label: 'Bakery',      sub: 'Cakes & Bread'      },
    { key: 'savories',  label: 'Savories',    sub: 'Samosas & Snacks'   },
    { key: 'beverages', label: 'Beverages',   sub: 'Chai & Drinks'      },
    { key: 'gifts',     label: 'Gift Boxes',  sub: 'Party & Festival'   },
    { key: 'seasonal',  label: 'Seasonal',    sub: 'Festival Specials'  },
  ],
  halal_butcher: [
    { key: 'halal_meat', label: 'Halal Meat', sub: 'Certified Halal'   },
    { key: 'lamb',       label: 'Lamb',       sub: 'Whole & Cuts'      },
    { key: 'chicken',    label: 'Chicken',    sub: 'Fresh & Frozen'    },
    { key: 'beef',       label: 'Beef',       sub: 'Steaks & Ground'   },
    { key: 'goat',       label: 'Goat',       sub: 'Whole & Parts'     },
    { key: 'seafood',    label: 'Seafood',    sub: 'Fish & Shellfish'  },
    { key: 'marinade',   label: 'Marinated',  sub: 'Ready to Cook'     },
  ],
  restaurant: [
    { key: 'appetizers', label: 'Starters',    sub: 'Appetizers'        },
    { key: 'main',       label: 'Mains',       sub: 'Curries & Rice'   },
    { key: 'bread',      label: 'Bread',       sub: 'Naan & Roti'      },
    { key: 'desserts',   label: 'Desserts',    sub: 'Sweets & Kulfi'   },
    { key: 'beverages',  label: 'Beverages',   sub: 'Drinks & Chai'    },
    { key: 'combo',      label: 'Combos',      sub: 'Meal Deals'       },
  ],
  home_based: [
    { key: 'homemade',  label: 'Homemade',    sub: 'Fresh Daily'       },
    { key: 'sweets',    label: 'Sweets',      sub: 'Traditional'       },
    { key: 'savories',  label: 'Savories',    sub: 'Snacks & Bites'   },
    { key: 'pickles',   label: 'Pickles',     sub: 'Achaar & More'    },
    { key: 'frozen',    label: 'Frozen',      sub: 'Ready to Cook'    },
    { key: 'catering',  label: 'Catering',    sub: 'Bulk Orders'      },
  ],
  mobile: [
    { key: 'daily',    label: "Today's",    sub: 'Fresh Today'        },
    { key: 'produce',  label: 'Produce',    sub: 'Vegetables & Fruits'},
    { key: 'dairy',    label: 'Dairy',      sub: 'Milk & Paneer'     },
    { key: 'spices',   label: 'Spices',     sub: 'Masala & Herbs'    },
  ],
}

const LOGO_DEV = (domain: string) => `https://img.logo.dev/${domain}?token=pk_aoZPFXbxSCyTFEYxt0WzQw&size=200&format=png`

// ── Comprehensive US grocery chain database ───────────────────────────────────
// states: 2-letter codes where the chain operates. 'ALL' = nationwide.
const US_GROCERY_CHAINS = [
  // ── Nationwide ──────────────────────────────────────────────────────────────
  { id:'walmart',      name:'Walmart',          domain:'walmart.com',            color:'#0071CE', initials:'WM', stores:4700, states:'ALL', circular:'https://www.walmart.com/store/finder' },
  { id:'target',       name:'Target',           domain:'target.com',             color:'#CC0000', initials:'TG', stores:1900, states:'ALL', circular:'https://www.target.com/c/weekly-ad-target/-/N-5fwmc' },
  { id:'costco',       name:'Costco',           domain:'costco.com',             color:'#005DAA', initials:'CO', stores:600,  states:'ALL', circular:'https://www.costco.com/weekly-offer.html' },
  { id:'sams',         name:"Sam's Club",       domain:'samsclub.com',           color:'#007DC6', initials:'SC', stores:600,  states:'ALL', circular:'https://www.samsclub.com/p/savings' },
  { id:'wholefds',     name:'Whole Foods',      domain:'wholefoodsmarket.com',   color:'#004F2D', initials:'WF', stores:530,  states:'ALL', circular:'https://www.wholefoodsmarket.com/sales-flyer' },
  { id:'traderjoes',   name:"Trader Joe's",     domain:'traderjoes.com',         color:'#BC0122', initials:'TJ', stores:560,  states:'ALL', circular:'https://www.traderjoes.com/home/frequent-flyer' },
  { id:'aldi',         name:'ALDI',             domain:'aldi.us',                color:'#00549A', initials:'AL', stores:2300, states:'ALL', circular:'https://www.aldi.us/en/weekly-specials/' },
  { id:'sprouts',      name:'Sprouts',          domain:'sprouts.com',            color:'#4CAF50', initials:'SP', stores:400,  states:'ALL', circular:'https://www.sprouts.com/savings/' },

  // ── Kroger family (35 states) ────────────────────────────────────────────────
  { id:'kroger',       name:'Kroger',           domain:'kroger.com',             color:'#003087', initials:'KR', stores:2700, states:'OH,KY,IN,GA,TN,TX,VA,SC,NC,AL,MS,LA,AR,MO,KS,WI,MI,IL,CO,AZ,OR,WA,CA,UT,NV,NM,ID,AK,WY,MT,HI,ND,SD,NE,MN', circular:'https://www.kroger.com/d/weekly-ad' },
  { id:'fredmeyer',    name:'Fred Meyer',       domain:'fredmeyer.com',          color:'#CC0000', initials:'FM', stores:130,  states:'OR,WA,ID,AK', circular:'https://www.fredmeyer.com/savings/weekly-digital-coupon' },
  { id:'kingsoopers',  name:'King Soopers',     domain:'kingsoopers.com',        color:'#E31837', initials:'KS', stores:150,  states:'CO,WY', circular:'https://www.kingsoopers.com/d/weekly-ad' },
  { id:'ralphs',       name:"Ralph's",          domain:'ralphs.com',             color:'#003087', initials:'RA', stores:185,  states:'CA', circular:'https://www.ralphs.com/d/weekly-ad' },
  { id:'frys',         name:"Fry's Food",       domain:'frysfood.com',           color:'#E31837', initials:'FR', stores:120,  states:'AZ', circular:'https://www.frysfood.com/d/weekly-ad' },
  { id:'smiths',       name:"Smith's Food",     domain:'smithsfoodanddrug.com',  color:'#003087', initials:'SF', stores:140,  states:'UT,NV,NM,ID,MT,WY,AZ', circular:'https://www.smithsfoodanddrug.com/d/weekly-ad' },
  { id:'harristeeter', name:'Harris Teeter',    domain:'harristeeter.com',       color:'#C8102E', initials:'HT', stores:250,  states:'NC,SC,VA,MD,DC,DE,FL,GA', circular:'https://www.harristeeter.com/d/weekly-ad' },
  { id:'qfc',          name:'QFC',              domain:'qfc.com',                color:'#003087', initials:'QF', stores:65,   states:'WA,OR', circular:'https://www.qfc.com/d/weekly-ad' },
  { id:'marianos',     name:"Mariano's",        domain:'marianos.com',           color:'#003087', initials:'MA', stores:50,   states:'IL', circular:'https://www.marianos.com/d/weekly-ad' },
  { id:'picknsvae',    name:'Pick n Save',      domain:'picknsave.com',          color:'#E31837', initials:'PS', stores:100,  states:'WI', circular:'https://www.picknsave.com/d/weekly-ad' },
  { id:'dillons',      name:'Dillons',          domain:'dillons.com',            color:'#003087', initials:'DI', stores:60,   states:'KS,MO', circular:'https://www.dillons.com/d/weekly-ad' },
  { id:'food4less',    name:'Food 4 Less',      domain:'food4less.com',          color:'#E31837', initials:'F4', stores:75,   states:'CA,IL,IN,OH', circular:'https://www.food4less.com/d/weekly-ad' },

  // ── Albertsons Companies ─────────────────────────────────────────────────────
  { id:'albertsons',   name:'Albertsons',       domain:'albertsons.com',         color:'#003082', initials:'AB', stores:650,  states:'CA,AZ,TX,LA,CO,WA,OR,ID,MT,WY,ND,SD,UT,NM,NE,MN', circular:'https://www.albertsons.com/weeklyad/' },
  { id:'safeway',      name:'Safeway',          domain:'safeway.com',            color:'#C8102E', initials:'SW', stores:900,  states:'CA,WA,OR,AZ,CO,HI,MD,DC,VA,DE,NM,NV,ID,MT,WY,SD,AK', circular:'https://www.safeway.com/weeklyad/' },
  { id:'vons',         name:'Vons',             domain:'vons.com',               color:'#003082', initials:'VO', stores:300,  states:'CA,NV', circular:'https://www.vons.com/weeklyad/' },
  { id:'jewelosco',    name:'Jewel-Osco',       domain:'jewelosco.com',          color:'#E31837', initials:'JO', stores:185,  states:'IL,IN,IA,WI,MI,MN,MO', circular:'https://www.jewelosco.com/weeklyad/' },
  { id:'shaws',        name:"Shaw's",           domain:'shaws.com',              color:'#CC0000', initials:'SH', stores:140,  states:'MA,ME,NH,VT,RI,CT', circular:'https://www.shaws.com/weeklyad/' },
  { id:'acme',         name:'Acme Markets',     domain:'acmemarkets.com',        color:'#CC0000', initials:'AC', stores:165,  states:'PA,NJ,NY,DE,MD,CT', circular:'https://www.acmemarkets.com/weeklyad/' },
  { id:'randalls',     name:'Randalls',         domain:'randalls.com',           color:'#003082', initials:'RN', stores:60,   states:'TX', circular:'https://www.randalls.com/weeklyad/' },
  { id:'tomthumb',     name:'Tom Thumb',        domain:'tomthumb.com',           color:'#003082', initials:'TT', stores:60,   states:'TX', circular:'https://www.tomthumb.com/weeklyad/' },
  { id:'unitedsuper',  name:'United Supermarkets',domain:'unitedtexas.com',      color:'#CC0000', initials:'US', stores:95,   states:'TX,NM', circular:'https://www.unitedtexas.com/weekly-specials/' },
  { id:'carrs',        name:'Carrs',            domain:'carrsqc.com',            color:'#CC0000', initials:'CA', stores:35,   states:'AK', circular:'https://www.carrsqc.com/weeklyad/' },

  // ── Ahold Delhaize ───────────────────────────────────────────────────────────
  { id:'stopshop',     name:'Stop & Shop',      domain:'stopandshop.com',        color:'#CC0000', initials:'SS', stores:400,  states:'MA,CT,RI,NY,NJ', circular:'https://stopandshop.com/weeklyad/' },
  { id:'giantfood',    name:'Giant Food',       domain:'giantfood.com',          color:'#CC0000', initials:'GF', stores:165,  states:'MD,VA,DC,DE', circular:'https://giantfood.com/weekly-specials/' },
  { id:'giantmartins', name:'Giant/Martin\'s',  domain:'giant.com',              color:'#CC0000', initials:'GM', stores:165,  states:'PA,MD,VA,WV,NY', circular:'https://www.giant.com/weeklyad/' },
  { id:'foodlion',     name:'Food Lion',        domain:'foodlion.com',           color:'#E31837', initials:'FL', stores:1100, states:'VA,MD,NC,SC,GA,FL,WV,KY,DE,PA,TN', circular:'https://www.foodlion.com/weeklyspecials/' },
  { id:'hannaford',    name:'Hannaford',        domain:'hannaford.com',          color:'#006400', initials:'HN', stores:190,  states:'NY,MA,ME,NH,VT,CT', circular:'https://www.hannaford.com/savings/weekly-circular' },
  { id:'tops',         name:'Tops Markets',     domain:'topsmarkets.com',        color:'#CC0000', initials:'TM', stores:165,  states:'NY,PA,VT', circular:'https://www.topsmarkets.com/WeeklyAd/' },

  // ── Regional powerhouses ─────────────────────────────────────────────────────
  { id:'publix',       name:'Publix',           domain:'publix.com',             color:'#1A5276', initials:'PB', stores:1350, states:'FL,GA,AL,SC,NC,TN,VA', circular:'https://www.publix.com/savings/weekly-ad' },
  { id:'heb',          name:'H-E-B',            domain:'heb.com',               color:'#CC0000', initials:'HE', stores:345,  states:'TX', circular:'https://www.heb.com/weekly-ad/store-specials' },
  { id:'meijer',       name:'Meijer',           domain:'meijer.com',            color:'#CC0000', initials:'ME', stores:260,  states:'MI,OH,IN,IL,KY,WI', circular:'https://www.meijer.com/content/meijer/en_US/weekly-specials.html' },
  { id:'wegmans',      name:'Wegmans',          domain:'wegmans.com',           color:'#006F3C', initials:'WG', stores:114,  states:'NY,PA,NJ,MD,VA,NC,MA,DC', circular:'https://www.wegmans.com/weekly-specials/' },
  { id:'hyvee',        name:'Hy-Vee',           domain:'hy-vee.com',            color:'#CC0000', initials:'HV', stores:280,  states:'IA,IL,KS,MN,MO,NE,SD,WI', circular:'https://www.hy-vee.com/weekly-ad/' },
  { id:'winco',        name:'WinCo Foods',      domain:'wincofoods.com',        color:'#007A4B', initials:'WC', stores:135,  states:'ID,OR,WA,CA,NV,UT,AZ,OK,TX,MT', circular:'https://www.wincofoods.com/weekly-ad' },
  { id:'marketbasket', name:'Market Basket',    domain:'shopmarketbasket.com',  color:'#003082', initials:'MB', stores:90,   states:'MA,NH,ME,VT', circular:'https://www.shopmarketbasket.com/weekly-flyer' },
  { id:'staterbros',   name:'Stater Bros.',     domain:'staterbros.com',        color:'#CC0000', initials:'SB', stores:170,  states:'CA', circular:'https://www.staterbros.com/weeklyad/' },
  { id:'winndixie',    name:'Winn-Dixie',       domain:'winndixie.com',         color:'#003082', initials:'WD', stores:500,  states:'FL,AL,LA,GA,MS', circular:'https://www.winndixie.com/weeklyad/' },
  { id:'grocoutlet',   name:'Grocery Outlet',   domain:'groceryoutlet.com',     color:'#E31837', initials:'GO', stores:450,  states:'CA,OR,WA,ID,NV,PA,MD,NJ,WA,DE,OH', circular:'https://www.groceryoutlet.com/circular' },
  { id:'lidl',         name:'Lidl',             domain:'lidl.com',              color:'#0050AA', initials:'LI', stores:175,  states:'VA,MD,NC,SC,GA,FL,DE,PA,NJ,NY,CT,MA,OH,TN,AL', circular:'https://www.lidl.com/en/this-weeks-ad.htm' },
  { id:'bjs',          name:"BJ's Wholesale",   domain:'bjs.com',               color:'#003087', initials:'BJ', stores:240,  states:'MA,CT,RI,NY,NJ,PA,MD,VA,NC,SC,FL,OH,MI,IN', circular:'https://www.bjs.com/content/weekly-deals' },
  { id:'freshmarket',  name:'The Fresh Market', domain:'thefreshmarket.com',    color:'#2E4A2E', initials:'FM', stores:160,  states:'FL,NC,SC,GA,VA,MD,DC,TN,AL,LA,TX,OH,IN,KS,NE,CO,IL', circular:'https://www.thefreshmarket.com/weekly-specials' },
  { id:'brookshire',   name:'Brookshire',       domain:'brookshires.com',       color:'#CC0000', initials:'BK', stores:180,  states:'TX,LA,AR,MS', circular:'https://www.brookshires.com/ad/weekly' },
  { id:'iga',          name:'IGA',              domain:'iga.com',               color:'#CC0000', initials:'IG', stores:1000, states:'ALL', circular:'https://www.iga.com/weekly-ads' },

  // ── Asian / Ethnic ───────────────────────────────────────────────────────────
  { id:'hmart',        name:'H Mart',           domain:'hmart.com',             color:'#E31837', initials:'HM', stores:100,  states:'CA,WA,OR,TX,NJ,NY,MD,VA,GA,MA,IL,PA,OH,NV,HI', circular:'https://www.hmart.com/weekly-sale/' },
  { id:'99ranch',      name:'99 Ranch Market',  domain:'99ranch.com',           color:'#CC0000', initials:'99', stores:60,   states:'CA,WA,OR,TX,NV,MD,VA,GA,MA,NJ,NY', circular:'https://www.99ranch.com/promotions' },
  { id:'seafoodcity',  name:'Seafood City',     domain:'seafoodcity.com',       color:'#003082', initials:'SC', stores:30,   states:'CA,NV,WA,HI', circular:'https://www.seafoodcity.com/specials' },
  { id:'lotteplaza',   name:'Lotte Plaza',      domain:'lotteplazamarket.com',  color:'#CC0000', initials:'LP', stores:15,   states:'MD,VA,NJ,NY,GA', circular:'https://www.lotteplazamarket.com/weekly-specials' },
  { id:'patelbrothers',name:'Patel Brothers',   domain:'patelbrothers.com',     color:'#E31837', initials:'PB', stores:52,   states:'IL,NJ,GA,TX,FL,CA,OH,PA,VA,MD,NC,NY,MN,IN,AZ,CO,WA,CT', circular:'https://www.patelbrothers.com/specials' },
] as const

type Chain = typeof US_GROCERY_CHAINS[number]

// State → which chains operate there (for geo-filtering)
function getChainsForState(stateCode: string): typeof US_GROCERY_CHAINS[number][] {
  return US_GROCERY_CHAINS.filter(c =>
    c.states === 'ALL' || c.states.split(',').includes(stateCode)
  ).sort((a, b) => b.stores - a.stores)
}

// Match a US_GROCERY_CHAINS entry against a nearbyGoogleStores result
// Handles variants like "Walmart Supercenter" → "Walmart", "Costco Wholesale" → "Costco"
const CHAIN_NAME_SUFFIXES = /\s+(supercenter|supermarket|superstore|food markets?|neighborhood market|wholesale club|wholesale|fresh|express|plus|extra|market|store|foods?|grocery|depot)$/i
function matchChainToNearby(chainName: string, nearbyStores: any[]): any | null {
  const normalize = (s: string) => s.toLowerCase().replace(CHAIN_NAME_SUFFIXES, '').trim()
  const cn = normalize(chainName)
  // Best match: normalized name equality
  let match = nearbyStores.find((n: any) => normalize(n.name) === cn)
  if (match) return match
  // Fallback: one contains the other
  match = nearbyStores.find((n: any) => {
    const nn = normalize(n.name)
    return nn.includes(cn) || cn.includes(nn)
  })
  return match ?? null
}

// Extract 2-letter state from a Google Places address string
function parseStateFromAddress(address: string): string | null {
  const m = address.match(/,\s*([A-Z]{2})\s*\d{5}/)
  return m ? m[1] : null
}

// Legacy flat list for fallback rendering (top 16 by store count, nationwide)
const NATIONAL_CHAINS = US_GROCERY_CHAINS
  .filter(c => c.states === 'ALL' || c.stores >= 250)
  .sort((a, b) => b.stores - a.stores)
  .slice(0, 16)
  .map(c => ({
    id:      `nc_${c.id}`,
    name:    c.name,
    color:   c.color,
    bg:      c.color + '18',
    initials:c.initials,
    logoUrl: LOGO_DEV(c.domain),
  }))

const CHAIN_CIRCULAR_URLS: Record<string, string> = Object.fromEntries(
  US_GROCERY_CHAINS.map(c => [c.name.toLowerCase(), c.circular])
)

function getCircularUrl(storeName: string): string | null {
  const nl = storeName.toLowerCase()
  for (const c of US_GROCERY_CHAINS) {
    if (nl.includes(c.name.toLowerCase()) || c.name.toLowerCase().includes(nl.split(' ')[0])) return c.circular
  }
  return null
}

const CHAIN_NAMES = new Set(US_GROCERY_CHAINS.map(c => c.name.toLowerCase()))
function isChainStore(name: string): boolean {
  const nl = name.toLowerCase()
  return Array.from(CHAIN_NAMES).some(k => nl.includes(k))
}


/* ── Supabase → Store/Deal mapping helpers ── */
const COLOR_PALETTE = [
  '#B71C1C','#1B5E20','#0D47A1','#E65100','#4E342E',
  '#4A148C','#880E4F','#00695C','#F57F17','#BF360C',
  '#2E7D32','#283593','#558B2F','#FF6F00','#388E3C',
]
function nameToColor(name: string): string {
  let h = 0
  for (let i = 0; i < name.length; i++) h = name.charCodeAt(i) + ((h << 5) - h)
  return COLOR_PALETTE[Math.abs(h) % COLOR_PALETTE.length]
}
function getInitials(name: string): string {
  return name.split(' ').filter(Boolean).slice(0, 2).map((w: string) => w[0]).join('').toUpperCase()
}
function formatExpiry(dateStr: string | null): string {
  if (!dateStr) return 'Limited time'
  const diff = Math.ceil((new Date(dateStr).getTime() - Date.now()) / 86400000)
  if (diff <= 0) return 'Last day'
  return diff === 1 ? '1 day' : `${diff} days`
}

function useAuth() {
  const [user, setUser] = useState<{ id: string; name: string; email: string; role: string } | null>(null)

  const buildUser = (s: any) => s?.user ? {
    id:    s.user.id,
    name:  s.user.user_metadata?.name || s.user.email || '',
    email: s.user.email || '',
    role:  s.user.user_metadata?.role || 'shopper',
  } : null

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(buildUser(session))
    })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, session) => {
      setUser(buildUser(session))
    })
    return () => subscription.unsubscribe()
  }, [])
  return { user }
}

export default function Home() {
  const [search,      setSearch]      = useState('')
  const [activeNav,   setActiveNav]   = useState('Home')
  const [storeFilter, setStoreFilter] = useState('All')
  const [dealCat,     setDealCat]     = useState('All')
  const [cartOpen,       setCartOpen]       = useState(false)
  const [locationOpen,   setLocationOpen]   = useState(false)
  const [locDropOpen,    setLocDropOpen]    = useState(false)
  const [zipRowOpen,     setZipRowOpen]     = useState(false)
  const [addressInput,   setAddressInput]   = useState('')
  const [addressLoading, setAddressLoading] = useState(false)
  const [addressError,   setAddressError]   = useState('')
  const [menuOpen,    setMenuOpen]    = useState(false)
  const [activeTab,   setActiveTab]   = useState<'grocery'|'restaurant'|'events'>('grocery')
  const [selectedStore,    setSelectedStore]    = useState<string | null>(null)
  const [storeType,        setStoreType]        = useState<'local' | 'chain'>('local')
  const [storeLogo,        setStoreLogo]        = useState<string | null>(null)
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null)
  const [aiMode,      setAiMode]      = useState(false)
  const [aiAnswer,    setAiAnswer]    = useState('')
  const [aiLoading,   setAiLoading]   = useState(false)
  const [aiDeals,     setAiDeals]     = useState<any[] | null>(null)
  const [searchResults, setSearchResults] = useState<{ products: any[]; deals: any[] } | null>(null)
  const [liveStores,      setLiveStores]      = useState<Store[]>([])
  const [liveDeals,       setLiveDeals]       = useState<Deal[]>([])
  const [nearbyGoogleStores, setNearbyGoogleStores] = useState<any[]>([])
  const [realDistances, setRealDistances] = useState<Record<string, { distanceMi: number; driveMinutes: number }>>( {})
  const [liveFlyers,      setLiveFlyers]      = useState<any[]>([])
  const [storeFlyerImages, setStoreFlyerImages] = useState<any[]>([])
  const [storeProducts,   setStoreProducts]   = useState<any[]>([])
  const [flyerLightbox,   setFlyerLightbox]   = useState<{ image_url: string; store_name: string; valid_until: string; logoUrl: string | null; idx: number; pool?: 'live' | 'store' } | null>(null)
  const [homeLocation, setHomeLocation] = useState<{ lat: number; lng: number; label: string } | null>(null)
  const [useGpsLocation, setUseGpsLocation] = useState(false)
  const [showLocPrompt, setShowLocPrompt] = useState(false)
  const [locInput, setLocInput] = useState('')
  const [locLoading, setLocLoading] = useState(false)
  const [chainFilter,     setChainFilter]     = useState('All')
  const [showAllInStore,    setShowAllInStore]    = useState(false)
  const [showAllDeals,      setShowAllDeals]      = useState(false)
  const [showAllChains,     setShowAllChains]     = useState(false)
  const [showAllEvents,     setShowAllEvents]     = useState(false)
  const [showAllStores,     setShowAllStores]     = useState(false)
  const [inStoreCat,        setInStoreCat]        = useState('All')
  const [dealsNearCat,      setDealsNearCat]      = useState('All')
  const [chainsCat,         setChainsCat]         = useState('All')
  const [allStoresCat,      setAllStoresCat]      = useState('All')
  const [foodCat,           setFoodCat]           = useState('All')
  const [showAuthModal,   setShowAuthModal]   = useState(false)
  const [imageModal, setImageModal] = useState<{ imageUrl: string; title: string; storeName: string } | null>(null)
  const [activePage,      setActivePage]      = useState<'home'|'stores'|'restaurants'|'events'|'flyers'>('home')
  const [visitedStores,   setVisitedStores]   = useState<string[]>([])
  const [sidebarOpen,     setSidebarOpen]     = useState(false)
  const { location, hasLocation, requestLocation, setManualLocation } = useLocation()

  // Load visited stores from localStorage
  useEffect(() => {
    try { setVisitedStores(JSON.parse(localStorage.getItem('lk_visited') || '[]')) } catch {}
    const sync = () => { try { setVisitedStores(JSON.parse(localStorage.getItem('lk_visited') || '[]')) } catch {} }
    window.addEventListener('focus', sync)
    return () => window.removeEventListener('focus', sync)
  }, [])

  // Fetch real nearby stores from Google Places whenever effective location changes
  const effectiveLat = useGpsLocation ? location.lat : homeLocation?.lat
  const effectiveLng = useGpsLocation ? location.lng : homeLocation?.lng
  const effectiveHasLocation = useGpsLocation ? hasLocation : homeLocation !== null
  const effectiveLabel = useGpsLocation ? (location.source !== 'none' ? 'current location' : null) : homeLocation?.label

  // Auto-revert to home when GPS is denied or fails
  useEffect(() => {
    if (useGpsLocation && location.error) {
      const t = setTimeout(() => setUseGpsLocation(false), 2000)
      return () => clearTimeout(t)
    }
  }, [useGpsLocation, location.error])

  useEffect(() => {
    if (!effectiveLat || !effectiveLng) return
    fetch(`https://api.livekaart.com/stores/nearby?lat=${effectiveLat}&lng=${effectiveLng}`)
      .then(r => r.json())
      .then(d => { if (d.stores?.length) setNearbyGoogleStores(d.stores) })
      .catch(() => {})
  }, [effectiveLat, effectiveLng])

  // Fetch real driving distances via Distance Matrix API for enrolled local stores
  useEffect(() => {
    if (!effectiveLat || !effectiveLng) return
    const stores = liveStores.filter((s: any) => s.lat != null && s.lng != null)
    if (stores.length === 0) return
    const destinations = stores.map((s: any) => ({ lat: s.lat, lng: s.lng }))
    fetch('/api/distance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ originLat: effectiveLat, originLng: effectiveLng, destinations }),
    })
      .then(r => r.json())
      .then(d => {
        if (!d.results) return
        const map: Record<string, { distanceMi: number; driveMinutes: number }> = {}
        d.results.forEach((r: any, i: number) => {
          if (r.distanceMi != null) map[stores[i].id] = { distanceMi: r.distanceMi, driveMinutes: r.driveMinutes }
        })
        setRealDistances(map)
      })
      .catch(() => {})
  }, [effectiveLat, effectiveLng, liveStores.length])

  // Use the full Home address the user saved in their profile as the default
  // dashboard location (street + city + state + zip, not just the zip).
  useEffect(() => {
    supabase.auth.getUser().then(async ({ data: { user } }) => {
      const m = user?.user_metadata || {}
      const parts = [m.home_street, m.home_city, m.home_state, m.home_zip].filter(Boolean)
      const query = parts.join(', ') || m.home_zip
      if (!query) return
      const coords = await geocodeAddress(query)
      if (!coords) return
      const label = m.home_street
        ? `${m.home_street}${m.home_city ? ', ' + m.home_city : ''}`
        : (m.home_city || m.home_zip)
      setHomeLocation({ lat: coords.lat, lng: coords.lng, label })
    })
  }, [])

  // Fetch live store flyers (home page section)
  useEffect(() => {
    fetch('/api/flyers')
      .then(r => r.json())
      .then(d => { if (Array.isArray(d)) setLiveFlyers(d) })
      .catch(() => {})
  }, [])

  // Fetch flyers for the currently selected chain store
  useEffect(() => {
    if (!selectedStore || storeType !== 'chain') { setStoreFlyerImages([]); return }
    fetch(`/api/flyers?store=${encodeURIComponent(selectedStore)}`)
      .then(r => r.json())
      .then(d => setStoreFlyerImages(Array.isArray(d) ? d : []))
      .catch(() => setStoreFlyerImages([]))
  }, [selectedStore, storeType])

  // Fetch product catalog for local stores
  useEffect(() => {
    if (!selectedStore || storeType !== 'local') { setStoreProducts([]); return }
    fetch(`/api/products?store=${encodeURIComponent(selectedStore)}`)
      .then(r => r.json())
      .then(d => setStoreProducts(Array.isArray(d) ? d : []))
      .catch(() => setStoreProducts([]))
  }, [selectedStore, storeType])

  useEffect(() => {
    async function fetchLiveData() {
      const [{ data: businesses }, { data: dealsRaw }] = await Promise.all([
        supabase.from('businesses').select('id,name,address,city,latitude,longitude,logo_url,verified,store_type').order('name'),
        supabase.from('deals').select('id,business_id,title,price,original_price,category,expiry_date,photo_url,store_name,description').eq('status','approved').gte('expiry_date', new Date().toISOString().split('T')[0]).order('created_at', { ascending: false }).limit(100),
      ])

      if (businesses?.length) {
        const seen = new Set<string>()
        const unique = businesses.filter((b: any) => {
          if (seen.has(b.name)) return false
          seen.add(b.name)
          return true
        })
        const mapped: Store[] = unique.map((b: any) => ({
          id: b.id,
          name: b.name,
          short: getInitials(b.name),
          color: nameToColor(b.name),
          bg: nameToColor(b.name) + '18',
          emoji: '🛒',
          address: b.address || '',
          city: (b.city || '').replace(/, VA$/, ''),
          state: 'VA',
          zip: '',
          lat: b.latitude ?? null,
          lng: b.longitude ?? null,
          rating: 4.5,
          reviews: 0,
          tags: ['Grocery'],
          logo_url:   b.logo_url   || undefined,
          store_type: b.store_type || null,
        }))
        setLiveStores(mapped)
      }

      const deals = Array.isArray(dealsRaw) ? dealsRaw : []
      if (deals.length) {
        const mapped: Deal[] = deals.map((d: any, i: number) => ({
          id: 10000 + i,
          store: d.store_name || 'Unknown Store',
          storeId: d.business_id,
          item: d.title,
          price: parseFloat(d.price) || 0,
          original: d.original_price ? parseFloat(d.original_price) : Math.round(parseFloat(d.price) * 1.3 * 100) / 100,
          category: d.category || 'Grocery',
          expires: formatExpiry(d.expiry_date),
          imageUrl: d.photo_url || '',
          searchQuery: d.title,
          isEvent: d.category === 'event',
          description: d.description || '',
        }))
        setLiveDeals(mapped)
      }
    }
    fetchLiveData()
    const iv = setInterval(fetchLiveData, 30000)
    return () => clearInterval(iv)
  }, [])
  const { count, addItem, getQty, updateQty } = useCart()
  const auth = useAuth()
  const { user } = auth

  // After login, prompt for location if none is set
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!user) return
    const t = setTimeout(async () => {
      if (sessionStorage.getItem('lk_loc_dismissed')) return
      const { data: { user: u } } = await supabase.auth.getUser()
      const homeZip = u?.user_metadata?.home_zip
      if (!homeZip && !hasLocation) {
        setShowLocPrompt(true)
      }
    }, 1500)
    return () => clearTimeout(t)
  }, [user?.id])

  const handleAiSearch = async (query: string) => {
    if (!query.trim()) return
    if (!user) {
      setAiAnswer('Sign in free to ask the AI anything — comparing prices, finding deals, planning your shopping.')
      setAiDeals(null)
      setTimeout(() => { window.location.href = '/login' }, 1600)
      return
    }
    setAiLoading(true)
    setAiAnswer('')
    setAiDeals(null)
    try {
      // The API takes the shopper from the verified login token, never from the body.
      const { data: { session: authSession } } = await supabase.auth.getSession()
      const res = await fetch('https://api.livekaart.com/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(authSession?.access_token ? { Authorization: `Bearer ${authSession.access_token}` } : {}) },
        body: JSON.stringify({ message: query, lat: location.lat || null, lng: location.lng || null }),
      })
      const data = await res.json()
      let parsed: any = data.answer
      if (typeof parsed === 'string') {
        try { parsed = JSON.parse(parsed) } catch { parsed = { message: parsed } }
      }
      setAiAnswer(JSON.stringify(parsed))

      // deal search → array of deals
      if (Array.isArray(parsed) && parsed.length > 0) {
        setAiDeals(parsed)
        setTimeout(() => document.getElementById('deals')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100)
      // QA response → {message, deals:[...]}
      } else if (parsed?.deals && parsed.deals.length > 0) {
        setAiDeals(parsed.deals)
        setTimeout(() => document.getElementById('deals')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100)
      }
    } catch {
      setAiAnswer(JSON.stringify({ message: 'Something went wrong. Try again.' }))
    } finally {
      setAiLoading(false)
    }
  }

  const handleNormalSearch = async (q: string) => {
    if (!q.trim() || q.trim().length < 2) { setSearchResults(null); return }
    try {
      const res = await fetch(`/api/search-suggest?q=${encodeURIComponent(q.trim())}`)
      const data = await res.json()
      setSearchResults(data)
    } catch {}
  }

  const activeStores = liveStores
  const activeDeals  = liveDeals

  const requireAuth = (action: () => void) => {
    if (!user) { setShowAuthModal(true); return }
    action()
  }

  const enrichedStores = useMemo(() => (
    activeStores
      .map(s => {
        if (!effectiveHasLocation || s.lat == null || s.lng == null || !effectiveLat || !effectiveLng) return { ...s }
        const real = realDistances[s.id]
        if (real) return { ...s, distanceMi: real.distanceMi, driveMinutes: real.driveMinutes, realDist: true }
        const dist = haversine(effectiveLat, effectiveLng, s.lat, s.lng)
        // Use haversine only for sorting; realDist=false means we don't display this as exact data
        return { ...s, distanceMi: dist, driveMinutes: null, realDist: false }
      })
      .sort((a: any, b: any) => (a.distanceMi ?? 999) - (b.distanceMi ?? 999))
  ), [activeStores, effectiveHasLocation, effectiveLat, effectiveLng, realDistances])

  const liveEvents   = activeDeals.filter(d => (d as any).isEvent)
  const searchTerm = search.trim().toLowerCase()
  const filteredDeals = activeDeals.filter(d => {
    if ((d as any).isEvent) return false
    const matchesCat = dealCat === 'All' || d.category.toLowerCase().includes(dealCat.split(' ')[0].toLowerCase())
    const matchesSearch = !searchTerm || !aiMode && (
      d.item.toLowerCase().includes(searchTerm) ||
      d.store.toLowerCase().includes(searchTerm) ||
      d.category.toLowerCase().includes(searchTerm)
    )
    const matchesStore = !selectedStore || d.store.toLowerCase().includes(selectedStore.toLowerCase().split(' ')[0])
    return matchesCat && matchesSearch && matchesStore
  })

  // Deduplicate nearby stores for top row — one entry per chain brand
  const dedupedNearby = (() => {
    const seen = new Set<string>()
    return (nearbyGoogleStores.length > 0 ? nearbyGoogleStores : [])
      .slice()
      .sort((a: any, b: any) => a.distance_miles - b.distance_miles)
      .filter((s: any) => {
        const key = s.name.toLowerCase()
          .replace(/\s+(supercenter|supermarket|food markets?|neighborhood market|wholesale club)$/i, '')
          .trim()
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
  })()

  const F = {} as const

  return (
    <div style={{ minHeight: '100vh', background: '#ffffff', ...F }}>
      <style suppressHydrationWarning>{`
        /* ── Hero ── */
        .lk-hero { display: grid; grid-template-columns: 1fr 1fr; min-height: 300px; overflow: hidden; }
        .lk-hero-text { display: flex; flex-direction: column; justify-content: center; padding: 48px 48px 48px 40px; }
        .lk-hero-img { position: relative; overflow: hidden; }

        /* ── Content ── */
        .lk-page-wrap { max-width: 1400px; margin: 0 auto; padding: 28px 20px; }
        .lk-deals-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 14px; }
        .lk-deal-img { height: 136px; }
        .lk-store-tags { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 6px; }
        .lk-store-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }

        /* ── Fix mobile taps (iOS 300ms delay + hover stuck) ── */
        * { -webkit-tap-highlight-color: rgba(0,0,0,0); }
        button, a { touch-action: manipulation; }
        .lk-hero::before { pointer-events: none; }

        /* ── Mobile ── */
        @media (max-width: 640px) {
          /* Header: hide cart label to give search room */
          .lk-cart-text { display: none !important; }
          .lk-cart-btn { padding: 8px 12px !important; }
          /* Header on phones: the mobile app's layout. Row 1 menu + name + round icons, row 2 location,
             row 3 full-width search. Nothing shares a row with the search box, so nothing can overlap it. */
          .lk-hdr { display: grid !important; height: auto !important; padding: 10px 14px 12px !important;
                    grid-template-columns: auto minmax(0, 1fr) auto auto auto;
                    grid-template-areas: "menu brand store cart profile" "loc loc loc loc loc" "search search search search search";
                    column-gap: 8px !important; row-gap: 10px !important; }
          .lk-hdr-menu { grid-area: menu; padding: 0 4px 0 0 !important; }
          .lk-hdr-logo { display: none !important; }
          .lk-hdr-brand { display: flex !important; grid-area: brand; }
          .lk-hdr-store { grid-area: store; width: 40px; height: 40px; padding: 0 !important; justify-content: center; border-radius: 50% !important; }
          .lk-store-text { display: none; }
          .lk-hdr-cart { grid-area: cart; width: 40px; height: 40px; padding: 0 !important; justify-content: center; border-radius: 50% !important;
                         background: #f0e6d6 !important; color: #6b1a32 !important; }
          .lk-hdr-profile { display: flex !important; grid-area: profile; }
          .lk-hdr-loc { grid-area: loc; min-width: 0; justify-self: start; max-width: 100%; }
          .lk-loc-pill { max-width: 100% !important; }
          .lk-hdr-search { grid-area: search; }
          .lk-ai-mode { display: none; }
          .lk-search-input { padding-right: 66px !important; font-size: 16px !important; }  /* 16px: iOS does not zoom in on focus */

          /* Hero */
          .lk-hero { grid-template-columns: 1fr; min-height: auto; position: relative; }
          .lk-hero::before {
            content: '';
            position: absolute; inset: 0;
            background: url('https://images.unsplash.com/photo-1542838132-92c53300491e?w=800&q=80') center/cover no-repeat;
            opacity: 0.12;
            z-index: 0;
          }
          .lk-hero-text { padding: 36px 20px 40px; position: relative; z-index: 1; }
          .lk-hero-img { display: none; }
          .lk-hero-badge-text { font-size: 0.6rem !important; letter-spacing: 0.02em !important; }
          .lk-hero-btns { flex-direction: row !important; flex-wrap: nowrap !important; gap: 8px !important; }
          .lk-hero-btn { padding: 10px 14px !important; font-size: 0.82rem !important; flex: 1; text-align: center; }
          .lk-page-wrap { padding: 16px 12px; }
          .lk-deals-grid { grid-template-columns: repeat(2, 1fr) !important; gap: 10px !important; }
          .lk-deal-img { height: 110px !important; }
          .lk-store-tags { display: none; }
          .lk-store-nav-btn { display: none !important; }
          .lk-store-grid { grid-template-columns: 1fr !important; }
        }

        @media (min-width: 641px) and (max-width: 900px) {
          .lk-store-grid { grid-template-columns: repeat(2, 1fr) !important; }
        }

        @media (max-width: 380px) {
          .lk-deals-grid { grid-template-columns: 1fr 1fr !important; gap: 8px !important; }
          .lk-deal-img { height: 95px !important; }
        }

        @keyframes lk-pulse {
          0%, 100% { box-shadow: 0 0 0 0 rgba(220,38,38,0.5); }
          50%       { box-shadow: 0 0 0 8px rgba(220,38,38,0); }
        }

        @keyframes lk-wave {
          0%, 100% { transform: scaleY(0.4); }
          50%       { transform: scaleY(1); }
        }

        /* ── New layout ── */
        .lk-body { display: flex; max-width: 1400px; margin: 0 auto; min-height: calc(100vh - 110px); }
        .lk-sidebar { width: 296px; max-width: 86vw; flex-shrink: 0; border-right: 1px solid #e8d9c3; background: #fff; padding: 0; display: flex; flex-direction: column; position: fixed; left: 0; top: 0; bottom: 0; z-index: 300; transform: translateX(-100%); height: 100vh; overflow-y: auto; transition: transform 0.25s ease; scrollbar-width: none; }
        .lk-sidebar.open { transform: translateX(0); box-shadow: 0 0 40px rgba(0,0,0,0.18); }
        .lk-sidebar::-webkit-scrollbar { display: none; }
        .lk-main { flex: 1; min-width: 0; padding: 28px 24px; }
        .lk-store-list-card { display: flex; align-items: center; gap: 14px; background: #fff; border: 1.5px solid #e8d9c3; border-radius: 16px; padding: 16px 18px; margin-bottom: 12px; transition: box-shadow 0.15s, border-color 0.15s; cursor: pointer; }
        .lk-store-list-card:hover { box-shadow: 0 4px 20px rgba(107,26,50,0.08); border-color: #c9a89a; }
        .lk-nav-item { display: flex; align-items: center; gap: 12px; width: calc(100% - 20px); margin: 1px 10px; padding: 6px 12px; border: none; border-radius: 12px; background: none; cursor: pointer; font-size: 0.95rem; font-weight: 600; color: #2c1810; text-align: left; text-decoration: none; transition: background 0.15s; box-sizing: border-box; }
        .lk-nav-ico { width: 30px; height: 30px; border-radius: 10px; background: #f6efe6; color: #6b1a32; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
        .lk-nav-item.active .lk-nav-ico { background: #6b1a32; color: #f0e6d6; }
        .lk-nav-label { font-size: 0.68rem; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase; color: #a08670; padding: 12px 22px 4px; margin: 0; }
        .lk-nav-item.active { background: #fdf2f4; color: #6b1a32; font-weight: 700; }
        .lk-nav-item:hover:not(.active) { background: #fdfaf6; }
        .lk-overlay { display: none; position: fixed; inset: 0; background: rgba(0,0,0,0.4); z-index: 299; }
        .lk-overlay.open { display: block; }
        .lk-hamburger { display: flex !important; }
        .lk-sidebar-close { display: block !important; }
        .lk-hdr { width: 100%; padding: 0 24px; height: 58px; display: flex; align-items: center; gap: 14px; box-sizing: border-box; }
        .lk-hdr-brand, .lk-hdr-profile { display: none; }
        .lk-hero-new { display: grid; grid-template-columns: 1fr 1fr; min-height: 360px; overflow: hidden; background: linear-gradient(135deg, #3d0a1a 0%, #6b1a32 60%, #7a1f3a 100%); position: relative; }
        .lk-hero-new-text { display: flex; flex-direction: column; justify-content: center; padding: 56px 52px 56px 56px; min-width: 0; }
        .lk-hero-new-img { position: relative; overflow: hidden; min-height: 360px; }
        @keyframes slideIn { from { transform: translateX(-100%); } to { transform: translateX(0); } }
        @keyframes spin { to { transform: rotate(360deg); } }
        @media (max-width: 900px) {
          .lk-sidebar { position: fixed; left: 0; top: 0; bottom: 0; z-index: 300; transform: translateX(-100%); height: 100dvh; overflow-y: auto; padding-top: 0; }
          .lk-sidebar.open { transform: translateX(0); animation: slideIn 0.25s ease; }
          .lk-overlay.open { display: block; }
          .lk-main { padding: 20px 16px; }
          .lk-hero-new { grid-template-columns: 1fr; min-height: auto; }
          .lk-hero-new-img { min-height: 220px; display: block; }
          .lk-hero-new-text { padding: 44px 28px 44px; }
          .lk-hamburger { display: flex !important; }
          .lk-sidebar-close { display: block !important; }
        }

        /* ── Marketing landing page ── */
        .lk-mkt-hero { display: grid; grid-template-columns: 1fr 1fr; gap: 56px; align-items: center; max-width: 1100px; margin: 0 auto; padding: 80px 40px 72px; }
        .lk-mkt-mini-cards { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
        .lk-mkt-features { display: grid; grid-template-columns: repeat(4, 1fr); gap: 20px; max-width: 1100px; margin: 0 auto; }
        .lk-mkt-steps { display: grid; grid-template-columns: repeat(3, 1fr); gap: 32px; max-width: 900px; margin: 0 auto; }
        .lk-mkt-flyers { display: flex; gap: 16px; overflow-x: auto; padding-bottom: 8px; scrollbar-width: none; -webkit-overflow-scrolling: touch; }
        .lk-mkt-flyers::-webkit-scrollbar { display: none; }

        @media (max-width: 768px) {
          .lk-mkt-hero { grid-template-columns: 1fr; padding: 48px 20px 40px; gap: 0; }
          .lk-mkt-mini-cards { display: none; }
          .lk-mkt-features { grid-template-columns: 1fr 1fr; }
          .lk-mkt-steps { grid-template-columns: 1fr; gap: 20px; }
        }
        @media (max-width: 480px) {
          .lk-mkt-features { grid-template-columns: 1fr; }
        }
      `}</style>
      <CartDrawer open={cartOpen} onClose={() => setCartOpen(false)} appDeals={liveDeals} appStores={liveStores} />

      {/* ── HEADER ────────────────────────────────────────────────── */}
      <header style={{ background: '#fff', borderBottom: '1px solid #e8d9c3', position: 'sticky', top: 0, zIndex: 40, width: '100%' }}>
        <div className="lk-hdr">

          {/* Hamburger — opens sidebar on mobile */}
          <button className="lk-hamburger lk-hdr-menu" onClick={() => setSidebarOpen(o => !o)} style={{ alignItems: 'center', padding: '0 10px', border: 'none', background: 'none', cursor: 'pointer', flexShrink: 0 }}>
            <svg width="22" height="22" fill="none" stroke="#2c1810" strokeWidth="2" strokeLinecap="round" viewBox="0 0 24 24"><path d="M3 12h18M3 6h18M3 18h18"/></svg>
          </button>

          {/* Logo — hide text on mobile */}
          <Logo size={32} className="lk-header-logo lk-hdr-logo" />
          {/* Phones: the app's wordmark instead of the logo tile */}
          <a href="/" className="lk-hdr-brand" style={{ flexDirection: 'column', minWidth: 0, textDecoration: 'none', lineHeight: 1.1 }}>
            <span style={{ fontSize: '1.3rem', fontWeight: 800, letterSpacing: '-0.02em', whiteSpace: 'nowrap' }}>
              <span style={{ color: '#2b140f' }}>Live</span><span style={{ color: '#8b173b' }}>Kaart</span>
            </span>
            <span style={{ fontSize: '0.75rem', color: '#8b6e58', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Live grocery deals</span>
          </a>

          {/* Location pill + dropdown — matches the mobile app (build 11) */}
          <div className="lk-hdr-loc" style={{ position: 'relative', flexShrink: 0 }}>
            {(() => {
              const label = useGpsLocation && hasLocation ? 'Current location' : (homeLocation?.label || 'Set your location')
              const hasLoc = (useGpsLocation && hasLocation) || !!homeLocation
              return (
                <button onClick={() => { setLocDropOpen(o => !o); setZipRowOpen(false) }} className="lk-loc-pill"
                  style={{ display: 'flex', alignItems: 'center', gap: 6, background: hasLoc ? '#f0fdf4' : '#fdf0f4', border: `1px solid ${hasLoc ? '#d1fae5' : '#e8d9c3'}`, borderRadius: 9999, padding: '7px 14px', cursor: 'pointer', maxWidth: 260, ...F }}>
                  <svg width="14" height="14" fill={hasLoc ? '#3d4e2a' : '#6b1a32'} viewBox="0 0 24 24"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5a2.5 2.5 0 110-5 2.5 2.5 0 010 5z"/></svg>
                  <span style={{ fontSize: '0.8rem', fontWeight: 700, color: hasLoc ? '#3d4e2a' : '#6b1a32', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
                  <svg width="11" height="11" fill="none" stroke={hasLoc ? '#3d4e2a' : '#6b1a32'} strokeWidth="2.5" viewBox="0 0 24 24"><path d={locDropOpen ? 'M18 15l-6-6-6 6' : 'M6 9l6 6 6-6'} strokeLinecap="round" strokeLinejoin="round"/></svg>
                </button>
              )
            })()}
            {locDropOpen && (
              <div style={{ position: 'absolute', top: 'calc(100% + 8px)', left: 0, width: 340, maxWidth: '90vw', background: '#fff', border: '1px solid #e8d9c3', borderRadius: 12, boxShadow: '0 10px 34px rgba(0,0,0,0.14)', zIndex: 60, overflow: 'hidden' }}>
                {/* Add address / new one */}
                <button onClick={() => setZipRowOpen(o => !o)}
                  style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '14px 16px', border: 'none', borderBottom: '1px solid #f0ebe3', background: 'transparent', cursor: 'pointer', ...F }}>
                  <svg width="16" height="16" fill="none" stroke="#6b1a32" strokeWidth="2" viewBox="0 0 24 24"><path d="M12 20h9M16.5 3.5a2.12 2.12 0 013 3L7 19l-4 1 1-4z" strokeLinecap="round" strokeLinejoin="round"/></svg>
                  <span style={{ fontSize: '0.88rem', fontWeight: 600, color: '#2c1810', flex: 1, textAlign: 'left' }}>Add address / new one</span>
                  <svg width="14" height="14" fill="none" stroke="#b09880" strokeWidth="2" viewBox="0 0 24 24"><path d={zipRowOpen ? 'M18 15l-6-6-6 6' : 'M9 18l6-6-6-6'} strokeLinecap="round" strokeLinejoin="round"/></svg>
                </button>
                {zipRowOpen && (
                  <div style={{ display: 'flex', gap: 8, padding: '10px 14px', borderBottom: '1px solid #f0ebe3', background: '#fdfaf6' }}>
                    <input value={locInput} onChange={e => setLocInput(e.target.value)}
                      onKeyDown={async e => {
                        if (e.key !== 'Enter' || !locInput.trim()) return
                        setLocLoading(true); const c = await geocodeAddress(locInput.trim()); setLocLoading(false)
                        if (!c) return
                        setHomeLocation({ lat: c.lat, lng: c.lng, label: locInput.trim() }); setUseGpsLocation(false); setLocDropOpen(false); setZipRowOpen(false)
                        const { data: { user: u } } = await supabase.auth.getUser(); if (u) await supabase.auth.updateUser({ data: { home_zip: locInput.trim() } })
                      }}
                      placeholder="e.g. 22031 or Alexandria VA"
                      style={{ flex: 1, background: '#fff', borderRadius: 9, border: '1.5px solid #e8d9c3', padding: '9px 12px', fontSize: '0.85rem', color: '#2c1810', outline: 'none', ...F }} />
                    <button onClick={async () => {
                        if (!locInput.trim()) return
                        setLocLoading(true); const c = await geocodeAddress(locInput.trim()); setLocLoading(false)
                        if (!c) return
                        setHomeLocation({ lat: c.lat, lng: c.lng, label: locInput.trim() }); setUseGpsLocation(false); setLocDropOpen(false); setZipRowOpen(false)
                        const { data: { user: u } } = await supabase.auth.getUser(); if (u) await supabase.auth.updateUser({ data: { home_zip: locInput.trim() } })
                      }} style={{ background: '#6b1a32', color: '#f0e6d6', border: 'none', borderRadius: 9, padding: '0 16px', cursor: 'pointer', fontWeight: 700, fontSize: '0.85rem', ...F }}>
                      {locLoading ? '…' : 'Add'}
                    </button>
                  </div>
                )}
                {/* Current location */}
                <button onClick={() => { requestLocation(); setUseGpsLocation(true); setLocDropOpen(false); setZipRowOpen(false) }}
                  style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '14px 16px', border: 'none', background: 'transparent', cursor: 'pointer', ...F }}>
                  <svg width="16" height="16" fill="#3d4e2a" viewBox="0 0 24 24"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5a2.5 2.5 0 110-5 2.5 2.5 0 010 5z"/></svg>
                  <span style={{ fontSize: '0.88rem', fontWeight: 600, color: '#2c1810' }}>Current location</span>
                </button>
              </div>
            )}
          </div>

          {/* Search + Mic — wide Instacart-style */}
          <div className="lk-hdr-search" style={{ flex: 1, position: 'relative', minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ flex: 1, position: 'relative' }}>
              {aiLoading ? (
                <span style={{ position: 'absolute', left: 14, top: '50%', marginTop: -8, width: 16, height: 16, display: 'inline-block' }}>
                  <span style={{ width: 15, height: 15, border: '2px solid #e8d9c3', borderTop: '2px solid #6b1a32', borderRadius: '50%', display: 'inline-block', animation: 'lkspin 0.7s linear infinite' }} />
                  <style>{`@keyframes lkspin{to{transform:rotate(360deg)}}`}</style>
                </span>
              ) : (
                <svg style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', opacity: 0.4 }} width="16" height="16" fill="none" stroke="#2c1810" strokeWidth="2" viewBox="0 0 24 24"><path d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" strokeLinecap="round"/></svg>
              )}
              <input
                type="text"
                className="lk-search-input"
                placeholder={aiMode ? 'Ask AI anything — cheapest basmati rice, best deal on chicken...' : 'Search stores, products, deals...'}
                value={search}
                onChange={e => setSearch(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') { if (aiMode) handleAiSearch(search); else handleNormalSearch(search); } }}
                style={{ width: '100%', paddingLeft: 42, paddingRight: 110, paddingTop: 10, paddingBottom: 10, border: `1.5px solid ${aiMode ? '#6b1a32' : '#e0d4c8'}`, borderRadius: 9999, fontSize: '0.875rem', color: '#2c1810', outline: 'none', ...F, background: aiMode ? '#fdf6f8' : '#fafaf8', transition: 'all 0.2s', boxShadow: aiMode ? '0 0 0 3px rgba(107,26,50,0.06)' : 'none' }}
              />
              {/* AI Mode pill — inside right of search */}
              <button
                onClick={() => { setAiMode(!aiMode); setAiAnswer(''); setSearch(''); setAiDeals(null); setSearchResults(null) }}
                className="lk-ai-btn"
                style={{ position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)', display: 'flex', alignItems: 'center', gap: 4, padding: '5px 12px', borderRadius: 9999, border: 'none', cursor: 'pointer', fontSize: '0.72rem', fontWeight: 700, background: aiMode ? '#6b1a32' : '#f0e6d6', color: aiMode ? '#fff' : '#6b1a32', transition: 'all 0.2s', letterSpacing: '0.03em', whiteSpace: 'nowrap' }}>
                <svg className="lk-ai-star" width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l2.4 7.4H22l-6.2 4.5 2.4 7.4L12 17l-6.2 4.3 2.4-7.4L2 9.4h7.6z"/></svg>
                <span className="lk-ai-label">AI<span className="lk-ai-mode"> Mode</span></span>
              </button>
            </div>

            </div>{/* end flex row */}
          </div>



          {/* My Store button — owners only */}
          {user?.role === 'owner' && (
            <a href="/store-portal" className="lk-hdr-store" aria-label="My Store"
              style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#3d4e2a', color: '#f0fdf4', border: 'none', borderRadius: 9999, padding: '8px 14px', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer', textDecoration: 'none', whiteSpace: 'nowrap', flexShrink: 0 }}>
              <svg width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>
              <span className="lk-store-text">My Store</span>
            </a>
          )}

          {/* Cart */}
          <button onClick={() => setCartOpen(true)}
            className="lk-cart-btn lk-hdr-cart" aria-label="Cart"
            style={{ display: 'flex', alignItems: 'center', gap: 7, background: '#6b1a32', color: '#f0e6d6', border: 'none', borderRadius: 9999, padding: '8px 16px', fontSize: '0.82rem', fontWeight: 700, cursor: 'pointer', ...F, position: 'relative' }}>
            <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" strokeLinecap="round" strokeLinejoin="round"/></svg>
            <span className="lk-cart-text">Cart</span>
            {count > 0 && (
              <span style={{ position: 'absolute', top: -7, right: -7, background: '#3d4e2a', color: '#f0e6d6', fontSize: 10, fontWeight: 700, width: 18, height: 18, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {count}
              </span>
            )}
          </button>

          {/* Phones: profile, like the app */}
          <a href={user ? '/profile' : '/login'} className="lk-hdr-profile" aria-label={user ? 'Profile' : 'Log in'}
            style={{ width: 40, height: 40, borderRadius: '50%', background: '#f0e6d6', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <svg width="18" height="18" fill="#6b1a32" viewBox="0 0 24 24"><path d="M12 12a5 5 0 100-10 5 5 0 000 10zm0 2c-4.42 0-8 2.24-8 5v1a2 2 0 002 2h12a2 2 0 002-2v-1c0-2.76-3.58-5-8-5z"/></svg>
          </a>
        </div>

      </header>

      {/* Mobile menu */}
      {menuOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(44,24,16,0.5)', zIndex: 50 }} onClick={() => setMenuOpen(false)}>
          <div style={{ background: '#fff', width: 240, height: '100%', padding: 24 }} onClick={e => e.stopPropagation()}>
            <Logo size={28} className="mb-6" />
            {!user ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 20 }}>
                <a href="/login" style={{ padding: '10px', borderRadius: 9999, border: '1.5px solid #6b1a32', background: 'transparent', color: '#6b1a32', fontWeight: 700, ...F, textDecoration: 'none', textAlign: 'center' as const }}>Log in</a>
                <a href="/signup" style={{ padding: '10px', borderRadius: 9999, border: 'none', background: '#6b1a32', color: '#f0e6d6', fontWeight: 700, ...F, textDecoration: 'none', textAlign: 'center' as const }}>Sign up</a>
              </div>
            ) : (
              <div style={{ marginBottom: 16, padding: '10px 0', borderBottom: '1px solid #e8d9c3' }}>
                <p style={{ fontWeight: 700, color: '#2c1810', ...F }}>{user.name}</p>
                <p style={{ fontSize: '0.78rem', color: '#8b6e58', ...F }}>{user.email}</p>
              </div>
            )}
            {NAV.map(n => (
              <button key={n} onClick={() => { setActiveNav(n); setMenuOpen(false) }}
                style={{ display: 'block', width: '100%', textAlign: 'left', padding: '12px 0', borderBottom: '1px solid #f0e6d6', ...F, fontWeight: 600, color: '#2c1810', background: 'none', border: 'none', cursor: 'pointer' } as any}>
                {n}
              </button>
            ))}
          </div>
        </div>
      )}



      {/* ── HERO — logged-out, home page only ───────────────────────── */}
      {!user && activePage === 'home' && (
        <section className="lk-hero-new">
          <div className="lk-hero-new-text">
            {/* Badge */}
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7, background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.18)', borderRadius: 9999, padding: '5px 14px', marginBottom: 22, width: 'fit-content' }}>
              <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#4ade80', flexShrink: 0, display: 'inline-block' }} />
              <span style={{ fontFamily: '-apple-system,sans-serif', fontSize: '0.75rem', fontWeight: 700, color: 'rgba(240,230,214,0.9)', letterSpacing: '0.04em', whiteSpace: 'nowrap' }}>LIVE DEALS NEAR YOU</span>
            </div>
            {/* Headline */}
            <h1 style={{ fontFamily: 'Georgia,"Times New Roman",serif', fontSize: 'clamp(2rem,3vw,3rem)', fontWeight: 700, color: '#f0e6d6', lineHeight: 1.15, marginBottom: 18, letterSpacing: '-0.01em', wordBreak: 'break-word' }}>
              Find the best<br />grocery deals<br />near you
            </h1>
            <p style={{ fontFamily: '-apple-system,sans-serif', color: 'rgba(240,230,214,0.65)', fontSize: '1rem', lineHeight: 1.7, marginBottom: 32, maxWidth: 380 }}>
              Weekly deals, live prices, community events — all in one place.
            </p>
            {/* CTAs */}
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <a href="/signup" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, background: '#f0e6d6', color: '#4a0f20', borderRadius: 9999, padding: '13px 30px', fontWeight: 700, fontSize: '0.95rem', fontFamily: '-apple-system,sans-serif', textDecoration: 'none', letterSpacing: '-0.01em', whiteSpace: 'nowrap' }}>
                Sign up — it's free
              </a>
              <a href="/login" style={{ display: 'inline-flex', alignItems: 'center', color: 'rgba(240,230,214,0.75)', borderRadius: 9999, padding: '13px 20px', fontWeight: 600, fontSize: '0.88rem', fontFamily: '-apple-system,sans-serif', textDecoration: 'none', border: '1.5px solid rgba(240,230,214,0.25)', whiteSpace: 'nowrap' }}>
                Log in
              </a>
            </div>
            {/* Trust stats */}
            <div style={{ display: 'flex', gap: 24, marginTop: 36, flexWrap: 'wrap' }}>
              {[['Live prices', 'from local stores'], ['Free forever', 'no credit card'], ['AI-powered', 'deal search']].map(([v, l]) => (
                <div key={v}>
                  <div style={{ fontFamily: 'Georgia,serif', fontSize: '0.95rem', fontWeight: 700, color: '#f0e6d6', lineHeight: 1 }}>{v}</div>
                  <div style={{ fontFamily: '-apple-system,sans-serif', fontSize: '0.7rem', color: 'rgba(240,230,214,0.5)', marginTop: 3 }}>{l}</div>
                </div>
              ))}
            </div>
          </div>
          <div className="lk-hero-new-img">
            <img src="https://images.unsplash.com/photo-1542838132-92c53300491e?w=900&q=80" alt="Fresh produce at a local grocery store" style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center' }} />
            {/* Left-to-right fade into the maroon background */}
            <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to right, #6b1a32 0%, rgba(107,26,50,0.3) 40%, transparent 70%)' }} />
            {/* Bottom fade */}
            <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, rgba(61,10,26,0.4) 0%, transparent 50%)' }} />
          </div>
        </section>
      )}

      {/* ── SIDEBAR OVERLAY (mobile) ─────────────────────────────────── */}
      {sidebarOpen && <div className="lk-overlay open" onClick={() => setSidebarOpen(false)} />}

      {/* ── BODY: sidebar + main ─────────────────────────────────────── */}
      <div className="lk-body">

        {/* ── SIDEBAR ──────────────────────────────────────────────── */}
        <aside className={`lk-sidebar${sidebarOpen ? ' open' : ''}`}>
          {/* Brand + close, like the app header */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 14px 12px 22px' }}>
            <a href="/" style={{ textDecoration: 'none', lineHeight: 1.1 }}>
              <span style={{ fontSize: '1.25rem', fontWeight: 800, letterSpacing: '-0.02em' }}><span style={{ color: '#2b140f' }}>Live</span><span style={{ color: '#8b173b' }}>Kaart</span></span>
              <span style={{ display: 'block', fontSize: '0.72rem', color: '#8b6e58' }}>Live grocery deals</span>
            </a>
            <button onClick={() => setSidebarOpen(false)} className="lk-sidebar-close" aria-label="Close menu"
              style={{ width: 36, height: 36, borderRadius: '50%', border: 'none', background: '#f6efe6', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <svg width="16" height="16" fill="none" stroke="#2c1810" strokeWidth="2.2" strokeLinecap="round" viewBox="0 0 24 24"><path d="M6 18L18 6M6 6l12 12"/></svg>
            </button>
          </div>

          {/* Profile card */}
          {user ? (
            <a href="/profile" style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '4px 14px 8px', padding: '12px 14px', borderRadius: 16, background: '#fdfaf6', border: '1px solid #efe4d6', textDecoration: 'none' }}>
              <div style={{ width: 42, height: 42, borderRadius: '50%', background: '#6b1a32', color: '#f0e6d6', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, fontWeight: 700, flexShrink: 0 }}>
                {(user.name || user.email || '?')[0].toUpperCase()}
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <p style={{ fontWeight: 700, fontSize: '0.92rem', color: '#2c1810', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{user.name || 'My Account'}</p>
                <p style={{ fontSize: '0.74rem', color: '#8b6e58', margin: '2px 0 0' }}>View profile</p>
              </div>
              <svg width="16" height="16" fill="none" stroke="#b09880" strokeWidth="2" strokeLinecap="round" viewBox="0 0 24 24"><path d="M9 18l6-6-6-6"/></svg>
            </a>
          ) : (
            <div style={{ margin: '4px 14px 8px', padding: 14, borderRadius: 16, background: '#fdfaf6', border: '1px solid #efe4d6' }}>
              <p style={{ margin: '0 0 10px', fontSize: '0.82rem', color: '#5c4636' }}>Save your stores, list and savings.</p>
              <div style={{ display: 'flex', gap: 8 }}>
                <a href="/login" style={{ flex: 1, textAlign: 'center', padding: '9px', borderRadius: 9999, border: '1.5px solid #6b1a32', color: '#6b1a32', fontWeight: 700, fontSize: '0.82rem', textDecoration: 'none' }}>Log in</a>
                <a href="/signup" style={{ flex: 1, textAlign: 'center', padding: '9px', borderRadius: 9999, background: '#6b1a32', color: '#f0e6d6', fontWeight: 700, fontSize: '0.82rem', textDecoration: 'none' }}>Sign up</a>
              </div>
            </div>
          )}

          <p className="lk-nav-label">Browse</p>
          {([
            { key: 'home',        label: 'Home',         sectionId: 'page-top',        icon: 'M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6' },
            { key: 'stores',      label: 'All Stores',   sectionId: 'all-stores',      icon: 'M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4' },
            { key: 'restaurants', label: 'Food Factory', sectionId: 'food-factory',    icon: 'M18 8h1a4 4 0 010 8h-1M2 8h16v9a4 4 0 01-4 4H6a4 4 0 01-4-4V8zM6 1v3M10 1v3M14 1v3' },
            { key: 'events',      label: 'Events',       sectionId: 'events',          icon: 'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z' },
            { key: 'deals',       label: 'Deals',        sectionId: 'deals-near-you',  icon: 'M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A2 2 0 013 12V7a4 4 0 014-4z' },
            { key: 'flyers',      label: 'Flyers',       sectionId: 'flyers',          icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2' },
          ] as const).map(item => (
            <button key={item.key}
              onClick={() => { setActivePage('home'); setSelectedStore(null); setSidebarOpen(false); setTimeout(() => item.key === 'home' ? window.scrollTo({ top: 0, behavior: 'smooth' }) : document.getElementById(item.sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80) }}
              className={`lk-nav-item${activePage === item.key ? ' active' : ''}`}>
              <span className="lk-nav-ico"><svg width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d={item.icon}/></svg></span>
              {item.label}
            </button>
          ))}

          <p className="lk-nav-label">Your account</p>
          <a href="/savings" className="lk-nav-item"><span className="lk-nav-ico"><svg width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg></span>Savings</a>
          {user?.role === 'owner' ? (
            <a href="/store-portal" className="lk-nav-item"><span className="lk-nav-ico"><svg width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2zM9 22V12h6v10"/></svg></span>My Store</a>
          ) : (
            <a href="/list-your-store" className="lk-nav-item"><span className="lk-nav-ico"><svg width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></span>List your store</a>
          )}
          <a href="/contact" className="lk-nav-item"><span className="lk-nav-ico"><svg width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M3 8l9 6 9-6M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"/></svg></span>Contact us</a>

          {/* Footer pinned to the bottom of the drawer */}
          <div style={{ marginTop: 'auto', padding: '16px 0 calc(16px + env(safe-area-inset-bottom))', borderTop: '1px solid #f0e7da' }}>
            {user && (
              <button onClick={async () => { await supabase.auth.signOut(); setSidebarOpen(false) }} className="lk-nav-item" style={{ color: '#9b2c2c' }}>
                <span className="lk-nav-ico" style={{ background: '#fbeeee', color: '#9b2c2c' }}><svg width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"/></svg></span>
                Log out
              </button>
            )}
            <p style={{ margin: '8px 22px 0', fontSize: '0.72rem', color: '#a08670' }}>
              <a href="/privacy" style={{ color: 'inherit' }}>Privacy</a> &middot; <a href="/terms" style={{ color: 'inherit' }}>Terms</a>
            </p>
          </div>
        </aside>

        {/* ── MAIN ─────────────────────────────────────────────────── */}
        <div id="page-top" className="lk-main">
          <main style={{ width: '100%', minWidth: 0 }}>

            {/* ── RESTAURANTS ──────────────────────────────────────── */}
            {activePage === 'restaurants' && (() => {
              const FOOD_TYPES = ['restaurant','fast_food','cafe','desserts','bakery','halal_butcher','home_based','catering','food_truck','mobile']
              const TYPE_LABEL: Record<string,string> = {
                restaurant:    'Restaurant',
                fast_food:     'Fast Food',
                cafe:          'Cafe & Coffee',
                desserts:      'Desserts & Sweets',
                bakery:        'Bakery / Sweets',
                halal_butcher: 'Halal Butcher',
                home_based:    'Home Kitchen',
                catering:      'Catering',
                food_truck:    'Food Truck',
                mobile:        'Pop-up / Mobile',
              }
              const FOOD_CHIPS = [
                { label: 'All' },
                { label: 'Indian / Desi',    match: (s: any) => { const n = s.name.toLowerCase(); return n.includes('india') || n.includes('desi') || n.includes('patel') || n.includes('masala') || n.includes('spice') || n.includes('namaste') || n.includes('curry') || n.includes('biryani') } },
                { label: 'Fast Food',         match: (s: any) => s.store_type === 'fast_food' },
                { label: 'Homemade / Tiffin', match: (s: any) => s.store_type === 'home_based' || s.store_type === 'catering' },
                { label: 'Desserts',          match: (s: any) => s.store_type === 'desserts' || s.store_type === 'bakery' },
                { label: 'Cafe',              match: (s: any) => s.store_type === 'cafe' },
                { label: 'Halal',             match: (s: any) => s.store_type === 'halal_butcher' || s.name.toLowerCase().includes('halal') },
                { label: 'Asian',             match: (s: any) => { const n = s.name.toLowerCase(); return n.includes('asian') || n.includes('chinese') || n.includes('thai') || n.includes('korean') || n.includes('japanese') } },
                { label: 'Middle Eastern',    match: (s: any) => { const n = s.name.toLowerCase(); return n.includes('middle east') || n.includes('arabic') || n.includes('lebanese') || n.includes('persian') || n.includes('afghan') } },
                { label: 'Food Truck',        match: (s: any) => s.store_type === 'food_truck' || s.store_type === 'mobile' },
              ]
              const allFood = enrichedStores.filter(s => FOOD_TYPES.includes(s.store_type ?? ''))
              const chip = FOOD_CHIPS.find(c => c.label === foodCat)
              const restaurants = foodCat === 'All' ? allFood : allFood.filter(chip?.match ?? (() => true))
              return (
                <section style={{ paddingBottom: 40 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                    <div>
                      <h2 style={{ ...F, fontWeight: 800, fontSize: '1.3rem', color: '#2c1810', marginBottom: 4 }}>
                        {effectiveHasLocation ? 'Food Factory near you' : 'Food Factory'}
                      </h2>
                      <p style={{ ...F, color: '#8b6e58', fontSize: '0.85rem' }}>
                        Restaurants, fast food, homemade, desserts, cafes — all in one place
                      </p>
                    </div>
                    <a href="/list-your-store" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '9px 18px', background: '#6b1a32', color: '#f0e6d6', borderRadius: 9999, fontWeight: 700, fontSize: '0.8rem', textDecoration: 'none', ...F, flexShrink: 0 }}>
                      List yours
                    </a>
                  </div>

                  {/* Food category filter chips */}
                  <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 6, margin: '16px 0', scrollbarWidth: 'none' } as any}>
                    {FOOD_CHIPS.map(chip => (
                      <button key={chip.label} onClick={() => setFoodCat(chip.label)}
                        style={{ flexShrink: 0, padding: '7px 16px', borderRadius: 9999, border: '1.5px solid', borderColor: foodCat === chip.label ? '#6b1a32' : '#e8d9c3', background: foodCat === chip.label ? '#6b1a32' : '#fff', color: foodCat === chip.label ? '#f0e6d6' : '#5a3e2b', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer', ...F, whiteSpace: 'nowrap' }}>
                        {chip.label}
                      </button>
                    ))}
                  </div>

                  {restaurants.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '64px 32px', background: '#fff', border: '1.5px solid #e8d9c3', borderRadius: 20 }}>
                      <div style={{ width: 80, height: 80, borderRadius: '50%', background: '#f0e6d6', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px' }}>
                        <svg width="36" height="36" fill="none" stroke="#6b1a32" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M18 8h1a4 4 0 010 8h-1M2 8h16v9a4 4 0 01-4 4H6a4 4 0 01-4-4V8zM6 1v3M10 1v3M14 1v3"/></svg>
                      </div>
                      <p style={{ ...F, fontWeight: 800, fontSize: '1.1rem', color: '#2c1810', marginBottom: 8 }}>No food places listed yet</p>
                      <p style={{ ...F, color: '#8b6e58', fontSize: '0.9rem', lineHeight: 1.6, maxWidth: 400, margin: '0 auto 24px' }}>
                        Restaurant, fast food, home kitchen, cafe, food truck? Get listed free and reach thousands of customers.
                      </p>
                      <a href="/list-your-store" style={{ display: 'inline-block', background: '#6b1a32', color: '#f0e6d6', ...F, fontWeight: 700, fontSize: '0.9rem', padding: '12px 28px', borderRadius: 9999, textDecoration: 'none' }}>
                        List your food place
                      </a>
                    </div>
                  ) : (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 16 }}>
                      {restaurants.map(r => {
                        const initials = r.short || r.name.slice(0,2).toUpperCase()
                        const restDeals = activeDeals.filter(d => d.storeId === r.id && !(d as any).isEvent)
                        return (
                          <div key={r.id} style={{ background: '#fff', border: '1.5px solid #e8d9c3', borderRadius: 18, overflow: 'hidden', cursor: 'pointer', transition: 'box-shadow 0.15s' }}
                            onMouseEnter={e => (e.currentTarget as HTMLElement).style.boxShadow = '0 6px 24px rgba(107,26,50,0.12)'}
                            onMouseLeave={e => (e.currentTarget as HTMLElement).style.boxShadow = 'none'}>
                            {/* Banner */}
                            <div style={{ height: 72, background: `${r.color}18`, display: 'flex', alignItems: 'center', padding: '0 18px', gap: 14 }}>
                              <div style={{ width: 52, height: 52, borderRadius: 14, background: r.logo_url ? '#fff' : r.bg, border: '2px solid #e8d9c3', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', flexShrink: 0 }}>
                                {r.logo_url
                                  ? <img src={r.logo_url} alt={r.name} style={{ width: '80%', height: '80%', objectFit: 'contain' }} />
                                  : <span style={{ fontWeight: 900, fontSize: 18, color: r.color }}>{initials}</span>}
                              </div>
                              <div>
                                <p style={{ ...F, fontWeight: 800, fontSize: '0.95rem', color: '#2c1810', margin: 0 }}>{r.name}</p>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 3 }}>
                                  <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 9999, background: '#f0e6d6', color: '#6b1a32' }}>
                                    {TYPE_LABEL[r.store_type ?? ''] || 'Food'}
                                  </span>
                                  {r.distanceMi != null && (
                                    <span style={{ fontSize: 10, color: '#8b6e58' }}>{r.distanceMi < 1 ? `${Math.round(r.distanceMi * 5280)} ft` : `${r.distanceMi.toFixed(1)} mi`}</span>
                                  )}
                                </div>
                              </div>
                            </div>
                            <div style={{ padding: '12px 18px 16px' }}>
                              {r.city && <p style={{ ...F, fontSize: '0.8rem', color: '#8b6e58', marginBottom: 8 }}>{r.city}</p>}
                              {restDeals.length > 0 ? (
                                <div>
                                  <p style={{ ...F, fontSize: '0.72rem', fontWeight: 700, color: '#8b6e58', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6 }}>
                                    {restDeals.length} active special{restDeals.length !== 1 ? 's' : ''}
                                  </p>
                                  {restDeals.slice(0, 2).map(d => (
                                    <div key={d.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '5px 0', borderTop: '1px solid #f0e6d6' }}>
                                      <span style={{ ...F, fontSize: '0.8rem', color: '#2c1810', fontWeight: 600 }}>{d.item}</span>
                                      {d.price > 0 && <span style={{ ...F, fontSize: '0.85rem', fontWeight: 800, color: '#6b1a32' }}>${d.price.toFixed(2)}</span>}
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <p style={{ ...F, fontSize: '0.78rem', color: '#b09880' }}>No active specials right now</p>
                              )}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}

                  {/* CTA for home-based / WhatsApp businesses */}
                  <div style={{ marginTop: 28, background: '#fff3ee', border: '1.5px solid #f5cba7', borderRadius: 16, padding: '20px 24px', display: 'flex', alignItems: 'center', gap: 16 }}>
                    <div style={{ flexShrink: 0, width: 44, height: 44, borderRadius: 12, background: '#6b1a32', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <svg width="22" height="22" fill="none" stroke="#f0e6d6" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>
                    </div>
                    <div style={{ flex: 1 }}>
                      <p style={{ ...F, fontWeight: 700, fontSize: '0.9rem', color: '#2c1810', marginBottom: 3 }}>Running a home kitchen or food business?</p>
                      <p style={{ ...F, fontSize: '0.8rem', color: '#8b6e58', lineHeight: 1.5 }}>
                        Home chefs, tiffin services, catering businesses — stop relying on WhatsApp groups. Get a free listing and reach thousands of customers in your area.
                      </p>
                    </div>
                    <a href="/list-your-store" style={{ flexShrink: 0, padding: '9px 20px', background: '#6b1a32', color: '#f0e6d6', borderRadius: 9999, fontWeight: 700, fontSize: '0.82rem', textDecoration: 'none', ...F }}>
                      Get listed free
                    </a>
                  </div>
                </section>
              )
            })()}

            {/* ── EVENTS TAB ───────────────────────────────────────── */}
            {activePage === 'events' && (() => {
              const mobileVendors = enrichedStores.filter(s => s.store_type === 'mobile')
              return (
                <section style={{ paddingBottom: 40 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
                    <div>
                      <h2 style={{ ...F, fontWeight: 800, fontSize: '1.3rem', color: '#2c1810', marginBottom: 4 }}>
                        {effectiveHasLocation ? 'Events & pop-ups near you' : 'Events & pop-ups'}
                      </h2>
                      <p style={{ ...F, color: '#8b6e58', fontSize: '0.85rem' }}>
                        Community events, pop-up vendors, farmers markets, and special sales
                      </p>
                    </div>
                    <a href="/list-your-store" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '9px 18px', background: '#6b1a32', color: '#f0e6d6', borderRadius: 9999, fontWeight: 700, fontSize: '0.8rem', textDecoration: 'none', ...F, flexShrink: 0 }}>
                      Post an event
                    </a>
                  </div>

                  {/* Posted events from deals */}
                  {liveEvents.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 28 }}>
                      {liveEvents.map((ev: any) => {
                        const store = activeStores.find(s => s.id === ev.storeId)
                        const lines = (ev.description || '').split('\n')
                        const timeline = lines[0] || ''
                        const detail   = lines.slice(1).join(' ').trim()
                        return (
                          <div key={ev.id} style={{ background: '#fff', border: '1.5px solid #e8d9c3', borderRadius: 16, padding: '20px', display: 'flex', gap: 16, alignItems: 'flex-start' }}>
                            <div style={{ width: 4, borderRadius: 9999, background: '#6b1a32', alignSelf: 'stretch', flexShrink: 0 }} />
                            {ev.imageUrl && <img src={ev.imageUrl} alt={ev.item} style={{ width: 80, height: 80, borderRadius: 12, objectFit: 'cover', flexShrink: 0 }} />}
                            <div style={{ flex: 1 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                                <span style={{ background: '#6b1a32', color: '#f0e6d6', fontSize: 10, fontWeight: 800, padding: '2px 9px', borderRadius: 9999 }}>EVENT</span>
                                <h3 style={{ ...F, fontWeight: 700, fontSize: '1rem', color: '#1a1a1a', margin: 0 }}>{ev.item}</h3>
                              </div>
                              {timeline && <p style={{ ...F, fontSize: '0.82rem', color: '#6b1a32', fontWeight: 600, marginBottom: 4 }}>{timeline}</p>}
                              {detail   && <p style={{ ...F, fontSize: '0.8rem', color: '#8b6e58', lineHeight: 1.5, marginBottom: 4 }}>{detail}</p>}
                              {store && <p style={{ ...F, fontSize: '0.78rem', color: '#b09880' }}>{store.name}{store.city ? ` · ${store.city}` : ''}</p>}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}

                  {/* Mobile / pop-up vendors */}
                  {mobileVendors.length > 0 && (
                    <div style={{ marginBottom: 28 }}>
                      <h3 style={{ ...F, fontWeight: 700, fontSize: '0.9rem', color: '#2c1810', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#6b1a32', display: 'inline-block' }} />
                        Pop-up vendors near you
                      </h3>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 12 }}>
                        {mobileVendors.map(v => (
                          <div key={v.id} style={{ background: '#fff', border: '1.5px solid #e8d9c3', borderRadius: 14, padding: '16px', display: 'flex', gap: 12, alignItems: 'center' }}>
                            <div style={{ width: 44, height: 44, borderRadius: 12, background: v.bg, border: '1.5px solid #e8d9c3', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, overflow: 'hidden' }}>
                              {v.logo_url
                                ? <img src={v.logo_url} alt={v.name} style={{ width: '80%', height: '80%', objectFit: 'contain' }} />
                                : <span style={{ fontWeight: 900, fontSize: 16, color: v.color }}>{v.short}</span>}
                            </div>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <p style={{ ...F, fontWeight: 700, fontSize: '0.88rem', color: '#2c1810', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{v.name}</p>
                              <p style={{ ...F, fontSize: '0.75rem', color: '#8b6e58', margin: 0 }}>
                                {v.city || 'Local vendor'}{v.distanceMi != null ? ` · ${v.distanceMi.toFixed(1)} mi` : ''}
                              </p>
                              <span style={{ fontSize: 10, fontWeight: 700, background: '#f0e6d6', color: '#6b1a32', padding: '1px 7px', borderRadius: 9999 }}>Pop-up</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Empty state */}
                  {liveEvents.length === 0 && mobileVendors.length === 0 && (
                    <div style={{ textAlign: 'center', padding: '64px 32px', background: '#fff', border: '1.5px solid #e8d9c3', borderRadius: 20 }}>
                      <div style={{ width: 80, height: 80, borderRadius: '50%', background: '#f0e6d6', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px' }}>
                        <svg width="36" height="36" fill="none" stroke="#6b1a32" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
                      </div>
                      <p style={{ ...F, fontWeight: 800, fontSize: '1.1rem', color: '#2c1810', marginBottom: 8 }}>No events near you yet</p>
                      <p style={{ ...F, color: '#8b6e58', fontSize: '0.9rem', lineHeight: 1.6, maxWidth: 420, margin: '0 auto 24px' }}>
                        This is where pop-up vendors, cultural festivals, farmers market sellers, and community events will appear. Store owners post events from their portal.
                      </p>
                      <a href="/list-your-store" style={{ display: 'inline-block', background: '#6b1a32', color: '#f0e6d6', ...F, fontWeight: 700, fontSize: '0.9rem', padding: '12px 28px', borderRadius: 9999, textDecoration: 'none' }}>
                        List your business or event
                      </a>
                    </div>
                  )}
                </section>
              )
            })()}

            {/* ── AI MODE ANSWER (spinner lives in the search bar) ── */}
            {aiMode && !aiLoading && aiAnswer && (
              <div style={{ marginBottom: 20, background: '#fdf6f8', border: '1.5px solid #e8d9c3', borderRadius: 14, padding: '14px 18px' }}>
                {(() => {
                  try {
                    const parsed = JSON.parse(aiAnswer)
                    const msg = Array.isArray(parsed) ? null : parsed?.message
                    return (
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                        <img src="/beetroot-icon.png" style={{ width: 22, height: 22, objectFit: 'contain', flexShrink: 0, marginTop: 2 }} alt="Beet" />
                        <p style={{ fontFamily: '-apple-system,sans-serif', fontSize: '0.9rem', color: '#2c1810', margin: 0, lineHeight: 1.6 }}>{msg || 'Here are the results I found.'}</p>
                      </div>
                    )
                  } catch { return null }
                })()}
              </div>
            )}

            {/* ── AI RECIPE BOX (recipe questions only) ─────────────── */}
            {aiMode && !aiLoading && aiAnswer && (() => {
              let recipe: any = null
              try { recipe = JSON.parse(aiAnswer)?.recipe } catch {}
              if (!recipe || !Array.isArray(recipe.ingredients) || recipe.ingredients.length === 0) return null
              const times = [recipe.prep && `Prep ${recipe.prep}`, recipe.cook && `Cook ${recipe.cook}`, recipe.serves && `Serves ${recipe.serves}`].filter(Boolean)
              return (
                <div style={{ marginBottom: 20, background: '#fff', border: '1.5px solid #e8d9c3', borderRadius: 14, padding: '14px 18px' }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                    <span style={{ ...F, fontSize: '0.7rem', fontWeight: 800, letterSpacing: '0.06em', color: '#6b1a32' }}>RECIPE</span>
                    {times.length > 0 && <span style={{ ...F, fontSize: '0.82rem', color: '#5a3e2b' }}>{times.join('  |  ')}</span>}
                  </div>
                  <p style={{ ...F, fontWeight: 700, fontSize: '0.85rem', color: '#1a1a1a', margin: '0 0 6px' }}>Ingredients</p>
                  <ul style={{ margin: 0, paddingLeft: 18, columns: '2 220px', columnGap: 24 }}>
                    {recipe.ingredients.map((item: string, i: number) => (
                      <li key={i} style={{ ...F, fontSize: '0.84rem', color: '#2c1810', lineHeight: 1.7, breakInside: 'avoid' }}>{item}</li>
                    ))}
                  </ul>
                </div>
              )
            })()}

            {/* ── AI DEAL CARDS ────────────────────────────────────── */}
            {aiMode && aiDeals && aiDeals.length > 0 && (
              <section id="deals" style={{ marginBottom: 28 }}>
                {(() => { try { return JSON.parse(aiAnswer)?.recipe } catch { return null } })() && (
                  <h2 style={{ fontSize: '1.1rem', fontWeight: 800, color: '#1a1a1a', ...F, margin: '0 0 12px' }}>Get the ingredients</h2>
                )}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(155px, 1fr))', gap: 12 }}>
                  {aiDeals.map((deal: any, i: number) => (
                    <div key={i} style={{ background: '#fff', border: '1.5px solid #e8d9c3', borderRadius: 14, padding: '16px 14px', display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <p style={{ ...F, fontWeight: 800, fontSize: '1.05rem', color: '#6b1a32', margin: 0 }}>{deal.price}</p>
                      <p style={{ ...F, fontWeight: 600, fontSize: '0.85rem', color: '#1a1a1a', margin: 0, lineHeight: 1.3 }}>{deal.title}</p>
                      <p style={{ ...F, fontSize: '0.75rem', color: '#8b6e58', margin: 0 }}>{deal.store}</p>
                      <span style={{ alignSelf: 'flex-start', fontSize: '0.65rem', background: '#fdf4e7', border: '1px solid #e8d9c3', padding: '2px 8px', borderRadius: 9999, color: '#5a3e2b' }}>{deal.category}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* ── NORMAL SEARCH RESULTS ────────────────────────────── */}
            {!aiMode && searchResults && (searchResults.products.length > 0 || searchResults.deals.length > 0) && (
              <section style={{ marginBottom: 28 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                  <h2 style={{ fontSize: '1.1rem', fontWeight: 800, color: '#1a1a1a', ...F, margin: 0 }}>Search results</h2>
                  <button onClick={() => { setSearchResults(null); setSearch('') }} style={{ ...F, fontSize: '0.78rem', fontWeight: 700, color: '#6b1a32', background: 'none', border: 'none', cursor: 'pointer' }}>Clear</button>
                </div>
                {searchResults.products.length > 0 && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(155px, 1fr))', gap: 12, marginBottom: 16 }}>
                    {searchResults.products.map((p: any) => (
                      <div key={p.id} style={{ background: '#fff', border: '1.5px solid #e8d9c3', borderRadius: 14, overflow: 'hidden' }}>
                        {p.photo_url && (
                          <div style={{ height: 100, background: '#fdfaf6', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <img src={p.photo_url} alt={p.name} style={{ maxHeight: 90, maxWidth: '90%', objectFit: 'contain' }} onError={e => { (e.target as HTMLImageElement).style.display = 'none' }} />
                          </div>
                        )}
                        <div style={{ padding: '12px 12px 14px' }}>
                          <p style={{ ...F, fontWeight: 800, fontSize: '1rem', color: '#6b1a32', margin: '0 0 2px' }}>${p.price}{p.unit ? ` / ${p.unit}` : ''}</p>
                          <p style={{ ...F, fontWeight: 600, fontSize: '0.82rem', color: '#1a1a1a', margin: '0 0 4px', lineHeight: 1.3 }}>{p.name}</p>
                          <p style={{ ...F, fontSize: '0.72rem', color: '#8b6e58', margin: 0 }}>{p.store_name}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {searchResults.deals.length > 0 && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(155px, 1fr))', gap: 12 }}>
                    {searchResults.deals.map((d: any) => (
                      <div key={d.id} style={{ background: '#fff', border: '1.5px solid #e8d9c3', borderRadius: 14, overflow: 'hidden' }}>
                        {d.photo_url && (
                          <div style={{ height: 100, background: '#fdfaf6', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <img src={d.photo_url} alt={d.title} style={{ maxHeight: 90, maxWidth: '90%', objectFit: 'contain' }} onError={e => { (e.target as HTMLImageElement).style.display = 'none' }} />
                          </div>
                        )}
                        <div style={{ padding: '12px 12px 14px' }}>
                          <p style={{ ...F, fontWeight: 800, fontSize: '1rem', color: '#6b1a32', margin: '0 0 2px' }}>${d.price}</p>
                          <p style={{ ...F, fontWeight: 600, fontSize: '0.82rem', color: '#1a1a1a', margin: '0 0 4px', lineHeight: 1.3 }}>{d.title}</p>
                          <p style={{ ...F, fontSize: '0.72rem', color: '#8b6e58', margin: 0 }}>{d.store_name}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* ── GROCERY TAB ──────────────────────────────────────── */}
            {(activePage === 'home' || activePage === 'stores' || activePage === 'flyers') && (<>

            {/* Location now lives in the header pill (matches mobile) */}

            {/* ── STORE DETAIL VIEW ─────────────────────────────────── */}
            {selectedStore && (() => {
              const storeKey = selectedStore.toLowerCase().split(' ')[0]
              const allStoreDeals = activeDeals.filter(d => d.store.toLowerCase().includes(storeKey))
              const catKey = selectedCategory?.split('_')[0]
              const dealsToShow = catKey ? allStoreDeals.filter(d => d.category.toLowerCase().includes(catKey)) : allStoreDeals
              const circularUrl = getCircularUrl(selectedStore)

              const BackBtn = () => (
                <button onClick={() => { setSelectedStore(null); setSelectedCategory(null); window.scrollTo({ top: 0, behavior: 'smooth' }) }}
                  style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#6b1a32', border: 'none', borderRadius: 9999, padding: '8px 18px', cursor: 'pointer', ...F, fontSize: '0.82rem', fontWeight: 700, color: '#f0e6d6', flexShrink: 0 }}>
                  <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24" strokeLinecap="round"><path d="M15 18l-6-6 6-6"/></svg>
                  Back
                </button>
              )

              const DealCard = ({ deal }: { deal: any }) => {
                const qty = getQty(String(deal.id))
                const store = activeStores.find((s: any) => s.id === deal.storeId)
                return (
                  <div style={{ background: '#fff', border: '1px solid #e8d9c3', borderRadius: 14, overflow: 'hidden', flexShrink: 0, width: 180 }}>
                    <div style={{ height: 120, background: store ? `${store.color}0D` : '#fdfaf6', position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <ProductImage imageUrl={deal.imageUrl} searchQuery={deal.searchQuery} alt={deal.item} storeColor={store?.color} />
                    </div>
                    <div style={{ padding: '10px 12px' }}>
                      <p style={{ ...F, fontWeight: 700, fontSize: '1rem', color: '#1a1a1a', margin: '0 0 2px' }}>${deal.price}</p>
                      <p style={{ ...F, fontSize: '0.75rem', color: '#1a1a1a', lineHeight: 1.3, margin: '0 0 8px' }}>{deal.item}</p>
                      {qty === 0
                        ? <button onClick={() => addItem({ id: String(deal.id), name: deal.item, price: deal.price, original: deal.original, store: deal.store, storeId: deal.storeId, category: deal.category })}
                            style={{ width: '100%', padding: '8px', borderRadius: 9999, border: 'none', background: '#6b1a32', color: '#f0e6d6', fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer', ...F }}>
                            Add to cart
                          </button>
                        : <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: '#f0e6d6', borderRadius: 9999, padding: '4px 8px' }}>
                            <button onClick={() => updateQty(String(deal.id), qty - 1)} style={{ width: 26, height: 26, borderRadius: '50%', border: 'none', background: '#6b1a32', cursor: 'pointer', fontSize: 16, fontWeight: 700, color: '#f0e6d6', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>−</button>
                            <span style={{ ...F, fontWeight: 700, fontSize: '0.9rem', color: '#1a1a1a' }}>{qty}</span>
                            <button onClick={() => addItem({ id: String(deal.id), name: deal.item, price: deal.price, original: deal.original, store: deal.store, storeId: deal.storeId, category: deal.category })} style={{ width: 26, height: 26, borderRadius: '50%', border: 'none', background: '#6b1a32', cursor: 'pointer', fontSize: 16, fontWeight: 700, color: '#f0e6d6', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>+</button>
                          </div>
                      }
                    </div>
                  </div>
                )
              }

              /* ── CHAIN / FLYER VIEW (Walmart, Costco, etc.) ── */
              if (storeType === 'chain') {
                const today = new Date()
                const end = new Date(today); end.setDate(today.getDate() + (6 - today.getDay()))
                const fmt = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
                const storeColor = nameToColor(selectedStore)
                return (
                  <div>
                    {/* Header */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '16px 0 20px', borderBottom: '1px solid #e8d9c3', marginBottom: 24 }}>
                      {storeLogo && <img src={storeLogo} alt={selectedStore} style={{ width: 56, height: 56, objectFit: 'contain', border: '1px solid #e8d9c3', borderRadius: 12, padding: 4 }} onError={e => { (e.target as HTMLImageElement).style.display = 'none' }} />}
                      <div style={{ flex: 1 }}>
                        <h2 style={{ ...F, fontWeight: 800, fontSize: '1.3rem', color: '#1a1a1a', margin: '0 0 3px' }}>{selectedStore}</h2>
                        <p style={{ ...F, fontSize: '0.78rem', color: '#8b6e58', margin: 0 }}>Valid {fmt(today)} – {fmt(end)}</p>
                      </div>
                      {(() => {
                        const storeData = enrichedStores.find((s: any) => s.name === selectedStore)
                        const mapsUrl = storeData?.lat && storeData?.lng
                          ? `https://www.google.com/maps/dir/?api=1&destination=${storeData.lat},${storeData.lng}&travelmode=driving`
                          : `https://www.google.com/maps/search/${encodeURIComponent(selectedStore ?? '')}`
                        return (
                          <a href={mapsUrl} target="_blank" rel="noopener noreferrer"
                            style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: '0.75rem', fontWeight: 700, color: '#6b1a32', background: '#fdf6f8', border: '1.5px solid #e8c8d0', padding: '8px 14px', borderRadius: 9999, textDecoration: 'none', flexShrink: 0 }}>
                            <svg width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z" strokeLinecap="round"/><circle cx="12" cy="9" r="2.5"/></svg>
                            Directions
                          </a>
                        )
                      })()}
                    </div>

                    {/* Store info card */}
                    {(() => {
                      const CHAIN_INFO: Record<string, { desc: string; hours: string }> = {
                        'Costco':         { desc: 'Wide selection of high-quality groceries, bulk household essentials, and premium goods at warehouse prices. Membership required.', hours: 'Mon–Fri 10am–8:30pm · Sat 9:30am–6pm · Sun 10am–6pm' },
                        'Walmart':        { desc: 'Everyday low prices on groceries, produce, meat, dairy, and household essentials. Pickup and delivery available.', hours: 'Most locations open 6am–11pm daily' },
                        "Trader Joe's":   { desc: 'Unique private-label products, seasonal items, and international foods at everyday low prices. No membership needed.', hours: 'Mon–Sun 8am–9pm' },
                        'Whole Foods':    { desc: 'Premium organic and natural groceries, locally sourced produce, and specialty items. Amazon Prime discounts available.', hours: 'Mon–Sun 7am–10pm' },
                        'Target':         { desc: 'Groceries, fresh produce, and pantry staples alongside clothing, electronics, and home goods — all in one store.', hours: 'Mon–Sun 8am–10pm' },
                        'Aldi':           { desc: 'Exclusively stocked with high-quality private-label brands at prices up to 50% less than traditional grocery stores.', hours: 'Mon–Sun 9am–8pm' },
                        "Sam's Club":     { desc: 'Bulk groceries, fresh produce, and household staples at members-only warehouse prices. Great for large families.', hours: 'Mon–Fri 10am–8pm · Sat 9am–8pm · Sun 10am–6pm' },
                        'Kroger':         { desc: 'Full-service grocery with fresh produce, deli, bakery, pharmacy, and fuel rewards. Weekly specials available.', hours: 'Most locations open 6am–11pm daily' },
                        'Publix':         { desc: 'Renowned for customer service, fresh departments, and weekly BOGO deals on thousands of items.', hours: 'Mon–Sun 7am–10pm' },
                        'H-E-B':          { desc: 'Texas-favorite grocery with outstanding fresh departments, local products, and unbeatable weekly specials.', hours: 'Most locations open 6am–11pm daily' },
                        'Wegmans':        { desc: 'Award-winning grocery known for exceptional prepared foods, an enormous cheese selection, and restaurant-quality departments.', hours: 'Most locations open 24 hours' },
                        'Sprouts':        { desc: 'Farmers market-style grocery focused on fresh, natural, and organic products at affordable prices.', hours: 'Mon–Sun 7am–10pm' },
                        'Patel Brothers': { desc: 'The largest South Asian grocery chain in the US. Extensive selection of Indian spices, lentils, rice, frozen foods, and fresh produce.', hours: 'Mon–Sun 9am–9pm' },
                        'H Mart':         { desc: 'Premier Asian grocery supermarket with fresh seafood, Korean, Chinese, and Japanese products, and a large prepared food section.', hours: 'Mon–Sun 8am–9pm' },
                      }
                      const chainName = selectedStore ? Object.keys(CHAIN_INFO).find(k => selectedStore.toLowerCase().includes(k.toLowerCase())) : null
                      const info = chainName ? CHAIN_INFO[chainName] : null
                      const localStoreData = enrichedStores.find((s: any) => s.name === selectedStore)
                      const nearbyMatch = selectedStore ? matchChainToNearby(selectedStore, nearbyGoogleStores) : null
                      const hours = info?.hours ?? nearbyMatch?.opening_hours?.weekday_text?.[0] ?? null
                      const desc = info?.desc ?? (localStoreData ? 'Local grocery store with live in-store pricing. Prices updated directly by the store owner.' : null)
                      const storeRealDist = localStoreData ? realDistances[localStoreData.id] : null
                      const distLabel = storeRealDist
                        ? `${storeRealDist.distanceMi} mi · ${storeRealDist.driveMinutes} min`
                        : null
                      if (!desc && !hours && !distLabel) return null
                      return (
                        <div style={{ background: '#fdfaf6', border: '1.5px solid #e8d9c3', borderRadius: 16, padding: '16px 18px', marginBottom: 20 }}>
                          {desc && <p style={{ ...F, fontSize: '0.82rem', color: '#3a2a1e', lineHeight: 1.6, margin: '0 0 12px' }}>{desc}</p>}
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                            {/* LiveKaart pricing badge — differentiator vs Instacart */}
                            <div style={{ display: 'flex', alignItems: 'center', gap: 5, background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 9999, padding: '5px 11px' }}>
                              <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#16a34a', display: 'inline-block' }} />
                              <span style={{ ...F, fontSize: '0.72rem', fontWeight: 700, color: '#15803d' }}>Actual in-store prices · No markup</span>
                            </div>
                            {distLabel && (
                              <div style={{ display: 'flex', alignItems: 'center', gap: 5, background: '#fff', border: '1px solid #e8d9c3', borderRadius: 9999, padding: '5px 11px' }}>
                                <svg width="10" height="10" fill="none" stroke="#6b1a32" strokeWidth="2" viewBox="0 0 24 24"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z" strokeLinecap="round"/><circle cx="12" cy="9" r="2.5"/></svg>
                                <span style={{ ...F, fontSize: '0.72rem', fontWeight: 600, color: '#3a2a1e' }}>{distLabel}</span>
                              </div>
                            )}
                          </div>
                          {hours && (
                            <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid #e8d9c3' }}>
                              <p style={{ ...F, fontSize: '0.68rem', fontWeight: 800, color: '#8b6e58', letterSpacing: '0.06em', margin: '0 0 4px' }}>STORE HOURS</p>
                              <p style={{ ...F, fontSize: '0.78rem', color: '#3a2a1e', margin: 0 }}>{hours}</p>
                            </div>
                          )}
                        </div>
                      )
                    })()}

                    {/* Category filter pills */}
                    <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 8, marginBottom: 20, WebkitOverflowScrolling: 'touch' } as any}>
                      {['All', ...STORE_CATEGORIES.map(c => c.label)].map(label => {
                        const key = label === 'All' ? null : STORE_CATEGORIES.find(c => c.label === label)?.key ?? null
                        const active = selectedCategory === key
                        return (
                          <button key={label} onClick={() => setSelectedCategory(key)}
                            style={{ flexShrink: 0, padding: '8px 18px', borderRadius: 9999, border: `1.5px solid ${active ? '#6b1a32' : '#e8d9c3'}`, background: active ? '#6b1a32' : '#fff', color: active ? '#f0e6d6' : '#2c1810', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer', ...F, whiteSpace: 'nowrap' }}>
                            {label}
                          </button>
                        )
                      })}
                    </div>

                    {/* Uploaded flyer posters */}
                    {storeFlyerImages.length > 0 && (
                      <div style={{ marginBottom: 28 }}>
                        <p style={{ ...F, fontSize: '0.75rem', fontWeight: 700, color: '#8b6e58', letterSpacing: '0.06em', marginBottom: 12 }}>WEEKLY CIRCULAR</p>
                        <div style={{ display: 'flex', gap: 12, overflowX: 'auto', WebkitOverflowScrolling: 'touch' } as any}>
                          {storeFlyerImages.map((fl: any, flIdx: number) => (
                            <div key={fl.id} onClick={() => requireAuth(() => setFlyerLightbox({ image_url: fl.image_url, store_name: fl.store_name || selectedStore || '', valid_until: fl.valid_until || '', logoUrl: storeLogo, idx: flIdx, pool: 'store' }))} style={{ flexShrink: 0, display: 'block', borderRadius: 12, overflow: 'hidden', border: '1.5px solid #e8d9c3', maxWidth: '100%', cursor: 'zoom-in' }}>
                              <img src={fl.image_url} alt={fl.title} style={{ display: 'block', maxWidth: 700, width: '90vw', height: 'auto', objectFit: 'contain' }} />
                              <div style={{ padding: '8px 14px', background: '#fdfaf6', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <span style={{ ...F, fontSize: '0.78rem', fontWeight: 700, color: '#1a1a1a' }}>{fl.title}</span>
                                <span style={{ ...F, fontSize: '0.7rem', color: '#8b6e58' }}>Valid until {fl.valid_until} — click to enlarge</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Flyer-style dense product grid */}
                    {dealsToShow.length > 0 ? (
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 10 }}>
                        {dealsToShow.map(deal => {
                          const qty = getQty(String(deal.id))
                          const store = activeStores.find((s: any) => s.id === deal.storeId)
                          return (
                            <div key={deal.id} style={{ background: '#fff', border: '1px solid #e8d9c3', borderRadius: 10, overflow: 'hidden' }}>
                              <div style={{ height: 130, background: store ? `${store.color}0D` : '#fdfaf6', position: 'relative' }}>
                                <ProductImage imageUrl={deal.imageUrl} searchQuery={deal.searchQuery} alt={deal.item} storeColor={store?.color} />
                              </div>
                              <div style={{ padding: '8px 10px' }}>
                                {(() => {
                                  const [whole, cents] = deal.price.toFixed(2).split('.')
                                  const hasOrig = deal.original > deal.price
                                  const savings = hasOrig ? (deal.original - deal.price).toFixed(2) : null
                                  return (
                                    <div style={{ marginBottom: 6 }}>
                                      <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }}>
                                        <span style={{ ...F, fontSize: '0.6rem', fontWeight: 700, color: '#6b1a32' }}>Now</span>
                                        <div style={{ display: 'flex', alignItems: 'flex-start' }}>
                                          <span style={{ ...F, fontSize: '0.7rem', fontWeight: 900, color: '#6b1a32', lineHeight: 1.2 }}>$</span>
                                          <span style={{ ...F, fontSize: '1.35rem', fontWeight: 900, color: '#6b1a32', lineHeight: 1 }}>{whole}</span>
                                          <span style={{ ...F, fontSize: '0.62rem', fontWeight: 900, color: '#6b1a32', lineHeight: 1, marginTop: 1 }}>{cents}</span>
                                        </div>
                                        {hasOrig && <span style={{ ...F, fontSize: '0.68rem', color: '#b09880', textDecoration: 'line-through' }}>${deal.original.toFixed(2)}</span>}
                                      </div>
                                      {savings && (
                                        <div style={{ display: 'inline-flex', marginTop: 3, background: '#fdf4f6', border: '1px solid #e8c4cc', borderRadius: 5, padding: '1px 7px' }}>
                                          <span style={{ ...F, fontSize: '0.64rem', fontWeight: 700, color: '#6b1a32' }}>You save ${savings}</span>
                                        </div>
                                      )}
                                    </div>
                                  )
                                })()}
                                <p style={{ ...F, fontSize: '0.72rem', color: '#1a1a1a', lineHeight: 1.3, margin: '0 0 8px', WebkitLineClamp: 2, overflow: 'hidden', display: '-webkit-box', WebkitBoxOrient: 'vertical' } as any}>{deal.item}</p>
                                {qty === 0
                                  ? <button onClick={() => addItem({ id: String(deal.id), name: deal.item, price: deal.price, original: deal.original, store: deal.store, storeId: deal.storeId, category: deal.category })}
                                      style={{ width: '100%', padding: '6px', borderRadius: 7, border: 'none', background: storeColor, color: '#fff', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer', ...F }}>
                                      Add to cart
                                    </button>
                                  : <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
                                      <button onClick={() => updateQty(String(deal.id), qty - 1)} style={{ width: 24, height: 24, borderRadius: '50%', border: 'none', background: storeColor, cursor: 'pointer', fontWeight: 700, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14 }}>−</button>
                                      <span style={{ ...F, fontWeight: 700 }}>{qty}</span>
                                      <button onClick={() => addItem({ id: String(deal.id), name: deal.item, price: deal.price, original: deal.original, store: deal.store, storeId: deal.storeId, category: deal.category })} style={{ width: 24, height: 24, borderRadius: '50%', border: 'none', background: storeColor, cursor: 'pointer', fontWeight: 700, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14 }}>+</button>
                                    </div>
                                }
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    ) : (
                      <div style={{ textAlign: 'center', padding: '60px 32px', background: '#fdfaf6', borderRadius: 16, border: '1px solid #e8d9c3' }}>
                        <p style={{ ...F, fontWeight: 700, fontSize: '1rem', color: '#2c1810', marginBottom: 8 }}>No deals for this store yet</p>
                        <p style={{ ...F, color: '#8b6e58', fontSize: '0.85rem' }}>Check back soon — deals are added by the community.</p>
                      </div>
                    )}
                  </div>
                )
              }

              /* ── LOCAL / INSTACART VIEW (desi stores) ── */
              const localStoreObj = enrichedStores.find((s: any) => s.name === selectedStore)
              const activeCats = (localStoreObj?.store_type && CATEGORIES_BY_STORE_TYPE[localStoreObj.store_type])
                ? CATEGORIES_BY_STORE_TYPE[localStoreObj.store_type]
                : STORE_CATEGORIES
              return (
                <div>
                  {/* Header */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 0 16px', borderBottom: '1px solid #e8d9c3', marginBottom: 16 }}>
                    {storeLogo && <img src={storeLogo} alt={selectedStore} style={{ width: 44, height: 44, objectFit: 'contain', border: '1px solid #e8d9c3', borderRadius: 10 }} onError={e => { (e.target as HTMLImageElement).style.display = 'none' }} />}
                    <div style={{ flex: 1 }}>
                      <h2 style={{ ...F, fontWeight: 800, fontSize: '1.2rem', color: '#1a1a1a', margin: 0 }}>{selectedStore}</h2>
                      {allStoreDeals.length > 0
                        ? <p style={{ ...F, fontSize: '0.75rem', color: '#3d4e2a', margin: '2px 0 0', fontWeight: 600 }}>{allStoreDeals.length} deals available</p>
                        : <p style={{ ...F, fontSize: '0.75rem', color: '#8b6e58', margin: '2px 0 0' }}>Browse by category</p>}
                    </div>
                  </div>

                  {/* Search bar for this store */}
                  <div style={{ position: 'relative', marginBottom: 20 }}>
                    <svg style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', opacity: 0.4 }} width="16" height="16" fill="none" stroke="#2c1810" strokeWidth="2" viewBox="0 0 24 24"><path d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" strokeLinecap="round"/></svg>
                    <input type="text" placeholder={`Search ${selectedStore}...`}
                      style={{ width: '100%', paddingLeft: 42, paddingRight: 16, paddingTop: 12, paddingBottom: 12, border: '1.5px solid #e8d9c3', borderRadius: 9999, fontSize: '0.9rem', color: '#2c1810', outline: 'none', ...F, background: '#fafaf8', boxSizing: 'border-box' }}
                      onFocus={e => { e.target.style.borderColor = '#6b1a32' }}
                      onBlur={e => { e.target.style.borderColor = '#e8d9c3' }} />
                  </div>

                  {/* Category horizontal scroll */}
                  <div style={{ display: 'flex', gap: 12, overflowX: 'auto', paddingBottom: 10, marginBottom: 24, WebkitOverflowScrolling: 'touch' } as any}>
                    {[{ key: null, label: 'All Deals', sub: '' }, ...activeCats].map(cat => {
                      const active = selectedCategory === cat.key
                      return (
                        <button key={cat.label} onClick={() => setSelectedCategory(cat.key ?? null)}
                          style={{ flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, padding: '12px 16px', borderRadius: 14, border: `1.5px solid ${active ? '#6b1a32' : '#e8d9c3'}`, background: active ? '#fdf6f8' : '#fff', cursor: 'pointer', minWidth: 90 }}>
                          <span style={{ ...F, fontWeight: 700, fontSize: '0.8rem', color: active ? '#6b1a32' : '#1a1a1a', whiteSpace: 'nowrap' }}>{cat.label}</span>
                          {(cat as any).sub && <span style={{ ...F, fontSize: '0.65rem', color: '#8b6e58', textAlign: 'center', lineHeight: 1.2 }}>{(cat as any).sub}</span>}
                        </button>
                      )
                    })}
                  </div>

                  {/* Best sellers horizontal scroll */}
                  {!selectedCategory && allStoreDeals.length > 0 && (
                    <section style={{ marginBottom: 28 }}>
                      <h3 style={{ ...F, fontWeight: 800, fontSize: '1.1rem', color: '#1a1a1a', marginBottom: 14 }}>Best sellers</h3>
                      <div style={{ display: 'flex', gap: 12, overflowX: 'auto', paddingBottom: 8, WebkitOverflowScrolling: 'touch' } as any}>
                        {allStoreDeals.slice(0, 8).map(deal => <DealCard key={deal.id} deal={deal} />)}
                      </div>
                    </section>
                  )}

                  {/* Category sections */}
                  {selectedCategory ? (
                    <section>
                      <h3 style={{ ...F, fontWeight: 800, fontSize: '1.1rem', color: '#1a1a1a', marginBottom: 14 }}>
                        {activeCats.find(c => c.key === selectedCategory)?.label}
                      </h3>
                      {dealsToShow.length > 0 ? (
                        <div className="lk-deals-grid">
                          {dealsToShow.map(deal => {
                            const store = activeStores.find((s: any) => s.id === deal.storeId)
                            const qty = getQty(String(deal.id))
                            return (
                              <div key={deal.id} style={{ background: '#fff', border: '1px solid #e8d9c3', borderRadius: 14, overflow: 'hidden' }}>
                                <div className="lk-deal-img" style={{ background: store ? `${store.color}0D` : '#fdfaf6', position: 'relative' }}>
                                  <ProductImage imageUrl={deal.imageUrl} searchQuery={deal.searchQuery} alt={deal.item} storeColor={store?.color} />
                                  <div style={{ position: 'absolute', top: 8, left: 8, background: '#6b1a32', color: '#f0e6d6', fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 7, ...F }}>-{pct(deal.price, deal.original)}%</div>
                                </div>
                                <div style={{ padding: 12 }}>
                                  <h4 style={{ ...F, fontWeight: 700, fontSize: '0.85rem', color: '#1a1a1a', lineHeight: 1.3, marginBottom: 8 }}>{deal.item}</h4>
                                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                    <div>
                                      {(() => {
                                        const [whole, cents] = deal.price.toFixed(2).split('.')
                                        const hasOrig = deal.original > deal.price
                                        const savings = hasOrig ? (deal.original - deal.price).toFixed(2) : null
                                        return (
                                          <>
                                            <div style={{ display: 'flex', alignItems: 'baseline', gap: 5 }}>
                                              <span style={{ ...F, fontSize: '0.62rem', fontWeight: 700, color: '#6b1a32' }}>Now</span>
                                              <div style={{ display: 'flex', alignItems: 'flex-start' }}>
                                                <span style={{ ...F, fontSize: '0.72rem', fontWeight: 900, color: '#6b1a32', lineHeight: 1.2 }}>$</span>
                                                <span style={{ ...F, fontSize: '1.4rem', fontWeight: 900, color: '#6b1a32', lineHeight: 1 }}>{whole}</span>
                                                <span style={{ ...F, fontSize: '0.65rem', fontWeight: 900, color: '#6b1a32', lineHeight: 1, marginTop: 2 }}>{cents}</span>
                                              </div>
                                              {hasOrig && <span style={{ ...F, fontSize: '0.7rem', color: '#b09880', textDecoration: 'line-through' }}>${deal.original.toFixed(2)}</span>}
                                            </div>
                                            {savings && (
                                              <div style={{ display: 'inline-flex', marginTop: 3, background: '#fdf4f6', border: '1px solid #e8c4cc', borderRadius: 5, padding: '1px 7px' }}>
                                                <span style={{ ...F, fontSize: '0.64rem', fontWeight: 700, color: '#6b1a32' }}>You save ${savings}</span>
                                              </div>
                                            )}
                                          </>
                                        )
                                      })()}
                                    </div>
                                    {qty === 0
                                      ? <button onClick={() => addItem({ id: String(deal.id), name: deal.item, price: deal.price, original: deal.original, store: deal.store, storeId: deal.storeId, category: deal.category })} style={{ width: 32, height: 32, borderRadius: '50%', border: 'none', background: '#6b1a32', color: '#f0e6d6', fontSize: 20, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', fontWeight: 700 }}>+</button>
                                      : <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                                          <button onClick={() => updateQty(String(deal.id), qty - 1)} style={{ width: 26, height: 26, borderRadius: '50%', border: '1.5px solid #d9c9b5', background: '#f0e6d6', cursor: 'pointer', fontSize: 15, fontWeight: 700, color: '#6b1a32', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>−</button>
                                          <span style={{ ...F, fontWeight: 700, fontSize: '0.9rem', color: '#1a1a1a', minWidth: 14, textAlign: 'center' }}>{qty}</span>
                                          <button onClick={() => addItem({ id: String(deal.id), name: deal.item, price: deal.price, original: deal.original, store: deal.store, storeId: deal.storeId, category: deal.category })} style={{ width: 26, height: 26, borderRadius: '50%', border: 'none', background: '#6b1a32', cursor: 'pointer', fontSize: 17, fontWeight: 700, color: '#f0e6d6', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>+</button>
                                        </div>
                                    }
                                  </div>
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      ) : (
                        <div style={{ textAlign: 'center', padding: '40px 32px', background: '#fdfaf6', borderRadius: 16, border: '1px solid #e8d9c3' }}>
                          <p style={{ ...F, color: '#8b6e58' }}>No deals in this category yet.</p>
                        </div>
                      )}
                    </section>
                  ) : allStoreDeals.length === 0 && storeProducts.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '60px 32px', background: '#fdfaf6', borderRadius: 16, border: '1px solid #e8d9c3' }}>
                      <p style={{ ...F, fontWeight: 700, color: '#2c1810', fontSize: '1rem', marginBottom: 8 }}>No items yet</p>
                      <p style={{ ...F, color: '#8b6e58', fontSize: '0.85rem' }}>Products and deals will appear here once added.</p>
                    </div>
                  ) : (
                    /* All deals by category sections */
                    STORE_CATEGORIES.map(cat => {
                      const catDeals = allStoreDeals.filter(d => d.category.toLowerCase().includes(cat.key.split('_')[0]))
                      if (catDeals.length === 0) return null
                      return (
                        <section key={cat.key} style={{ marginBottom: 28 }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                            <h3 style={{ ...F, fontWeight: 800, fontSize: '1rem', color: '#1a1a1a', margin: 0 }}>{cat.label}</h3>
                            <button onClick={() => setSelectedCategory(cat.key)} style={{ fontSize: '0.78rem', fontWeight: 700, color: '#6b1a32', background: 'none', border: 'none', cursor: 'pointer', ...F }}>See all</button>
                          </div>
                          <div style={{ display: 'flex', gap: 12, overflowX: 'auto', paddingBottom: 8, WebkitOverflowScrolling: 'touch' } as any}>
                            {catDeals.map(deal => <DealCard key={deal.id} deal={deal} />)}
                          </div>
                        </section>
                      )
                    })
                  )}

                  {/* Product catalog — grouped by category */}
                  {storeProducts.length > 0 && (() => {
                    const CATALOG_CAT_LABELS: Record<string, string> = {
                      rice_grains: 'Rice & Grains', dal_lentils: 'Dal & Lentils', spices: 'Spices',
                      flours: 'Flours', oils_ghee: 'Oils & Ghee', snacks: 'Snacks',
                      frozen: 'Frozen', beverages: 'Beverages', dairy: 'Dairy',
                      produce: 'Fresh Produce', pooja: 'Pooja Items', household: 'Household',
                    }
                    const grouped: Record<string, any[]> = {}
                    storeProducts.forEach((p: any) => { if (!grouped[p.category]) grouped[p.category] = []; grouped[p.category].push(p) })
                    return (
                      <div style={{ marginTop: allStoreDeals.length > 0 ? 32 : 0 }}>
                        {allStoreDeals.length > 0 && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
                            <div style={{ flex: 1, height: 1, background: '#e8d9c3' }} />
                            <span style={{ ...F, fontSize: '0.75rem', fontWeight: 700, color: '#8b6e58', letterSpacing: '0.08em' }}>FULL CATALOG</span>
                            <div style={{ flex: 1, height: 1, background: '#e8d9c3' }} />
                          </div>
                        )}
                        {Object.entries(grouped).map(([catKey, items]) => (
                          <section key={catKey} style={{ marginBottom: 28 }}>
                            <h3 style={{ ...F, fontWeight: 800, fontSize: '1rem', color: '#1a1a1a', marginBottom: 14 }}>
                              {CATALOG_CAT_LABELS[catKey] ?? catKey}
                            </h3>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 12 }}>
                              {(items as any[]).map((p: any) => {
                                // Stable numeric ID from UUID for cart compatibility
                                const numId = Math.abs(p.id.split('').reduce((h: number, c: string) => (Math.imul(31, h) + c.charCodeAt(0)) | 0, 0))
                                const qty = getQty(String(numId))
                                return (
                                  <div key={p.id} style={{ background: '#fff', border: '1px solid #e8d9c3', borderRadius: 14, overflow: 'hidden' }}>
                                    <div style={{ height: 120, background: '#fdfaf6', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                                      {p.photo_url
                                        ? <img src={p.photo_url} alt={p.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                        : <svg width="36" height="36" fill="none" stroke="#e8d9c3" strokeWidth="1.5" viewBox="0 0 24 24"><path d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" strokeLinecap="round"/></svg>}
                                    </div>
                                    <div style={{ padding: '10px 12px' }}>
                                      <p style={{ ...F, fontWeight: 700, fontSize: '0.82rem', color: '#1a1a1a', margin: '0 0 2px', lineHeight: 1.3 }}>{p.name}</p>
                                      {p.brand && <p style={{ ...F, fontSize: '0.68rem', color: '#8b6e58', margin: '0 0 2px' }}>{p.brand}</p>}
                                      {p.unit && <p style={{ ...F, fontSize: '0.68rem', color: '#b09880', margin: '0 0 6px' }}>{p.unit}</p>}
                                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                        <span style={{ ...F, fontWeight: 800, fontSize: '1rem', color: '#1a1a1a' }}>${Number(p.price).toFixed(2)}</span>
                                        {qty === 0
                                          ? <button onClick={() => addItem({ id: String(numId), name: p.name, price: Number(p.price), original: Number(p.price), store: selectedStore!, storeId: '', category: p.category })}
                                              style={{ width: 30, height: 30, borderRadius: '50%', border: 'none', background: '#6b1a32', color: '#fff', fontSize: 18, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', fontWeight: 700 }}>+</button>
                                          : <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                                              <button onClick={() => updateQty(String(numId), qty - 1)} style={{ width: 26, height: 26, borderRadius: '50%', border: '1.5px solid #d9c9b5', background: '#f0e6d6', cursor: 'pointer', fontSize: 14, fontWeight: 700, color: '#6b1a32', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>−</button>
                                              <span style={{ ...F, fontWeight: 700, fontSize: '0.88rem', minWidth: 14, textAlign: 'center' }}>{qty}</span>
                                              <button onClick={() => addItem({ id: String(numId), name: p.name, price: Number(p.price), original: Number(p.price), store: selectedStore!, storeId: '', category: p.category })} style={{ width: 26, height: 26, borderRadius: '50%', border: 'none', background: '#6b1a32', cursor: 'pointer', fontSize: 16, fontWeight: 700, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>+</button>
                                            </div>
                                        }
                                      </div>
                                    </div>
                                  </div>
                                )
                              })}
                            </div>
                          </section>
                        ))}
                      </div>
                    )
                  })()}
                </div>
              )
            })()}

            {/* ── MAIN GROCERY VIEW (no store selected) ────────────── */}
            {!selectedStore && (<>


            {/* ── SECTION 1: IN-STORE PRICES ──────────────────────── */}
            {activePage === 'home' && (
              <section id="in-store-prices" style={{ marginBottom: 36 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                  <h2 style={{ fontSize: '1.1rem', fontWeight: 800, color: '#1a1a1a', ...F, margin: 0 }}>Stores</h2>
                  {enrichedStores.filter((s: any) => !['restaurant','fast_food','cafe','desserts','bakery','halal_butcher','home_based','catering','food_truck','mobile'].includes(s.store_type)).length > 0 && (
                    <button onClick={() => setShowAllInStore(s => !s)} style={{ ...F, fontSize: '0.8rem', fontWeight: 700, color: '#6b1a32', background: 'none', border: 'none', cursor: 'pointer' }}>
                      {showAllInStore ? 'Show less' : 'Show all →'}
                    </button>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 8, marginBottom: 14, scrollbarWidth: 'none' } as any}>
                  {['All', 'Indian', 'Asian', 'Halal', 'Organic'].map(cat => (
                    <button key={cat} onClick={() => setInStoreCat(cat)}
                      style={{ flexShrink: 0, padding: '6px 14px', borderRadius: 9999, border: '1.5px solid', borderColor: inStoreCat === cat ? '#6b1a32' : '#e8d9c3', background: inStoreCat === cat ? '#6b1a32' : '#fff', color: inStoreCat === cat ? '#f0e6d6' : '#5a3e2b', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer', ...F, whiteSpace: 'nowrap' }}>
                      {cat}
                    </button>
                  ))}
                </div>
                {(() => {
                  const FOOD_TYPES = ['restaurant','fast_food','cafe','desserts','bakery','halal_butcher','home_based','catering','food_truck','mobile']
                  const filtered = enrichedStores.filter((s: any) => {
                    if (FOOD_TYPES.includes(s.store_type)) return false
                    // "Near you" cap: hide stores farther than 50 miles once we have a location
                    if (effectiveHasLocation && typeof s.distanceMi === 'number' && s.distanceMi > 50) return false
                    if (inStoreCat === 'All') return true
                    const n = s.name.toLowerCase()
                    if (inStoreCat === 'Indian') return n.includes('india') || n.includes('desi') || n.includes('patel') || n.includes('spice') || n.includes('masala') || n.includes('namaste')
                    if (inStoreCat === 'Asian') return n.includes('asian') || n.includes('h mart') || n.includes('ranch') || n.includes('lotte') || n.includes('seafood') || n.includes('oriental')
                    if (inStoreCat === 'Halal') return n.includes('halal')
                    if (inStoreCat === 'Organic') return n.includes('organic') || n.includes('natural') || n.includes('green')
                    return true
                  })
                  const displayed = showAllInStore ? filtered : filtered.slice(0, 10)
                  if (filtered.length === 0) return (
                    <div style={{ padding: '20px 4px', color: '#8b6e58', fontSize: '0.82rem', ...F }}>
                      No enrolled stores yet. <a href="/contact" style={{ color: '#6b1a32', fontWeight: 700 }}>List your store free →</a>
                    </div>
                  )
                  return (
                    <div style={showAllInStore
                      ? { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 12 }
                      : { display: 'flex', gap: 12, overflowX: 'auto', paddingBottom: 8, scrollbarWidth: 'none', WebkitOverflowScrolling: 'touch' } as any}>
                      {displayed.map((store: any) => (
                        <button key={store.id}
                          onClick={() => { window.location.href = `/store/${store.id}` }}
                          style={{ flexShrink: 0, width: showAllInStore ? '100%' : 180, background: '#fff', border: '1.5px solid #e8d9c3', borderRadius: 16, padding: '16px 14px', cursor: 'pointer', textAlign: 'left', transition: 'box-shadow 0.15s, border-color 0.15s' }}
                          onMouseEnter={e => { (e.currentTarget as HTMLElement).style.borderColor = '#6b1a32'; (e.currentTarget as HTMLElement).style.boxShadow = '0 4px 16px rgba(107,26,50,0.1)' }}
                          onMouseLeave={e => { (e.currentTarget as HTMLElement).style.borderColor = '#e8d9c3'; (e.currentTarget as HTMLElement).style.boxShadow = 'none' }}>
                          <div style={{ width: 44, height: 44, borderRadius: 10, background: '#fdf6f8', border: '1px solid #e8d9c3', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 10, overflow: 'hidden' }}>
                            {store.logo_url
                              ? <img src={store.logo_url} alt={store.name} style={{ width: '82%', height: '82%', objectFit: 'contain' }} onError={e => { (e.target as HTMLImageElement).style.display = 'none' }} />
                              : <span style={{ fontSize: 15, fontWeight: 900, color: store.color }}>{store.short}</span>}
                          </div>
                          <p style={{ ...F, fontWeight: 700, fontSize: '0.85rem', color: '#1a1a1a', margin: '0 0 3px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{store.name}</p>
                          {store.distanceMi != null
                            ? <p style={{ ...F, fontSize: '0.72rem', color: '#555', margin: '0 0 3px', fontWeight: 600 }}>{store.distanceMi.toFixed(1)} mi · {store.driveMinutes ?? estimateDriveMinutes(store.distanceMi)} min</p>
                            : store.city ? <p style={{ ...F, fontSize: '0.72rem', color: '#8b6e58', margin: '0 0 3px' }}>{store.city}</p> : <div style={{ marginBottom: 3 }} />}
                          <p style={{ ...F, fontSize: '0.7rem', color: '#8b6e58', margin: '0 0 10px' }}>{store.typeLabel}</p>
                          <span style={{ fontSize: '0.62rem', fontWeight: 700, color: '#3d4e2a', background: '#f0fdf4', border: '1px solid #d1fae5', padding: '2px 8px', borderRadius: 9999 }}>Live prices</span>
                        </button>
                      ))}
                    </div>
                  )
                })()}
              </section>
            )}

            {/* ── SECTION 2: DEALS NEAR YOU ───────────────────────── */}
            {activePage === 'home' && (() => {
              const dealsByStore = new Map<string, { store: any; deals: any[] }>()
              for (const deal of liveDeals) {
                if ((deal as any).isEvent) continue
                const s = enrichedStores.find((s: any) => s.name.toLowerCase() === deal.store.toLowerCase())
                if (!s) continue
                // "Near you" cap: skip stores farther than 50 miles once we have a location
                if (effectiveHasLocation && typeof s.distanceMi === 'number' && s.distanceMi > 50) continue
                if (!dealsByStore.has(s.id)) dealsByStore.set(s.id, { store: s, deals: [] })
                dealsByStore.get(s.id)!.deals.push(deal)
              }
              const storesWithDeals = Array.from(dealsByStore.values())
                .sort((a, b) => (a.store.distanceMi ?? 999) - (b.store.distanceMi ?? 999))
              const dealsCatFiltered = storesWithDeals.filter(({ deals }) => {
                if (dealsNearCat === 'All') return true
                return deals.some((d: any) => d.category?.toLowerCase().includes(dealsNearCat.toLowerCase()))
              })
              const displayedDeals = showAllDeals ? dealsCatFiltered : dealsCatFiltered.slice(0, 8)
              return (
                <section id="deals-near-you" style={{ marginBottom: 36 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                    <h2 style={{ fontSize: '1.1rem', fontWeight: 800, color: '#1a1a1a', ...F, margin: 0 }}>Deals near you</h2>
                    {storesWithDeals.length > 0 && (
                      <button onClick={() => setShowAllDeals(s => !s)} style={{ ...F, fontSize: '0.8rem', fontWeight: 700, color: '#6b1a32', background: 'none', border: 'none', cursor: 'pointer' }}>
                        {showAllDeals ? 'Show less' : 'Show all →'}
                      </button>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 8, marginBottom: 14, scrollbarWidth: 'none' } as any}>
                    {['All', 'Rice', 'Spices', 'Dairy', 'Produce', 'Snacks', 'Frozen'].map(cat => (
                      <button key={cat} onClick={() => setDealsNearCat(cat)}
                        style={{ flexShrink: 0, padding: '6px 14px', borderRadius: 9999, border: '1.5px solid', borderColor: dealsNearCat === cat ? '#6b1a32' : '#e8d9c3', background: dealsNearCat === cat ? '#6b1a32' : '#fff', color: dealsNearCat === cat ? '#f0e6d6' : '#5a3e2b', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer', ...F, whiteSpace: 'nowrap' }}>
                        {cat}
                      </button>
                    ))}
                  </div>
                  {dealsCatFiltered.length === 0 ? (
                    <div style={{ padding: '20px 4px', color: '#8b6e58', fontSize: '0.82rem', ...F }}>No active deals near you right now.</div>
                  ) : (
                    <div style={{ display: 'flex', gap: 12, overflowX: 'auto', paddingBottom: 8, scrollbarWidth: 'none', WebkitOverflowScrolling: 'touch' } as any}>
                      {displayedDeals.map(({ store, deals }) => {
                        const topCats = Array.from(new Set(deals.map((d: any) => d.category).filter(Boolean))).slice(0, 3)
                        return (
                          <button key={store.id}
                            onClick={() => { const d = deals.find((x: any) => x.photo_url); if (d) setImageModal({ imageUrl: d.photo_url, title: d.item, storeName: store.name }); else window.location.href = `/store/${store.id}` }}
                            style={{ flexShrink: 0, width: 165, background: '#fff', border: '1.5px solid #e8d9c3', borderRadius: 16, padding: '14px 12px', cursor: 'pointer', textAlign: 'left', transition: 'box-shadow 0.15s, border-color 0.15s' }}
                            onMouseEnter={e => { (e.currentTarget as HTMLElement).style.borderColor = '#6b1a32'; (e.currentTarget as HTMLElement).style.boxShadow = '0 4px 16px rgba(107,26,50,0.1)' }}
                            onMouseLeave={e => { (e.currentTarget as HTMLElement).style.borderColor = '#e8d9c3'; (e.currentTarget as HTMLElement).style.boxShadow = 'none' }}>
                            <div style={{ width: 44, height: 44, borderRadius: 10, background: '#fdf6f8', border: '1px solid #e8d9c3', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 10, overflow: 'hidden' }}>
                              {store.logo_url
                                ? <img src={store.logo_url} alt={store.name} style={{ width: '82%', height: '82%', objectFit: 'contain' }} onError={e => { (e.target as HTMLImageElement).style.display = 'none' }} />
                                : <span style={{ fontSize: 15, fontWeight: 900, color: store.color }}>{store.short}</span>}
                            </div>
                            <p style={{ ...F, fontWeight: 700, fontSize: '0.82rem', color: '#1a1a1a', margin: '0 0 2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{store.name}</p>
                            {store.realDist
                              ? <p style={{ ...F, fontSize: '0.7rem', color: '#555', margin: '0 0 4px', fontWeight: 500 }}>{store.distanceMi.toFixed(1)} mi · {store.driveMinutes} min</p>
                              : store.city
                                ? <p style={{ ...F, fontSize: '0.7rem', color: '#8b6e58', margin: '0 0 4px', fontWeight: 500 }}>{store.city}</p>
                                : null}
                            <p style={{ ...F, fontSize: '0.72rem', color: '#6b1a32', fontWeight: 700, margin: '0 0 8px' }}>{deals.length} deal{deals.length !== 1 ? 's' : ''}</p>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3 }}>
                              {topCats.map((cat: any) => (
                                <span key={cat} style={{ fontSize: '0.62rem', color: '#5a3e2b', background: '#fdf4e7', border: '1px solid #e8d9c3', padding: '1px 6px', borderRadius: 9999 }}>{cat}</span>
                              ))}
                            </div>
                          </button>
                        )
                      })}
                    </div>
                  )}
                </section>
              )
            })()}


            {/* ── SECTION 3.5: FLYERS — weekly ads from local chains ── */}
            {(activePage === 'home' || activePage === 'flyers') && liveFlyers.length > 0 && (
              <section id="flyers" style={{ marginBottom: 36 }}>
                <div style={{ marginBottom: 10 }}>
                  <h2 style={{ fontSize: '1.1rem', fontWeight: 800, color: '#1a1a1a', ...F, margin: 0 }}>Flyers</h2>
                  <p style={{ ...F, fontSize: '0.82rem', color: '#8b6e58', fontStyle: 'italic', margin: '2px 0 0' }}>Weekly ads from local chains</p>
                </div>
                <div style={{ display: 'flex', gap: 14, overflowX: 'auto', paddingBottom: 6 }}>
                  {liveFlyers.map((f: any, idx: number) => (
                    <div key={f.id}
                      onClick={() => setFlyerLightbox({ image_url: f.image_url, store_name: f.store_name, valid_until: f.valid_until ?? '', logoUrl: null, idx, pool: 'live' })}
                      style={{ flexShrink: 0, width: 200, background: '#fff', borderRadius: 14, border: '1px solid #e8d9c3', overflow: 'hidden', cursor: 'pointer' }}>
                      <div style={{ width: '100%', height: 140, background: '#f0e6d6', overflow: 'hidden' }}>
                        <img src={f.image_url} alt={f.title || f.store_name} style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          onError={e => { (e.target as HTMLImageElement).style.display = 'none' }} />
                      </div>
                      <div style={{ padding: '10px 12px 12px' }}>
                        <p style={{ ...F, fontWeight: 800, fontSize: '0.9rem', color: '#1a1a1a', margin: '0 0 2px' }}>{f.store_name}</p>
                        <p style={{ ...F, fontSize: '0.78rem', color: '#8b6e58', margin: 0 }}>{f.title || 'Weekly Ad'}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* ── SECTION 4: EVENTS ───────────────────────────────── */}
            {activePage === 'home' && (
              <section id="events" style={{ marginBottom: 36 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                  <h2 style={{ fontSize: '1.1rem', fontWeight: 800, color: '#1a1a1a', ...F, margin: 0 }}>Events</h2>
                  {liveEvents.length > 0 && (
                    <button onClick={() => setShowAllEvents(s => !s)} style={{ ...F, fontSize: '0.8rem', fontWeight: 700, color: '#6b1a32', background: 'none', border: 'none', cursor: 'pointer' }}>
                      {showAllEvents ? 'Show less' : 'Show all →'}
                    </button>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 8, marginBottom: 14, scrollbarWidth: 'none' } as any}>
                  {['All', 'Sales', 'Festivals', 'Tastings', 'Community'].map((cat, i) => (
                    <button key={cat} style={{ flexShrink: 0, padding: '6px 14px', borderRadius: 9999, border: '1.5px solid', borderColor: i === 0 ? '#6b1a32' : '#e8d9c3', background: i === 0 ? '#6b1a32' : '#fff', color: i === 0 ? '#f0e6d6' : '#5a3e2b', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer', ...F, whiteSpace: 'nowrap' }}>
                      {cat}
                    </button>
                  ))}
                </div>
                {liveEvents.length === 0 ? (
                  <div style={{ background: '#fff', border: '1.5px solid #e8d9c3', borderRadius: 16, padding: '28px 24px', textAlign: 'center' }}>
                    <div style={{ width: 44, height: 44, borderRadius: '50%', background: '#fdf4e7', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 10px' }}>
                      <svg width="20" height="20" fill="none" stroke="#8b6e58" strokeWidth="1.8" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18" strokeLinecap="round"/></svg>
                    </div>
                    <p style={{ ...F, fontSize: '0.88rem', fontWeight: 700, color: '#2c1810', margin: '0 0 4px' }}>No events posted yet</p>
                    <p style={{ ...F, fontSize: '0.78rem', color: '#8b6e58', margin: 0 }}>Store owners can post in-store events, sales, and tastings here</p>
                  </div>
                ) : (
                  <div style={{ display: 'flex', gap: 12, overflowX: 'auto', paddingBottom: 8, scrollbarWidth: 'none', WebkitOverflowScrolling: 'touch' } as any}>
                    {(() => {
                      const evByStore = new Map<string, { store: any; events: any[] }>()
                      for (const ev of liveEvents) {
                        const s = activeStores.find(s => s.id === ev.storeId) || { id: ev.store, name: ev.store || 'Unknown', logo_url: null, color: '#6b1a32', short: (ev.store || 'EV').slice(0,2).toUpperCase(), city: null, realDist: false, distanceMi: null, driveMinutes: null }
                        const key = s.id
                        if (!evByStore.has(key)) evByStore.set(key, { store: s, events: [] })
                        evByStore.get(key)!.events.push(ev)
                      }
                      return Array.from(evByStore.values()).map(({ store, events }) => {
                        const firstImg = events.find(e => e.imageUrl)
                        return (
                          <button key={store.id}
                            onClick={() => { if (firstImg) setImageModal({ imageUrl: firstImg.imageUrl, title: firstImg.item, storeName: store.name }); else if (store.id) window.location.href = `/store/${store.id}` }}
                            style={{ flexShrink: 0, width: 165, background: '#fff', border: '1.5px solid #e8d9c3', borderRadius: 16, padding: '14px 12px', cursor: 'pointer', textAlign: 'left', transition: 'box-shadow 0.15s, border-color 0.15s' }}
                            onMouseEnter={e => { (e.currentTarget as HTMLElement).style.borderColor = '#6b1a32'; (e.currentTarget as HTMLElement).style.boxShadow = '0 4px 16px rgba(107,26,50,0.1)' }}
                            onMouseLeave={e => { (e.currentTarget as HTMLElement).style.borderColor = '#e8d9c3'; (e.currentTarget as HTMLElement).style.boxShadow = 'none' }}>
                            <div style={{ width: 44, height: 44, borderRadius: 10, background: '#fdf6f8', border: '1px solid #e8d9c3', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 10, overflow: 'hidden' }}>
                              {store.logo_url
                                ? <img src={store.logo_url} alt={store.name} style={{ width: '82%', height: '82%', objectFit: 'contain' }} onError={e => { (e.target as HTMLImageElement).style.display = 'none' }} />
                                : <span style={{ fontSize: 15, fontWeight: 900, color: store.color }}>{store.short}</span>}
                            </div>
                            <p style={{ ...F, fontWeight: 700, fontSize: '0.82rem', color: '#1a1a1a', margin: '0 0 2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{store.name}</p>
                            {store.realDist
                              ? <p style={{ ...F, fontSize: '0.7rem', color: '#555', margin: '0 0 4px', fontWeight: 500 }}>{store.distanceMi.toFixed(1)} mi · {store.driveMinutes} min</p>
                              : store.city ? <p style={{ ...F, fontSize: '0.7rem', color: '#8b6e58', margin: '0 0 4px', fontWeight: 500 }}>{store.city}</p> : null}
                            <p style={{ ...F, fontSize: '0.72rem', color: '#6b1a32', fontWeight: 700, margin: '0 0 8px' }}>{events.length} event{events.length !== 1 ? 's' : ''}</p>
                            <span style={{ fontSize: '0.62rem', color: '#5a3e2b', background: '#fdf4e7', border: '1px solid #e8d9c3', padding: '1px 6px', borderRadius: 9999 }}>Event</span>
                          </button>
                        )
                      })
                    })()}
                  </div>
                )}
              </section>
            )}

            {/* ── SECTION 5: RESTAURANTS ──────────────────────────── */}
            {activePage === 'home' && (
              <section id="food-factory" style={{ marginBottom: 36 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                  <h2 style={{ fontSize: '1.1rem', fontWeight: 800, color: '#1a1a1a', ...F, margin: 0 }}>Food Factory</h2>
                  <button onClick={() => setActivePage('restaurants')} style={{ ...F, fontSize: '0.8rem', fontWeight: 700, color: '#6b1a32', background: 'none', border: 'none', cursor: 'pointer' }}>Show all →</button>
                </div>
                <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 8, marginBottom: 14, scrollbarWidth: 'none' } as any}>
                  {['All', 'Indian / Desi', 'Fast Food', 'Homemade / Tiffin', 'Desserts', 'Cafe', 'Halal', 'Asian', 'Middle Eastern', 'Food Truck'].map((cat, i) => (
                    <button key={cat} onClick={() => { setFoodCat(cat); setActivePage('restaurants') }}
                      style={{ flexShrink: 0, padding: '6px 14px', borderRadius: 9999, border: '1.5px solid', borderColor: i === 0 ? '#6b1a32' : '#e8d9c3', background: i === 0 ? '#6b1a32' : '#fff', color: i === 0 ? '#f0e6d6' : '#5a3e2b', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer', ...F, whiteSpace: 'nowrap' }}>
                      {cat}
                    </button>
                  ))}
                </div>
                {(() => {
                  const FF_TYPES = ['restaurant','fast_food','cafe','desserts','bakery','halal_butcher','home_based','catering','food_truck','mobile']
                  const FF_TYPE_LABEL: Record<string,string> = { restaurant:'Restaurant', fast_food:'Fast Food', cafe:'Cafe', desserts:'Desserts', bakery:'Bakery', halal_butcher:'Halal Butcher', home_based:'Home Kitchen', catering:'Catering', food_truck:'Food Truck', mobile:'Pop-up' }
                  const foodStores = enrichedStores.filter((s: any) => FF_TYPES.includes(s.store_type ?? '')).slice(0, 8)
                  if (foodStores.length === 0) return (
                    <div style={{ background: '#fff', border: '1.5px solid #e8d9c3', borderRadius: 16, padding: '28px 24px', textAlign: 'center' }}>
                      <p style={{ ...F, fontSize: '0.88rem', fontWeight: 700, color: '#2c1810', margin: '0 0 4px' }}>No food places listed yet</p>
                      <p style={{ ...F, fontSize: '0.78rem', color: '#8b6e58', margin: 0 }}>Restaurants, fast food, cafes and more will appear here</p>
                    </div>
                  )
                  return (
                    <div style={{ display: 'flex', gap: 12, overflowX: 'auto', paddingBottom: 8, scrollbarWidth: 'none' } as any}>
                      {foodStores.map((store: any) => (
                        <button key={store.id} onClick={() => { window.location.href = `/store/${store.id}` }}
                          style={{ flexShrink: 0, width: 155, background: '#fff', border: '1.5px solid #e8d9c3', borderRadius: 16, padding: '14px 12px', cursor: 'pointer', textAlign: 'left', transition: 'box-shadow 0.15s, border-color 0.15s' }}
                          onMouseEnter={e => { (e.currentTarget as HTMLElement).style.borderColor = '#6b1a32'; (e.currentTarget as HTMLElement).style.boxShadow = '0 4px 16px rgba(107,26,50,0.1)' }}
                          onMouseLeave={e => { (e.currentTarget as HTMLElement).style.borderColor = '#e8d9c3'; (e.currentTarget as HTMLElement).style.boxShadow = 'none' }}>
                          <div style={{ width: 44, height: 44, borderRadius: 10, background: '#fdf6f8', border: '1px solid #e8d9c3', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 10, overflow: 'hidden' }}>
                            {store.logo_url
                              ? <img src={store.logo_url} alt={store.name} style={{ width: '82%', height: '82%', objectFit: 'contain' }} onError={e => { (e.target as HTMLImageElement).style.display = 'none' }} />
                              : <span style={{ fontSize: 15, fontWeight: 900, color: '#6b1a32' }}>{(store.short || store.name.slice(0,2)).toUpperCase()}</span>}
                          </div>
                          <p style={{ ...F, fontWeight: 700, fontSize: '0.82rem', color: '#1a1a1a', margin: '0 0 3px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{store.name}</p>
                          <p style={{ ...F, fontSize: '0.7rem', color: '#6b1a32', fontWeight: 600, margin: '0 0 3px' }}>{FF_TYPE_LABEL[store.store_type] || 'Food'}</p>
                          {store.city && <p style={{ ...F, fontSize: '0.68rem', color: '#8b6e58', margin: 0 }}>{store.city}</p>}
                          <p style={{ ...F, fontSize: '0.65rem', fontWeight: 700, color: '#3d7a3a', margin: '4px 0 0' }}>Live prices</p>
                        </button>
                      ))}
                    </div>
                  )
                })()}
              </section>
            )}

            {/* ── SECTION 6: ALL STORES ───────────────────────────── */}
            {(activePage === 'home' || activePage === 'stores') && (() => {
              const localList = enrichedStores.map((s: any) => ({
                ...s, isLocal: true,
                typeLabel: s.store_type === 'bakery' ? 'Bakery · Sweets'
                  : s.store_type === 'halal_butcher' ? 'Halal Butcher'
                  : s.store_type === 'restaurant' ? 'Restaurant'
                  : 'Local Grocery',
              }))
              const merged = localList
                .filter((s: any) => !searchTerm || s.name.toLowerCase().includes(searchTerm))
                .sort((a: any, b: any) => (a.distanceMi ?? 999) - (b.distanceMi ?? 999))
              const allCatFiltered = allStoresCat === 'All' ? merged
                : allStoresCat === 'Indian' ? merged.filter((s: any) => s.name.toLowerCase().includes('india') || s.name.toLowerCase().includes('patel') || s.name.toLowerCase().includes('desi'))
                : allStoresCat === 'Halal' ? merged.filter((s: any) => s.typeLabel?.toLowerCase().includes('halal') || s.name.toLowerCase().includes('halal'))
                : allStoresCat === 'Bakery' ? merged.filter((s: any) => s.typeLabel?.toLowerCase().includes('bakery') || s.store_type === 'bakery')
                : merged
              const displayedAll = showAllStores ? allCatFiltered : allCatFiltered.slice(0, 6)
              return (
                <section id="all-stores" style={{ marginBottom: 32 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                    <div>
                      <h2 style={{ fontSize: '1.1rem', fontWeight: 800, color: '#1a1a1a', ...F, margin: 0 }}>All Stores</h2>
                      <p style={{ ...F, fontSize: '0.72rem', color: '#8b6e58', margin: '2px 0 0' }}>Closest to you · {allCatFiltered.length} stores</p>
                    </div>
                    <span style={{ fontSize: '0.78rem', color: '#8b6e58' }}>{allCatFiltered.length} stores</span>
                  </div>
                  <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 6, margin: '14px 0 16px', scrollbarWidth: 'none' } as any}>
                    {['All', 'Indian', 'Halal', 'Bakery'].map(cat => (
                      <button key={cat} onClick={() => setAllStoresCat(cat)}
                        style={{ flexShrink: 0, padding: '8px 16px', borderRadius: 9999, border: '1.5px solid', borderColor: allStoresCat === cat ? '#6b1a32' : '#e8d9c3', background: allStoresCat === cat ? '#6b1a32' : '#fff', color: allStoresCat === cat ? '#f0e6d6' : '#2c1810', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer', ...F, whiteSpace: 'nowrap' }}>
                        {cat}
                      </button>
                    ))}
                  </div>
                  <div style={{ display: 'flex', gap: 12, overflowX: 'auto', paddingBottom: 8, scrollbarWidth: 'none', WebkitOverflowScrolling: 'touch' } as any}>
                    {allCatFiltered.map((store: any) => (
                      <button key={store.id}
                        onClick={() => store.isLocal
                          ? (window.location.href = `/store/${store.id}`)
                          : requireAuth(() => { setSelectedStore(store.name); setStoreType('chain'); setStoreLogo(store.logo_url ?? null); setSelectedCategory(null); window.scrollTo({ top: 0, behavior: 'smooth' }) })}
                        style={{ flexShrink: 0, width: 180, background: '#fff', border: '1.5px solid #e8d9c3', borderRadius: 16, padding: '16px 14px', cursor: 'pointer', textAlign: 'left', transition: 'box-shadow 0.15s, border-color 0.15s' }}
                        onMouseEnter={e => { (e.currentTarget as HTMLElement).style.borderColor = '#6b1a32'; (e.currentTarget as HTMLElement).style.boxShadow = '0 4px 16px rgba(107,26,50,0.1)' }}
                        onMouseLeave={e => { (e.currentTarget as HTMLElement).style.borderColor = '#e8d9c3'; (e.currentTarget as HTMLElement).style.boxShadow = 'none' }}>
                        <div style={{ width: 44, height: 44, borderRadius: 10, background: '#fdf6f8', border: '1px solid #e8d9c3', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 10, overflow: 'hidden' }}>
                          {store.logo_url
                            ? <img src={store.logo_url} alt={store.name} style={{ width: '82%', height: '82%', objectFit: 'contain' }} onError={e => { (e.target as HTMLImageElement).style.display = 'none' }} />
                            : <span style={{ fontSize: 15, fontWeight: 900, color: store.color }}>{store.short}</span>}
                        </div>
                        <p style={{ ...F, fontWeight: 700, fontSize: '0.85rem', color: '#1a1a1a', margin: '0 0 3px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{store.name}</p>
                        {store.realDist
                          ? <p style={{ ...F, fontSize: '0.72rem', color: '#555', margin: '0 0 3px', fontWeight: 600 }}>{store.distanceMi.toFixed(1)} mi · {store.driveMinutes} min</p>
                          : store.city ? <p style={{ ...F, fontSize: '0.72rem', color: '#8b6e58', margin: '0 0 3px' }}>{store.city}</p> : <div style={{ marginBottom: 3 }} />}
                        <p style={{ ...F, fontSize: '0.7rem', color: '#8b6e58', margin: '0 0 10px' }}>{store.typeLabel}</p>
                        {store.isLocal
                          ? <span style={{ fontSize: '0.62rem', fontWeight: 700, color: '#3d4e2a', background: '#f0fdf4', border: '1px solid #d1fae5', padding: '2px 8px', borderRadius: 9999 }}>Live prices</span>
                          : <span style={{ fontSize: '0.62rem', fontWeight: 700, color: '#7a5c00', background: '#fef9c3', border: '1px solid #fde68a', padding: '2px 8px', borderRadius: 9999 }}>Weekly deals</span>}
                      </button>
                    ))}
                  </div>
                </section>
              )
            })()}

            </>)} {/* end !selectedStore */}
            </>)} {/* end grocery tab */}

          </main>
        </div>
      </div> {/* end lk-body */}

      {/* Auth gate modal — shown when logged-out user tries to interact */}
      {showLocPrompt && (
        <div onClick={() => { sessionStorage.setItem('lk_loc_dismissed', '1'); setShowLocPrompt(false) }} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', zIndex: 9998, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <div onClick={e => e.stopPropagation()} style={{ background: '#fff', borderRadius: 20, padding: '32px 28px', maxWidth: 360, width: '100%', textAlign: 'center', boxShadow: '0 24px 80px rgba(0,0,0,0.25)' }}>
            <div style={{ width: 52, height: 52, borderRadius: '50%', background: '#fdf2f4', border: '2px solid #e8d9c3', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 18px' }}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#6b1a32" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z"/><circle cx="12" cy="9" r="2.5"/></svg>
            </div>
            <h2 style={{ fontWeight: 700, fontSize: '1.2rem', color: '#2c1810', marginBottom: 8 }}>Set your location</h2>
            <p style={{ fontFamily: '-apple-system,sans-serif', fontSize: '0.84rem', color: '#8b6e58', lineHeight: 1.6, marginBottom: 22 }}>
              See distance and drive time to stores near you.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <button onClick={async () => {
                requestLocation()
                setUseGpsLocation(true)
                setShowLocPrompt(false)
                sessionStorage.setItem('lk_loc_dismissed', '1')
              }} style={{ background: '#6b1a32', color: '#f0e6d6', borderRadius: 12, padding: '13px', fontWeight: 700, fontSize: '0.9rem', border: 'none', cursor: 'pointer', fontFamily: '-apple-system,sans-serif' }}>
                Use my current location
              </button>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  value={locInput}
                  onChange={e => setLocInput(e.target.value)}
                  onKeyDown={async e => {
                    if (e.key !== 'Enter' || !locInput.trim()) return
                    setLocLoading(true)
                    const coords = await geocodeAddress(locInput.trim())
                    setLocLoading(false)
                    if (!coords) return
                    setHomeLocation({ lat: coords.lat, lng: coords.lng, label: locInput.trim() })
                    setShowLocPrompt(false)
                    sessionStorage.setItem('lk_loc_dismissed', '1')
                    const { data: { user: u } } = await supabase.auth.getUser()
                    if (u) await supabase.auth.updateUser({ data: { home_zip: locInput.trim() } })
                  }}
                  placeholder="Enter zip or address"
                  style={{ flex: 1, borderRadius: 10, border: '1.5px solid #e8d9c3', padding: '11px 14px', fontSize: '0.88rem', fontFamily: '-apple-system,sans-serif', outline: 'none', color: '#2c1810' }}
                />
                <button onClick={async () => {
                  if (!locInput.trim()) return
                  setLocLoading(true)
                  const coords = await geocodeAddress(locInput.trim())
                  setLocLoading(false)
                  if (!coords) return
                  setHomeLocation({ lat: coords.lat, lng: coords.lng, label: locInput.trim() })
                  setShowLocPrompt(false)
                  sessionStorage.setItem('lk_loc_dismissed', '1')
                  const { data: { user: u } } = await supabase.auth.getUser()
                  if (u) await supabase.auth.updateUser({ data: { home_zip: locInput.trim() } })
                }} style={{ background: '#fdfaf6', border: '1.5px solid #e8d9c3', borderRadius: 10, padding: '0 16px', cursor: 'pointer', fontWeight: 700, fontSize: '0.88rem', color: '#2c1810', fontFamily: '-apple-system,sans-serif' }}>
                  {locLoading ? '...' : 'Go'}
                </button>
              </div>
            </div>
            <button onClick={() => { sessionStorage.setItem('lk_loc_dismissed', '1'); setShowLocPrompt(false) }} style={{ background: 'none', border: 'none', color: '#8b6e58', fontSize: '0.8rem', marginTop: 14, cursor: 'pointer', fontFamily: '-apple-system,sans-serif' }}>
              Skip for now
            </button>
          </div>
        </div>
      )}

      {showAuthModal && (
        <div onClick={() => setShowAuthModal(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <div onClick={e => e.stopPropagation()} style={{ background: '#fff', borderRadius: 20, padding: '36px 32px', maxWidth: 380, width: '100%', textAlign: 'center', boxShadow: '0 24px 80px rgba(0,0,0,0.25)' }}>
            <div style={{ width: 56, height: 56, borderRadius: '50%', background: '#fdf2f4', border: '2px solid #e8d9c3', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px' }}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#6b1a32" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2M12 11a4 4 0 100-8 4 4 0 000 8z"/></svg>
            </div>
            <h2 style={{ fontWeight: 700, fontSize: '1.3rem', color: '#2c1810', marginBottom: 8 }}>Sign in to continue</h2>
            <p style={{ fontFamily: '-apple-system,sans-serif', fontSize: '0.85rem', color: '#8b6e58', lineHeight: 1.6, marginBottom: 28 }}>
              Create a free account to see live prices, open weekly deal flyers, and discover events near you.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <a href="/login" style={{ display: 'block', background: '#6b1a32', color: '#f0e6d6', borderRadius: 12, padding: '13px', fontWeight: 700, fontSize: '0.92rem', textDecoration: 'none', fontFamily: '-apple-system,sans-serif' }}>
                Sign in
              </a>
              <a href="/signup" style={{ display: 'block', background: '#fdfaf6', color: '#2c1810', borderRadius: 12, padding: '13px', fontWeight: 700, fontSize: '0.92rem', textDecoration: 'none', fontFamily: '-apple-system,sans-serif', border: '1.5px solid #e8d9c3' }}>
                Create free account
              </a>
            </div>
            <button onClick={() => setShowAuthModal(false)} style={{ background: 'none', border: 'none', color: '#8b6e58', fontSize: '0.82rem', marginTop: 16, cursor: 'pointer', fontFamily: '-apple-system,sans-serif' }}>
              Maybe later
            </button>
          </div>
        </div>
      )}

      {/* Fullscreen image popup — deals and events */}
      {imageModal && (
        <div onClick={() => setImageModal(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.92)', zIndex: 9991, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <button onClick={() => setImageModal(null)} style={{ position: 'absolute', top: 16, right: 16, width: 36, height: 36, borderRadius: '50%', background: 'rgba(255,255,255,0.15)', border: '1.5px solid rgba(255,255,255,0.3)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5"><path d="M18 6L6 18M6 6l12 12" strokeLinecap="round"/></svg>
          </button>
          <img src={imageModal.imageUrl} alt={imageModal.title} style={{ maxWidth: '100%', maxHeight: '75vh', borderRadius: 12, objectFit: 'contain' }} onClick={e => e.stopPropagation()} />
          <div style={{ marginTop: 16, textAlign: 'center' }} onClick={e => e.stopPropagation()}>
            <p style={{ color: '#fff', fontWeight: 700, fontSize: '1rem', margin: '0 0 4px', ...F }}>{imageModal.title}</p>
            <p style={{ color: '#d4b8a8', fontSize: '0.78rem', margin: 0, ...F }}>{imageModal.storeName}</p>
          </div>
        </div>
      )}

      {/* Flyer lightbox */}
      {flyerLightbox && (
        <div onClick={() => setFlyerLightbox(null)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.92)', zIndex: 9999, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '16px', cursor: 'zoom-out' }}>
          {/* Header bar */}
          <div onClick={e => e.stopPropagation()}
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', maxWidth: 700, marginBottom: 12, cursor: 'default' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {flyerLightbox.logoUrl
                ? <img src={flyerLightbox.logoUrl} alt={flyerLightbox.store_name} style={{ width: 36, height: 36, objectFit: 'contain', borderRadius: 8, background: '#fff', padding: 2 }} onError={e => { (e.target as HTMLImageElement).style.display = 'none' }} />
                : <div style={{ width: 36, height: 36, borderRadius: 8, background: nameToColor(flyerLightbox.store_name) + '30', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><span style={{ fontSize: 13, fontWeight: 900, color: '#fff' }}>{getInitials(flyerLightbox.store_name)}</span></div>
              }
              <div>
                <p style={{ ...F, fontWeight: 700, fontSize: '0.95rem', color: '#fff', margin: 0 }}>{flyerLightbox.store_name}</p>
                <p style={{ ...F, fontSize: '0.72rem', color: 'rgba(255,255,255,0.6)', margin: 0 }}>Valid until {flyerLightbox.valid_until}</p>
              </div>
            </div>
            <button onClick={() => setFlyerLightbox(null)}
              style={{ background: 'rgba(255,255,255,0.15)', border: 'none', color: '#fff', fontSize: 22, width: 38, height: 38, borderRadius: '50%', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              ×
            </button>
          </div>
          {/* Image */}
          {(() => {
            const pool = flyerLightbox.pool === 'store' ? storeFlyerImages : liveFlyers
            const getLogoUrl = (f: any) => {
              if (flyerLightbox.pool === 'store') return storeLogo
              const chain = US_GROCERY_CHAINS.find(c => c.name.toLowerCase() === f.store_name.toLowerCase())
              return chain ? LOGO_DEV(chain.domain) : (enrichedStores.find((s: any) => s.name.toLowerCase() === f.store_name.toLowerCase())?.logo_url ?? null)
            }
            return (
              <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 12 }} onClick={e => e.stopPropagation()}>
                {pool.length > 1 && (
                  <button onClick={() => {
                    const prev = (flyerLightbox.idx - 1 + pool.length) % pool.length
                    const f = pool[prev]
                    setFlyerLightbox({ image_url: f.image_url, store_name: f.store_name || selectedStore || '', valid_until: f.valid_until || '', logoUrl: getLogoUrl(f), idx: prev, pool: flyerLightbox.pool })
                  }} style={{ background: 'rgba(255,255,255,0.15)', border: 'none', color: '#fff', fontSize: 22, width: 40, height: 40, borderRadius: '50%', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    ‹
                  </button>
                )}
                <img src={flyerLightbox.image_url} alt={flyerLightbox.store_name}
                  style={{ maxWidth: 'min(95vw, 680px)', maxHeight: '78vh', objectFit: 'contain', borderRadius: 12, boxShadow: '0 8px 48px rgba(0,0,0,0.6)', cursor: 'default' }}
                />
                {pool.length > 1 && (
                  <button onClick={() => {
                    const next = (flyerLightbox.idx + 1) % pool.length
                    const f = pool[next]
                    setFlyerLightbox({ image_url: f.image_url, store_name: f.store_name || selectedStore || '', valid_until: f.valid_until || '', logoUrl: getLogoUrl(f), idx: next, pool: flyerLightbox.pool })
                  }} style={{ background: 'rgba(255,255,255,0.15)', border: 'none', color: '#fff', fontSize: 22, width: 40, height: 40, borderRadius: '50%', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    ›
                  </button>
                )}
              </div>
            )
          })()}
          {(() => {
            const pool = flyerLightbox.pool === 'store' ? storeFlyerImages : liveFlyers
            return pool.length > 1 ? (
              <div onClick={e => e.stopPropagation()} style={{ display: 'flex', gap: 6, marginTop: 14, cursor: 'default' }}>
                {pool.map((_: any, i: number) => (
                  <div key={i} style={{ width: i === flyerLightbox.idx ? 20 : 6, height: 6, borderRadius: 9999, background: i === flyerLightbox.idx ? '#fff' : 'rgba(255,255,255,0.3)', transition: 'all 0.2s' }} />
                ))}
              </div>
            ) : null
          })()}
        </div>
      )}


      {/* Footer — download + branding + links all in one */}
      <footer style={{ background: '#6b1a32', position: 'relative', overflow: 'hidden' }}>
        {/* Decorative leaf — bottom-right */}
        <div style={{ position: 'absolute', bottom: -20, right: -30, opacity: 0.08, pointerEvents: 'none', userSelect: 'none' }}>
          <svg width="320" height="320" viewBox="0 0 320 320" fill="none" xmlns="http://www.w3.org/2000/svg">
            <ellipse cx="160" cy="160" rx="120" ry="140" fill="#4ade80" transform="rotate(-20 160 160)" />
            <ellipse cx="160" cy="160" rx="60" ry="130" fill="#22c55e" transform="rotate(-20 160 160)" />
            <line x1="160" y1="40" x2="160" y2="290" stroke="#15803d" strokeWidth="6" transform="rotate(-20 160 160)" />
            <line x1="160" y1="100" x2="110" y2="80" stroke="#15803d" strokeWidth="3" transform="rotate(-20 160 160)" />
            <line x1="160" y1="130" x2="200" y2="110" stroke="#15803d" strokeWidth="3" transform="rotate(-20 160 160)" />
            <line x1="160" y1="160" x2="105" y2="148" stroke="#15803d" strokeWidth="3" transform="rotate(-20 160 160)" />
            <line x1="160" y1="190" x2="210" y2="180" stroke="#15803d" strokeWidth="3" transform="rotate(-20 160 160)" />
            <line x1="160" y1="220" x2="115" y2="215" stroke="#15803d" strokeWidth="3" transform="rotate(-20 160 160)" />
          </svg>
        </div>
        {/* Decorative leaf — top-left */}
        <div style={{ position: 'absolute', top: -30, left: -20, opacity: 0.06, pointerEvents: 'none', userSelect: 'none', transform: 'rotate(160deg) scaleX(-1)' }}>
          <svg width="260" height="260" viewBox="0 0 320 320" fill="none" xmlns="http://www.w3.org/2000/svg">
            <ellipse cx="160" cy="160" rx="120" ry="140" fill="#4ade80" transform="rotate(-20 160 160)" />
            <ellipse cx="160" cy="160" rx="60" ry="130" fill="#22c55e" transform="rotate(-20 160 160)" />
            <line x1="160" y1="40" x2="160" y2="290" stroke="#15803d" strokeWidth="6" transform="rotate(-20 160 160)" />
          </svg>
        </div>

        {/* Download row */}
        <div style={{ borderBottom: '1px solid rgba(255,255,255,0.08)', padding: '28px 24px', position: 'relative' }}>
          <div style={{ maxWidth: 900, margin: '0 auto', textAlign: 'center' }}>
            <h2 style={{ fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif', fontSize: 'clamp(1.4rem, 3vw, 2rem)', fontWeight: 900, color: '#f0e6d6', margin: '0 0 6px', letterSpacing: '-0.02em' }}>
              Get LiveKaart on your phone
            </h2>
            <p style={{ fontSize: '0.88rem', color: 'rgba(240,230,214,0.6)', margin: '0 auto 20px', maxWidth: 480, lineHeight: 1.5 }}>
              Free forever. Fresh prices. Smart savings.
            </p>
            <div style={{ display: 'flex', gap: 14, justifyContent: 'center', flexWrap: 'wrap' }}>
              <a href="https://apps.apple.com/us/app/livekaart/id6781018583" target="_blank" rel="noopener noreferrer"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 11, background: 'rgba(255,255,255,0.12)', color: '#f0e6d6', padding: '12px 22px', borderRadius: 13, minWidth: 168, border: '1.5px solid rgba(255,255,255,0.2)', cursor: 'pointer', textDecoration: 'none', transition: 'background 0.15s' }}
                onMouseEnter={e => ((e.currentTarget as HTMLElement).style.background = 'rgba(255,255,255,0.22)')}
                onMouseLeave={e => ((e.currentTarget as HTMLElement).style.background = 'rgba(255,255,255,0.12)')}>
                <svg width="26" height="26" viewBox="0 0 24 24" fill="rgba(240,230,214,0.9)">
                  <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.8-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M13 3.5c.73-.83 1.94-1.46 2.94-1.5.13 1.17-.34 2.35-1.04 3.19-.69.85-1.83 1.51-2.95 1.42-.15-1.15.41-2.35 1.05-3.11z"/>
                </svg>
                <div style={{ textAlign: 'left' }}>
                  <div style={{ fontSize: '0.6rem', color: 'rgba(240,230,214,0.5)', letterSpacing: '0.04em', textTransform: 'uppercase', lineHeight: 1 }}>Download on the</div>
                  <div style={{ fontWeight: 700, fontSize: '1.1rem', lineHeight: 1.2 }}>App Store</div>
                </div>
              </a>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 11, background: 'rgba(255,255,255,0.12)', color: '#f0e6d6', padding: '12px 22px', borderRadius: 13, minWidth: 168, border: '1.5px solid rgba(255,255,255,0.2)', cursor: 'default' }}>
                <svg width="24" height="26" viewBox="0 0 24 27" fill="none">
                  <path d="M1.5 0.8L13.2 12.5L1.5 24.2C1.1 23.9 0.9 23.5 0.9 23V2C0.9 1.5 1.1 1.1 1.5 0.8Z" fill="rgba(240,230,214,0.7)"/>
                  <path d="M17.9 8.4L21.1 10.2C22 10.7 22 11.3 21.1 11.8L17.9 13.6L14.9 10.6L17.9 8.4Z" fill="rgba(240,230,214,0.7)"/>
                  <path d="M13.2 12.5L17.9 8.4L21.1 10.2C22 10.7 22 11.3 21.1 11.8L17.9 13.6L13.2 12.5Z" fill="rgba(240,230,214,0.7)"/>
                  <path d="M1.5 0.8L13.2 12.5L17.9 8.4L4.5 0.3C3.4 -0.4 2.2 0 1.5 0.8Z" fill="rgba(240,230,214,0.7)"/>
                  <path d="M1.5 24.2L13.2 12.5L17.9 16.6L4.5 24.7C3.4 25.4 2.2 25 1.5 24.2Z" fill="rgba(240,230,214,0.7)"/>
                </svg>
                <div style={{ textAlign: 'left' }}>
                  <div style={{ fontSize: '0.6rem', color: 'rgba(240,230,214,0.5)', letterSpacing: '0.04em', textTransform: 'uppercase', lineHeight: 1 }}>Coming soon</div>
                  <div style={{ fontWeight: 700, fontSize: '1.1rem', lineHeight: 1.2 }}>Google Play</div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Branding + nav row */}
        <div style={{ padding: '20px 24px 0', position: 'relative' }}>
          <div style={{ maxWidth: 1200, margin: '0 auto', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 16, paddingBottom: 16, borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Logo size={28} />
            </div>
            <nav style={{ display: 'flex', gap: 28, flexWrap: 'wrap', alignItems: 'center' }}>
              {[
                { label: 'Privacy', href: '/privacy' },
                { label: 'Terms',   href: '/terms' },
                { label: 'Contact', href: '/contact' },
                { label: 'Profile', href: '/profile' },
              ].map(l => (
                <a key={l.label} href={l.href}
                  style={{ fontFamily: '-apple-system, sans-serif', fontSize: '1rem', fontWeight: 600, color: 'rgba(255,255,255,0.6)', textDecoration: 'none' }}
                  onMouseEnter={e => ((e.currentTarget as HTMLElement).style.color = '#f0e6d6')}
                  onMouseLeave={e => ((e.currentTarget as HTMLElement).style.color = 'rgba(255,255,255,0.6)')}>
                  {l.label}
                </a>
              ))}
            </nav>
          </div>
          <p style={{ fontFamily: '-apple-system, sans-serif', fontSize: '0.72rem', color: 'rgba(255,255,255,0.25)', margin: '12px auto', textAlign: 'center', maxWidth: 1200 }}>
            © 2026 LiveKaart, Inc. All Rights Reserved.
          </p>
        </div>
      </footer>

      {/* Voice button hidden — ready for launch 2 */}
      {/* <BeetVoiceButton ... /> */}

    </div>
  )
}

// ── Floating beetroot voice button component ──────────────────────
function BeetVoiceButton({ onResult, aiLoading, aiAnswer, aiDeals }: {
  onResult: (text: string) => Promise<void>
  aiLoading: boolean
  aiAnswer: string
  aiDeals: any[] | null
}) {
  const [listening, setListening]   = useState(false)
  const [error, setError]           = useState('')
  const [label, setLabel]           = useState('')
  const recogRef  = useRef<any>(null)
  const startedRef = useRef(false)

  const start = () => {
    if (startedRef.current) return   // already started via touch
    startedRef.current = true
    setTimeout(() => { startedRef.current = false }, 400)

    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    if (!SR) { setError('Voice not supported'); setTimeout(() => setError(''), 3000); return }

    setError(''); setLabel('Listening...'); setListening(true)

    const r = new SR()
    recogRef.current = r
    r.lang = 'en-US'
    r.interimResults = false
    r.maxAlternatives = 1

    r.onresult = (e: any) => {
      const text = e.results[0][0].transcript
      setLabel(text)
      setListening(false)
      onResult(text)
      // Show "Searching..." then clear after 4s
      setTimeout(() => setLabel('Searching...'), 900)
      setTimeout(() => setLabel(''), 4000)
    }
    r.onerror = (e: any) => {
      if (e.error === 'no-speech') {
        setError('Nothing heard — tap and speak')
      } else if (e.error === 'not-allowed') {
        setError('Mic permission denied')
      } else {
        setError('Try again')
      }
      setLabel(''); setListening(false)
      setTimeout(() => setError(''), 3000)
    }
    r.onend = () => { setListening(false); if (label === 'Listening...') setLabel('') }
    r.start()
  }

  const stop = () => {
    recogRef.current?.abort()
    setListening(false); setLabel('')
  }

  return (
    <>
      <style>{`
        @keyframes beet-idle { 0%,100%{transform:scale(1)} 50%{transform:scale(1.05)} }
        @keyframes beet-pulse { 0%{box-shadow:0 0 0 0 rgba(107,26,50,0.55)} 70%{box-shadow:0 0 0 20px rgba(107,26,50,0)} 100%{box-shadow:0 0 0 0 rgba(107,26,50,0)} }
        .beet-btn { animation: beet-idle 3s ease-in-out infinite }
        .beet-btn.active { animation: beet-pulse 0.9s ease-out infinite }
      `}</style>

      {/* Answer panel */}
      {(aiLoading || aiAnswer || label || error) && (
        <div style={{
          position: 'fixed', bottom: 100, right: 20, zIndex: 9999,
          background: error ? '#7c3aed' : '#2c1810',
          color: '#fff', padding: '12px 18px', borderRadius: 16,
          fontSize: '0.84rem', fontWeight: 500, lineHeight: 1.5,
          fontFamily: '-apple-system,sans-serif',
          maxWidth: 280, textAlign: 'left',
          boxShadow: '0 6px 28px rgba(0,0,0,0.28)',
        }}>
          {error
            ? error
            : aiLoading
            ? <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ width: 14, height: 14, border: '2px solid rgba(255,255,255,0.3)', borderTop: '2px solid #fff', borderRadius: '50%', display: 'inline-block', animation: 'beet-spin 0.7s linear infinite' }} />
                Searching...
              </span>
            : aiAnswer
            ? (() => {
                try {
                  const parsed = JSON.parse(aiAnswer)
                  if (Array.isArray(parsed)) return `Found ${parsed.length} deal${parsed.length !== 1 ? 's' : ''} for you.`
                  return parsed?.message || 'Done!'
                } catch { return aiAnswer }
              })()
            : label}
        </div>
      )}
      <style>{`.beet-spin { animation: beet-spin 0.7s linear infinite } @keyframes beet-spin { to { transform: rotate(360deg) } }`}</style>

      {/* Beetroot button — tap to start, tap again to stop */}
      <button
        className={`beet-btn${listening ? ' active' : ''}`}
        onTouchStart={e => { e.preventDefault(); listening ? stop() : start() }}
        onClick={() => { listening ? stop() : start() }}
        title={listening ? 'Tap to stop' : 'Tap to speak'}
        style={{
          position: 'fixed', bottom: 28, right: 20, zIndex: 9999,
          width: 58, height: 58, borderRadius: '50%',
          background: listening ? '#6b1a32' : '#fff',
          border: `2.5px solid ${listening ? '#6b1a32' : '#e8d9c3'}`,
          boxShadow: '0 4px 24px rgba(107,26,50,0.22)',
          cursor: 'pointer', padding: 0,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          transition: 'background 0.2s, border-color 0.2s',
        }}>
        <img
          src="/beetroot-icon.png"
          alt="Voice search"
          style={{ width: 34, height: 34, objectFit: 'contain', filter: listening ? 'brightness(10)' : 'none', transition: 'filter 0.2s' }}
        />
      </button>
    </>
  )
}
