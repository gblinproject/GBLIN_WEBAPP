import { createHash, timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Statistics of the exchange account that mirrors the virtual ETH account. Served only to an authenticated session:
// the mirror publishes them to Upstash under "aureus:live"; this endpoint never caches them.
const URL_BASE = process.env.UPSTASH_REDIS_REST_URL?.replace(/\/$/, '');
const TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN;
const PRIVATE = { 'Cache-Control': 'private, no-store' };

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

function authorized(req: NextRequest): boolean {
  const expected = process.env.AUREUS_PASSWORD;
  const session = req.cookies.get('aureus_session')?.value;
  return Boolean(expected && session && timingSafeEqual(digest(session), digest(expected)));
}

export async function GET(req: NextRequest) {
  if (!authorized(req)) {
    return NextResponse.json({ authorized: false, stats: null }, { status: 401, headers: PRIVATE });
  }
  if (!URL_BASE || !TOKEN) {
    return NextResponse.json({ authorized: true, stats: null }, { headers: PRIVATE });
  }
  try {
    const r = await fetch(`${URL_BASE}/get/aureus:live`, {
      headers: { Authorization: `Bearer ${TOKEN}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) throw new Error('Statistics store unavailable');
    const raw = (await r.json())?.result;
    return NextResponse.json({ authorized: true, stats: raw ? JSON.parse(raw) : null }, { headers: PRIVATE });
  } catch {
    return NextResponse.json({ authorized: true, stats: null, error: 'unavailable' }, { status: 502, headers: PRIVATE });
  }
}
