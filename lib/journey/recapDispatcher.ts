import placesCatalog from '@/data/pune_places_220.json';
import { getAdminDb, hasAdminCredentials } from '@/lib/firebaseAdmin';
import { toKolkataDateKey } from '@/lib/memories/grouping';
import {
  generateRecapMemoryImage,
  type ServerMemoryPhotoInput,
} from '@/lib/memories/serverGenerator';
import { sendMemoryRecapEmail } from '@/lib/mail';
import type {
  EmailDeliveryRecord,
  JourneyNotificationPreferences,
  JourneySessionRecord,
  RecapPeriodType,
} from './trackingTypes';
import type { MemoryPhotoRecord } from '@/lib/memories/types';

interface CatalogPlace {
  slug: string;
  name: string;
  image_url?: string;
}

const CATALOG_BY_SLUG = new Map<string, CatalogPlace>(
  (placesCatalog as CatalogPlace[]).map((p) => [p.slug, p])
);

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://explorepune-guide.vercel.app';

export interface RecapDispatchResult {
  userId: string;
  periodType: RecapPeriodType;
  periodKey: string;
  status: 'sent' | 'skipped' | 'failed' | 'already_sent';
  reason?: string;
  imageBytes?: number;
  messageId?: string;
}

function getEmailSubject(periodType: RecapPeriodType, isMonthlyChill: boolean): string {
  if (periodType === 'daily') return 'Your Explore Pune Journey Today – Memories Made!';
  if (periodType === 'monthly') {
    return isMonthlyChill
      ? 'Start Exploring Pune Nature — Do Not Overthink, Just Chill'
      : 'Your Monthly Explore Pune Memories Are Ready!';
  }
  return 'Your Year with Explore Pune – A Year of Memories!';
}

/**
 * Collects photos for a list of visited place slugs + user photos:
 * 1. Always includes user-uploaded photos first.
 * 2. If a visited destination has NO user-uploaded photo, falls back to that
 *    destination's verified Explore Pune image (`image_url`) so the recap is rich
 *    and accurate without ever substituting unrelated images.
 */
export function buildRecapPhotoInputs(
  visitedSlugs: string[],
  userPhotos: MemoryPhotoRecord[]
): ServerMemoryPhotoInput[] {
  const inputs: ServerMemoryPhotoInput[] = [];
  const slugsWithUserPhoto = new Set<string>();

  for (const photo of userPhotos) {
    const place = CATALOG_BY_SLUG.get(photo.destination_id);
    slugsWithUserPhoto.add(photo.destination_id);
    inputs.push({
      placeName: place?.name || photo.destination_id,
      slug: photo.destination_id,
      dataUrlOrPath: photo.data_url,
      isUserUploaded: true,
    });
  }

  for (const slug of visitedSlugs) {
    if (slugsWithUserPhoto.has(slug)) continue;
    const place = CATALOG_BY_SLUG.get(slug);
    if (place?.image_url) {
      inputs.push({
        placeName: place.name,
        slug: place.slug,
        dataUrlOrPath: place.image_url,
        isUserUploaded: false,
      });
    }
  }

  return inputs;
}

export interface UserRecapSourceData {
  userId: string;
  userEmail: string;
  userName?: string;
  sessions: JourneySessionRecord[];
  photos: MemoryPhotoRecord[];
  visitSlugsForPeriod: string[];
  existingDelivery?: EmailDeliveryRecord | null;
}

/**
 * Core period processor (separated into collection -> generation -> delivery -> logging).
 * Enforces:
 * - Idempotency key `${userId}:${periodType}:${periodKey}` prevents duplicate emails.
 * - Daily: ONLY sends if user had a journey/visit/photo on that day (never sends random daily photos).
 * - Monthly: if 0 places were visited, sends the calming encouragement message instead of a fake collage.
 * - Retries temporary email failures up to 3 attempts.
 */
