'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Camera,
  CheckCircle2,
  Clock,
  Compass,
  Mail,
  MapPin,
  Navigation,
  Play,
  ShieldCheck,
  Square,
  Trash2,
} from 'lucide-react';
import type { PlaceCoordInput } from '@/lib/journey/tracking';
import {
  attachPhotoToJourney,
  confirmDestinationVisit,
  defaultJourneyPreferences,
  deleteJourneySession,
  detectNearbyDestinations,
  endJourneySession,
  getJourneyPreferences,
  listEmailDeliveries,
  listJourneySessions,
  recordLocationPoint,
  saveJourneyPreferences,
  startJourneySession,
} from '@/lib/journey/tracking';
import type {
  EmailDeliveryRecord,
  JourneyNotificationPreferences,
  JourneySessionRecord,
  NearbyDestinationCandidate,
  RecapPeriodType,
} from '@/lib/journey/trackingTypes';
import { compressAndStripMetadata } from '@/lib/memories/imagePrivacy';
import { toKolkataDateKey } from '@/lib/memories/grouping';
import { listUserMemoryPhotos, saveUserMemoryPhoto } from '@/lib/memories/storage';
import type { MemoryPhotoRecord } from '@/lib/memories/types';
import { auth } from '@/lib/firebase';

interface SmartJourneyTrackerPanelProps {
  user: { uid: string; email?: string | null; displayName?: string | null } | null;
  allPlaces: PlaceCoordInput[];
  isMr?: boolean;
  onDataChanged?: () => void;
}

