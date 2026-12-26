import { NextRequest, NextResponse } from 'next/server';
import { runScheduledJourneyRecaps } from '@/lib/journey/recapDispatcher';
import { logSecurityEvent } from '@/lib/securityLogger';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret) {
    const authHeader = request.headers.get('authorization');
    if (authHeader !== `Bearer ${cronSecret}`) {
      logSecurityEvent('CRON_UNAUTHORIZED', 'warn', { route: '/api/v1/cron/journey-recaps' });
      return NextResponse.json(
        { error: 'Unauthorized cron trigger.' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      );
    }
  }

  try {
    const report = await runScheduledJourneyRecaps(new Date());
    return NextResponse.json(
      { ok: true, ...report },
      { status: 200, headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err) {
    console.error('[Cron JourneyRecaps] Error:', err);
    return NextResponse.json(
      { ok: false, error: 'Failed to process scheduled journey memory recaps.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
