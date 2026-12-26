import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { toKolkataDateKey } from '@/lib/memories/grouping';
import type {
  ConfirmedDestinationVisit,
  EmailDeliveryRecord,
  JourneyLocationEvent,
  JourneyNotificationPreferences,
  JourneySessionRecord,
  NearbyDestinationCandidate,
} from './trackingTypes';

const SESSIONS_PREFIX = 'explore_pune_journey_sessions_v1_';
const PREFS_PREFIX = 'explore_pune_journey_prefs_v1_';
const DELIVERIES_PREFIX = 'explore_pune_email_deliveries_v1_';

const MEMORY_FALLBACK = new Map<string, unknown>();

function readLocal<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') {
    return MEMORY_FALLBACK.has(key) ? (MEMORY_FALLBACK.get(key) as T) : fallback;
  }
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeLocal<T>(key: string, value: T): void {
  if (typeof window === 'undefined') {
    MEMORY_FALLBACK.set(key, value);
    return;
  }
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Computes reliable route distance (km) from recorded GPS events.
 * Filters out low-accuracy points (> 150m) and stationary jitter (< 0.015 km).
 * Returns null if fewer than 2 reliable points exist.
 */
export function computeReliableDistanceKm(events: JourneyLocationEvent[]): number | null {
  const reliable = events.filter((e) => Number.isFinite(e.accuracy_m) && e.accuracy_m <= 150);
  if (reliable.length < 2) return null;

  let totalKm = 0;
  let prev = reliable[0];
  for (let i = 1; i < reliable.length; i++) {
    const curr = reliable[i];
    const seg = haversineKm(prev.lat, prev.lng, curr.lat, curr.lng);
    if (seg >= 0.015 && seg <= 60) {
      totalKm += seg;
      prev = curr;
    }
  }
  return Math.round(totalKm * 100) / 100;
}

export interface PlaceCoordInput {
  slug: string;
  name: string;
  name_mr?: string;
  category?: string;
  latitude?: number;
  longitude?: number;
  image_url?: string;
}

/**
 * Detects nearby Explore Pune destinations while avoiding false drive-by visits:
 * - Ignores fixes with accuracy > 250m.
 * - Uses adaptive proximity radius (250m to 600m depending on GPS accuracy).
 * - Computes dwell time inside radius from recent location events (dwellSatisfied >= 120s).
 */
export function detectNearbyDestinations(
  lat: number,
  lng: number,
  accuracyM: number,
  places: PlaceCoordInput[],
  recentEvents: JourneyLocationEvent[],
  alreadyConfirmedSlugs: Set<string>,
  nowIso: string = new Date().toISOString()
): NearbyDestinationCandidate[] {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || accuracyM > 250) {
    return [];
  }

  const radiusKm = Math.max(0.25, Math.min(0.6, 0.25 + accuracyM / 1000));
  const nowMs = new Date(nowIso).getTime();
  const candidates: NearbyDestinationCandidate[] = [];

  for (const p of places) {
    if (
      typeof p.latitude !== 'number' ||
      typeof p.longitude !== 'number' ||
      alreadyConfirmedSlugs.has(p.slug)
    ) {
      continue;
    }
    const dist = haversineKm(lat, lng, p.latitude, p.longitude);
    if (dist <= radiusKm) {
      // Find earliest consecutive event within radius
      let earliestInRadiusMs = nowMs;
      for (let i = recentEvents.length - 1; i >= 0; i--) {
        const ev = recentEvents[i];
        if (ev.accuracy_m <= 250 && haversineKm(ev.lat, ev.lng, p.latitude, p.longitude) <= radiusKm) {
          earliestInRadiusMs = Math.min(earliestInRadiusMs, new Date(ev.timestamp).getTime());
        } else {
          break;
        }
      }
      const dwellSeconds = Math.max(0, Math.round((nowMs - earliestInRadiusMs) / 1000));
      candidates.push({
        slug: p.slug,
        name: p.name,
        name_mr: p.name_mr,
        category: p.category,
        distanceKm: Math.round(dist * 1000) / 1000,
        dwellSeconds,
        dwellSatisfied: dwellSeconds >= 120,
        image_url: p.image_url,
      });
    }
  }

  return candidates.sort((a, b) => a.distanceKm - b.distanceKm).slice(0, 3);
}

