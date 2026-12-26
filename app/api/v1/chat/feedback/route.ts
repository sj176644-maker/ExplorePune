import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { isLimited } from '@/lib/rateLimit';
import { scrubSensitiveOutput } from '@/lib/chatbot/language';

export const dynamic = 'force-dynamic';

const ChatFeedbackSchema = z.object({
  chatId: z.string().min(1).max(192),
  messageId: z.string().min(1).max(192),
  rating: z.enum(['up', 'down', 'regenerate']),
  reason: z.string().max(400).optional(),
  query: z.string().max(500).optional(),
});

function hasAdminCredentials(): boolean {
  return Boolean(
    process.env.FIREBASE_SERVICE_ACCOUNT_KEY || process.env.GOOGLE_APPLICATION_CREDENTIALS
  );
}

export async function POST(req: NextRequest) {
  const isLimiterBypassed =
    process.env.NODE_ENV !== 'production' && process.env.CHAT_RATE_LIMIT_OFF === '1';
  if (!isLimiterBypassed && isLimited(req, 'chat-feedback', 40, 3600_000)) {
    return NextResponse.json(
      { error: { code: 'RATE_LIMITED', message: 'Too many feedback requests. Please try again later.' } },
      { status: 429, headers: { 'Retry-After': '600' } }
    );
  }

  const raw = await req.json().catch(() => null);
  const parsed = ChatFeedbackSchema.safeParse(raw);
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

  const { chatId, messageId, rating, reason, query } = parsed.data;
  const sanitizedReason = reason ? scrubSensitiveOutput(reason.trim()).slice(0, 400) : undefined;
  const sanitizedQuery = query ? scrubSensitiveOutput(query.trim()).slice(0, 240) : undefined;

  const evalEntry = {
    ts: new Date().toISOString(),
    channel: 'explore-pune-chat-eval',
    chatId,
    messageId,
    rating,
    ...(sanitizedReason ? { reason: sanitizedReason } : {}),
    ...(sanitizedQuery ? { queryPreview: sanitizedQuery } : {}),
  };

  if (process.env.NODE_ENV !== 'test') {
    console.info(JSON.stringify(evalEntry));
  }

  let persisted = false;
  let docId: string | undefined;

  if (hasAdminCredentials()) {
    try {
      const adminDb = await getAdminDb();
      const ref = await adminDb.collection('chat_feedback').add(evalEntry);
      persisted = true;
      docId = ref.id;
    } catch {
      // Gracefully fall back to structured log only
      persisted = false;
    }
  }

  return NextResponse.json({
    ok: true,
    id: docId || `${chatId}:${messageId}`,
    persisted,
    mode: persisted ? 'firestore' : 'structured-log',
  });
}