export default function SmartJourneyTrackerPanel({
  user,
  allPlaces,
  isMr = false,
  onDataChanged,
}: SmartJourneyTrackerPanelProps) {
  const effectiveUserId = user?.uid || 'guest';

  const [sessions, setSessions] = useState<JourneySessionRecord[]>([]);
  const [prefs, setPrefs] = useState<JourneyNotificationPreferences>(() =>
    defaultJourneyPreferences(effectiveUserId, user?.email || '', user?.displayName || '')
  );
  const [deliveries, setDeliveries] = useState<EmailDeliveryRecord[]>([]);
  const [userPhotos, setUserPhotos] = useState<MemoryPhotoRecord[]>([]);

  const [startLocationInput, setStartLocationInput] = useState('Pune City');
  const [manualSlug, setManualSlug] = useState<string>(allPlaces[0]?.slug || 'sinhagad-fort');
  const [photoDestSlug, setPhotoDestSlug] = useState<string>(allPlaces[0]?.slug || 'sinhagad-fort');
  const [photoCaption, setPhotoCaption] = useState('');

  const [gpsStatus, setGpsStatus] = useState<'idle' | 'requesting' | 'tracking' | 'denied'>('idle');
  const [nearbyCandidate, setNearbyCandidate] = useState<NearbyDestinationCandidate | null>(null);
  const [dismissedSlugs, setDismissedSlugs] = useState<Set<string>>(new Set());
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const watchIdRef = useRef<number | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const activeSession = useMemo(
    () => sessions.find((s) => s.status === 'active') || null,
    [sessions]
  );

  // Load user's saved sessions, notification preferences, photos & email history on login
  // Never starts GPS tracking automatically on login.
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      listJourneySessions(effectiveUserId),
      getJourneyPreferences(effectiveUserId, user?.email || '', user?.displayName || ''),
      listEmailDeliveries(effectiveUserId),
      listUserMemoryPhotos(effectiveUserId),
    ])
      .then(([s, p, d, ph]) => {
        if (cancelled) return;
        setSessions(s);
        setPrefs(p);
        setDeliveries(d);
        setUserPhotos(ph);
      })
      .catch(() => {
        // Non-blocking
      });
    return () => {
      cancelled = true;
    };
  }, [effectiveUserId, user?.email, user?.displayName]);

  const stopGpsWatch = useCallback(() => {
    if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setGpsStatus((prev) => (prev === 'tracking' ? 'idle' : prev));
  }, []);

  useEffect(() => {
    return () => {
      stopGpsWatch();
    };
  }, [stopGpsWatch]);

  // Inactivity reminder check (never silently marks an incomplete journey completed)
  const inactivityExceeded = useMemo(() => {
    if (!activeSession) return false;
    const lastMs = new Date(activeSession.updated_at).getTime();
    const hoursElapsed = (Date.now() - lastMs) / 3600_000;
    return hoursElapsed >= (prefs.inactivity_reminder_hours || 4);
  }, [activeSession, prefs.inactivity_reminder_hours]);

  const beginGpsWatch = useCallback(
    (session: JourneySessionRecord) => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        setGpsStatus('denied');
        return;
      }
      if (watchIdRef.current !== null) return;
      setGpsStatus('tracking');

      let latestSession = session;
      watchIdRef.current = navigator.geolocation.watchPosition(
        async (pos) => {
          const { latitude, longitude, accuracy } = pos.coords;
          const point = {
            lat: latitude,
            lng: longitude,
            accuracy_m: Math.round(accuracy || 50),
            timestamp: new Date().toISOString(),
          };
          latestSession = await recordLocationPoint(latestSession, point);
          setSessions((prev) => [
            latestSession,
            ...prev.filter((s) => s.id !== latestSession.id),
          ]);

          const confirmedSet = new Set(latestSession.confirmed_destinations.map((d) => d.slug));
          for (const d of dismissedSlugs) confirmedSet.add(d);

          const candidates = detectNearbyDestinations(
            latitude,
            longitude,
            accuracy || 50,
            allPlaces,
            latestSession.location_events,
            confirmedSet
          );
          if (candidates.length > 0) {
            setNearbyCandidate(candidates[0]);
          }
        },
        () => {
          setGpsStatus('denied');
          stopGpsWatch();
        },
        { enableHighAccuracy: true, maximumAge: 15000, timeout: 15000 }
      );
    },
    [allPlaces, dismissedSlugs, stopGpsWatch]
  );

  const handleStartJourney = async () => {
    setErrorMessage('');
    setStatusMessage('');
    setBusy(true);
    try {
      let startCoords: { lat: number; lng: number } | null = null;
      let accuracyM: number | undefined;

      if (typeof navigator !== 'undefined' && navigator.geolocation) {
        setGpsStatus('requesting');
        const geoResult = await new Promise<GeolocationPosition | null>((resolve) => {
          navigator.geolocation.getCurrentPosition(
            (pos) => resolve(pos),
            () => resolve(null),
            { enableHighAccuracy: true, timeout: 8000 }
          );
        });
        if (geoResult) {
          startCoords = {
            lat: geoResult.coords.latitude,
            lng: geoResult.coords.longitude,
          };
          accuracyM = Math.round(geoResult.coords.accuracy || 30);
        } else {
          setGpsStatus('denied');
        }
      } else {
        setGpsStatus('denied');
      }

      const created = await startJourneySession({
        userId: effectiveUserId,
        startLocationName: startLocationInput,
        startCoords,
        accuracyM,
      });
      setSessions((prev) => [created, ...prev]);
      if (startCoords) {
        beginGpsWatch(created);
        setStatusMessage(
          isMr
            ? 'प्रवास सुरू झाला! GPS ठिकाण ओळख सक्रिय आहे.'
            : 'Journey started! Proximity detection is active while this page remains open.'
        );
      } else {
        setStatusMessage(
          isMr
            ? 'प्रवास सुरू झाला (GPS शिवाय). तुम्ही खालील यादीतून ठिकाणे स्वतः चेक-इन करू शकता.'
            : 'Journey started without GPS. Use Manual Destination Check-In below to log places.'
        );
      }
      onDataChanged?.();
    } catch (err: any) {
      setErrorMessage(err?.message || 'Could not start journey.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDestination = async (
    place: { slug: string; name: string; name_mr?: string; category?: string; image_url?: string },
    source: 'gps' | 'manual'
  ) => {
    if (!activeSession) return;
    const updated = await confirmDestinationVisit(activeSession, {
      slug: place.slug,
      name: place.name,
      name_mr: place.name_mr,
      category: place.category,
      image_url: place.image_url,
      source,
    });
    setSessions((prev) => [updated, ...prev.filter((s) => s.id !== updated.id)]);
    setNearbyCandidate(null);
    setStatusMessage(
      isMr ? `${place.name} भेट निश्चित झाली.` : `Confirmed visit to ${place.name}.`
    );
    onDataChanged?.();
  };

  const handleJourneyPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMessage('');
    setBusy(true);
    try {
      const compressed = await compressAndStripMetadata(file);
      const saved = await saveUserMemoryPhoto(effectiveUserId, {
        id: `mp_${Date.now()}`,
        destination_id: photoDestSlug,
        visit_date: activeSession?.date_key_ist || toKolkataDateKey(),
        storage_path: `${effectiveUserId}/${photoDestSlug}_${Date.now()}.jpg`,
        data_url: compressed.dataUrl,
        journey_id: activeSession?.id || null,
        caption: photoCaption.trim() || null,
        crop: { x: 0, y: 0, zoom: 1 },
      });
      setUserPhotos((prev) => [saved, ...prev]);
      setPhotoCaption('');
      if (activeSession) {
        const updatedSession = await attachPhotoToJourney(activeSession, saved.id);
        setSessions((prev) => [
          updatedSession,
          ...prev.filter((s) => s.id !== updatedSession.id),
        ]);
      }
      setStatusMessage(
        isMr
          ? 'फोटो खाजगीरित्या जतन केला (EXIF काढून टाकले).'
          : 'Photo uploaded privately (location EXIF stripped) & linked to your journey.'
      );
      onDataChanged?.();
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to upload photo.');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const triggerRecapEmail = async (
    periodType: RecapPeriodType,
    periodKey: string,
    latestSession?: JourneySessionRecord
  ) => {
    if (!user?.email) return;
    try {
      const token = (await auth?.currentUser?.getIdToken().catch(() => null)) || null;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;

      const targetSessions = latestSession
        ? [latestSession, ...sessions.filter((s) => s.id !== latestSession.id)]
        : sessions;
      const periodPhotos = userPhotos.filter((p) => {
        const dk = toKolkataDateKey(p.visit_date || p.created_at);
        return periodType === 'daily' ? dk === periodKey : dk.startsWith(periodKey);
      });

      const res = await fetch('/api/v1/journey/recap-trigger', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          userId: user.uid,
          userEmail: user.email,
          userName: user.displayName || undefined,
          periodType,
          periodKey,
          sessions: targetSessions,
          photos: periodPhotos,
          visitSlugs: targetSessions
            .filter((s) => (periodType === 'daily' ? s.date_key_ist === periodKey : s.date_key_ist.startsWith(periodKey)))
            .flatMap((s) => s.confirmed_destinations.map((d) => d.slug)),
        }),
      });
      if (res.ok) {
        const updatedDeliveries = await listEmailDeliveries(user.uid);
        setDeliveries(updatedDeliveries);
      }
    } catch {
      // Non-blocking
    }
  };

  const handleEndJourney = async () => {
    if (!activeSession) return;
    setBusy(true);
    setErrorMessage('');
    try {
      stopGpsWatch();
      const completed = await endJourneySession(activeSession);
      setSessions((prev) => [completed, ...prev.filter((s) => s.id !== completed.id)]);
      if (prefs.daily_email_enabled && user?.email) {
        await triggerRecapEmail('daily', completed.date_key_ist, completed);
        setStatusMessage(
          isMr
            ? 'प्रवास पूर्ण झाला! तुमची दैनंदिन स्मृती तयार करून ईमेल केली आहे.'
            : 'Journey completed! Your daily memory image was generated and emailed.'
        );
      } else {
        setStatusMessage(
          isMr
            ? 'प्रवास पूर्ण झाला आणि आकडेवारी जतन झाली.'
            : 'Journey completed and statistics saved.'
        );
      }
      onDataChanged?.();
    } catch (err: any) {
      setErrorMessage(err?.message || 'Could not end journey.');
    } finally {
      setBusy(false);
    }
  };

  const handleTogglePref = async (
    key: 'daily_email_enabled' | 'monthly_email_enabled' | 'yearly_email_enabled',
    value: boolean
  ) => {
    const next: JourneyNotificationPreferences = {
      ...prefs,
      user_id: effectiveUserId,
      user_email: user?.email || prefs.user_email || '',
      user_name: user?.displayName || prefs.user_name || '',
      [key]: value,
    };
    setPrefs(next);
    await saveJourneyPreferences(next);
  };

  const handleDeleteSession = async (sessionId: string) => {
    await deleteJourneySession(effectiveUserId, sessionId);
    setSessions((prev) => prev.filter((s) => s.id !== sessionId));
    setStatusMessage(isMr ? 'प्रवास नोंद काढली.' : 'Journey history entry deleted.');
  };

  return (
    <section
      aria-label="Smart Journey Tracker and Automatic Recaps"
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
        gap: 16,
      }}
    >
      {/* Left: Active Journey & Live Destination Detection */}
      <div
        style={{
          background: 'var(--card)',
          border: '1px solid var(--border)',
          borderRadius: 16,
          padding: 18,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Compass size={17} style={{ color: 'var(--primary)' }} />
            <span>{isMr ? 'स्मार्ट प्रवास ट्रॅकिंग' : 'Smart Journey Tracking'}</span>
          </h3>
          <span
            style={{
              fontSize: 11.5,
              fontWeight: 700,
              padding: '3px 9px',
              borderRadius: 999,
              background: activeSession ? '#ecfdf5' : 'var(--surface-secondary)',
              color: activeSession ? '#047857' : 'var(--muted)',
              border: '1px solid var(--line)',
            }}
          >
            {activeSession ? (gpsStatus === 'tracking' ? 'Active · GPS' : 'Active · Manual') : 'Idle'}
          </span>
        </div>

        <p style={{ margin: 0, fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.5 }}>
          <ShieldCheck size={13} style={{ verticalAlign: 'middle', marginRight: 5 }} />
          {isMr
            ? 'GPS ट्रॅकिंग फक्त तुम्ही "प्रवास सुरू करा" दाबल्यावरच सुरू होते. ब्राउझर बंद केल्यास बॅकग्राउंड ट्रॅकिंग थांबते.'
            : 'Location tracking starts only when you click Start My Journey and grant permission. Closing this browser tab stops GPS updates.'}
        </p>

        {errorMessage && (
          <div role="alert" style={{ padding: 10, borderRadius: 10, background: '#fef2f2', color: '#991b1b', fontSize: 12.5 }}>
            {errorMessage}
          </div>
        )}
        {statusMessage && (
          <div role="status" style={{ padding: 10, borderRadius: 10, background: 'var(--primary-light)', color: 'var(--primary)', fontSize: 12.5, fontWeight: 600 }}>
            {statusMessage}
          </div>
        )}

        {!activeSession ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
              <span>{isMr ? 'सुरुवातीचे ठिकाण' : 'Starting Location'}</span>
              <input
                type="text"
                value={startLocationInput}
                onChange={(e) => setStartLocationInput(e.target.value)}
                maxLength={100}
                style={{ padding: '8px 10px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--card)', color: 'var(--ink)' }}
              />
            </label>
            <button
              type="button"
              className="btn clay"
              onClick={handleStartJourney}
              disabled={busy}
              style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
            >
              <Play size={15} />
              <span>{isMr ? 'माझा प्रवास सुरू करा' : 'Start My Journey'}</span>
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {inactivityExceeded && (
              <div style={{ padding: 10, borderRadius: 10, background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', fontSize: 12 }}>
                <Clock size={13} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                Reminder: Your journey is still active. Click End My Journey when finished.
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, fontSize: 12 }}>
              <div style={{ padding: 8, borderRadius: 10, background: 'var(--surface-secondary)' }}>
                <div style={{ color: 'var(--muted)' }}>Confirmed</div>
                <div style={{ fontWeight: 800, fontSize: 15 }}>{activeSession.confirmed_destinations.length}</div>
              </div>
              <div style={{ padding: 8, borderRadius: 10, background: 'var(--surface-secondary)' }}>
                <div style={{ color: 'var(--muted)' }}>Photos</div>
                <div style={{ fontWeight: 800, fontSize: 15 }}>{activeSession.photo_ids.length}</div>
              </div>
              <div style={{ padding: 8, borderRadius: 10, background: 'var(--surface-secondary)' }}>
                <div style={{ color: 'var(--muted)' }}>Distance</div>
                <div style={{ fontWeight: 800, fontSize: 15 }}>
                  {activeSession.distance_km !== null ? `${activeSession.distance_km} km` : '—'}
                </div>
              </div>
            </div>

            {/* GPS Proximity Confirmation Prompt */}
            {nearbyCandidate && (
              <div style={{ padding: 10, borderRadius: 10, background: '#ecfdf5', border: '1px solid #a7f3d0', display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: '#065f46' }}>
                  <MapPin size={14} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                  Are you visiting {nearbyCandidate.name}? ({Math.round(nearbyCandidate.distanceKm * 1000)}m away)
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => handleConfirmDestination(nearbyCandidate, 'gps')}
                    style={{ padding: '6px 10px', fontSize: 12 }}
                  >
                    Yes, Confirm Visit
                  </button>
                  <button
                    type="button"
                    className="btn outline"
                    onClick={() => {
                      setDismissedSlugs((prev) => new Set(prev).add(nearbyCandidate.slug));
                      setNearbyCandidate(null);
                    }}
                    style={{ padding: '6px 10px', fontSize: 12 }}
                  >
                    Passing By
                  </button>
                </div>
              </div>
            )}

            {/* Manual Check-In Fallback */}
            <div style={{ display: 'flex', gap: 8 }}>
              <select
                aria-label="Manual destination check-in"
                value={manualSlug}
                onChange={(e) => setManualSlug(e.target.value)}
                style={{ flex: 1, padding: '8px 10px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--card)', color: 'var(--ink)', fontSize: 12.5 }}
              >
                {allPlaces.map((p) => (
                  <option key={p.slug} value={p.slug}>
                    {p.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn outline"
                onClick={() => {
                  const found = allPlaces.find((p) => p.slug === manualSlug);
                  if (found) handleConfirmDestination(found, 'manual');
                }}
                style={{ padding: '8px 12px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5 }}
              >
                <CheckCircle2 size={14} /> Check In
              </button>
            </div>

            {/* Quick Journey Photo Upload */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: 10, borderRadius: 10, background: 'var(--surface-secondary)' }}>
              <span style={{ fontSize: 12, fontWeight: 700 }}>Upload Journey Photo (Private)</span>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <select
                  aria-label="Photo destination"
                  value={photoDestSlug}
                  onChange={(e) => setPhotoDestSlug(e.target.value)}
                  style={{ flex: 1, minWidth: 140, padding: '6px 8px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--card)', color: 'var(--ink)', fontSize: 12 }}
                >
                  {allPlaces.map((p) => (
                    <option key={p.slug} value={p.slug}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  placeholder="Caption…"
                  value={photoCaption}
                  onChange={(e) => setPhotoCaption(e.target.value)}
                  maxLength={200}
                  style={{ flex: 1, minWidth: 120, padding: '6px 8px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--card)', color: 'var(--ink)', fontSize: 12 }}
                />
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleJourneyPhotoUpload}
                  style={{ display: 'none' }}
                />
                <button
                  type="button"
                  className="btn outline"
                  onClick={() => photoInputRef.current?.click()}
                  style={{ padding: '6px 10px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5 }}
                >
                  <Camera size={13} /> Upload
                </button>
              </div>
            </div>

            <button
              type="button"
              className="btn"
              onClick={handleEndJourney}
              disabled={busy}
              style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, background: '#991b1b', color: '#fff' }}
            >
              <Square size={14} />
              <span>{isMr ? 'प्रवास समाप्त करा' : 'End My Journey'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Right: Automatic Email Preferences, History & Manual Trigger */}
      <div
        style={{
          background: 'var(--card)',
          border: '1px solid var(--border)',
          borderRadius: 16,
          padding: 18,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Bell size={17} style={{ color: 'var(--primary)' }} />
          <span>{isMr ? 'ईमेल स्मृती सूचना व इतिहास' : 'Memory Email Preferences'}</span>
        </h3>

        <p style={{ margin: 0, fontSize: 12, color: 'var(--muted)', lineHeight: 1.5 }}>
          All email notifications default to OFF. Daily recaps are sent only on days you actually start a journey or log visits; empty months send a gentle note instead of fake photos.
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13 }}>
          <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer' }}>
            <span>Daily Journey Memory Email (after day ends)</span>
            <input
              type="checkbox"
              checked={prefs.daily_email_enabled}
              onChange={(e) => handleTogglePref('daily_email_enabled', e.target.checked)}
            />
          </label>
          <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer' }}>
            <span>Monthly Recap Email (1st of next month)</span>
            <input
              type="checkbox"
              checked={prefs.monthly_email_enabled}
              onChange={(e) => handleTogglePref('monthly_email_enabled', e.target.checked)}
            />
          </label>
          <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer' }}>
            <span>Yearly Story Email (January 1)</span>
            <input
              type="checkbox"
              checked={prefs.yearly_email_enabled}
              onChange={(e) => handleTogglePref('yearly_email_enabled', e.target.checked)}
            />
          </label>
          <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <span>Preferred Delivery Hour (IST)</span>
            <select
              value={prefs.preferred_hour_ist}
              onChange={async (e) => {
                const next = { ...prefs, preferred_hour_ist: Number(e.target.value) };
                setPrefs(next);
                await saveJourneyPreferences(next);
              }}
              style={{ padding: '4px 8px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--card)', color: 'var(--ink)' }}
            >
              {[19, 20, 21, 22].map((hr) => (
                <option key={hr} value={hr}>
                  {hr > 12 ? `${hr - 12}:00 PM` : `${hr}:00 AM`} IST
                </option>
              ))}
            </select>
          </label>
        </div>

        {user?.email && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn outline"
              onClick={async () => {
                await triggerRecapEmail('daily', toKolkataDateKey());
                setStatusMessage('Checked today’s journey & dispatched recap if eligible.');
              }}
              style={{ padding: '6px 10px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5 }}
            >
              <Mail size={13} /> Send Today’s Memory
            </button>
            <button
              type="button"
              className="btn outline"
              onClick={async () => {
                await triggerRecapEmail('monthly', toKolkataDateKey().slice(0, 7));
                setStatusMessage('Monthly memory recap processed.');
              }}
              style={{ padding: '6px 10px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5 }}
            >
              <Navigation size={13} /> Send Monthly Recap
            </button>
          </div>
        )}

        {/* Completed Journey Sessions + Email Delivery History */}
        {sessions.filter((s) => s.status === 'completed').length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
            <span style={{ fontSize: 12, fontWeight: 700 }}>Recent Completed Journeys</span>
            {sessions
              .filter((s) => s.status === 'completed')
              .slice(0, 3)
              .map((s) => (
                <div
                  key={s.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    fontSize: 12,
                    padding: '6px 8px',
                    borderRadius: 8,
                    background: 'var(--surface-secondary)',
                  }}
                >
                  <span>
                    <strong>{s.date_key_ist}</strong> · {s.confirmed_destinations.length} places
                    {s.duration_minutes ? ` · ${s.duration_minutes}m` : ''}
                  </span>
                  <button
                    type="button"
                    aria-label="Delete journey session"
                    onClick={() => handleDeleteSession(s.id)}
                    style={{ background: 'none', border: 'none', color: '#991b1b', cursor: 'pointer' }}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
          </div>
        )}

        {deliveries.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={{ fontSize: 12, fontWeight: 700 }}>Email Delivery Log</span>
            {deliveries.slice(0, 3).map((d) => (
              <div key={d.id} style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                {d.period_type.toUpperCase()} ({d.period_key}) — <strong>{d.status}</strong>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
