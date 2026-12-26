'use client';

/* eslint-disable @next/next/no-img-element */
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import {
  MapPin,
  Bookmark,
  Route,
  Camera,
  Plus,
  FileDown,
  Compass,
  Navigation,
  ExternalLink,
  CheckCircle2,
  Calendar,
  Search,
  Clock,
  LogIn,
  Loader2,
} from 'lucide-react';
import { useLanguage } from '@/lib/LanguageContext';
import { useAuth } from '@/lib/useAuth';
import { db } from '@/lib/firebase';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { getActiveTrip, ActiveTrip } from '@/lib/activeTrip';
import { getSavedPlaces, toggleSavedPlace, SavedPlaceSummary } from '@/lib/savedPlaces';
import {
  DayJourney,
  getAllJourneys,
  buildUserJourneysFromVisits,
  SEED_JOURNEYS,
} from '@/lib/journeyStorage';

const SEED_JOURNEY_IDS = new Set(SEED_JOURNEYS.map((s) => s.id));
import {
  getAllMemories,
  getAllDestinationVisits,
  addDestinationVisit,
  deleteDestinationVisit,
  MemoryMediaItem,
  DestinationVisitRecord,
} from '@/lib/memoryAlbumStorage';
import { ALL_STRUCTURED_PLACES, StructuredPlace } from '@/lib/chatKnowledgeEngine';
import { downloadTravelMemoryPdf } from '@/lib/generateTravelMemoryPdf';

import MyMemoriesView from '@/components/journey/MyMemoriesView';
import MyTravelMemoriesSection from '@/components/journey/MyTravelMemoriesSection';
import SmartJourneyTrackerPanel from '@/components/journey/SmartJourneyTrackerPanel';
import CreateJourneyModal from '@/components/journey/CreateJourneyModal';
import JourneyTimelineModal from '@/components/journey/JourneyTimelineModal';

export type PracticalJourneyTab = 'overview' | 'places' | 'trips' | 'memories';

function normalizeTabParam(raw: string | null): PracticalJourneyTab {
  if (!raw) return 'overview';
  if (raw === 'places' || raw === 'details') return 'places';
  if (raw === 'trips' || raw === 'day' || raw === 'month' || raw === 'timeline') return 'trips';
  if (raw === 'memories') return 'memories';
  return 'overview';
}