export function defaultJourneyPreferences(
  userId: string,
  userEmail?: string,
  userName?: string
): JourneyNotificationPreferences {
  return {
    user_id: userId,
    user_email: userEmail || '',
    user_name: userName || '',
    daily_email_enabled: false,
    monthly_email_enabled: false,
    yearly_email_enabled: false,
    preferred_hour_ist: 21,
    timezone: 'Asia/Kolkata',
    inactivity_reminder_hours: 4,
    updated_at: new Date().toISOString(),
  };
}

export async function listJourneySessions(userId: string): Promise<JourneySessionRecord[]> {
  if (!userId) return [];
  const local = readLocal<JourneySessionRecord[]>(`${SESSIONS_PREFIX}${userId}`, []).filter(
    (s) => s.user_id === userId
  );

  if (db) {
    try {
      const q = query(collection(db, 'journey_sessions'), where('user_id', '==', userId));
      const snap = await getDocs(q);
      const remote: JourneySessionRecord[] = [];
      snap.forEach((d) => {
        const data = d.data() as JourneySessionRecord;
        if (data.user_id === userId) remote.push({ ...data, id: d.id });
      });
      if (remote.length > 0) {
        const map = new Map<string, JourneySessionRecord>();
        for (const s of [...local, ...remote]) map.set(s.id, s);
        const merged = Array.from(map.values()).sort((a, b) =>
          b.start_time.localeCompare(a.start_time)
        );
        writeLocal(`${SESSIONS_PREFIX}${userId}`, merged);
        return merged;
      }
    } catch {
      // Fallback to owner-scoped local cache
    }
  }

  return local.sort((a, b) => b.start_time.localeCompare(a.start_time));
}

async function persistJourneySession(session: JourneySessionRecord): Promise<JourneySessionRecord> {
  const existing = readLocal<JourneySessionRecord[]>(`${SESSIONS_PREFIX}${session.user_id}`, []);
  const next = [session, ...existing.filter((s) => s.id !== session.id)].sort((a, b) =>
    b.start_time.localeCompare(a.start_time)
  );
  writeLocal(`${SESSIONS_PREFIX}${session.user_id}`, next);

  if (db && session.user_id !== 'guest') {
    try {
      await setDoc(doc(db, 'journey_sessions', session.id), session, { merge: true });
    } catch {
      // Keep local cache if offline or unauthenticated
    }
  }
  return session;
}