export async function processUserRecapPeriod(
  source: UserRecapSourceData,
  periodType: RecapPeriodType,
  periodKey: string,
  options?: {
    forceSend?: boolean;
    persistToFirestore?: boolean;
  }
): Promise<RecapDispatchResult> {
  const idempotencyKey = `${source.userId}:${periodType}:${periodKey}`;

  if (source.existingDelivery?.status === 'sent' && !options?.forceSend) {
    return {
      userId: source.userId,
      periodType,
      periodKey,
      status: 'already_sent',
      reason: 'Idempotent delivery already recorded',
    };
  }

  // Filter sessions & photos for the target period in Asia/Kolkata
  const periodSessions = source.sessions.filter((s) =>
    periodType === 'daily'
      ? s.date_key_ist === periodKey
      : s.date_key_ist.startsWith(periodKey)
  );
  const periodPhotos = source.photos.filter((p) => {
    const dk = toKolkataDateKey(p.visit_date || p.created_at);
    return periodType === 'daily' ? dk === periodKey : dk.startsWith(periodKey);
  });

  const confirmedSlugSet = new Set<string>(source.visitSlugsForPeriod);
  for (const s of periodSessions) {
    for (const d of s.confirmed_destinations || []) confirmedSlugSet.add(d.slug);
  }
  for (const p of periodPhotos) {
    if (p.destination_id) confirmedSlugSet.add(p.destination_id);
  }

  const visitedSlugs = Array.from(confirmedSlugSet);
  const placeNames = visitedSlugs.map((slug) => CATALOG_BY_SLUG.get(slug)?.name || slug);

  // Rule 1: Daily — only send if the user actually had a journey/visit/photo that day
  if (periodType === 'daily' && periodSessions.length === 0 && visitedSlugs.length === 0 && periodPhotos.length === 0) {
    return {
      userId: source.userId,
      periodType,
      periodKey,
      status: 'skipped',
      reason: 'No journey, confirmed visit, or photo recorded on this day',
    };
  }

  // Rule 2: Yearly — skip if nothing happened that year
  if (periodType === 'yearly' && periodSessions.length === 0 && visitedSlugs.length === 0 && periodPhotos.length === 0) {
    return {
      userId: source.userId,
      periodType,
      periodKey,
      status: 'skipped',
      reason: 'No trips or photos recorded in this year',
    };
  }

  // Rule 3: Monthly with 0 places visited -> warm "just chill" text-only message
  const isMonthlyChill =
    periodType === 'monthly' && visitedSlugs.length === 0 && periodPhotos.length === 0;

  let imageBuffer: Buffer | null = null;
  if (!isMonthlyChill) {
    const photoInputs = buildRecapPhotoInputs(visitedSlugs, periodPhotos);
    const totalDistance = periodSessions.reduce((acc, s) => acc + (s.distance_km || 0), 0);
    const totalDuration = periodSessions.reduce((acc, s) => acc + (s.duration_minutes || 0), 0);
    const statsParts = [
      `${placeNames.length} ${placeNames.length === 1 ? 'Place' : 'Places'}`,
      `${periodPhotos.length} ${periodPhotos.length === 1 ? 'Photo' : 'Photos'}`,
    ];
    if (totalDistance > 0) statsParts.push(`${totalDistance.toFixed(1)} km`);
    if (totalDuration > 0) statsParts.push(`${totalDuration} min`);

    imageBuffer = await generateRecapMemoryImage({
      periodType,
      periodKey,
      title:
        periodType === 'daily'
          ? `Pune Journey · ${periodKey}`
          : periodType === 'monthly'
            ? `Month in Pune · ${periodKey}`
            : `Pune Year in Review · ${periodKey}`,
      subtitle:
        placeNames.length > 0
          ? `${placeNames.length} destinations explored`
          : 'Explore Pune Travel Memory',
      caption: periodPhotos.find((p) => p.caption)?.caption || undefined,
      places: placeNames,
      statsLine: statsParts.join('  •  '),
      photos: photoInputs,
    });
  }

  const subject = getEmailSubject(periodType, isMonthlyChill);
  const headline = isMonthlyChill
    ? 'Start Exploring Pune Nature'
    : periodType === 'daily'
      ? `Your Pune Journey on ${periodKey}`
      : periodType === 'monthly'
        ? `Your Monthly Pune Recap (${periodKey})`
        : `Your ${periodKey} Explore Pune Story`;

  const summaryText = isMonthlyChill
    ? 'Start exploring Pune nature — do not overthink, just chill.'
    : `You explored ${placeNames.length} ${placeNames.length === 1 ? 'destination' : 'destinations'} with ${periodPhotos.length} saved ${periodPhotos.length === 1 ? 'photo' : 'photos'} during ${periodKey}.`;

  // Retry temporary email failures up to 3 times
  let mailResult: { success: boolean; mode?: string; messageId?: string; error?: string } = {
    success: false,
    error: 'Not attempted',
  };
  let attempts = 0;
  for (let attempt = 1; attempt <= 3; attempt++) {
    attempts = attempt;
    mailResult = await sendMemoryRecapEmail({
      toEmail: source.userEmail,
      userName: source.userName,
      periodType,
      periodKey,
      subject,
      headline,
      summaryText,
      places: placeNames,
      photoCount: periodPhotos.length,
      journeyUrl: `${SITE_URL}/journey?view=memories`,
      imageBuffer,
      isMonthlyChillMessage: isMonthlyChill,
    });
    if (mailResult.success) break;
  }

  const nowIso = new Date().toISOString();
  const deliveryDoc: EmailDeliveryRecord = {
    id: idempotencyKey.replace(/[^a-zA-Z0-9_-]/g, '_'),
    user_id: source.userId,
    user_email: source.userEmail,
    period_type: periodType,
    period_key: periodKey,
    idempotency_key: idempotencyKey,
    status: mailResult.success ? 'sent' : 'failed',
    subject,
    attempts,
    last_error: mailResult.success ? null : mailResult.error || 'Delivery failed',
    memory_id: `${source.userId}_${periodType}_${periodKey}`,
    sent_at: mailResult.success ? nowIso : null,
    created_at: source.existingDelivery?.created_at || nowIso,
    updated_at: nowIso,
  };

  if (options?.persistToFirestore !== false && hasAdminCredentials()) {
    try {
      const adminDb = await getAdminDb();
      await adminDb.collection('email_deliveries').doc(deliveryDoc.id).set(deliveryDoc, { merge: true });
    } catch (err) {
      console.warn('[RecapDispatcher] Failed to persist email_delivery record:', err);
    }
  }

  return {
    userId: source.userId,
    periodType,
    periodKey,
    status: mailResult.success ? 'sent' : 'failed',
    reason: mailResult.error,
    imageBytes: imageBuffer?.byteLength,
    messageId: mailResult.messageId,
  };
}

