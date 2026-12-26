import crypto from 'crypto';
import { z } from 'zod';

export type VoteChoice = 'yes' | 'maybe' | 'no';

export const PollStopSchema = z.object({
  placeId: z.string().trim().min(1).max(120),
  placeName: z.string().trim().min(1).max(140),
  placeNameMr: z.string().trim().max(140).optional(),
  category: z.string().trim().max(60).optional(),
  durationMinutes: z.number().int().min(10).max(1440).optional(),
});

export const CreatePollSchema = z.object({
  title: z.string().trim().min(2).max(100),
  stops: z.array(PollStopSchema).min(1).max(20),
  expiresInHours: z.number().int().min(1).max(24 * 30).default(24 * 7),
});

export const SubmitVoteSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(2)
    .max(40)
    .transform((s) => s.replace(/[<>"'`]/g, '').trim()),
  voterId: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_-]{8,64}$/, 'Invalid voterId format'),
  votes: z.record(z.string().min(1).max(120), z.enum(['yes', 'maybe', 'no'])),
});

export const PatchPollSchema = z.object({
  ownerSecret: z.string().trim().min(16).max(128),
  status: z.enum(['open', 'closed']),
});

export type PollStopInput = z.infer<typeof PollStopSchema>;

export interface StoredVoterBallot {
  voterId: string;
  displayName: string;
  votes: Record<string, VoteChoice>;
  updatedAt: string;
}

export interface StoredPollRecord {
  token: string;
  title: string;
  stops: PollStopInput[];
  status: 'open' | 'closed';
  createdAt: string;
  expiresAt: string;
  ownerSecretHash: string;
  voters: Record<string, StoredVoterBallot>;
}

export interface RankedPollStop extends PollStopInput {
  yesCount: number;
  maybeCount: number;
  noCount: number;
  score: number;
}

export interface PublicPollView {
  token: string;
  title: string;
  stops: PollStopInput[];
  status: 'open' | 'closed';
  isExpired: boolean;
  isAcceptingVotes: boolean;
  createdAt: string;
  expiresAt: string;
  voterCount: number;
  voters: Array<{
    displayName: string;
    votes: Record<string, VoteChoice>;
    updatedAt: string;
  }>;
  rankedStops: RankedPollStop[];
}

export const POLL_TOKEN_REGEX = /^[A-Za-z0-9_-]{24,64}$/;

// In-memory fallback store used ONLY when Firestore Admin credentials are unavailable (e.g. local/CI tests)
const memoryPollStore = new Map<string, StoredPollRecord>();

export function resetMemoryPollStore(): void {
  memoryPollStore.clear();
}

export function generateSecureToken(bytes = 24): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function hashOwnerSecret(secret: string): string {
  return crypto.createHash('sha256').update(secret).digest('hex');
}

export function verifyOwnerSecret(providedSecret: string, expectedHash: string): boolean {
  if (!providedSecret || !expectedHash) return false;
  const providedHash = hashOwnerSecret(providedSecret);
  const a = Buffer.from(providedHash, 'hex');
  const b = Buffer.from(expectedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function rankPollStops(
  stops: PollStopInput[],
  voters: Record<string, StoredVoterBallot>
): RankedPollStop[] {
  const voterList = Object.values(voters || {});
  const scored = stops.map((stop, index) => {
    let yesCount = 0;
    let maybeCount = 0;
    let noCount = 0;

    for (const v of voterList) {
      const choice = v.votes?.[stop.placeId];
      if (choice === 'yes') yesCount++;
      else if (choice === 'maybe') maybeCount++;
      else if (choice === 'no') noCount++;
    }

    const score = yesCount * 2 + maybeCount - noCount;
    return {
      ...stop,
      yesCount,
      maybeCount,
      noCount,
      score,
      _origIdx: index,
    };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.yesCount !== a.yesCount) return b.yesCount - a.yesCount;
    if (a.noCount !== b.noCount) return a.noCount - b.noCount;
    return a._origIdx - b._origIdx;
  });

  return scored.map(({ _origIdx, ...rest }) => rest);
}

export function toPublicPollView(record: StoredPollRecord, now = new Date()): PublicPollView {
  const expiresMs = Date.parse(record.expiresAt);
  const isExpired = Number.isNaN(expiresMs) || now.getTime() >= expiresMs;
  const isAcceptingVotes = record.status === 'open' && !isExpired;
  const votersMap = record.voters || {};

  return {
    token: record.token,
    title: record.title,
    stops: record.stops,
    status: record.status,
    isExpired,
    isAcceptingVotes,
    createdAt: record.createdAt,
    expiresAt: record.expiresAt,
    voterCount: Object.keys(votersMap).length,
    voters: Object.values(votersMap).map((v) => ({
      displayName: v.displayName,
      votes: v.votes,
      updatedAt: v.updatedAt,
    })),
    rankedStops: rankPollStops(record.stops, votersMap),
  };
}

function getFirestoreRestConfig(): { projectId: string; apiKey: string } | null {
  if (process.env.NODE_ENV === 'test') return null;
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'punetrail';
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  if (!projectId || !apiKey) return null;
  return { projectId, apiKey };
}

type FirestoreValue =
  | { stringValue: string }
  | { integerValue: string }
  | { doubleValue: number }
  | { booleanValue: boolean }
  | { nullValue: null }
  | { arrayValue: { values?: FirestoreValue[] } }
  | { mapValue: { fields?: Record<string, FirestoreValue> } };

function toFirestoreValue(val: unknown): FirestoreValue {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'string') return { stringValue: val };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map((item) => toFirestoreValue(item)) } };
  }
  if (typeof val === 'object') {
    const fields: Record<string, FirestoreValue> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) {
        fields[k] = toFirestoreValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function fromFirestoreValue(val: FirestoreValue | undefined): unknown {
  if (!val) return undefined;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return val.doubleValue;
  if ('booleanValue' in val) return val.booleanValue;
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) {
    return (val.arrayValue.values || []).map((v) => fromFirestoreValue(v));
  }
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val.mapValue.fields || {})) {
      out[k] = fromFirestoreValue(v);
    }
    return out;
  }
  return undefined;
}