export default function MyJourneyClient() {
  const { isMr } = useLanguage();
  const { user, ready } = useAuth();

  const [activeTab, setActiveTab] = useState<PracticalJourneyTab>('overview');
  const [loading, setLoading] = useState(true);
  const [pdfBusy, setPdfBusy] = useState(false);

  // Real user-only data (zero fake/seed entries)
  const [journeys, setJourneys] = useState<DayJourney[]>([]);
  const [activeTrip, setActiveTrip] = useState<ActiveTrip | null>(null);
  const [savedPlaces, setSavedPlaces] = useState<SavedPlaceSummary[]>([]);
  const [memories, setMemories] = useState<MemoryMediaItem[]>([]);
  const [visits, setVisits] = useState<DestinationVisitRecord[]>([]);

  // Places tab filter & search
  const [placesFilter, setPlacesFilter] = useState<'all' | 'saved' | 'visited'>('all');
  const [placesCategory, setPlacesCategory] = useState<string>('all');
  const [placesSearch, setPlacesSearch] = useState('');

  // Unified Timeline view mode (Daily Trips / Monthly / Yearly)
  const [timelineMode, setTimelineMode] = useState<'daily' | 'monthly' | 'yearly'>('daily');

  // Modals
  const [isCreateJourneyOpen, setIsCreateJourneyOpen] = useState(false);
  const [selectedTimelineJourney, setSelectedTimelineJourney] = useState<DayJourney | null>(null);

  const loadAllData = useCallback(async () => {
    setLoading(true);
    try {
      setActiveTrip(getActiveTrip());
      setSavedPlaces(getSavedPlaces());
      setMemories(getAllMemories(user?.uid));
      setVisits(getAllDestinationVisits(user?.uid));

      if (!user) {
        const localOnly = getAllJourneys(null, false).filter((j) => !SEED_JOURNEY_IDS.has(j.id));
        setJourneys(localOnly);
        return;
      }

      let fsVisits: any[] = [];
      const placesMap = new Map<string, any>();

      if (db) {
        try {
          const visitsSnap = await getDocs(
            query(collection(db, 'visits'), where('user_id', '==', user.uid))
          );
          fsVisits = visitsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

          const placesSnap = await getDocs(
            query(collection(db, 'places'), where('status', '==', 'published'))
          );
          placesSnap.docs.forEach((docSnap) => {
            const data = docSnap.data();
            placesMap.set(docSnap.id, data);
            if (data.slug) placesMap.set(data.slug, data);
          });
        } catch (err) {
          console.warn('Firestore journey sync fallback:', err);
        }
      }

      const currentActiveTrip = getActiveTrip();
      const realJourneys = buildUserJourneysFromVisits(fsVisits, placesMap, currentActiveTrip);
      const localUserJourneys = getAllJourneys(user.uid, false).filter(
        (j) => !SEED_JOURNEY_IDS.has(j.id)
      );

      const mergedMap = new Map<string, DayJourney>();
      for (const j of localUserJourneys) mergedMap.set(j.id || j.date, j);
      for (const j of realJourneys) mergedMap.set(j.id || j.date, j);

      const finalJourneys = Array.from(mergedMap.values()).sort((a, b) =>
        b.date.localeCompare(a.date)
      );
      setJourneys(finalJourneys);
    } catch (err) {
      console.error('Failed to load journey records:', err);
      setJourneys([]);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadAllData();

    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      setActiveTab(normalizeTabParam(params.get('view')));
    }

    const handleSync = () => {
      setActiveTrip(getActiveTrip());
      setMemories(getAllMemories(user?.uid));
      setVisits(getAllDestinationVisits(user?.uid));
      setSavedPlaces(getSavedPlaces());
      setJourneys((prev) => {
        const local = getAllJourneys(user?.uid ?? null, false).filter(
          (j) => !SEED_JOURNEY_IDS.has(j.id)
        );
        return local.length > 0 ? local : prev;
      });
    };

    window.addEventListener('explore-pune-memories-changed', handleSync);
    window.addEventListener('explore-pune-visit-logged', handleSync);
    window.addEventListener('explore-pune-saved-changed', handleSync);
    window.addEventListener('explore-pune-journeys-changed', handleSync);

    return () => {
      window.removeEventListener('explore-pune-memories-changed', handleSync);
      window.removeEventListener('explore-pune-visit-logged', handleSync);
      window.removeEventListener('explore-pune-saved-changed', handleSync);
      window.removeEventListener('explore-pune-journeys-changed', handleSync);
    };
  }, [loadAllData, user?.uid]);

  const switchTab = (tab: PracticalJourneyTab) => {
    setActiveTab(tab);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('view', tab);
      window.history.replaceState({}, '', url.toString());
    }
  };

  // Real visited place IDs/slugs
  const visitedIdSet = useMemo(() => {
    const set = new Set<string>();
    visits.forEach((v) => {
      if (v.placeId) set.add(v.placeId);
      if (v.placeSlug) set.add(v.placeSlug);
    });
    journeys.forEach((j) => {
      j.places.forEach((p) => {
        if (p.isVisited && p.placeId) set.add(p.placeId);
        if (p.isVisited && p.placeSlug) set.add(p.placeSlug);
      });
    });
    return set;
  }, [visits, journeys]);

  const visitedPlacesList = useMemo(
    () => ALL_STRUCTURED_PLACES.filter((p) => visitedIdSet.has(p.id) || visitedIdSet.has(p.slug)),
    [visitedIdSet]
  );

  const monthlyTimeline = useMemo(() => {
    const map = new Map<
      string,
      {
        monthKey: string;
        label: string;
        trips: DayJourney[];
        places: Set<string>;
        photoCount: number;
        totalDistanceKm: number;
      }
    >();

    const ensureMonth = (dateStr?: string) => {
      const key = dateStr && dateStr.length >= 7 ? dateStr.slice(0, 7) : null;
      if (!key || !/^\d{4}-\d{2}$/.test(key)) return null;
      if (!map.has(key)) {
        const [yr, mo] = key.split('-').map(Number);
        const dt = new Date(yr, mo - 1, 1);
        const label = dt.toLocaleDateString(isMr ? 'mr-IN' : 'en-IN', {
          month: 'long',
          year: 'numeric',
        });
        map.set(key, {
          monthKey: key,
          label,
          trips: [],
          places: new Set(),
          photoCount: 0,
          totalDistanceKm: 0,
        });
      }
      return map.get(key)!;
    };

    journeys.forEach((j) => {
      const bucket = ensureMonth(j.date);
      if (!bucket) return;
      bucket.trips.push(j);
      bucket.totalDistanceKm += Number(j.totalDistanceKm || 0);
      j.places.forEach((p) => bucket.places.add(isMr && p.placeNameMr ? p.placeNameMr : p.placeName));
    });

    visits.forEach((v) => {
      const bucket = ensureMonth(v.visitDate || v.visitedDate);
      if (!bucket) return;
      if (v.placeName) bucket.places.add(v.placeName);
    });

    memories.forEach((m) => {
      const bucket = ensureMonth(m.visitDate || m.capturedDate);
      if (!bucket) return;
      bucket.photoCount += 1;
      if (m.placeName) bucket.places.add(m.placeName);
    });

    return Array.from(map.values()).sort((a, b) => b.monthKey.localeCompare(a.monthKey));
  }, [journeys, visits, memories, isMr]);

  const yearlyTimeline = useMemo(() => {
    const map = new Map<
      string,
      {
        year: string;
        trips: DayJourney[];
        months: Set<string>;
        places: Set<string>;
        photoCount: number;
        totalDistanceKm: number;
      }
    >();

    const ensureYear = (dateStr?: string) => {
      const yr = dateStr && dateStr.length >= 4 ? dateStr.slice(0, 4) : null;
      if (!yr || !/^\d{4}$/.test(yr)) return null;
      if (!map.has(yr)) {
        map.set(yr, {
          year: yr,
          trips: [],
          months: new Set(),
          places: new Set(),
          photoCount: 0,
          totalDistanceKm: 0,
        });
      }
      return map.get(yr)!;
    };

    monthlyTimeline.forEach((m) => {
      const bucket = ensureYear(m.monthKey);
      if (!bucket) return;
      bucket.months.add(m.label);
      bucket.trips.push(...m.trips);
      bucket.photoCount += m.photoCount;
      bucket.totalDistanceKm += m.totalDistanceKm;
      m.places.forEach((p) => bucket.places.add(p));
    });

    return Array.from(map.values()).sort((a, b) => b.year.localeCompare(a.year));
  }, [monthlyTimeline]);

  const savedIdSet = useMemo(() => {
    const set = new Set<string>();
    savedPlaces.forEach((s) => {
      if (s.id) set.add(s.id);
      if (s.slug) set.add(s.slug);
    });
    return set;
  }, [savedPlaces]);

  const filteredCatalogPlaces = useMemo(() => {
    let base: StructuredPlace[] = [];
    if (placesFilter === 'saved') {
      base = ALL_STRUCTURED_PLACES.filter((p) => savedIdSet.has(p.id) || savedIdSet.has(p.slug));
    } else if (placesFilter === 'visited') {
      base = visitedPlacesList;
    } else {
      base = ALL_STRUCTURED_PLACES;
    }

    if (placesCategory !== 'all') {
      base = base.filter(
        (p) =>
          (p.category_slug || '').toLowerCase() === placesCategory ||
          (p.category || '').toLowerCase().includes(placesCategory)
      );
    }

    const q = placesSearch.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.name_mr && p.name_mr.includes(q)) ||
        (p.category && p.category.toLowerCase().includes(q)) ||
        (p.address && p.address.toLowerCase().includes(q)) ||
        (p.description && p.description.toLowerCase().includes(q))
    );
  }, [placesFilter, placesCategory, placesSearch, savedIdSet, visitedPlacesList]);

  const handleToggleSave = (place: StructuredPlace) => {
    toggleSavedPlace({
      id: place.id,
      slug: place.slug,
      name: place.name,
      name_mr: place.name_mr,
      category: place.category,
      image_url: place.image_url,
    });
    setSavedPlaces(getSavedPlaces());
  };

  const handleToggleVisited = (place: StructuredPlace) => {
    const existing = visits.find((v) => v.placeId === place.id || v.placeSlug === place.slug);
    if (existing) {
      deleteDestinationVisit(existing.id, user?.uid);
    } else {
      addDestinationVisit({
        placeId: place.id,
        placeSlug: place.slug,
        placeName: place.name,
        visitDate: new Date().toISOString().slice(0, 10),
        notes: '',
        userId: user?.uid,
      });
    }
    setVisits(getAllDestinationVisits(user?.uid));
  };

  const handleDownloadMemoryPdf = async (edition: 'personal' | 'public' = 'personal') => {
    if (pdfBusy) return;
    setPdfBusy(true);
    try {
      await downloadTravelMemoryPdf({
        userName:
          user?.displayName || user?.email?.split('@')[0] || (isMr ? 'पुणे प्रवासी' : 'Pune Explorer'),
        userEmail: user?.email || undefined,
        edition,
        isMr,
        journeys,
        visits,
        memories,
        visitedPlaces: visitedPlacesList,
      });
    } catch (err) {
      console.error('Travel PDF generation failed:', err);
    } finally {
      setPdfBusy(false);
    }
  };

  const tabs: Array<{
    key: PracticalJourneyTab;
    labelEn: string;
    labelMr: string;
    count?: number;
    Icon: React.ComponentType<{ size?: number }>;
  }> = [
    { key: 'overview', labelEn: 'Overview', labelMr: 'आढावा', Icon: Compass },
    {
      key: 'places',
      labelEn: 'Saved & Visited',
      labelMr: 'जतन व भेट दिलेली ठिकाणे',
      count: savedPlaces.length + visitedPlacesList.length,
      Icon: MapPin,
    },
    {
      key: 'trips',
      labelEn: 'Trip Logs & Timeline',
      labelMr: 'प्रवास व कालरेषा',
      count: journeys.length,
      Icon: Route,
    },
    {
      key: 'memories',
      labelEn: 'Photos & Notes',
      labelMr: 'फोटो व नोंदी',
      count: memories.length,
      Icon: Camera,
    },
  ];

  const userName =
    user?.displayName || user?.email?.split('@')[0] || (isMr ? 'प्रवासी' : 'Explorer');

  return (
    <div
      style={{
        width: '100%',
        minHeight: '100vh',
        backgroundColor: 'var(--bg)',
        color: 'var(--ink)',
        padding: 'clamp(16px, 3vw, 32px) 16px 72px',
      }}
    >
      <div
        style={{
          maxWidth: 1120,
          margin: '0 auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 20,
        }}
      >
        {/* Compact Practical Header */}
        <header
          style={{
            background: 'var(--card)',
            border: '1px solid var(--border)',
            borderRadius: 20,
            padding: '20px 24px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 16,
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <div>
            <h1 style={{ margin: 0, fontSize: 'clamp(22px, 3vw, 28px)', fontWeight: 900, color: 'var(--ink)' }}>
              {isMr ? `माझा पुणे प्रवास • ${userName}` : `My Pune Journey`}
            </h1>
            <p style={{ margin: '4px 0 0', fontSize: 13.5, color: 'var(--muted)' }}>
              {isMr
                ? 'तुमची भेट दिलेली ठिकाणे, जतन केलेली ठिकाणे, प्रवास नोंदी आणि फोटो.'
                : 'Your saved places, visited checklist, logged trips, and personal travel notes.'}
            </p>
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              onClick={() => setIsCreateJourneyOpen(true)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '9px 14px',
                borderRadius: 10,
                border: 'none',
                background: 'var(--primary, #c2410c)',
                color: '#ffffff',
                fontWeight: 700,
                fontSize: 13,
                cursor: 'pointer',
              }}
            >
              <Plus size={15} />
              <span>{isMr ? 'नवीन प्रवास नोंदवा' : 'Log Trip'}</span>
            </button>

            <Link
              href="/planner"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '9px 14px',
                borderRadius: 10,
                border: '1px solid var(--border)',
                background: 'var(--surface-secondary)',
                color: 'var(--ink)',
                fontWeight: 700,
                fontSize: 13,
                textDecoration: 'none',
              }}
            >
              <Navigation size={15} />
              <span>{isMr ? 'सहल नियोजक' : 'Trip Planner'}</span>
            </Link>

            {(journeys.length > 0 || visitedPlacesList.length > 0 || memories.length > 0) && (
              <button
                type="button"
                onClick={() => handleDownloadMemoryPdf('personal')}
                disabled={pdfBusy}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '9px 14px',
                  borderRadius: 10,
                  border: '1px solid var(--border)',
                  background: 'var(--card)',
                  color: 'var(--ink)',
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: pdfBusy ? 'wait' : 'pointer',
                }}
              >
                <FileDown size={15} />
                <span>{pdfBusy ? '...' : isMr ? 'PDF डाउनलोड' : 'Export PDF'}</span>
              </button>
            )}
          </div>
        </header>

        {/* Guest Device-Only Notice */}
        {ready && !user && (
          <div
            style={{
              background: 'var(--surface-secondary)',
              border: '1px solid var(--border)',
              borderRadius: 12,
              padding: '10px 16px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 10,
              fontSize: 13,
              color: 'var(--muted)',
            }}
          >
            <span>
              {isMr
                ? 'तुमच्या नोंदी सध्या या डिव्हाइसवर साठवल्या जात आहेत. सर्व डिव्हाइसवर सिंक करण्यासाठी साइन इन करा.'
                : 'Saved locally on this device. Sign in to sync your visits and trips across devices.'}
            </span>
            <Link
              href="/login?redirect=/journey"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                fontWeight: 700,
                color: 'var(--primary, #c2410c)',
                textDecoration: 'none',
              }}
            >
              <LogIn size={14} />
              <span>{isMr ? 'साइन इन करा' : 'Sign In'}</span>
            </Link>
          </div>
        )}

        {/* Practical 4-Tab Bar */}
        <nav
          aria-label="My Journey Sections"
          style={{
            display: 'flex',
            gap: 8,
            flexWrap: 'wrap',
            borderBottom: '1px solid var(--border)',
            paddingBottom: 12,
          }}
        >
          {tabs.map(({ key, labelEn, labelMr, count, Icon }) => {
            const active = activeTab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => switchTab(key)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 7,
                  padding: '9px 16px',
                  borderRadius: 999,
                  border: active ? '1px solid var(--primary, #c2410c)' : '1px solid var(--border)',
                  background: active ? 'var(--primary, #c2410c)' : 'var(--card)',
                  color: active ? '#ffffff' : 'var(--ink)',
                  fontWeight: 700,
                  fontSize: 13.5,
                  cursor: 'pointer',
                }}
              >
                <Icon size={15} />
                <span>{isMr ? labelMr : labelEn}</span>
                {typeof count === 'number' && (
                  <span
                    style={{
                      fontSize: 11.5,
                      fontWeight: 800,
                      padding: '1px 7px',
                      borderRadius: 999,
                      background: active ? 'rgba(255,255,255,0.22)' : 'var(--surface-secondary)',
                      color: active ? '#ffffff' : 'var(--muted)',
                    }}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Main Content */}
        {loading ? (
          <div style={{ padding: '60px 20px', textAlign: 'center', color: 'var(--muted)' }}>
            <Loader2 size={28} className="animate-spin" style={{ margin: '0 auto 10px', display: 'block' }} />
            <span style={{ fontSize: 13.5 }}>{isMr ? 'माहिती लोड होत आहे…' : 'Loading your travel data…'}</span>
          </div>
        ) : (
          <main style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            {/* TAB 1: OVERVIEW */}
            {activeTab === 'overview' && (
              <>
                {/* 4 Real Metric Cards */}
                <section
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                    gap: 14,
                  }}
                >
                  {[
                    {
                      label: isMr ? 'भेट दिलेली ठिकाणे' : 'Places Visited',
                      value: `${visitedPlacesList.length} / ${ALL_STRUCTURED_PLACES.length}`,
                      onClick: () => {
                        setPlacesFilter('visited');
                        switchTab('places');
                      },
                    },
                    {
                      label: isMr ? 'जतन केलेली ठिकाणे' : 'Saved Places',
                      value: String(savedPlaces.length),
                      onClick: () => {
                        setPlacesFilter('saved');
                        switchTab('places');
                      },
                    },
                    {
                      label: isMr ? 'नोंदवलेले प्रवास' : 'Logged Trips',
                      value: String(journeys.length),
                      onClick: () => switchTab('trips'),
                    },
                    {
                      label: isMr ? 'फोटो व नोंदी' : 'Photos & Notes',
                      value: String(memories.length),
                      onClick: () => switchTab('memories'),
                    },
                  ].map((card) => (
                    <button
                      key={card.label}
                      type="button"
                      onClick={card.onClick}
                      style={{
                        textAlign: 'left',
                        background: 'var(--card)',
                        border: '1px solid var(--border)',
                        borderRadius: 16,
                        padding: '16px 18px',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                      }}
                    >
                      <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--muted)' }}>
                        {card.label}
                      </span>
                      <span style={{ fontSize: 26, fontWeight: 900, color: 'var(--ink)' }}>
                        {card.value}
                      </span>
                    </button>
                  ))}
                </section>

                {/* Smart Journey Tracking, Live Proximity & Automatic Email Recaps */}
                <SmartJourneyTrackerPanel
                  user={user}
                  allPlaces={ALL_STRUCTURED_PLACES}
                  isMr={isMr}
                  onDataChanged={loadAllData}
                />

                {/* Active Planned Trip (if any) */}
                {activeTrip && activeTrip.stops && activeTrip.stops.length > 0 && (
                  <section
                    style={{
                      background: 'var(--card)',
                      border: '1px solid var(--primary, #c2410c)',
                      borderRadius: 16,
                      padding: '18px 20px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 12,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                      <strong style={{ fontSize: 15, color: 'var(--ink)' }}>
                        {isMr ? 'सक्रिय सहल आराखडा:' : 'Active Trip Plan:'}{' '}
                        {isMr && activeTrip.titleMr ? activeTrip.titleMr : activeTrip.titleEn}
                      </strong>
                      <Link
                        href="/planner"
                        style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--primary, #c2410c)', textDecoration: 'none' }}
                      >
                        {isMr ? 'नियोजक उघडा →' : 'Open in Planner →'}
                      </Link>
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {activeTrip.stops.map((stop, idx) => (
                        <Link
                          key={`${stop.placeId}-${idx}`}
                          href={`/places/${stop.placeSlug || stop.placeId}`}
                          style={{
                            fontSize: 12.5,
                            fontWeight: 600,
                            padding: '6px 12px',
                            borderRadius: 999,
                            background: 'var(--surface-secondary)',
                            border: '1px solid var(--border)',
                            color: 'var(--ink)',
                            textDecoration: 'none',
                          }}
                        >
                          {idx + 1}. {isMr && stop.placeNameMr ? stop.placeNameMr : stop.placeName}
                        </Link>
                      ))}
                    </div>
                  </section>
                )}

                {/* Empty State or Recent Useful Items */}
                {visitedPlacesList.length === 0 && savedPlaces.length === 0 && journeys.length === 0 && memories.length === 0 ? (
                  <section
                    style={{
                      background: 'var(--card)',
                      border: '1px solid var(--border)',
                      borderRadius: 18,
                      padding: '36px 24px',
                      textAlign: 'center',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 12,
                    }}
                  >
                    <Compass size={34} color="var(--primary, #c2410c)" />
                    <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: 'var(--ink)' }}>
                      {isMr ? 'अद्याप कोणतीही प्रवास नोंद नाही' : 'No trips or saved places yet'}
                    </h2>
                    <p style={{ margin: 0, maxWidth: 480, fontSize: 13.5, color: 'var(--muted)', lineHeight: 1.55 }}>
                      {isMr
                        ? 'पुण्यातील ठिकाणे जतन करा, भेट दिलेले किल्ले किंवा मंदिरे नोंदवा किंवा नवीन सहल तयार करा.'
                        : 'Save places you want to visit, mark destinations you have already explored, or log a day trip.'}
                    </p>
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 6 }}>
                      <button
                        type="button"
                        onClick={() => setIsCreateJourneyOpen(true)}
                        style={{
                          padding: '9px 16px',
                          borderRadius: 10,
                          border: 'none',
                          background: 'var(--primary, #c2410c)',
                          color: '#fff',
                          fontWeight: 700,
                          fontSize: 13,
                          cursor: 'pointer',
                        }}
                      >
                        {isMr ? '+ प्रवास नोंदवा' : '+ Log First Trip'}
                      </button>
                      <Link
                        href="/destinations"
                        style={{
                          padding: '9px 16px',
                          borderRadius: 10,
                          border: '1px solid var(--border)',
                          background: 'var(--surface-secondary)',
                          color: 'var(--ink)',
                          fontWeight: 700,
                          fontSize: 13,
                          textDecoration: 'none',
                        }}
                      >
                        {isMr ? 'ठिकाणे पहा (१९२)' : 'Browse 192 Destinations'}
                      </Link>
                    </div>
                  </section>
                ) : (
                  <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 16 }}>
                    {/* Saved Bookmarks Quick List */}
                    <div
                      style={{
                        background: 'var(--card)',
                        border: '1px solid var(--border)',
                        borderRadius: 16,
                        padding: '18px 20px',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                        <h2 style={{ margin: 0, fontSize: 15.5, fontWeight: 800 }}>
                          {isMr ? 'जतन केलेली ठिकाणे' : 'Saved Places'}
                        </h2>
                        <button
                          type="button"
                          onClick={() => {
                            setPlacesFilter('saved');
                            switchTab('places');
                          }}
                          style={{ background: 'none', border: 'none', color: 'var(--primary, #c2410c)', fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}
                        >
                          {isMr ? 'सर्व पहा' : 'View all'}
                        </button>
                      </div>
                      {savedPlaces.length === 0 ? (
                        <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>
                          {isMr ? 'कोणतेही जतन केलेले ठिकाण नाही.' : 'No saved places yet.'}
                        </p>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                          {savedPlaces.slice(0, 5).map((sp) => (
                            <Link
                              key={sp.id}
                              href={`/places/${sp.slug || sp.id}`}
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                padding: '8px 10px',
                                borderRadius: 10,
                                background: 'var(--surface-secondary)',
                                color: 'var(--ink)',
                                textDecoration: 'none',
                                fontSize: 13.5,
                                fontWeight: 600,
                              }}
                            >
                              <span>{isMr && sp.name_mr ? sp.name_mr : sp.name}</span>
                              <ExternalLink size={13} color="var(--muted)" />
                            </Link>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Recent Logged Trips */}
                    <div
                      style={{
                        background: 'var(--card)',
                        border: '1px solid var(--border)',
                        borderRadius: 16,
                        padding: '18px 20px',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                        <h2 style={{ margin: 0, fontSize: 15.5, fontWeight: 800 }}>
                          {isMr ? 'अलीकडील प्रवास नोंदी' : 'Recent Trip Logs'}
                        </h2>
                        <button
                          type="button"
                          onClick={() => switchTab('trips')}
                          style={{ background: 'none', border: 'none', color: 'var(--primary, #c2410c)', fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}
                        >
                          {isMr ? 'सर्व पहा' : 'View all'}
                        </button>
                      </div>
                      {journeys.length === 0 ? (
                        <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>
                          {isMr ? 'अद्याप प्रवास नोंदवलेला नाही.' : 'No trips logged yet.'}
                        </p>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                          {journeys.slice(0, 5).map((j) => (
                            <button
                              key={j.id || j.date}
                              type="button"
                              onClick={() => setSelectedTimelineJourney(j)}
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                padding: '8px 10px',
                                borderRadius: 10,
                                border: 'none',
                                background: 'var(--surface-secondary)',
                                color: 'var(--ink)',
                                fontSize: 13.5,
                                fontWeight: 600,
                                cursor: 'pointer',
                                textAlign: 'left',
                              }}
                            >
                              <span>{j.title}</span>
                              <span style={{ fontSize: 12, color: 'var(--muted)' }}>{j.date}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </section>
                )}
              </>
            )}

            {/* TAB 2: INFORMATIVE DESTINATIONS (ALL / SAVED / VISITED) */}
            {activeTab === 'places' && (
              <section style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {[
                      { k: 'all' as const, en: `All Destinations (${ALL_STRUCTURED_PLACES.length})`, mr: `सर्व ठिकाणे (${ALL_STRUCTURED_PLACES.length})` },
                      { k: 'saved' as const, en: `Saved (${savedPlaces.length})`, mr: `जतन (${savedPlaces.length})` },
                      { k: 'visited' as const, en: `Visited (${visitedPlacesList.length})`, mr: `भेट दिलेली (${visitedPlacesList.length})` },
                    ].map((f) => (
                      <button
                        key={f.k}
                        type="button"
                        onClick={() => setPlacesFilter(f.k)}
                        style={{
                          padding: '7px 14px',
                          borderRadius: 999,
                          border: '1px solid var(--border)',
                          background: placesFilter === f.k ? 'var(--ink)' : 'var(--card)',
                          color: placesFilter === f.k ? 'var(--bg)' : 'var(--ink)',
                          fontWeight: 700,
                          fontSize: 12.5,
                          cursor: 'pointer',
                        }}
                      >
                        {isMr ? f.mr : f.en}
                      </button>
                    ))}
                  </div>

                  <div style={{ position: 'relative', minWidth: 240, flex: '1 1 240px', maxWidth: 340 }}>
                    <Search size={14} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--muted)' }} />
                    <input
                      type="text"
                      value={placesSearch}
                      onChange={(e) => setPlacesSearch(e.target.value)}
                      placeholder={isMr ? 'ठिकाण, परिसर किंवा माहिती शोधा…' : 'Search places, areas, or keywords…'}
                      style={{
                        width: '100%',
                        padding: '8px 12px 8px 34px',
                        borderRadius: 10,
                        border: '1px solid var(--border)',
                        background: 'var(--card)',
                        color: 'var(--ink)',
                        fontSize: 13,
                      }}
                    />
                  </div>
                </div>

                {/* Category Chips */}
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {[
                    { slug: 'all', en: 'All Categories', mr: 'सर्व प्रकार' },
                    { slug: 'forts', en: 'Forts', mr: 'किल्ले' },
                    { slug: 'heritage', en: 'Heritage', mr: 'वारसा' },
                    { slug: 'temples', en: 'Temples', mr: 'मंदिरे' },
                    { slug: 'museums', en: 'Museums', mr: 'संग्रहालये' },
                    { slug: 'nature', en: 'Nature & Hills', mr: 'निसर्ग' },
                    { slug: 'parks', en: 'Parks', mr: 'उद्याने' },
                    { slug: 'food', en: 'Food & Markets', mr: 'खाद्यपदार्थ' },
                  ].map((cat) => {
                    const activeCat = placesCategory === cat.slug;
                    return (
                      <button
                        key={cat.slug}
                        type="button"
                        onClick={() => setPlacesCategory(cat.slug)}
                        style={{
                          padding: '5px 11px',
                          borderRadius: 8,
                          border: activeCat ? '1px solid var(--primary, #c2410c)' : '1px solid var(--border)',
                          background: activeCat ? 'rgba(194, 65, 12, 0.1)' : 'var(--surface-secondary)',
                          color: activeCat ? 'var(--primary, #c2410c)' : 'var(--muted)',
                          fontWeight: 700,
                          fontSize: 11.5,
                          cursor: 'pointer',
                        }}
                      >
                        {isMr ? cat.mr : cat.en}
                      </button>
                    );
                  })}
                </div>

                {filteredCatalogPlaces.length === 0 ? (
                  <div
                    style={{
                      background: 'var(--card)',
                      border: '1px solid var(--border)',
                      borderRadius: 16,
                      padding: '32px 20px',
                      textAlign: 'center',
                      color: 'var(--muted)',
                      fontSize: 13.5,
                    }}
                  >
                    {placesFilter === 'saved'
                      ? isMr
                        ? 'कोणतेही ठिकाण जतन केलेले नाही. "सर्व ठिकाणे" मधून जतन करा.'
                        : 'No saved places yet. Switch to "All Destinations" to bookmark places.'
                      : placesFilter === 'visited'
                        ? isMr
                          ? 'अद्याप कोणतेही ठिकाण भेट दिलेले म्हणून नोंदवलेले नाही.'
                          : 'No visited places logged yet. Switch to "All Destinations" to mark places visited.'
                        : isMr
                          ? 'कोणतेही ठिकाण सापडले नाही.'
                          : 'No matching destinations found.'}
                  </div>
                ) : (
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fill, minmax(310px, 1fr))',
                      gap: 16,
                    }}
                  >
                    {filteredCatalogPlaces.map((place) => {
                      const isSaved = savedIdSet.has(place.id) || savedIdSet.has(place.slug);
                      const isVisited = visitedIdSet.has(place.id) || visitedIdSet.has(place.slug);
                      const title = isMr && place.name_mr ? place.name_mr : place.name;
                      const desc = isMr && place.description_mr ? place.description_mr : place.description;
                      const address = isMr && place.address_mr ? place.address_mr : place.address;
                      const bestTime = isMr && place.best_time_mr ? place.best_time_mr : place.best_time;
                      const hours = place.place_hours?.[0];
                      const timingsStr =
                        hours?.opens_at && hours?.closes_at
                          ? `${hours.opens_at} – ${hours.closes_at}`
                          : hours?.is_closed
                            ? isMr ? 'आज बंद' : 'Closed'
                            : null;
                      const isFree =
                        place.fee_status === 'free' ||
                        place.entry_fee === 0 ||
                        place.place_prices?.[0]?.is_free;
                      const feeLabel = isFree
                        ? isMr ? 'मोफत प्रवेश' : 'Free Entry'
                        : place.entry_fee != null
                          ? `₹${place.entry_fee}`
                          : isMr ? 'तपशील पहा' : 'See Details';

                      return (
                        <article
                          key={place.id}
                          style={{
                            background: 'var(--card)',
                            border: isVisited ? '1px solid rgba(4, 220, 87, 0.45)' : '1px solid var(--border)',
                            borderRadius: 16,
                            overflow: 'hidden',
                            display: 'flex',
                            flexDirection: 'column',
                            justifyContent: 'space-between',
                            boxShadow: 'var(--shadow-sm)',
                          }}
                        >
                          {/* Photo Banner */}
                          <Link
                            href={`/places/${place.slug || place.id}`}
                            style={{ position: 'relative', display: 'block', aspectRatio: '16 / 10', background: '#0f172a', overflow: 'hidden' }}
                          >
                            <img
                              src={place.image_url || '/images/hero-shaniwar-wada.webp'}
                              alt={title}
                              loading="lazy"
                              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                            />
                            <div
                              style={{
                                position: 'absolute',
                                inset: 0,
                                background: 'linear-gradient(to top, rgba(15,23,42,0.72) 0%, rgba(15,23,42,0.08) 55%, transparent 100%)',
                              }}
                            />
                            <span
                              style={{
                                position: 'absolute',
                                top: 10,
                                left: 10,
                                padding: '3px 9px',
                                borderRadius: 999,
                                background: 'rgba(15, 23, 42, 0.78)',
                                color: '#f8fafc',
                                fontSize: 11,
                                fontWeight: 700,
                                backdropFilter: 'blur(4px)',
                              }}
                            >
                              {place.category}
                            </span>
                            {isVisited && (
                              <span
                                style={{
                                  position: 'absolute',
                                  top: 10,
                                  right: 10,
                                  padding: '3px 9px',
                                  borderRadius: 999,
                                  background: '#047857',
                                  color: '#ffffff',
                                  fontSize: 11,
                                  fontWeight: 700,
                                }}
                              >
                                ✓ {isMr ? 'भेट दिली' : 'Visited'}
                              </span>
                            )}
                            <span
                              style={{
                                position: 'absolute',
                                bottom: 10,
                                left: 12,
                                right: 12,
                                color: '#ffffff',
                                fontWeight: 800,
                                fontSize: 15.5,
                                lineHeight: 1.25,
                                textShadow: '0 1px 4px rgba(0,0,0,0.6)',
                              }}
                            >
                              {title}
                            </span>
                          </Link>

                          {/* Informative Body */}
                          <div style={{ padding: '12px 14px 14px', display: 'flex', flexDirection: 'column', gap: 10, flex: 1, justifyContent: 'space-between' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                              {desc && (
                                <p
                                  style={{
                                    margin: 0,
                                    fontSize: 12.5,
                                    color: 'var(--muted)',
                                    lineHeight: 1.45,
                                    display: '-webkit-box',
                                    WebkitLineClamp: 2,
                                    WebkitBoxOrient: 'vertical',
                                    overflow: 'hidden',
                                  }}
                                >
                                  {desc}
                                </p>
                              )}

                              {/* Practical Facts Pills */}
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, fontSize: 11.5, fontWeight: 700 }}>
                                <span
                                  style={{
                                    padding: '3px 8px',
                                    borderRadius: 6,
                                    background: isFree ? 'rgba(4, 220, 87, 0.12)' : 'var(--surface-secondary)',
                                    color: isFree ? '#047857' : 'var(--ink)',
                                  }}
                                >
                                  {feeLabel}
                                </span>
                                {timingsStr && (
                                  <span
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: 4,
                                      padding: '3px 8px',
                                      borderRadius: 6,
                                      background: 'var(--surface-secondary)',
                                      color: 'var(--ink)',
                                    }}
                                  >
                                    <Clock size={11} />
                                    {timingsStr}
                                  </span>
                                )}
                                {place.recommended_duration_minutes && (
                                  <span
                                    style={{
                                      padding: '3px 8px',
                                      borderRadius: 6,
                                      background: 'var(--surface-secondary)',
                                      color: 'var(--muted)',
                                    }}
                                  >
                                    ~{place.recommended_duration_minutes}m
                                  </span>
                                )}
                              </div>

                              {(bestTime || address) && (
                                <div style={{ fontSize: 11.5, color: 'var(--muted)', lineHeight: 1.4 }}>
                                  {bestTime && (
                                    <div>
                                      <strong style={{ color: 'var(--ink)' }}>{isMr ? 'उत्तम वेळ:' : 'Best:'}</strong> {bestTime}
                                    </div>
                                  )}
                                  {address && (
                                    <div style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                      {address}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>

                            {/* Action Footer */}
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', paddingTop: 10, borderTop: '1px solid var(--border)' }}>
                              <button
                                type="button"
                                onClick={() => handleToggleVisited(place)}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 4,
                                  padding: '5px 10px',
                                  borderRadius: 8,
                                  border: '1px solid var(--border)',
                                  background: isVisited ? '#ecfdf5' : 'var(--surface-secondary)',
                                  color: isVisited ? '#047857' : 'var(--ink)',
                                  fontSize: 12,
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                }}
                              >
                                <CheckCircle2 size={13} />
                                <span>{isVisited ? (isMr ? 'भेट दिली' : 'Visited') : isMr ? 'भेट नोंदवा' : 'Visited'}</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => handleToggleSave(place)}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 4,
                                  padding: '5px 10px',
                                  borderRadius: 8,
                                  border: '1px solid var(--border)',
                                  background: isSaved ? '#fff7ed' : 'var(--surface-secondary)',
                                  color: isSaved ? '#c2410c' : 'var(--ink)',
                                  fontSize: 12,
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                }}
                              >
                                <Bookmark size={13} />
                                <span>{isSaved ? (isMr ? 'जतन' : 'Saved') : isMr ? 'जतन करा' : 'Save'}</span>
                              </button>

                              <a
                                href={`https://www.google.com/maps/dir/?api=1&destination=${place.latitude},${place.longitude}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 4,
                                  padding: '5px 10px',
                                  borderRadius: 8,
                                  border: '1px solid var(--border)',
                                  background: 'var(--surface-secondary)',
                                  color: 'var(--ink)',
                                  fontSize: 12,
                                  fontWeight: 700,
                                  textDecoration: 'none',
                                }}
                              >
                                <Navigation size={12} />
                                <span>{isMr ? 'दिशा' : 'Map'}</span>
                              </a>

                              <Link
                                href={`/places/${place.slug || place.id}`}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 3,
                                  padding: '5px 10px',
                                  borderRadius: 8,
                                  background: 'var(--primary, #c2410c)',
                                  color: '#ffffff',
                                  fontSize: 12,
                                  fontWeight: 700,
                                  textDecoration: 'none',
                                  marginLeft: 'auto',
                                }}
                              >
                                <span>{isMr ? 'माहिती' : 'Guide'}</span>
                                <ExternalLink size={11} />
                              </Link>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {/* TAB 3: UNIFIED TRIP LOGS, MONTHLY & YEARLY TIMELINE */}
            {activeTab === 'trips' && (
              <section style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                {/* Unified Switcher: Daily Trips | Monthly Timeline | Yearly Timeline */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {[
                      { k: 'daily' as const, en: `Trip Logs (${journeys.length})`, mr: `प्रवास नोंदी (${journeys.length})` },
                      { k: 'monthly' as const, en: `Monthly Timeline (${monthlyTimeline.length})`, mr: `मासिक कालरेषा (${monthlyTimeline.length})` },
                      { k: 'yearly' as const, en: `Yearly Timeline (${yearlyTimeline.length})`, mr: `वार्षिक कालरेषा (${yearlyTimeline.length})` },
                    ].map((m) => (
                      <button
                        key={m.k}
                        type="button"
                        onClick={() => setTimelineMode(m.k)}
                        style={{
                          padding: '7px 14px',
                          borderRadius: 999,
                          border: '1px solid var(--border)',
                          background: timelineMode === m.k ? 'var(--ink)' : 'var(--card)',
                          color: timelineMode === m.k ? 'var(--bg)' : 'var(--ink)',
                          fontWeight: 700,
                          fontSize: 12.5,
                          cursor: 'pointer',
                        }}
                      >
                        {isMr ? m.mr : m.en}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 3A. DAILY TRIP LOGS */}
                {timelineMode === 'daily' && (
                  journeys.length === 0 ? (
                    <div
                      style={{
                        background: 'var(--card)',
                        border: '1px solid var(--border)',
                        borderRadius: 16,
                        padding: '36px 20px',
                        textAlign: 'center',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: 10,
                      }}
                    >
                      <Calendar size={30} color="var(--muted)" />
                      <p style={{ margin: 0, fontSize: 14, color: 'var(--muted)' }}>
                        {isMr ? 'अद्याप कोणताही प्रवास नोंदवलेला नाही.' : 'No trip logs recorded yet.'}
                      </p>
                      <button
                        type="button"
                        onClick={() => setIsCreateJourneyOpen(true)}
                        style={{
                          padding: '8px 16px',
                          borderRadius: 10,
                          border: 'none',
                          background: 'var(--primary, #c2410c)',
                          color: '#fff',
                          fontWeight: 700,
                          fontSize: 13,
                          cursor: 'pointer',
                        }}
                      >
                        {isMr ? '+ नवीन प्रवास नोंदवा' : '+ Log a Trip'}
                      </button>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                      {journeys.map((j) => (
                        <article
                          key={j.id || j.date}
                          style={{
                            background: 'var(--card)',
                            border: '1px solid var(--border)',
                            borderRadius: 16,
                            padding: '16px 20px',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            flexWrap: 'wrap',
                            gap: 12,
                          }}
                        >
                          <div>
                            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--primary, #c2410c)' }}>
                              {j.date} • {j.places.length} {isMr ? 'ठिकाणे' : 'stops'}
                              {j.totalDistanceKm ? ` • ${j.totalDistanceKm} km` : ''}
                            </div>
                            <h3 style={{ margin: '4px 0 4px', fontSize: 16, fontWeight: 800, color: 'var(--ink)' }}>
                              {j.title}
                            </h3>
                            <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                              {j.places.map((p) => (isMr && p.placeNameMr ? p.placeNameMr : p.placeName)).join(' → ')}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => setSelectedTimelineJourney(j)}
                            style={{
                              padding: '8px 14px',
                              borderRadius: 10,
                              border: '1px solid var(--border)',
                              background: 'var(--surface-secondary)',
                              color: 'var(--ink)',
                              fontWeight: 700,
                              fontSize: 13,
                              cursor: 'pointer',
                            }}
                          >
                            {isMr ? 'तपशील पहा' : 'View Stops'}
                          </button>
                        </article>
                      ))}
                    </div>
                  )
                )}

                {/* 3B. MONTHLY TIMELINE */}
                {timelineMode === 'monthly' && (
                  monthlyTimeline.length === 0 ? (
                    <div
                      style={{
                        background: 'var(--card)',
                        border: '1px solid var(--border)',
                        borderRadius: 16,
                        padding: '36px 20px',
                        textAlign: 'center',
                        color: 'var(--muted)',
                        fontSize: 14,
                      }}
                    >
                      {isMr ? 'मासिक कालरेषेसाठी अद्याप कोणतीही नोंद नाही.' : 'No monthly travel activity recorded yet.'}
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, borderLeft: '2px solid var(--border)', paddingLeft: 18 }}>
                      {monthlyTimeline.map((m) => (
                        <article
                          key={m.monthKey}
                          style={{
                            background: 'var(--card)',
                            border: '1px solid var(--border)',
                            borderRadius: 16,
                            padding: '16px 20px',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 10,
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                            <h3 style={{ margin: 0, fontSize: 16.5, fontWeight: 800, color: 'var(--ink)' }}>
                              {m.label}
                            </h3>
                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', fontSize: 12, fontWeight: 700 }}>
                              <span style={{ padding: '3px 9px', borderRadius: 999, background: 'var(--surface-secondary)', color: 'var(--ink)' }}>
                                {m.trips.length} {isMr ? 'प्रवास' : 'trips'}
                              </span>
                              <span style={{ padding: '3px 9px', borderRadius: 999, background: 'var(--surface-secondary)', color: 'var(--ink)' }}>
                                {m.places.size} {isMr ? 'ठिकाणे' : 'places'}
                              </span>
                              {m.photoCount > 0 && (
                                <span style={{ padding: '3px 9px', borderRadius: 999, background: 'var(--surface-secondary)', color: 'var(--ink)' }}>
                                  {m.photoCount} {isMr ? 'फोटो' : 'photos'}
                                </span>
                              )}
                              {m.totalDistanceKm > 0 && (
                                <span style={{ padding: '3px 9px', borderRadius: 999, background: 'var(--surface-secondary)', color: 'var(--primary, #c2410c)' }}>
                                  {m.totalDistanceKm.toFixed(1)} km
                                </span>
                              )}
                            </div>
                          </div>

                          {m.places.size > 0 && (
                            <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                              {Array.from(m.places).join(' • ')}
                            </div>
                          )}

                          {m.trips.length > 0 && (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, paddingTop: 4 }}>
                              {m.trips.map((t) => (
                                <button
                                  key={t.id || t.date}
                                  type="button"
                                  onClick={() => setSelectedTimelineJourney(t)}
                                  style={{
                                    padding: '5px 10px',
                                    borderRadius: 8,
                                    border: '1px solid var(--border)',
                                    background: 'var(--surface-secondary)',
                                    color: 'var(--ink)',
                                    fontSize: 12,
                                    fontWeight: 600,
                                    cursor: 'pointer',
                                  }}
                                >
                                  {t.date}: {t.title}
                                </button>
                              ))}
                            </div>
                          )}
                        </article>
                      ))}
                    </div>
                  )
                )}

                {/* 3C. YEARLY TIMELINE */}
                {timelineMode === 'yearly' && (
                  yearlyTimeline.length === 0 ? (
                    <div
                      style={{
                        background: 'var(--card)',
                        border: '1px solid var(--border)',
                        borderRadius: 16,
                        padding: '36px 20px',
                        textAlign: 'center',
                        color: 'var(--muted)',
                        fontSize: 14,
                      }}
                    >
                      {isMr ? 'वार्षिक कालरेषेसाठी अद्याप कोणतीही नोंद नाही.' : 'No yearly travel activity recorded yet.'}
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, borderLeft: '2px solid var(--primary, #c2410c)', paddingLeft: 18 }}>
                      {yearlyTimeline.map((y) => (
                        <article
                          key={y.year}
                          style={{
                            background: 'var(--card)',
                            border: '1px solid var(--border)',
                            borderRadius: 16,
                            padding: '18px 20px',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 10,
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                            <h3 style={{ margin: 0, fontSize: 20, fontWeight: 900, color: 'var(--ink)' }}>
                              {y.year}
                            </h3>
                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', fontSize: 12, fontWeight: 700 }}>
                              <span style={{ padding: '3px 9px', borderRadius: 999, background: 'var(--surface-secondary)', color: 'var(--ink)' }}>
                                {y.months.size} {isMr ? 'सक्रिय महिने' : 'active months'}
                              </span>
                              <span style={{ padding: '3px 9px', borderRadius: 999, background: 'var(--surface-secondary)', color: 'var(--ink)' }}>
                                {y.trips.length} {isMr ? 'प्रवास' : 'trips'}
                              </span>
                              <span style={{ padding: '3px 9px', borderRadius: 999, background: 'var(--surface-secondary)', color: 'var(--ink)' }}>
                                {y.places.size} {isMr ? 'ठिकाणे' : 'places'}
                              </span>
                              {y.photoCount > 0 && (
                                <span style={{ padding: '3px 9px', borderRadius: 999, background: 'var(--surface-secondary)', color: 'var(--ink)' }}>
                                  {y.photoCount} {isMr ? 'फोटो' : 'photos'}
                                </span>
                              )}
                              {y.totalDistanceKm > 0 && (
                                <span style={{ padding: '3px 9px', borderRadius: 999, background: 'var(--surface-secondary)', color: 'var(--primary, #c2410c)' }}>
                                  {y.totalDistanceKm.toFixed(1)} km
                                </span>
                              )}
                            </div>
                          </div>

                          <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                            <strong>{isMr ? 'महिने:' : 'Months:'}</strong> {Array.from(y.months).join(', ')}
                          </div>

                          {y.places.size > 0 && (
                            <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                              <strong>{isMr ? 'भेट दिलेली ठिकाणे:' : 'Places:'}</strong> {Array.from(y.places).join(' • ')}
                            </div>
                          )}
                        </article>
                      ))}
                    </div>
                  )
                )}
              </section>
            )}

            {/* TAB 4: PHOTOS & NOTES */}
            {activeTab === 'memories' && (
              <>
                <MyTravelMemoriesSection
                  userId={user?.uid}
                  visits={visits}
                  allPlaces={ALL_STRUCTURED_PLACES}
                  isMr={isMr}
                />
                <MyMemoriesView
                  allMemories={memories}
                  allPlaces={ALL_STRUCTURED_PLACES}
                  isMr={isMr}
                  userId={user?.uid}
                  onOpenCreateReel={() => {}}
                  onDownloadMemoryPdf={handleDownloadMemoryPdf}
                />
              </>
            )}
          </main>
        )}
      </div>

      {/* Modals */}
      <CreateJourneyModal
        isOpen={isCreateJourneyOpen}
        onClose={() => setIsCreateJourneyOpen(false)}
        onJourneyCreated={(newJ) => {
          setJourneys((prev) => [newJ, ...prev]);
          switchTab('trips');
        }}
        userId={user?.uid}
      />

      <JourneyTimelineModal
        isOpen={Boolean(selectedTimelineJourney)}
        onClose={() => setSelectedTimelineJourney(null)}
        journey={selectedTimelineJourney}
        onJourneyUpdated={(updated) => {
          setJourneys((prev) => prev.map((j) => (j.id === updated.id ? updated : j)));
        }}
        onJourneyDeleted={(delId) => {
          setJourneys((prev) => prev.filter((j) => j.id !== delId && j.date !== delId));
        }}
        onCreateReel={() => {}}
        onShare={() => {}}
        userId={user?.uid}
      />
    </div>
  );
}
