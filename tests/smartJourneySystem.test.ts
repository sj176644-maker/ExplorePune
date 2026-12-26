import { describe, it, expect } from 'vitest';
import placesCatalog from '@/data/pune_places_220.json';
import {
  attachPhotoToJourney,
  computeReliableDistanceKm,
  confirmDestinationVisit,
  defaultJourneyPreferences,
  deleteJourneySession,
  detectNearbyDestinations,
  endJourneySession,
  listJourneySessions,
  recordLocationPoint,
  saveJourneyPreferences,
  getJourneyPreferences,
  startJourneySession,
} from '@/lib/journey/tracking';
import {
  buildRecapPhotoInputs,
  processUserRecapPeriod,
} from '@/lib/journey/recapDispatcher';
import { generateRecapMemoryImage } from '@/lib/memories/serverGenerator';
import { sendMemoryRecapEmail } from '@/lib/mail';
import type { MemoryPhotoRecord } from '@/lib/memories/types';

describe('Explore Pune — Smart Journey Tracking, Memory Generation & Email System', () => {
  it('1. Preferences default all email notifications to OFF until user enables them', async () => {
    const prefs = defaultJourneyPreferences('user_new_1', 'user1@example.com', 'Aditi');
    expect(prefs.daily_email_enabled).toBe(false);
    expect(prefs.monthly_email_enabled).toBe(false);
    expect(prefs.yearly_email_enabled).toBe(false);
    expect(prefs.timezone).toBe('Asia/Kolkata');

    await saveJourneyPreferences({ ...prefs, daily_email_enabled: true });
    const loaded = await getJourneyPreferences('user_new_1');
    expect(loaded.daily_email_enabled).toBe(true);
    expect(loaded.monthly_email_enabled).toBe(false);
  });

  it('2. Journey starts cleanly even without GPS (permission denied fallback), tracks visits, photos, distance & ends', async () => {
    const manualSession = await startJourneySession({
      userId: 'user_test_2',
      startLocationName: 'Shivajinagar',
      startCoords: null,
    });
    expect(manualSession.status).toBe('active');
    expect(manualSession.distance_km).toBeNull();

    // Confirmed manual check-in
    const withVisit = await confirmDestinationVisit(manualSession, {
      slug: 'shaniwar-wada',
      name: 'Shaniwar Wada',
      source: 'manual',
    });
    expect(withVisit.confirmed_destinations).toHaveLength(1);

    // Attach uploaded photo
    const withPhoto = await attachPhotoToJourney(withVisit, 'mp_101');
    expect(withPhoto.photo_ids).toEqual(['mp_101']);

    // End journey calculates duration & marks completed
    const completed = await endJourneySession(withPhoto);
    expect(completed.status).toBe('completed');
    expect(completed.end_time).toBeTruthy();
    expect(completed.duration_minutes).toBeGreaterThanOrEqual(1);

    const sessions = await listJourneySessions('user_test_2');
    expect(sessions.some((s) => s.id === completed.id)).toBe(true);

    // User deletes journey history
    await deleteJourneySession('user_test_2', completed.id);
    const afterDelete = await listJourneySessions('user_test_2');
    expect(afterDelete.some((s) => s.id === completed.id)).toBe(false);
  });

  it('3. GPS proximity detection ignores low-accuracy points, checks dwell time, and filters drive-by noise in distance calculation', async () => {
    const sinhagad = (placesCatalog as any[]).find((p) => p.slug === 'sinhagad-fort');
    expect(sinhagad).toBeTruthy();

    // Poor accuracy (> 250m) returns no candidates
    const noisy = detectNearbyDestinations(
      sinhagad.latitude,
      sinhagad.longitude,
      400,
      placesCatalog as any[],
      [],
      new Set()
    );
    expect(noisy).toEqual([]);

    // Good accuracy at Sinhagad with 3-minute dwell satisfies dwellSatisfied
    const t0 = '2026-12-20T09:00:00+05:30';
    const t1 = '2026-12-20T09:03:00+05:30';
    const candidates = detectNearbyDestinations(
      sinhagad.latitude,
      sinhagad.longitude,
      20,
      placesCatalog as any[],
      [
        { lat: sinhagad.latitude, lng: sinhagad.longitude, accuracy_m: 20, timestamp: t0 },
        { lat: sinhagad.latitude, lng: sinhagad.longitude, accuracy_m: 20, timestamp: t1 },
      ],
      new Set(),
      t1
    );
    expect(candidates.length).toBeGreaterThanOrEqual(1);
    expect(candidates[0].slug).toBe('sinhagad-fort');
    expect(candidates[0].dwellSatisfied).toBe(true);

    // Reliable distance calculation ignores accuracy > 150m
    const dist = computeReliableDistanceKm([
      { lat: 18.5196, lng: 73.8553, accuracy_m: 15, timestamp: t0 },
      { lat: 18.55, lng: 73.9, accuracy_m: 500, timestamp: t0 }, // ignored
      { lat: 18.3663, lng: 73.7559, accuracy_m: 20, timestamp: t1 },
    ]);
    expect(dist).toBeGreaterThan(15);
    expect(dist).toBeLessThan(25);

    const active = await startJourneySession({
      userId: 'user_gps_3',
      startLocationName: 'Swargate',
      startCoords: { lat: 18.5018, lng: 73.8636 },
      accuracyM: 18,
    });
    const updated = await recordLocationPoint(active, {
      lat: sinhagad.latitude,
      lng: sinhagad.longitude,
      accuracy_m: 20,
      timestamp: t1,
    });
    expect(updated.distance_km).toBeGreaterThan(10);
  });

  it('4. Place-image fallback: uses user photos first and falls back to verified place image when user has no photo', async () => {
    const userPhoto: MemoryPhotoRecord = {
      id: 'mp_user_1',
      user_id: 'u_photo',
      destination_id: 'shaniwar-wada',
      visit_date: '2026-12-20',
      storage_path: 'u_photo/sw.jpg',
      // 1x1 valid PNG data url
      data_url:
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      crop: { x: 0, y: 0, zoom: 1 },
      created_at: '2026-12-20T10:00:00Z',
    };

    const inputs = buildRecapPhotoInputs(['shaniwar-wada', 'sinhagad-fort'], [userPhoto]);
    expect(inputs).toHaveLength(2);
    expect(inputs[0].isUserUploaded).toBe(true);
    expect(inputs[0].slug).toBe('shaniwar-wada');
    expect(inputs[1].isUserUploaded).toBe(false);
    expect(inputs[1].slug).toBe('sinhagad-fort');

    const imgBuf = await generateRecapMemoryImage({
      periodType: 'daily',
      periodKey: '2026-12-20',
      title: 'Pune Heritage Day',
      subtitle: '2 places explored',
      places: ['Shaniwar Wada', 'Sinhagad Fort'],
      statsLine: '2 Places  •  1 Photo',
      photos: inputs,
    });
    expect(imgBuf.byteLength).toBeGreaterThan(5000);
  });

  it('5. Daily recap NEVER sends random photos if no journey/visit/photo happened that day', async () => {
    const res = await processUserRecapPeriod(
      {
        userId: 'u_daily_skip',
        userEmail: 'test@example.com',
        sessions: [],
        photos: [],
        visitSlugsForPeriod: [],
      },
      'daily',
      '2026-12-20',
      { persistToFirestore: false }
    );
    expect(res.status).toBe('skipped');
  });

  it('6. Monthly recap with 0 visited places sends "Start exploring Pune nature — do not overthink, just chill."', async () => {
    const chillEmail = await sendMemoryRecapEmail({
      toEmail: 'chill@example.com',
      userName: 'Rohan',
      periodType: 'monthly',
      periodKey: '2026-11',
      subject: 'Start Exploring Pune Nature — Do Not Overthink, Just Chill',
      headline: 'Start Exploring Pune Nature',
      summaryText: 'Start exploring Pune nature — do not overthink, just chill.',
      places: [],
      photoCount: 0,
      journeyUrl: 'https://explorepune-guide.vercel.app/journey?view=memories',
      isMonthlyChillMessage: true,
    });
    expect(chillEmail.success).toBe(true);

    const monthlyRes = await processUserRecapPeriod(
      {
        userId: 'u_chill_month',
        userEmail: 'chill@example.com',
        userName: 'Rohan',
        sessions: [],
        photos: [],
        visitSlugsForPeriod: [],
      },
      'monthly',
      '2026-11',
      { persistToFirestore: false }
    );
    expect(monthlyRes.status).toBe('sent');
    expect(monthlyRes.imageBytes).toBeUndefined();
  });

  it('7. Duplicate email prevention via idempotency key and Yearly aggregation with image generation', async () => {
    const session = await startJourneySession({
      userId: 'u_year_1',
      startLocationName: 'Kothrud',
    });
    const withVisit = await confirmDestinationVisit(session, {
      slug: 'aga-khan-palace',
      name: 'Aga Khan Palace',
      source: 'manual',
    });
    const done = await endJourneySession(withVisit);

    // Yearly dispatch succeeds with composite image
    const yearlyRes = await processUserRecapPeriod(
      {
        userId: 'u_year_1',
        userEmail: 'year@example.com',
        sessions: [done],
        photos: [],
        visitSlugsForPeriod: ['aga-khan-palace'],
      },
      'yearly',
      done.date_key_ist.slice(0, 4),
      { persistToFirestore: false }
    );
    expect(yearlyRes.status).toBe('sent');
    expect(yearlyRes.imageBytes).toBeGreaterThan(5000);

    // Duplicate delivery for same period is prevented
    const duplicateRes = await processUserRecapPeriod(
      {
        userId: 'u_year_1',
        userEmail: 'year@example.com',
        sessions: [done],
        photos: [],
        visitSlugsForPeriod: ['aga-khan-palace'],
        existingDelivery: {
          id: 'dup',
          user_id: 'u_year_1',
          user_email: 'year@example.com',
          period_type: 'yearly',
          period_key: done.date_key_ist.slice(0, 4),
          idempotency_key: `u_year_1:yearly:${done.date_key_ist.slice(0, 4)}`,
          status: 'sent',
          subject: 'Your Year with Explore Pune – A Year of Memories!',
          attempts: 1,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      },
      'yearly',
      done.date_key_ist.slice(0, 4),
      { persistToFirestore: false }
    );
    expect(duplicateRes.status).toBe('already_sent');
  });
});