export async function startJourneySession(params: {
  userId: string;
  startLocationName: string;
  startCoords?: { lat: number; lng: number } | null;
  accuracyM?: number;
}): Promise<JourneySessionRecord> {
  const now = new Date().toISOString();
  const initialEvents: JourneyLocationEvent[] = params.startCoords
    ? [
        {
          lat: params.startCoords.lat,
          lng: params.startCoords.lng,
          accuracy_m: params.accuracyM ?? 25,
          timestamp: now,
        },
      ]
    : [];

  const session: JourneySessionRecord = {
    id: `js_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    user_id: params.userId,
    status: 'active',
    date_key_ist: toKolkataDateKey(now),
    start_time: now,
    end_time: null,
    start_location_name: params.startLocationName.trim() || 'Pune, Maharashtra',
    start_coords: params.startCoords || null,
    confirmed_destinations: [],
    location_events: initialEvents,
    photo_ids: [],
    distance_km: null,
    duration_minutes: null,
    created_at: now,
    updated_at: now,
  };

  return persistJourneySession(session);
}

export async function recordLocationPoint(
  session: JourneySessionRecord,
  point: JourneyLocationEvent
): Promise<JourneySessionRecord> {
  if (session.status !== 'active') return session;
  const events = [...session.location_events, point].slice(-200);
  const updated: JourneySessionRecord = {
    ...session,
    location_events: events,
    distance_km: computeReliableDistanceKm(events),
    updated_at: new Date().toISOString(),
  };
  return persistJourneySession(updated);
}

export async function confirmDestinationVisit(
  session: JourneySessionRecord,
  visit: Omit<ConfirmedDestinationVisit, 'confirmed_at'> & { confirmed_at?: string }
): Promise<JourneySessionRecord> {
  const already = session.confirmed_destinations.some((d) => d.slug === visit.slug);
  const nextConfirmed = already
    ? session.confirmed_destinations
    : [
        ...session.confirmed_destinations,
        {
          ...visit,
          confirmed_at: visit.confirmed_at || new Date().toISOString(),
        },
      ];
  const updated: JourneySessionRecord = {
    ...session,
    confirmed_destinations: nextConfirmed,
    updated_at: new Date().toISOString(),
  };
  return persistJourneySession(updated);
}

export async function attachPhotoToJourney(
  session: JourneySessionRecord,
  photoId: string
): Promise<JourneySessionRecord> {
  const photo_ids = session.photo_ids.includes(photoId)
    ? session.photo_ids
    : [...session.photo_ids, photoId].slice(-100);
  const updated: JourneySessionRecord = {
    ...session,
    photo_ids,
    updated_at: new Date().toISOString(),
  };
  return persistJourneySession(updated);
}

export async function endJourneySession(
  session: JourneySessionRecord
): Promise<JourneySessionRecord> {
  const endIso = new Date().toISOString();
  const startMs = new Date(session.start_time).getTime();
  const endMs = new Date(endIso).getTime();
  const durationMinutes = Number.isFinite(startMs)
    ? Math.max(1, Math.round((endMs - startMs) / 60000))
    : null;

  const updated: JourneySessionRecord = {
    ...session,
    status: 'completed',
    end_time: endIso,
    duration_minutes: durationMinutes,
    distance_km: computeReliableDistanceKm(session.location_events),
    updated_at: endIso,
  };
  return persistJourneySession(updated);
}

export async function deleteJourneySession(userId: string, sessionId: string): Promise<void> {
  const existing = readLocal<JourneySessionRecord[]>(`${SESSIONS_PREFIX}${userId}`, []);
  writeLocal(
    `${SESSIONS_PREFIX}${userId}`,
    existing.filter((s) => s.id !== sessionId)
  );
  if (db && userId !== 'guest') {
    try {
      await deleteDoc(doc(db, 'journey_sessions', sessionId));
    } catch {
      // Ignore remote error
    }
  }
}

export async function getJourneyPreferences(
  userId: string,
  userEmail?: string,
  userName?: string
): Promise<JourneyNotificationPreferences> {
  const fallback = defaultJourneyPreferences(userId, userEmail, userName);
  if (!userId || userId === 'guest') return fallback;

  const local = readLocal<JourneyNotificationPreferences | null>(`${PREFS_PREFIX}${userId}`, null);
  if (db) {
    try {
      const snap = await getDoc(doc(db, 'journey_preferences', userId));
      if (snap.exists()) {
        const remote = snap.data() as JourneyNotificationPreferences;
        writeLocal(`${PREFS_PREFIX}${userId}`, remote);
        return remote;
      }
    } catch {
      // Fallback to local
    }
  }
  return local || fallback;
}

export async function saveJourneyPreferences(
  prefs: JourneyNotificationPreferences
): Promise<JourneyNotificationPreferences> {
  const updated: JourneyNotificationPreferences = {
    ...prefs,
    updated_at: new Date().toISOString(),
  };
  writeLocal(`${PREFS_PREFIX}${prefs.user_id}`, updated);

  if (db && prefs.user_id !== 'guest') {
    try {
      await setDoc(doc(db, 'journey_preferences', prefs.user_id), updated, { merge: true });
    } catch {
      // Ignore remote error
    }
  }
  return updated;
}

export async function listEmailDeliveries(userId: string): Promise<EmailDeliveryRecord[]> {
  if (!userId || userId === 'guest') return [];
  const local = readLocal<EmailDeliveryRecord[]>(`${DELIVERIES_PREFIX}${userId}`, []);

  if (db) {
    try {
      const q = query(collection(db, 'email_deliveries'), where('user_id', '==', userId));
      const snap = await getDocs(q);
      const remote: EmailDeliveryRecord[] = [];
      snap.forEach((d) => {
        const data = d.data() as EmailDeliveryRecord;
        if (data.user_id === userId) remote.push({ ...data, id: d.id });
      });
      if (remote.length > 0) {
        const sorted = remote.sort((a, b) => b.created_at.localeCompare(a.created_at));
        writeLocal(`${DELIVERIES_PREFIX}${userId}`, sorted);
        return sorted;
      }
    } catch {
      // Fallback
    }
  }

  return local.sort((a, b) => b.created_at.localeCompare(a.created_at));
}