/**
 * Scheduled batch runner invoked by Vercel Cron (daily at 21:00 IST / 15:30 UTC).
 * Sends daily recaps (opt-in), monthly recaps on the last day of each month
 * (before month-end, enabled by default), and yearly recaps on Dec 31
 * (before year-end, enabled by default).
 */
export async function runScheduledJourneyRecaps(now: Date = new Date()): Promise<{
  checkedUsers: number;
  results: RecapDispatchResult[];
}> {
  if (!hasAdminCredentials()) {
    return { checkedUsers: 0, results: [] };
  }

  const adminDb = await getAdminDb();
  const prefsSnap = await adminDb.collection('journey_preferences').get();
  if (prefsSnap.empty) {
    return { checkedUsers: 0, results: [] };
  }

  const istDateKey = toKolkataDateKey(now); // YYYY-MM-DD
  const [yearStr, monthStr, dayStr] = istDateKey.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);

  const lastDayOfMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const isBeforeMonthEnd = day === lastDayOfMonth;
  const isBeforeYearEnd = month === 12 && day === 31;
  const currentMonthKey = `${yearStr}-${monthStr}`;
  const currentYearKey = yearStr;

  const results: RecapDispatchResult[] = [];

  for (const docSnap of prefsSnap.docs) {
    const prefs = docSnap.data() as JourneyNotificationPreferences;
    if (!prefs.user_email) continue;
    const dailyEnabled = Boolean(prefs.daily_email_enabled);
    const monthlyEnabled = prefs.monthly_email_enabled ?? true;
    const yearlyEnabled = prefs.yearly_email_enabled ?? true;
    if (!dailyEnabled && !monthlyEnabled && !yearlyEnabled) {
      continue;
    }

    const userId = prefs.user_id || docSnap.id;
    const [sessionsSnap, photosSnap, visitsSnap, deliveriesSnap] = await Promise.all([
      adminDb.collection('journey_sessions').where('user_id', '==', userId).get(),
      adminDb.collection('memory_photos').where('user_id', '==', userId).get(),
      adminDb.collection('visits').where('user_id', '==', userId).get(),
      adminDb.collection('email_deliveries').where('user_id', '==', userId).get(),
    ]);

    const sessions = sessionsSnap.docs.map((d) => d.data() as JourneySessionRecord);
    const photos = photosSnap.docs.map((d) => d.data() as MemoryPhotoRecord);
    const deliveries = new Map<string, EmailDeliveryRecord>();
    deliveriesSnap.docs.forEach((d) => {
      const rec = d.data() as EmailDeliveryRecord;
      deliveries.set(rec.idempotency_key, rec);
    });

    const getVisitSlugsFor = (prefix: string, exact: boolean) => {
      const slugs: string[] = [];
      visitsSnap.docs.forEach((d) => {
        const v = d.data() as any;
        const dk = toKolkataDateKey(v.visitedDate || v.visitDate || v.createdAt);
        if (exact ? dk === prefix : dk.startsWith(prefix)) {
          const slug = v.placeSlug || v.placeId;
          if (slug) slugs.push(slug);
        }
      });
      return slugs;
    };

    if (dailyEnabled) {
      const res = await processUserRecapPeriod(
        {
          userId,
          userEmail: prefs.user_email,
          userName: prefs.user_name,
          sessions,
          photos,
          visitSlugsForPeriod: getVisitSlugsFor(istDateKey, true),
          existingDelivery: deliveries.get(`${userId}:daily:${istDateKey}`),
        },
        'daily',
        istDateKey
      );
      results.push(res);
    }

    if (monthlyEnabled && isBeforeMonthEnd) {
      const res = await processUserRecapPeriod(
        {
          userId,
          userEmail: prefs.user_email,
          userName: prefs.user_name,
          sessions,
          photos,
          visitSlugsForPeriod: getVisitSlugsFor(currentMonthKey, false),
          existingDelivery: deliveries.get(`${userId}:monthly:${currentMonthKey}`),
        },
        'monthly',
        currentMonthKey
      );
      results.push(res);
    }

    if (yearlyEnabled && isBeforeYearEnd) {
      const res = await processUserRecapPeriod(
        {
          userId,
          userEmail: prefs.user_email,
          userName: prefs.user_name,
          sessions,
          photos,
          visitSlugsForPeriod: getVisitSlugsFor(currentYearKey, false),
          existingDelivery: deliveries.get(`${userId}:yearly:${currentYearKey}`),
        },
        'yearly',
        currentYearKey
      );
      results.push(res);
    }
  }

  return { checkedUsers: prefsSnap.size, results };
}
