import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getAdminAuth, hasAdminCredentials } from '@/lib/firebaseAdmin';
import { processUserRecapPeriod } from '@/lib/journey/recapDispatcher';
import { isLimited } from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const TriggerSchema = z.object({
  userId: z.string().min(1).max(128),
  userEmail: z.string().email(),
  userName: z.string().max(120).optional(),
  periodType: z.enum(['daily', 'monthly', 'yearly']),
  periodKey: z.string().min(4).max(16),
  forceSend: z.boolean().optional(),
  visitSlugs: z.array(z.string().max(120)).max(200).optional().default([]),
  sessions: z
    .array(
      z.object({
        id: z.string(),
        user_id: z.string(),
        status: z.enum(['active', 'completed']),
        date_key_ist: z.string(),
        start_time: z.string(),
        end_time: z.string().nullable().optional(),
        start_location_name: z.string(),
        confirmed_destinations: z.array(z.any()),
        location_events: z.array(z.any()),
        photo_ids: z.array(z.string()),
        distance_km: z.number().nullable(),
        duration_minutes: z.number().nullable(),
        created_at: z.string(),
        updated_at: z.string(),
      })
    )
    .max(60)
    .optional()
    .default([]),
  photos: z
    .array(
      z.object({
        id: z.string(),
        user_id: z.string(),
        destination_id: z.string(),
        visit_date: z.string(),
        storage_path: z.string(),
        data_url: z.string(),
        caption: z.string().nullable().optional(),
        crop: z.object({ x: z.number(), y: z.number(), zoom: z.number() }),
        created_at: z.string(),
      })
    )
    .max(40)
    .optional()
    .default([]),
});

export async function POST(req: NextRequest) {
  if (isLimited(req, 'journey-recap-trigger', 12, 3600_000)) {
    return NextResponse.json(
      { error: { code: 'RATE_LIMITED', message: 'Too many recap requests. Please wait.' } },
      { status: 429, headers: { 'Retry-After': '600' } }
    );
  }

  const raw = await req.json().catch(() => null);
  const parsed = TriggerSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: {
          code: 'INVALID_INPUT',
          message: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join(', '),
        },
      },
      { status: 400 }
    );
  }

  // Verify Bearer token when Admin SDK is configured
  const authHeader = req.headers.get('authorization');
  if (hasAdminCredentials() && authHeader?.startsWith('Bearer ')) {
    try {
      const token = authHeader.slice(7).trim();
      const adminAuth = await getAdminAuth();
      const decoded = await adminAuth.verifyIdToken(token);
      if (decoded.uid !== parsed.data.userId) {
        return NextResponse.json(
          { error: { code: 'FORBIDDEN', message: 'Token UID does not match userId.' } },
          { status: 403 }
        );
      }
    } catch {
      return NextResponse.json(
        { error: { code: 'UNAUTHORIZED', message: 'Invalid Firebase ID token.' } },
        { status: 401 }
      );
    }
  }

  const result = await processUserRecapPeriod(
    {
      userId: parsed.data.userId,
      userEmail: parsed.data.userEmail,
      userName: parsed.data.userName,
      sessions: parsed.data.sessions,
      photos: parsed.data.photos,
      visitSlugsForPeriod: parsed.data.visitSlugs,
    },
    parsed.data.periodType,
    parsed.data.periodKey,
    { forceSend: Boolean(parsed.data.forceSend) }
  );

  return NextResponse.json({ ok: true, result }, { status: 200 });
}