function toFirestoreFields(obj: Record<string, unknown>): Record<string, FirestoreValue> {
  const fields: Record<string, FirestoreValue> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      fields[k] = toFirestoreValue(v);
    }
  }
  return fields;
}

function fromFirestoreDoc(doc: { fields?: Record<string, FirestoreValue> }): StoredPollRecord {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(doc.fields || {})) {
    out[k] = fromFirestoreValue(v);
  }
  return out as unknown as StoredPollRecord;
}

export async function savePollRecord(record: StoredPollRecord): Promise<void> {
  memoryPollStore.set(record.token, record);
  const cfg = getFirestoreRestConfig();
  if (!cfg) return;

  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    cfg.projectId
  )}/databases/(default)/documents/trip_polls?documentId=${encodeURIComponent(
    record.token
  )}&key=${encodeURIComponent(cfg.apiKey)}`;

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fields: toFirestoreFields(record as unknown as Record<string, unknown>),
      }),
      cache: 'no-store',
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      console.warn(`Firestore savePollRecord fallback (${res.status}): ${text}`);
    }
  } catch (err) {
    console.warn('Firestore savePollRecord network fallback:', err);
  }
}

export async function getPollRecord(token: string): Promise<StoredPollRecord | null> {
  if (!POLL_TOKEN_REGEX.test(token)) return null;

  const cfg = getFirestoreRestConfig();
  if (cfg) {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      cfg.projectId
    )}/databases/(default)/documents/trip_polls/${encodeURIComponent(
      token
    )}?key=${encodeURIComponent(cfg.apiKey)}`;

    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (res.status === 404) return memoryPollStore.get(token) ?? null;
      if (res.ok) {
        const doc = (await res.json()) as { fields?: Record<string, FirestoreValue> };
        const data = fromFirestoreDoc(doc);
        memoryPollStore.set(token, data);
        return data;
      }
      const text = await res.text().catch(() => '');
      console.warn(`Firestore getPollRecord fallback (${res.status}): ${text}`);
    } catch (err) {
      console.warn('Firestore getPollRecord network fallback:', err);
    }
  }

  return memoryPollStore.get(token) ?? null;
}

export async function upsertPollVote(
  token: string,
  ballot: StoredVoterBallot
): Promise<StoredPollRecord | null> {
  const existing = await getPollRecord(token);
  if (!existing) return null;

  const updated: StoredPollRecord = {
    ...existing,
    voters: {
      ...(existing.voters || {}),
      [ballot.voterId]: ballot,
    },
  };

  memoryPollStore.set(token, updated);

  const cfg = getFirestoreRestConfig();
  if (cfg) {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      cfg.projectId
    )}/databases/(default)/documents/trip_polls/${encodeURIComponent(
      token
    )}?updateMask.fieldPaths=voters&currentDocument.exists=true&key=${encodeURIComponent(
      cfg.apiKey
    )}`;

    try {
      const res = await fetch(url, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fields: {
            voters: toFirestoreValue(updated.voters),
          },
        }),
        cache: 'no-store',
      });

      if (!res.ok) {
        const text = await res.text().catch(() => '');
        console.warn(`Firestore upsertPollVote fallback (${res.status}): ${text}`);
      }
    } catch (err) {
      console.warn('Firestore upsertPollVote network fallback:', err);
    }
  }

  return updated;
}

export async function updatePollStatus(
  token: string,
  status: 'open' | 'closed'
): Promise<StoredPollRecord | null> {
  const existing = await getPollRecord(token);
  if (!existing) return null;

  const updated: StoredPollRecord = {
    ...existing,
    status,
  };

  memoryPollStore.set(token, updated);

  const cfg = getFirestoreRestConfig();
  if (cfg) {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      cfg.projectId
    )}/databases/(default)/documents/trip_polls/${encodeURIComponent(
      token
    )}?updateMask.fieldPaths=status&currentDocument.exists=true&key=${encodeURIComponent(
      cfg.apiKey
    )}`;

    try {
      const res = await fetch(url, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fields: {
            status: toFirestoreValue(status),
          },
        }),
        cache: 'no-store',
      });

      if (!res.ok) {
        const text = await res.text().catch(() => '');
        console.warn(`Firestore updatePollStatus fallback (${res.status}): ${text}`);
      }
    } catch (err) {
      console.warn('Firestore updatePollStatus network fallback:', err);
    }
  }

  return updated;
}
