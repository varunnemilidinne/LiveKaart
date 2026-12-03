'use client'
import { useState, useEffect, useRef, useCallback } from 'react'
import { useParams } from 'next/navigation'
import { useCart } from '../../context/CartContext'
import CartDrawer from '../../components/CartDrawer'

const F = { fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' }
const DAYS = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday']
const TYPE_LABEL: Record<string,string> = {
  grocery:'Grocery Store', bakery:'Bakery', halal_butcher:'Halal Butcher',
  restaurant:'Restaurant', home_based:'Home Business', mobile:'Mobile Vendor',
}
const CAT: Record<string,string> = {
  produce:'Fresh Produce', dairy:'Dairy & Eggs', dairy_eggs:'Dairy & Eggs',
  meat:'Meat & Seafood', halal_meat:'Halal Meat', poultry:'Poultry',
  frozen:'Frozen Foods', bakery:'Bakery', snacks:'Snacks & Candy',
  beverages:'Beverages', rice_grains:'Rice & Grains', lentils_dal:'Dal & Lentils',
  spices:'Spices', pasta_noodles:'Pasta & Noodles', oils_condiments:'Oils & Condiments',
  household:'Household', bulk:'Bulk', other:'Other',
}
const CAT_COLOR: Record<string,string> = {
  'Fresh Produce':'#e8f5e9', 'Dairy & Eggs':'#e3f2fd', 'Meat & Seafood':'#fce4ec',
  'Halal Meat':'#fce4ec', 'Poultry':'#fff3e0', 'Frozen Foods':'#e8eaf6',
  'Bakery':'#fff8e1', 'Snacks & Candy':'#fff3e0', 'Beverages':'#e0f7fa',
  'Rice & Grains':'#f9fbe7', 'Dal & Lentils':'#fff3e0', 'Spices':'#fbe9e7',
  'Pasta & Noodles':'#fff8e1', 'Oils & Condiments':'#fffde7', 'Household':'#f3e5f5',
  'Bulk':'#e8eaf6', 'Other':'#f5f5f5',
}
const CAT_TEXT_COLOR: Record<string,string> = {
  'Fresh Produce':'#2e7d32', 'Dairy & Eggs':'#1565c0', 'Meat & Seafood':'#880e4f',
  'Halal Meat':'#880e4f', 'Poultry':'#e65100', 'Frozen Foods':'#283593',
  'Bakery':'#f57f17', 'Snacks & Candy':'#e65100', 'Beverages':'#006064',
  'Rice & Grains':'#558b2f', 'Dal & Lentils':'#bf360c', 'Spices':'#bf360c',
  'Pasta & Noodles':'#f57f17', 'Oils & Condiments':'#f9a825', 'Household':'#6a1b9a',
  'Bulk':'#283593', 'Other':'#424242',
}
function cat(k: string) { return CAT[k] || k.replace(/_/g,' ').replace(/\b\w/g,l=>l.toUpperCase()) }
function initials(name: string) { return name.split(/\s+/).map(w=>w[0]).join('').toUpperCase().slice(0,2) }

function fmtTime(t: string) {
  const [h, m] = t.split(':').map(Number)
  const ampm = h >= 12 ? 'pm' : 'am'
  const h12  = h > 12 ? h - 12 : h === 0 ? 12 : h
  return m === 0 ? `${h12}${ampm}` : `${h12}:${String(m).padStart(2,'0')}${ampm}`
}

function openStatus(todayH: any): { isOpen: boolean; label: string } | null {
  if (!todayH) return null
  if (todayH.closed) return { isOpen: false, label: 'Closed today' }
  try {
    const now  = new Date()
    const cur  = now.getHours() * 60 + now.getMinutes()
    const [oh, om] = todayH.open.split(':').map(Number)
    const [ch, cm] = todayH.close.split(':').map(Number)
    const opens = oh * 60 + om
    const closes = ch * 60 + cm
    if (cur >= opens && cur < closes)  return { isOpen: true,  label: `Open now · closes ${fmtTime(todayH.close)}` }
    if (cur < opens)                   return { isOpen: false, label: `Closed · opens ${fmtTime(todayH.open)}` }
    return { isOpen: false, label: 'Closed for today' }
  } catch { return null }
}

type Product  = { id:string; name:string; category:string; price:number; brand?:string; unit?:string; photo_url?:string }
type Deal     = { id:string; title:string; price:number|null; original_price?:number|null; category:string; description?:string; photo_url?:string; expiry_date:string }

function ProductCard({ product, qty, onAdd, onRemove, width=140, onZoom }: {
  product: Product; qty: number
  onAdd: ()=>void; onRemove: ()=>void; width?: number; onZoom?: ()=>void
}) {
  return (
    <div style={{flexShrink:0, width, background:'#fff', borderRadius:12, overflow:'hidden', border:'1px solid #eee', position:'relative'}}>
      <div style={{width:'100%', height:130, background:'#f9f9f9', display:'flex', alignItems:'center', justifyContent:'center', position:'relative', overflow:'hidden'}}>
        {product.photo_url
          ? <img src={product.photo_url} alt={product.name} onClick={onZoom} style={{width:'100%', height:'100%', objectFit:'cover', cursor: onZoom ? 'pointer' : 'default'}} onError={e=>{(e.target as HTMLImageElement).style.display='none'}}/>
          : <div style={{width:64, height:64, borderRadius:'50%', background:'#f0e6d6', display:'flex', alignItems:'center', justifyContent:'center'}}>
              <svg width="26" height="26" fill="none" stroke="#c9a87c" strokeWidth="1.5" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>
            </div>}
        {qty > 0 ? (
          <div style={{position:'absolute', bottom:8, right:8, display:'flex', alignItems:'center', background:'#6b1a32', borderRadius:9999, overflow:'hidden', boxShadow:'0 2px 8px rgba(0,0,0,0.18)'}}>
            <button onClick={onRemove} style={{width:26,height:26,background:'none',border:'none',cursor:'pointer',color:'#fff',fontSize:'1.1rem',fontWeight:700,display:'flex',alignItems:'center',justifyContent:'center'}}>−</button>
            <span style={{color:'#fff',fontWeight:800,fontSize:'0.8rem',minWidth:14,textAlign:'center'}}>{qty}</span>
            <button onClick={onAdd}    style={{width:26,height:26,background:'none',border:'none',cursor:'pointer',color:'#fff',fontSize:'1.1rem',fontWeight:700,display:'flex',alignItems:'center',justifyContent:'center'}}>+</button>
          </div>
        ) : (
          <button onClick={onAdd} style={{position:'absolute',bottom:8,right:8,width:28,height:28,borderRadius:'50%',background:'#6b1a32',border:'none',cursor:'pointer',color:'#fff',fontSize:'1.3rem',display:'flex',alignItems:'center',justifyContent:'center',boxShadow:'0 2px 8px rgba(0,0,0,0.18)'}}>+</button>
        )}
      </div>
      <div style={{padding:'8px 10px 10px'}}>
        <p style={{color:'#111', margin:'0 0 2px', lineHeight:1}}>
          <sup style={{fontSize:'0.65rem', fontWeight:800, verticalAlign:'super', marginRight:1}}>$</sup>
          <span style={{fontSize:'1.45rem', fontWeight:900}}>{Math.floor(Number(product.price))}</span>
          {Number(product.price) % 1 !== 0 && (
            <sup style={{fontSize:'0.65rem', fontWeight:800, verticalAlign:'super'}}>
              {(Number(product.price) % 1).toFixed(2).slice(1)}
            </sup>
          )}
        </p>
        <p style={{fontWeight:600, fontSize:'0.78rem', color:'#111', margin:'0 0 1px', lineHeight:1.3, display:'-webkit-box', WebkitLineClamp:2, WebkitBoxOrient:'vertical', overflow:'hidden'}}>{product.name}</p>
        {product.unit && <p style={{fontSize:'0.7rem', color:'#888', margin:0}}>{product.unit}</p>}
      </div>
    </div>
  )
}

export default function StorePage() {
  const { id } = useParams<{id:string}>()
  const [data,    setData]    = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [err,     setErr]     = useState('')
  const [search,  setSearch]  = useState('')
  const [activeAisle, setActiveAisle] = useState<string|null>(null)
  const { items: globalItems, count: cartCount, total: cartTotal, addItem: globalAddItem, removeItem: globalRemoveItem, updateQty: globalUpdateQty } = useCart()
  const [cartOpen, setCartOpen] = useState(false)
  const [visited, setVisited] = useState(false)
  const [visitedAnim, setVisitedAnim] = useState(false)
  const [selectedImg, setSelectedImg] = useState<string | null>(null)
  const sectionRefs = useRef<Record<string,HTMLDivElement|null>>({})

  useEffect(() => {
    if (!id) return
    fetch(`/api/store/${id}`)
      .then(r => r.ok ? r.json() : Promise.reject())
      .then(setData)
      .catch(() => setErr('Store not found'))
      .finally(() => setLoading(false))
    try {
      const v = JSON.parse(localStorage.getItem('lk_visited') || '[]')
      setVisited(v.includes(id))
    } catch {}
  }, [id])

  const toggleVisited = () => {
    try {
      const v: string[] = JSON.parse(localStorage.getItem('lk_visited') || '[]')
      const next = visited ? v.filter(x => x !== id) : [...v, id]
      localStorage.setItem('lk_visited', JSON.stringify(next))
      setVisited(!visited)
      if (!visited) { setVisitedAnim(true); setTimeout(() => setVisitedAnim(false), 1500) }
    } catch {}
  }

  const addToCart = useCallback((product: Product) => {
    const storeName = data?.store?.name ?? ''
    globalAddItem({ id: product.id, name: product.name, price: Number(product.price), original: Number(product.price), store: storeName, storeId: id, category: cat(product.category) })
  }, [data, id, globalAddItem])

  const removeFromCart = useCallback((productId: string) => {
    const existing = globalItems.find(i => i.id === productId)
    if (!existing || existing.qty <= 1) globalRemoveItem(productId)
    else globalUpdateQty(productId, existing.qty - 1)
  }, [globalItems, globalRemoveItem, globalUpdateQty])

  if (loading) return (
    <div style={{minHeight:'100vh',background:'#f5f5f5',display:'flex',alignItems:'center',justifyContent:'center',...F}}>
      <p style={{color:'#888'}}>Loading...</p>
    </div>
  )
  if (err || !data) return (
    <div style={{minHeight:'100vh',background:'#f5f5f5',display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',gap:16,...F}}>
      <p style={{fontWeight:700,color:'#6b1a32',fontSize:'1.1rem'}}>Store not found</p>
      <a href="/" style={{color:'#6b1a32',fontWeight:600,fontSize:'0.9rem'}}>Back to home</a>
    </div>
  )

  const { store, website, hours, products = [], deals = [], category_covers = {} } = data

  const dayIdx   = new Date().getDay()
  const todayName = DAYS[dayIdx === 0 ? 6 : dayIdx - 1]
  const todayH   = hours?.[todayName]

  const q = search.trim().toLowerCase()
  const filteredProducts: Product[] = q
    ? products.filter((p: Product) =>
        p.name.toLowerCase().includes(q) ||
        (p.brand ?? '').toLowerCase().includes(q) ||
        cat(p.category).toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q))
    : products

  const byAisle: Record<string,Product[]> = {}
  for (const p of filteredProducts) {
    const aisle = cat(p.category || 'other')
    if (!byAisle[aisle]) byAisle[aisle] = []
    byAisle[aisle].push(p)
  }
  const aisles = Object.keys(byAisle)

  const getProductQty = (productId: string) => globalItems.find(i => i.id === productId)?.qty ?? 0

  const scrollToAisle = (aisle: string) => {
    setActiveAisle(aisle)
    sectionRefs.current[aisle]?.scrollIntoView({ behavior:'smooth', block:'start' })
  }

  return (
    <div style={{minHeight:'100vh', background:'#f5f5f5', ...F}}>

      {/* Nav */}
      <div style={{background:'#fff', borderBottom:'1px solid #e5e5e5', padding:'0 16px', display:'flex', alignItems:'center', height:52, position:'sticky', top:0, zIndex:40}}>
        <button onClick={() => window.history.back()}
          style={{background:'none', border:'none', cursor:'pointer', color:'#6b1a32', fontWeight:700, fontSize:'0.88rem', padding:'6px 10px 6px 0', display:'flex', alignItems:'center', gap:4}}>
          <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round"/></svg>
          Back
        </button>
        <span style={{fontWeight:800, fontSize:'0.95rem', color:'#111', flex:1, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap', marginLeft:8}}>{store.name}</span>
        <button onClick={toggleVisited}
          style={{flexShrink:0, display:'flex', alignItems:'center', gap:5, padding:'6px 12px', borderRadius:9999, border:`1.5px solid ${visited ? '#3d7a3a' : '#ccc'}`, background:visited ? '#f0fdf4' : '#fff', color:visited ? '#3d7a3a' : '#666', fontWeight:700, fontSize:'0.75rem', cursor:'pointer', transition:'all 0.2s'}}>
          {visited
            ? <><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><path d="M20 6L9 17l-5-5" strokeLinecap="round" strokeLinejoin="round"/></svg>Visited</>
            : <><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M17.657 16.657L13.414 20.9a2 2 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"/><path d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"/></svg>Mark visited</>}
        </button>
      </div>

      {visitedAnim && (
        <div style={{position:'fixed', top:'50%', left:'50%', transform:'translate(-50%,-50%)', zIndex:9999, background:'#1a7a3a', borderRadius:20, padding:'20px 32px', textAlign:'center', boxShadow:'0 8px 32px rgba(0,0,0,0.2)'}}>
          <div style={{fontSize:40, marginBottom:8}}>&#10003;</div>
          <p style={{color:'#fff', fontWeight:800, fontSize:'1rem', margin:0}}>Marked as visited!</p>
        </div>
      )}

      {/* Hero */}
      <div style={{background:'linear-gradient(135deg, #6b1a32 0%, #9b2d50 100%)', padding:'20px 16px 18px'}}>
        <div style={{display:'flex', alignItems:'flex-start', gap:12}}>
          <div style={{width:64, height:64, borderRadius:14, background:'#fff', border:'2px solid rgba(255,255,255,0.25)', display:'flex', alignItems:'center', justifyContent:'center', overflow:'hidden', flexShrink:0}}>
            {store.logo_url
              ? <img src={store.logo_url} alt={store.name} style={{width:'85%', height:'85%', objectFit:'contain'}}/>
              : <span style={{fontSize:20, fontWeight:900, color:'#6b1a32'}}>{initials(store.name)}</span>}
          </div>
          <div style={{flex:1, minWidth:0}}>
            <div style={{display:'flex', alignItems:'center', gap:8, flexWrap:'wrap', marginBottom:2}}>
              <h1 style={{color:'#fff', fontSize:'1.15rem', fontWeight:900, margin:0}}>{store.name}</h1>
              {store.verified && <span style={{background:'rgba(255,255,255,0.18)', color:'#fff', fontSize:'0.68rem', fontWeight:700, padding:'2px 8px', borderRadius:9999, border:'1px solid rgba(255,255,255,0.35)'}}>Verified</span>}
            </div>
            <p style={{color:'rgba(255,255,255,0.7)', fontSize:'0.76rem', margin:'0 0 3px'}}>{TYPE_LABEL[store.store_type] ?? 'Store'}</p>
            {store.address && <p style={{color:'rgba(255,255,255,0.82)', fontSize:'0.78rem', margin:'0 0 2px'}}>{store.address}{store.city ? `, ${store.city}` : ''}</p>}
            {(() => {
              const s = openStatus(todayH)
              if (!s) return null
              return (
                <p style={{margin:'5px 0 0', display:'flex', alignItems:'center', gap:5}}>
                  <span style={{width:7, height:7, borderRadius:'50%', background: s.isOpen ? '#4ade80' : '#f87171', flexShrink:0, display:'inline-block'}}/>
                  <span style={{color:'rgba(255,255,255,0.92)', fontSize:'0.76rem', fontWeight:700}}>{s.label}</span>
                </p>
              )
            })()}
          </div>
        </div>
        <div style={{display:'flex', gap:8, marginTop:12, flexWrap:'wrap'}}>
          {store.phone && (
            <a href={`tel:${store.phone}`} style={{display:'inline-flex', alignItems:'center', gap:6, background:'rgba(255,255,255,0.15)', border:'1px solid rgba(255,255,255,0.25)', borderRadius:9999, padding:'6px 14px', color:'#fff', textDecoration:'none', fontSize:'0.78rem', fontWeight:600}}>
              Call store
            </a>
          )}
          {website && (
            <a href={website.startsWith('http') ? website : `https://${website}`} target="_blank" rel="noopener noreferrer"
              style={{display:'inline-flex', alignItems:'center', gap:6, background:'rgba(255,255,255,0.15)', border:'1px solid rgba(255,255,255,0.25)', borderRadius:9999, padding:'6px 14px', color:'#fff', textDecoration:'none', fontSize:'0.78rem', fontWeight:600}}>
              Website
            </a>
          )}
        </div>
      </div>

      {/* Deals & Specials + Events — strictly separated sections */}
      {(() => {
        const renderDealCard = (deal: Deal) => {
              const isEvent = deal.category === 'event'
              const timeline = isEvent ? (deal.description || '').split('\n')[0] : null
              const extraDesc = isEvent ? (deal.description || '').split('\n').slice(1).join(' ').trim() : deal.description
              return (
                <div key={deal.id} style={{flexShrink:0, width: isEvent ? 260 : 190, background:'#fff', borderRadius:12, border:'1px solid #e8d9c3', overflow:'hidden', boxShadow:'0 1px 6px rgba(0,0,0,0.06)'}}>
                  {deal.photo_url && (
                    isEvent ? (
                      <div onClick={() => setSelectedImg(deal.photo_url!)} style={{width:'100%', overflow:'hidden', background:'#f9f0e8', cursor:'pointer'}}>
                        <img src={deal.photo_url} alt={deal.title} style={{width:'100%', height:'auto', display:'block'}} onError={e => {(e.target as HTMLImageElement).style.display='none'}}/>
                      </div>
                    ) : (
                      <div onClick={() => setSelectedImg(deal.photo_url!)} style={{width:'100%', height:100, overflow:'hidden', background:'#f9f0e8', cursor:'pointer'}}>
                        <img src={deal.photo_url} alt={deal.title} style={{width:'100%', height:'100%', objectFit:'cover'}} onError={e => {(e.target as HTMLImageElement).style.display='none'}}/>
                      </div>
                    )
                  )}
                  <div style={{padding:'9px 11px 11px'}}>
                    {isEvent && <span style={{background:'#6b1a32', color:'#f0e6d6', fontSize:'0.62rem', fontWeight:800, padding:'2px 7px', borderRadius:9999, letterSpacing:'0.05em', display:'inline-block', marginBottom:5}}>EVENT</span>}
                    <p style={{fontWeight:700, fontSize:'0.85rem', color:'#1a1a1a', margin:`${isEvent ? '0' : '0'} 0 3px`, lineHeight:1.3}}>{deal.title}</p>
                    {isEvent && timeline && <p style={{fontSize:'0.72rem', color:'#6b1a32', fontWeight:600, margin:'0 0 3px', lineHeight:1.4}}>{timeline}</p>}
                    {isEvent && extraDesc && <p style={{fontSize:'0.72rem', color:'#777', margin:0, lineHeight:1.4}}>{extraDesc}</p>}
                    {!isEvent && (
                      <>
                        {deal.description && <p style={{fontSize:'0.74rem', color:'#777', margin:'0 0 5px', lineHeight:1.4, display:'-webkit-box', WebkitLineClamp:2, WebkitBoxOrient:'vertical', overflow:'hidden'}}>{deal.description}</p>}
                        <div style={{display:'flex', alignItems:'center', justifyContent:'space-between', marginTop:4}}>
                          {deal.price != null ? (() => {
                            const [whole, cents] = Number(deal.price).toFixed(2).split('.')
                            const hasOrig = deal.original_price != null && Number(deal.original_price) > Number(deal.price)
                            const savings = hasOrig ? (Number(deal.original_price) - Number(deal.price)).toFixed(2) : null
                            return (
                              <div>
                                <div style={{display:'flex', alignItems:'baseline', gap:5}}>
                                  <span style={{fontFamily:'-apple-system,sans-serif', fontSize:'0.6rem', fontWeight:700, color:'#6b1a32'}}>Now</span>
                                  <div style={{display:'flex', alignItems:'flex-start'}}>
                                    <span style={{fontFamily:'-apple-system,sans-serif', fontSize:'0.7rem', fontWeight:900, color:'#6b1a32', lineHeight:1.2}}>$</span>
                                    <span style={{fontFamily:'-apple-system,sans-serif', fontSize:'1.35rem', fontWeight:900, color:'#6b1a32', lineHeight:1}}>{whole}</span>
                                    <span style={{fontFamily:'-apple-system,sans-serif', fontSize:'0.62rem', fontWeight:900, color:'#6b1a32', lineHeight:1, marginTop:1}}>{cents}</span>
                                  </div>
                                  {hasOrig && <span style={{fontSize:'0.7rem', color:'#aaa', textDecoration:'line-through'}}>${Number(deal.original_price).toFixed(2)}</span>}
                                </div>
                                {savings && (
                                  <div style={{display:'inline-flex', marginTop:3, background:'#fdf4f6', border:'1px solid #e8c4cc', borderRadius:5, padding:'1px 7px'}}>
                                    <span style={{fontFamily:'-apple-system,sans-serif', fontSize:'0.64rem', fontWeight:700, color:'#6b1a32'}}>You save ${savings}</span>
                                  </div>
                                )}
                              </div>
                            )
                          })()
                          : <span style={{fontWeight:700, fontSize:'0.78rem', color:'#6b1a32'}}>Special deal</span>}
                          <span style={{fontSize:'0.66rem', color:'#999', marginTop:2, display:'block'}}>Until {deal.expiry_date}</span>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              )
        }
        const dealsOnly = deals.filter((d: Deal) => d.category !== 'event')
        const storeEvents = deals.filter((d: Deal) => d.category === 'event')
        return (
          <>
            {dealsOnly.length > 0 && (
              <div style={{background:'#fff', borderBottom:'1px solid #e5e5e5', padding:'14px 0'}}>
                <div style={{display:'flex', alignItems:'center', justifyContent:'space-between', padding:'0 16px', marginBottom:10}}>
                  <h2 style={{fontWeight:800, fontSize:'0.95rem', color:'#111', margin:0}}>Deals & Specials</h2>
                  <span style={{fontWeight:700, fontSize:'0.72rem', color:'#6b1a32', background:'#fdf0f4', border:'1px solid #f0c4cc', borderRadius:9999, padding:'2px 10px'}}>{dealsOnly.length} active</span>
                </div>
                <div style={{overflowX:'auto', display:'flex', gap:12, padding:'2px 16px 4px', scrollbarWidth:'none'}}>
                  {dealsOnly.map(renderDealCard)}
                </div>
              </div>
            )}
            {storeEvents.length > 0 && (
              <div style={{background:'#fff', borderBottom:'1px solid #e5e5e5', padding:'14px 0'}}>
                <div style={{display:'flex', alignItems:'center', justifyContent:'space-between', padding:'0 16px', marginBottom:10}}>
                  <h2 style={{fontWeight:800, fontSize:'0.95rem', color:'#111', margin:0}}>Events</h2>
                  <span style={{fontWeight:700, fontSize:'0.72rem', color:'#6b1a32', background:'#fdf0f4', border:'1px solid #f0c4cc', borderRadius:9999, padding:'2px 10px'}}>{storeEvents.length} upcoming</span>
                </div>
                <div style={{overflowX:'auto', display:'flex', gap:12, padding:'2px 16px 4px', scrollbarWidth:'none'}}>
                  {storeEvents.map(renderDealCard)}
                </div>
              </div>
            )}
          </>
        )
      })()}

      {/* Search */}
      <div style={{background:'#fff', padding:'10px 16px', borderBottom:'1px solid #e5e5e5'}}>
        <div style={{position:'relative'}}>
          <svg style={{position:'absolute', left:12, top:'50%', transform:'translateY(-50%)', color:'#999', pointerEvents:'none'}} width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35" strokeLinecap="round"/>
          </svg>
          <input value={search} onChange={e => setSearch(e.target.value)}
            placeholder={`Search ${store.name}...`}
            style={{width:'100%', padding:'9px 12px 9px 36px', borderRadius:10, border:'1.5px solid #e5e5e5', fontSize:'0.88rem', outline:'none', background:'#f9f9f9', boxSizing:'border-box'}}/>
        </div>
      </div>

      {/* Main area: sidebar + content */}
      <div style={{display:'flex', alignItems:'flex-start', minHeight:'60vh'}}>

        {/* LEFT: sticky category sidebar */}
        {aisles.length > 0 && (
          <div style={{
            width:84, flexShrink:0,
            position:'sticky', top:52,
            height:'calc(100vh - 52px)',
            overflowY:'auto', overflowX:'hidden',
            background:'#fff',
            borderRight:'1px solid #e5e5e5',
            scrollbarWidth:'none',
          }}>
            {aisles.map(aisle => {
              const bg        = CAT_COLOR[aisle]      || '#f0f0f0'
              const tc        = CAT_TEXT_COLOR[aisle] || '#333'
              const init      = aisle.split(/\s+/).map((w:string)=>w[0]).join('').toUpperCase().slice(0,2)
              // Use explicitly uploaded cover first, then first product photo in aisle
              const tilePhoto = category_covers[aisle]
                || (byAisle[aisle] || []).map((p: Product) => p.photo_url).find(Boolean)
              const isActive  = activeAisle === aisle
              return (
                <button key={aisle} onClick={() => scrollToAisle(aisle)}
                  style={{
                    width:'100%', display:'flex', flexDirection:'column', alignItems:'center', gap:5,
                    background: isActive ? '#fdf0f4' : 'none',
                    border:'none',
                    borderLeft:`3px solid ${isActive ? '#6b1a32' : 'transparent'}`,
                    cursor:'pointer', padding:'10px 4px', boxSizing:'border-box',
                    transition:'background 0.15s',
                  }}>
                  <div style={{
                    width:52, height:52, borderRadius:11, flexShrink:0,
                    background: tilePhoto ? 'transparent' : (isActive ? '#6b1a32' : bg),
                    display:'flex', alignItems:'center', justifyContent:'center',
                    overflow:'hidden', position:'relative',
                    border: isActive ? '2px solid #6b1a32' : '2px solid transparent',
                    transition:'all 0.15s',
                  }}>
                    {tilePhoto ? (
                      <>
                        <img src={tilePhoto} alt={aisle}
                          style={{width:'100%', height:'100%', objectFit:'cover', display:'block'}}
                          onError={e => { (e.target as HTMLImageElement).style.display='none' }}/>
                        {isActive && (
                          <div style={{position:'absolute', inset:0, background:'rgba(107,26,50,0.45)', borderRadius:9}}/>
                        )}
                      </>
                    ) : (
                      <span style={{fontSize:'0.85rem', fontWeight:900, color: isActive ? '#fff' : tc, letterSpacing:'-0.5px'}}>
                        {init}
                      </span>
                    )}
                  </div>
                  <span style={{
                    fontSize:'0.58rem', fontWeight: isActive ? 700 : 600,
                    color: isActive ? '#6b1a32' : '#444',
                    textAlign:'center', width:76, lineHeight:1.2, wordBreak:'break-word',
                    padding:'0 2px',
                  }}>
                    {aisle}
                  </span>
                </button>
              )
            })}
          </div>
        )}

        {/* RIGHT: product content */}
        <div style={{flex:1, minWidth:0, paddingBottom: cartCount > 0 ? 100 : 40}}>

          {/* Best Sellers */}
          {!search && products.length > 0 && (
            <div style={{marginBottom:4}}>
              <div style={{padding:'14px 14px 8px', background:'#f5f5f5'}}>
                <h2 style={{fontWeight:800, fontSize:'0.95rem', color:'#111', margin:0}}>Best Sellers</h2>
              </div>
              <div style={{overflowX:'auto', display:'flex', gap:10, padding:'4px 14px 14px', scrollbarWidth:'none'}}>
                {products.slice(0,8).map((product: Product) => (
                  <ProductCard key={`bs-${product.id}`} product={product} qty={getProductQty(product.id)}
                    onAdd={() => addToCart(product)} onRemove={() => removeFromCart(product.id)}
                    onZoom={product.photo_url ? () => setSelectedImg(product.photo_url!) : undefined} />
                ))}
              </div>
            </div>
          )}

          {/* Empty states */}
          {aisles.length === 0 && products.length === 0 && deals.length === 0 ? (
            <div style={{textAlign:'center', padding:'80px 20px'}}>
              <p style={{fontWeight:700, color:'#333', marginBottom:6}}>No products listed yet</p>
              <p style={{fontSize:'0.85rem', color:'#888', margin:0}}>Check back soon</p>
            </div>
          ) : aisles.length === 0 && search ? (
            <div style={{textAlign:'center', padding:'60px 20px'}}>
              <p style={{fontWeight:700, color:'#333', marginBottom:6}}>No products match "{search}"</p>
              <p style={{fontSize:'0.85rem', color:'#888', margin:0}}>Try a different search</p>
            </div>
          ) : (
            aisles.map(aisle => (
              <div key={aisle} ref={el => { sectionRefs.current[aisle] = el }} style={{scrollMarginTop:60}}>
                <div style={{padding:'14px 14px 8px', background:'#f5f5f5'}}>
                  <h2 style={{fontWeight:800, fontSize:'0.95rem', color:'#111', margin:0}}>{aisle}</h2>
                </div>
                <div style={{overflowX:'auto', display:'flex', gap:10, padding:'4px 14px 14px', scrollbarWidth:'none'}}>
                  {byAisle[aisle].map(product => (
                    <ProductCard key={product.id} product={product} qty={getProductQty(product.id)}
                      onAdd={() => addToCart(product)} onRemove={() => removeFromCart(product.id)}
                      onZoom={product.photo_url ? () => setSelectedImg(product.photo_url!) : undefined} />
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Deal image lightbox */}
      {selectedImg && (
        <div
          onClick={() => setSelectedImg(null)}
          style={{position:'fixed', inset:0, background:'rgba(0,0,0,0.88)', zIndex:99, display:'flex', alignItems:'center', justifyContent:'center', padding:24, cursor:'zoom-out'}}
        >
          <img
            src={selectedImg}
            alt="Deal"
            onClick={e => e.stopPropagation()}
            style={{maxWidth:'100%', maxHeight:'90vh', borderRadius:14, objectFit:'contain', boxShadow:'0 8px 48px rgba(0,0,0,0.6)', cursor:'default'}}
          />
          <button
            onClick={() => setSelectedImg(null)}
            style={{position:'absolute', top:20, right:20, width:36, height:36, borderRadius:'50%', background:'rgba(255,255,255,0.15)', border:'none', color:'#fff', fontSize:20, display:'flex', alignItems:'center', justifyContent:'center', cursor:'pointer', lineHeight:1}}
          >
            ×
          </button>
        </div>
      )}

      {/* Sticky cart bar */}
      {cartCount > 0 && (
        <div onClick={() => setCartOpen(true)} style={{position:'fixed', bottom:0, left:0, right:0, padding:'10px 16px 20px', background:'#6b1a32', zIndex:40, cursor:'pointer'}}>
          <div style={{display:'flex', alignItems:'center', justifyContent:'space-between', background:'#9b2d50', borderRadius:14, padding:'12px 20px'}}>
            <div style={{display:'flex', alignItems:'center', gap:10}}>
              <span style={{background:'rgba(255,255,255,0.2)', borderRadius:9999, width:26, height:26, display:'flex', alignItems:'center', justifyContent:'center', fontWeight:800, fontSize:'0.82rem', color:'#fff'}}>{cartCount}</span>
              <span style={{fontWeight:700, fontSize:'0.9rem', color:'#fff'}}>View cart</span>
            </div>
            <span style={{fontWeight:800, fontSize:'1rem', color:'#fff'}}>${cartTotal.toFixed(2)}</span>
          </div>
        </div>
      )}

      <CartDrawer open={cartOpen} onClose={() => setCartOpen(false)} />
    </div>
  )
}
