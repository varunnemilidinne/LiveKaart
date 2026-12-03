import { NextRequest, NextResponse } from 'next/server'

// CORS for /api/*: only our own sites (and the Expo web preview in development) may call the API
// from a browser. The native iOS/Android app is not subject to CORS, so it is unaffected.
// Extra origins: comma-separated CORS_EXTRA_ORIGINS. Endpoints keep their own auth checks.
export const config = { matcher: '/api/:path*' }

const ALLOWED = new Set([
  'https://livekaart.com',
  'https://www.livekaart.com',
  'http://localhost:8081',
  'http://localhost:3000',
  ...(process.env.CORS_EXTRA_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean),
])

const BASE: Record<string, string> = {
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
  'Access-Control-Max-Age': '86400',
  Vary: 'Origin',
}

// Default allowed headers, plus reflect whatever the browser asks for in the
// preflight so any custom header (X-Store-Id, etc.) is accepted automatically.
const DEFAULT_ALLOW_HEADERS = 'Content-Type, Authorization, X-Store-Id'

function corsHeaders(req: NextRequest): Record<string, string> {
  const origin = req.headers.get('origin') ?? ''
  const h: Record<string, string> = {
    ...BASE,
    'Access-Control-Allow-Headers': req.headers.get('access-control-request-headers') || DEFAULT_ALLOW_HEADERS,
  }
  if (ALLOWED.has(origin)) h['Access-Control-Allow-Origin'] = origin
  return h
}

export function middleware(req: NextRequest) {
  const headers = corsHeaders(req)
  if (req.method === 'OPTIONS') return new NextResponse(null, { status: 204, headers })
  const res = NextResponse.next()
  for (const [k, v] of Object.entries(headers)) res.headers.set(k, v)
  return res
}
