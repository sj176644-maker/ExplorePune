import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getAdminAuth, getAdminDb, hasAdminCredentials } from '@/lib/firebaseAdmin';
import { isLimited } from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';

const MessageSchema = z.object({
  id: z.string().max(192).optional(),
  role: z.enum(['user', 'model']),
  text: z.string().max(4000),
  createdAt: z.string().max(64).optional(),
});

const CreateSessionSchema = z.object({
  sessionId: z.string().min(1).max(192).optional(),
  title: z.string().min(1).max(160).optional(),
  messages: z.array(MessageSchema).max(60).default([]),
  rollingSummary: z.string().max(1500).optional(),
});

const PatchSessionSchema = z.object({
  sessionId: z.string().min(1).max(192),
  title: z.string().min(1).max(160).optional(),
  messages: z.array(MessageSchema).max(60).optional(),
  rollingSummary: z.string().max(1500).optional(),
});

async function resolveUid(req: NextRequest): Promise<string | null> {
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
  if (!token) return null;
  try {
    const adminAuth = await getAdminAuth();
    const decoded = await adminAuth.verifyIdToken(token);
    return decoded.uid;
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  if (isLimited(req, 'chat-history-read', 60, 60_000)) {
    return NextResponse.json(
      { error: { code: 'RATE_LIMITED', message: 'Too many requests.' } },
      { status: 429 }
    );
  }

  if (!hasAdminCredentials()) {
    return NextResponse.json({ ok: true, mode: 'local-fallback', sessions: [] });
  }

  const uid = await resolveUid(req);
  if (!uid) {
    return NextResponse.json(
      { error: { code: 'UNAUTHORIZED', message: 'Sign in to sync chat history.' } },
      { status: 401 }
    );
  }

  try {
    const adminDb = await getAdminDb();
    const sessionId = req.nextUrl.searchParams.get('sessionId');
    const col = adminDb.collection('users').doc(uid).collection('chat_sessions');

    if (sessionId) {
      const doc = await col.doc(sessionId).get();
      if (!doc.exists) {
        return NextResponse.json(
          { error: { code: 'NOT_FOUND', message: 'Chat session not found.' } },
          { status: 404 }
        );
      }
      return NextResponse.json({ ok: true, mode: 'firestore', session: { id: doc.id, ...doc.data() } });
    }

    const snap = await col.orderBy('updatedAt', 'desc').limit(25).get();
    const sessions = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    return NextResponse.json({ ok: true, mode: 'firestore', sessions });
  } catch {
    return NextResponse.json({ ok: true, mode: 'local-fallback', sessions: [] });
  }
}

export async function POST(req: NextRequest) {
  if (isLimited(req, 'chat-history-write', 30, 60_000)) {
    return NextResponse.json(
      { error: { code: 'RATE_LIMITED', message: 'Too many requests.' } },
      { status: 429 }
    );
  }

  const raw = await req.json().catch(() => null);
  const parsed = CreateSessionSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: { code: 'INVALID_INPUT', message: 'Invalid chat session payload.' } },
      { status: 400 }
    );
  }

  if (!hasAdminCredentials()) {
    return NextResponse.json({
      ok: true,
      mode: 'local-fallback',
      sessionId: parsed.data.sessionId || `local-${Date.now()}`,
    });
  }

  const uid = await resolveUid(req);
  if (!uid) {
    return NextResponse.json(
      { error: { code: 'UNAUTHORIZED', message: 'Sign in to save chat history.' } },
      { status: 401 }
    );
  }

  try {
    const adminDb = await getAdminDb();
    const now = new Date().toISOString();
    const col = adminDb.collection('users').doc(uid).collection('chat_sessions');
    const sessionId = parsed.data.sessionId || col.doc().id;
    await col.doc(sessionId).set(
      {
        title: parsed.data.title || 'Pune Chat',
        messages: parsed.data.messages,
        rollingSummary: parsed.data.rollingSummary || '',
        createdAt: now,
        updatedAt: now,
      },
      { merge: true }
    );
    return NextResponse.json({ ok: true, mode: 'firestore', sessionId });
  } catch {
    return NextResponse.json({
      ok: true,
      mode: 'local-fallback',
      sessionId: parsed.data.sessionId || `local-${Date.now()}`,
    });
  }
}

export async function PATCH(req: NextRequest) {
  if (isLimited(req, 'chat-history-write', 30, 60_000)) {
    return NextResponse.json(
      { error: { code: 'RATE_LIMITED', message: 'Too many requests.' } },
      { status: 429 }
    );
  }

  const raw = await req.json().catch(() => null);
  const parsed = PatchSessionSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: { code: 'INVALID_INPUT', message: 'Invalid chat session update.' } },
      { status: 400 }
    );
  }

  if (!hasAdminCredentials()) {
    return NextResponse.json({ ok: true, mode: 'local-fallback', sessionId: parsed.data.sessionId });
  }

  const uid = await resolveUid(req);
  if (!uid) {
    return NextResponse.json(
      { error: { code: 'UNAUTHORIZED', message: 'Sign in to update chat history.' } },
      { status: 401 }
    );
  }

  try {
    const adminDb = await getAdminDb();
    const { sessionId, ...updates } = parsed.data;
    const ref = adminDb.collection('users').doc(uid).collection('chat_sessions').doc(sessionId);
    await ref.set(
      {
        ...updates,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
    return NextResponse.json({ ok: true, mode: 'firestore', sessionId });
  } catch {
    return NextResponse.json({ ok: true, mode: 'local-fallback', sessionId: parsed.data.sessionId });
  }
}

export async function DELETE(req: NextRequest) {
  if (isLimited(req, 'chat-history-write', 30, 60_000)) {
    return NextResponse.json(
      { error: { code: 'RATE_LIMITED', message: 'Too many requests.' } },
      { status: 429 }
    );
  }

  const querySessionId = req.nextUrl.searchParams.get('sessionId');
  const body = querySessionId ? null : await req.json().catch(() => null);
  const sessionId = querySessionId || (body && typeof body.sessionId === 'string' ? body.sessionId : '');

  if (!sessionId) {
    return NextResponse.json(
      { error: { code: 'INVALID_INPUT', message: 'sessionId is required.' } },
      { status: 400 }
    );
  }

  if (!hasAdminCredentials()) {
    return NextResponse.json({ ok: true, mode: 'local-fallback', sessionId });
  }

  const uid = await resolveUid(req);
  if (!uid) {
    return NextResponse.json(
      { error: { code: 'UNAUTHORIZED', message: 'Sign in to delete chat history.' } },
      { status: 401 }
    );
  }

  try {
    const adminDb = await getAdminDb();
    await adminDb.collection('users').doc(uid).collection('chat_sessions').doc(sessionId).delete();
    return NextResponse.json({ ok: true, mode: 'firestore', sessionId });
  } catch {
    return NextResponse.json({ ok: true, mode: 'local-fallback', sessionId });
  }
}
