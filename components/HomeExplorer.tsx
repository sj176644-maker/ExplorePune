'use client';
/* eslint-disable @next/next/no-img-element */

import { useState, useEffect, useRef } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter, usePathname } from 'next/navigation';
import {
  Compass,
  MapPin,
  Clock,
  Ticket,
  ShieldCheck,
  Volume2,
  Bookmark,
  Camera,
  Search,
  ArrowRight,
  Sun,
  Bus,
  Mountain,
  Landmark,
  BookOpen,
  History,
  CheckCircle2,
  Utensils,
  Calendar,
  ChevronRight,
  Info,
  ExternalLink,
  X,
  TreePine,
  Building2,
  Trees,
  Navigation,
} from 'lucide-react';
import { useLanguage } from '@/lib/LanguageContext';
import HeroWatermarkAnimation from '@/components/HeroWatermarkAnimation';
import VintageFilmRollGallery, { FilmStripPlace } from '@/components/VintageFilmRollGallery';
import WeatherWidget from '@/components/WeatherWidget';
import { calculateDistanceKm } from '@/lib/publicTransit';
import { getOperatingStatus } from '@/lib/operatingHours';
import { speakPlaceName } from '@/lib/speech';
import { getSavedPlaces, toggleSavedPlace } from '@/lib/savedPlaces';
import { getStoredUserLocation, UserSavedLocation, DEFAULT_PUNE_STATIC_LOCATION } from '@/lib/userLocation';
import { useTravelPhotoTransition } from '@/components/TravelPhotoTransition';
import { openDirectionsModal } from '@/lib/navigationService';
import { suggestPlaces, SearchablePlaceItem } from '@/lib/placeSearchSuggest';
import SearchSuggestionsDropdown from '@/components/SearchSuggestionsDropdown';

// Defer non-critical modals and below-the-fold feedback until interaction/idle
const LocationPickerModal = dynamic(() => import('@/components/LocationPickerModal'), { ssr: false });
const PlacePhotoSlideshowModal = dynamic(() => import('@/components/PlacePhotoSlideshowModal'), { ssr: false });
const FeedbackSection = dynamic(() => import('@/components/FeedbackSection'), {
  ssr: false,
  loading: () => <div style={{ minHeight: '260px' }} aria-hidden="true" />,
});

const TIER_MR: Record<string, string> = {
  verified: 'तपासलेले अधिकृत तपशील',
  enriched: 'सार्वजनिक शासकीय माहिती',
  listed: 'नोंदणीकृत ठिकाण',
};

const TIER_EN: Record<string, string> = {
  verified: 'Official Verified Source',
  enriched: 'Public Heritage Record',
  listed: 'Listed Heritage Site',
};

const CATEGORY_NAMES_MR: Record<string, string> = {
  forts: 'किल्ले व गड',
  heritage: 'ऐतिहासिक वाडे',
  temples: 'प्रसिद्ध मंदिरे',
  museums: 'वस्तुसंग्रहालये',
  parks: 'उद्याने व बागा',
  nature: 'तलाव व निसर्ग',
  food: 'पुणेरी खाद्यसंस्कृती',
};

const CATEGORY_BADGES: Record<string, string> = {
  all: '/assets/explore-pune-logo.png',
  forts: '/images/places/sinhagad-fort.jpg',
  heritage: '/images/places/shaniwar-wada.jpg',
  temples: '/images/places/shreemant-dagdusheth-halwai-ganpati.jpg',
  museums: '/images/places/raja-dinkar-kelkar-museum.jpg',
  parks: '/images/places/okayama-friendship-garden.jpg',
  nature: '/images/places/khadakwasla-dam.jpg',
};

const POPULAR_SEARCHES = [
  { label: 'Sinhagad Fort', labelMr: 'सिंहगड किल्ला', query: 'Sinhagad', slug: 'sinhagad-fort' },
  { label: 'Shaniwar Wada Palace', labelMr: 'शनिवार वाडा महाल', query: 'Shaniwar Wada', slug: 'shaniwar-wada' },
  { label: 'Dagdusheth Ganpati', labelMr: 'दगडूशेठ गणपती', query: 'Dagdusheth', slug: 'shreemant-dagdusheth-halwai-ganpati' },
  { label: 'Kelkar Museum', labelMr: 'केळकर संग्रहालय', query: 'Kelkar', slug: 'raja-dinkar-kelkar-museum' },
  { label: 'Phule Wada', labelMr: 'महात्मा फुले वाडा', query: 'Phule Wada', slug: 'mahatma-phule-wada' },
  { label: 'Aga Khan Palace', labelMr: 'आगाखान पॅलेस', query: 'Aga Khan Palace', slug: 'aga-khan-palace' },
  { label: 'Pataleshwar Cave', labelMr: 'पाताळेश्वर लेणी', query: 'Pataleshwar', slug: 'pataleshwar-cave-temple' },
  { label: 'Khadakwasla Dam', labelMr: 'खडकवासला धरण', query: 'Khadakwasla', slug: 'khadakwasla-dam' },
];

export const PUNE_GEOGRAPHIC_ZONES = [
  { id: 'all', nameEn: 'All Pune Districts', nameMr: 'संपूर्ण पुणे विभाग', icon: Compass },
  { id: 'peths', nameEn: 'Historic Peths & Wadas', nameMr: 'ऐतिहासिक पेठा व वाडे', icon: Landmark },
  { id: 'deccan', nameEn: 'Deccan & Kothrud', nameMr: 'डेक्कन व कोथरूड', icon: TreePine },
  { id: 'camp', nameEn: 'Pune Camp & Cantonment', nameMr: 'पुणे कॅम्प व लष्कर', icon: Building2 },
  { id: 'koregaon', nameEn: 'Koregaon Park & Nagar Rd', nameMr: 'कोरेगाव पार्क व परिसर', icon: Trees },
  { id: 'forts', nameEn: 'Sahyadri Forts & Reservoirs', nameMr: 'सह्याद्री गड-किल्ले', icon: Mountain },
];

function getPlaceLocality(place: any, isMr: boolean): string {
  const raw = isMr && place.address_mr ? place.address_mr : place.address;
  if (raw && typeof raw === 'string') {
    const parts = raw
      .split(',')
      .map((s: string) => s.trim())
      .filter(Boolean);
    const meaningful = parts.find(
      (part: string) =>
        !/^\d+([-/\\]\d+)?$/.test(part) &&
        !/^\d+(st|nd|rd|th)\s+floor$/i.test(part)
    );
    return meaningful || parts[0] || (isMr ? 'पुणे' : 'Pune');
  }
  return isMr ? 'पुणे' : 'Pune';
}

function formatDuration(minutes?: number, isMr?: boolean): string | null {
  if (!minutes) return null;
  if (minutes < 60) return `${minutes} ${isMr ? 'मि.' : 'min'}`;
  const hrs = Math.round((minutes / 60) * 10) / 10;
  return `${hrs} ${isMr ? 'तास' : 'hrs'}`;
}

function formatTicket(place: any, isMr: boolean): string {
  if (!place) return isMr ? 'प्रवेश माहिती उपलब्ध' : 'Entry info available';
  const price = place.place_prices?.[0];
  // Case 0: Food / Not applicable for entry ticket
  if (place.fee_status === 'not_applicable') {
    const label = price?.label;
    if (label) return label;
    return isMr ? 'मेनूनुसार दर (प्रवेश शुल्क नाही)' : 'À la carte (No entry ticket)';
  }
  // Case 1: Verified Free Entry (₹0 confirmed by authoritative sources)
  if (place.fee_status === 'free' || place.entry_fee === 0) {
    return isMr ? 'मोफत प्रवेश (₹०)' : 'Free Entry (₹0)';
  }
  // Case 2: Verified Paid Entry
  if (place.fee_status === 'paid' || (typeof place.entry_fee === 'number' && place.entry_fee > 0)) {
    const amount = place.entry_fee ?? price?.amount;
    return `₹${amount}${isMr ? ' प्रति व्यक्ती' : ' per person'}`;
  }
  if (price && typeof price.amount === 'number' && price.amount > 0) {
    return `₹${price.amount}${isMr ? ' प्रति व्यक्ती' : ' per person'}`;
  }
  if (price && price.is_free && place.fee_status !== 'paid') {
    return isMr ? 'मोफत प्रवेश (₹०)' : 'Free Entry (₹0)';
  }
  // Case 3: Unknown / Not Verified - NEVER convert to ₹0
  if (place.fee_status === 'not_verified' || place.entry_fee === null) {
    return isMr ? 'प्रवेश शुल्क अधिकृतपणे पुष्टी नाही' : 'Fee info not officially confirmed';
  }
  return isMr ? 'प्रवेश माहिती उपलब्ध' : 'Entry info available';
}

interface HomeExplorerProps {
  places: any[];
  categories: any[];
  currentCat: string;
  searchTerm: string;
  page: number;
  totalPages: number;
  totalCount: number;
  masterCount?: number;
  verifiedCount?: number;
  needsReviewCount?: number;
  categoryCounts?: Record<string, number>;
  isDestinationsPage?: boolean;
  filmStripPlaces?: FilmStripPlace[];
}

export default function HomeExplorer({
  places,
  categories,
  currentCat,
  searchTerm,
  page,
  totalPages,
  totalCount,
  masterCount,
  verifiedCount,
  needsReviewCount,
  categoryCounts,
  isDestinationsPage,
  filmStripPlaces,
}: HomeExplorerProps) {
  const { isMr, t } = useLanguage();
  const pathname = usePathname();
  const router = useRouter();
  const isDestinations = Boolean(
    isDestinationsPage || (typeof pathname === 'string' && pathname.startsWith('/destinations'))
  );
  const masterTotal = masterCount || totalCount;
  const [searchInput, setSearchInput] = useState(searchTerm);
  const [suggestCatalog, setSuggestCatalog] = useState<SearchablePlaceItem[]>([]);
  const [isSuggestOpen, setIsSuggestOpen] = useState(false);
  const [suggestActiveIdx, setSuggestActiveIdx] = useState(-1);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);
  const catalogFetchStartedRef = useRef(false);
  const [showAll, setShowAll] = useState(Boolean(isDestinations || currentCat || searchTerm || page > 1));
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [savedLoc, setSavedLoc] = useState<UserSavedLocation | null>(null);
  const [isLocationModalOpen, setIsLocationModalOpen] = useState(false);
  const [sortByNearMe, setSortByNearMe] = useState(false);
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [slideshowPlace, setSlideshowPlace] = useState<any | null>(null);
  const { startTransition: startPhotoTransition } = useTravelPhotoTransition();
  const [selectedZone, setSelectedZone] = useState<string>('all');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<NodeJS.Timeout | null>(null);
  const [poppingBookmarkId, setPoppingBookmarkId] = useState<string | null>(null);

  useEffect(() => {
    const loc = getStoredUserLocation() || DEFAULT_PUNE_STATIC_LOCATION;
    setSavedLoc(loc);
    setUserCoords({ lat: loc.lat, lng: loc.lng });

    const handleLocChanged = (e: any) => {
      const updated = e.detail || getStoredUserLocation() || DEFAULT_PUNE_STATIC_LOCATION;
      if (updated) {
        setSavedLoc(updated);
        setUserCoords({ lat: updated.lat, lng: updated.lng });
      }
    };

    window.addEventListener('explore-pune-location-changed', handleLocChanged);
    return () => window.removeEventListener('explore-pune-location-changed', handleLocChanged);
  }, []);

  useEffect(() => {
    const syncSaved = () => {
      setSavedIds(getSavedPlaces().map((p) => p.id));
    };
    syncSaved();
    window.addEventListener('explore-pune-saved-changed', syncSaved);
    return () => window.removeEventListener('explore-pune-saved-changed', syncSaved);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-revealed');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08, rootMargin: '0px 0px -25px 0px' }
    );

    const targets = document.querySelectorAll('.scroll-reveal, .scroll-reveal-group');
    targets.forEach((el) => observer.observe(el));

    return () => observer.disconnect();
  }, []);

  const ensureSuggestCatalog = () => {
    if (catalogFetchStartedRef.current || suggestCatalog.length > 0) return;
    catalogFetchStartedRef.current = true;
    fetch('/api/v1/places')
      .then((r) => (r.ok ? r.json() : null))
      .then((res) => {
        if (Array.isArray(res?.data)) {
          setSuggestCatalog(res.data);
        }
      })
      .catch(() => {
        catalogFetchStartedRef.current = false;
      });
  };

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setIsSuggestOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const searchSuggestions =
    isSuggestOpen && searchInput.trim().length >= 1
      ? suggestPlaces(suggestCatalog.length > 0 ? suggestCatalog : places, searchInput, 6)
      : [];

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isSuggestOpen || searchSuggestions.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSuggestActiveIdx((prev) => (prev + 1) % searchSuggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSuggestActiveIdx((prev) => (prev <= 0 ? searchSuggestions.length - 1 : prev - 1));
    } else if (e.key === 'Escape') {
      setIsSuggestOpen(false);
      setSuggestActiveIdx(-1);
    } else if (e.key === 'Enter' && suggestActiveIdx >= 0 && searchSuggestions[suggestActiveIdx]) {
      e.preventDefault();
      const target = searchSuggestions[suggestActiveIdx];
      setIsSuggestOpen(false);
      router.push(`/places/${encodeURIComponent(target.slug)}`);
    }
  };

  const handleToggleSave = (p: any) => {
    const isCurrentlySaved = savedIds.includes(p.id);
    setPoppingBookmarkId(p.id);
    setTimeout(() => setPoppingBookmarkId(null), 300);

    toggleSavedPlace({
      id: p.id,
      slug: p.slug || p.id,
      name: p.name,
      name_mr: p.name_mr,
      image_url: p.image_url,
      category_slug: p.category_slug,
      category: p.category,
      data_tier: p.data_tier,
    });

    const placeTitle = isMr && p.name_mr ? p.name_mr : p.name;
    const msg = !isCurrentlySaved
      ? (isMr ? `✓ "${placeTitle}" आवडत्या यादीत जोडले` : `✓ Added "${placeTitle}" to your Pune collection`)
      : (isMr ? `"${placeTitle}" यादीतून काढले` : `Removed "${placeTitle}" from collection`);

    setToastMessage(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToastMessage(null);
    }, 2400);
  };

  const handleSpeak = (p: any) => {
    setSpeakingId(p.id);
    const text = isMr && p.name_mr ? p.name_mr : p.name;
    speakPlaceName(text, isMr);
    setTimeout(() => setSpeakingId(null), 2500);
  };

  const isDefaultHome = !isDestinations && !currentCat && !searchTerm && page === 1;

  // Attach distance from selected Pune locality
  const placesWithDistance = places.map((p) => {
    if (userCoords && p.latitude && p.longitude) {
      const dist = calculateDistanceKm(userCoords.lat, userCoords.lng, p.latitude, p.longitude);
      return { ...p, distanceKm: dist };
    }
    return p;
  });

  // Sort if near-me filter is enabled
  const sortedPlaces =
    sortByNearMe && userCoords
      ? [...placesWithDistance].sort(
          (a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999)
        )
      : placesWithDistance;

  const zoneFilteredPlaces =
    selectedZone === 'all'
      ? sortedPlaces
      : sortedPlaces.filter((p) => {
          const text = `${p.name} ${p.name_mr || ''} ${p.address || ''} ${p.address_mr || ''} ${p.slug} ${p.category_slug || ''}`.toLowerCase();
          if (selectedZone === 'forts') {
            return p.category_slug === 'forts' || text.includes('fort') || text.includes('किल्ला') || text.includes('dam') || text.includes('ghat');
          }
          if (selectedZone === 'peths') {
            return text.includes('peth') || text.includes('पेठ') || text.includes('wada') || text.includes('वाडा') || text.includes('mahal');
          }
          if (selectedZone === 'deccan') {
            return text.includes('deccan') || text.includes('kothrud') || text.includes('fergusson') || text.includes('vetal') || text.includes('arai') || text.includes('deshpande') || text.includes('pataleshwar');
          }
          if (selectedZone === 'camp') {
            return text.includes('camp') || text.includes('कॅम्प') || text.includes('cantonment') || text.includes('bund') || text.includes('memorial') || text.includes('shinde');
          }
          if (selectedZone === 'koregaon') {
            return text.includes('koregaon') || text.includes('aga khan') || text.includes('osho') || text.includes('yerawada') || text.includes('nagar');
          }
          return true;
        });

  const displayedPlaces =
    isDestinations || !isDefaultHome || showAll || sortByNearMe || selectedZone !== 'all'
      ? zoneFilteredPlaces
      : zoneFilteredPlaces.slice(0, 6);

  const href = (p: number) => {
    const basePath = isDestinations
      ? currentCat
        ? `/destinations/${encodeURIComponent(currentCat)}`
        : '/destinations'
      : '/';

    const params = new URLSearchParams();
    if (searchTerm) params.set('q', searchTerm);
    if (!isDestinations && currentCat) params.set('cat', currentCat);
    if (p > 1) params.set('page', String(p));

    const qs = params.toString();
    return qs ? `${basePath}?${qs}` : basePath;
  };

  return (
    <>
      {isDestinations ? (
        <section
          className="destinations-header-banner wrap"
          style={{
            padding: '28px 0 16px',
            borderBottom: '1px solid var(--line)',
            marginBottom: '20px',
          }}
        >
          {/* Breadcrumb Navigation */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              fontSize: '12.5px',
              color: 'var(--muted)',
              marginBottom: 10,
            }}
          >
            <Link href="/" style={{ color: 'var(--muted)', textDecoration: 'none' }}>
              {isMr ? 'मुख्यपृष्ठ' : 'Home'}
            </Link>
            <span style={{ opacity: 0.6 }}>/</span>
            <span style={{ color: 'var(--primary)', fontWeight: 700 }}>
              {isMr ? 'पर्यटन व ऐतिहासिक ठिकाणे' : 'Destinations'}
            </span>
            {currentCat && (
              <>
                <span style={{ opacity: 0.6 }}>/</span>
                <span style={{ color: 'var(--ink)', fontWeight: 700 }}>
                  {isMr ? (CATEGORY_NAMES_MR[currentCat] || currentCat) : currentCat.charAt(0).toUpperCase() + currentCat.slice(1)}
                </span>
              </>
            )}
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
              flexWrap: 'wrap',
              gap: 16,
            }}
          >
            <div>
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '3px 10px',
                  borderRadius: 999,
                  background: 'var(--primary-light)',
                  color: 'var(--primary)',
                  fontSize: '11px',
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                  marginBottom: 8,
                }}
              >
                <MapPin size={12} style={{ display: 'inline-block' }} />
                <span>{isMr ? 'पुणे वारसा व पर्यटन सूची' : 'Pune Tourism & Heritage Catalog'}</span>
                <span>·</span>
                <span>{totalCount || 220}+ {isMr ? 'ठिकाणे' : 'Verified Places'}</span>
              </div>
              <h1
                style={{
                  fontSize: 'clamp(24px, 3.5vw, 34px)',
                  fontWeight: 800,
                  margin: '4px 0 6px',
                  color: 'var(--ink)',
                  letterSpacing: '-0.02em',
                }}
              >
                {currentCat
                  ? (isMr ? (CATEGORY_NAMES_MR[currentCat] || currentCat) : `${currentCat.charAt(0).toUpperCase() + currentCat.slice(1)} in Pune`)
                  : (isMr ? 'पुण्यातील सर्व पर्यटन व ऐतिहासिक ठिकाणे' : 'All Pune Destinations & Landmarks')}
              </h1>
              <p style={{ margin: 0, fontSize: '13.5px', color: 'var(--muted)', maxWidth: '640px', lineHeight: 1.5 }}>
                {isMr
                  ? 'सह्याद्रीचे अजिंक्य किल्ले, पेशवेकालीन वाडे, प्रसिद्ध मंदिरे, वस्तुसंग्रहालये आणि निसर्गरम्य वाटा — अधिकृत वेळा, तिकीट दर व थेट सार्वजनिक वाहतुकीसह.'
                  : 'Complete field-verified directory to forts, Peshwa-era wadas, temples, museums, and scenic trails across Pune Metropolitan Region with live timings, fees, and bus/metro transit.'}
              </p>
            </div>

            {/* Quick Locality Selector Chip */}
            <button
              type="button"
              onClick={() => setIsLocationModalOpen(true)}
              className="chip"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                padding: '8px 14px',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--card)',
                border: '1px solid var(--line)',
                cursor: 'pointer',
                textAlign: 'left',
              }}
              title={isMr ? 'पुणे परिसर बदला' : 'Change reference locality'}
            >
              <MapPin size={16} style={{ color: 'var(--primary)', flexShrink: 0 }} />
              <div>
                <div style={{ fontSize: '10px', color: 'var(--muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {isMr ? 'संदर्भ स्थान' : 'Near Locality'}
                </div>
                <strong style={{ fontSize: '12.5px', color: 'var(--ink)' }}>
                  {savedLoc ? (isMr ? savedLoc.nameMr : savedLoc.nameEn) : (isMr ? 'मध्यवर्ती पुणे' : 'Central Pune')}
                </strong>
              </div>
            </button>
          </div>

          {/* Quick Search on Destinations */}
          <div ref={searchBoxRef} style={{ position: 'relative', marginTop: 16, maxWidth: '580px' }}>
            <form
              className="search"
              action={currentCat ? `/destinations/${encodeURIComponent(currentCat)}` : '/destinations'}
              role="search"
            >
              <input
                name="q"
                autoComplete="off"
                value={searchInput}
                onFocus={() => {
                  ensureSuggestCatalog();
                  setIsSuggestOpen(true);
                }}
                onChange={(e) => {
                  ensureSuggestCatalog();
                  setSearchInput(e.target.value);
                  setIsSuggestOpen(true);
                  setSuggestActiveIdx(-1);
                }}
                onKeyDown={handleSearchKeyDown}
                placeholder={
                  isMr
                    ? 'किल्ला, वाडा, मंदिर किंवा परिसराचे नाव शोधा...'
                    : 'Search fort, wada, temple, museum, or neighborhood...'
                }
                aria-label="Search destinations"
              />
              <button className="btn" type="submit">
                <span className="btn-icon">
                  <Search size={16} />
                </span>
                <span>{isMr ? 'शोधा' : 'Search'}</span>
              </button>
            </form>
            <SearchSuggestionsDropdown
              suggestions={searchSuggestions}
              activeIndex={suggestActiveIdx}
              isMr={isMr}
              onClose={() => setIsSuggestOpen(false)}
            />
          </div>
        </section>
      ) : (
        <>
          {/* Cinematic 35mm Destination Film-Roll Gallery below Navbar & above Field Guide Heading */}
          {filmStripPlaces && filmStripPlaces.length > 0 && (
            <VintageFilmRollGallery places={filmStripPlaces} />
          )}

          {/* Hero Section: Authoritative Heritage Guide */}
          <section className={`hero wrap${filmStripPlaces && filmStripPlaces.length > 0 ? ' hero-with-film-strip' : ''}`}>
        <div style={{ position: 'relative', zIndex: 2 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 16 }}>
            <div
              className="hero-anim-badge"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '4px 12px',
                borderRadius: '999px',
                background: 'var(--card)',
                border: '1px solid var(--line)',
                fontSize: '11.5px',
                fontWeight: 700,
                letterSpacing: '0.04em',
                color: 'var(--ink-secondary)',
                textTransform: 'uppercase',
              }}
            >
              <ShieldCheck size={13} color="#059669" />
              <span>{isMr ? 'पुणे अधिकृत वारसा सूची · २०२६' : 'Curated Pune Heritage Field Guide · 2026'}</span>
            </div>
            <div className="hero-anim-weather">
              <WeatherWidget />
            </div>
          </div>

          <h1 className="hero-anim-title">
            {isMr ? (
              <>
                एक्सप्लोर पुणे: <span className="gradient">पर्यटन स्थळे, किल्ले व वाडे</span>
              </>
            ) : (
              <>
                Explore Pune: <span className="gradient">Top Places to Visit</span>, Historic Forts & Heritage Trails
              </>
            )}
          </h1>

          <p className="lede hero-anim-desc">
            {isMr
              ? `पुण्यातील ${masterTotal} प्रेक्षणीय स्थळे, छत्रपती शिवाजी महाराजांचे अजिंक्य किल्ले, पेशवेकालीन वाडे, पवित्र मंदिरे, वेळापत्रक, तिकीट दर आणि मेट्रो व पीएमपीएमएल बस मार्गदर्शक.`
              : `Curated guide to ${masterTotal} Pune tourist places, Maratha hill forts, Peshwa-era wadas, sacred sanctuaries, opening hours, ticket fees, and Pune Metro & PMPML bus schedules.`}
          </p>

          <div ref={searchBoxRef} className="hero-anim-search" style={{ position: 'relative', maxWidth: '580px' }}>
            <form className="search" action="/" role="search">
              <input
                name="q"
                autoComplete="off"
                value={searchInput}
                onFocus={() => {
                  ensureSuggestCatalog();
                  setIsSuggestOpen(true);
                }}
                onChange={(e) => {
                  ensureSuggestCatalog();
                  setSearchInput(e.target.value);
                  setIsSuggestOpen(true);
                  setSuggestActiveIdx(-1);
                }}
                onKeyDown={handleSearchKeyDown}
                placeholder={t('hero.searchPlaceholder')}
                aria-label={t('hero.searchPlaceholder')}
              />
              {currentCat && <input type="hidden" name="cat" value={currentCat} />}
              <button className="btn" type="submit">
                <span className="btn-icon">
                  <Search size={16} />
                </span>
                <span>{t('hero.searchBtn')}</span>
              </button>
            </form>
            <SearchSuggestionsDropdown
              suggestions={searchSuggestions}
              activeIndex={suggestActiveIdx}
              isMr={isMr}
              onClose={() => setIsSuggestOpen(false)}
            />
          </div>

          {/* Quick Search Chips */}
          <div
            className="hero-anim-chips-wrap"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              flexWrap: 'wrap',
              marginTop: 12,
              fontSize: 12,
            }}
          >
            <span style={{ color: 'var(--muted)', fontWeight: 600 }}>
              {isMr ? 'वारंवार शोधलेले:' : 'Quick lookup:'}
            </span>
            {POPULAR_SEARCHES.map((item, idx) => (
              <Link
                key={item.query}
                href={`/places/${item.slug}`}
                aria-label={`Visit ${item.label} guide`}
                className="chip hero-search-chip hero-anim-chip"
                style={{
                  '--chip-i': idx,
                  padding: '3px 10px',
                  fontSize: '11.5px',
                  borderRadius: '999px',
                  background: 'var(--card)',
                  border: '1px solid var(--line)',
                  color: 'var(--ink-secondary)',
                  textDecoration: 'none',
                  fontWeight: 600,
                } as React.CSSProperties}
              >
                {isMr ? item.labelMr : item.label}
              </Link>
            ))}
          </div>

          {/* Hero Action CTAs */}
          <div className="hero-actions hero-anim-actions" style={{ marginTop: 20 }}>
            <a className="btn clay btn-explore-places" href="#explore-places">
              <span className="btn-icon">
                <Compass size={16} />
              </span>
              <span>{isMr ? 'सर्व ठिकाणे पहा' : 'Explore Heritage Places'}</span>
            </a>
            <Link
              className="btn"
              href="/experience"
              style={{
                background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
                color: '#fbbf24',
                border: '1px solid rgba(251, 191, 36, 0.45)',
              }}
            >
              <span className="btn-icon">
                <MapPin size={16} />
              </span>
              <span>{isMr ? '३डी पुणे अनुभव पहा' : 'Launch 3D Pune Explorer'}</span>
            </Link>
            <Link className="btn outline" href="/planner">
              <span className="btn-icon">
                <Calendar size={16} />
              </span>
              <span>{isMr ? 'सहल नियोजन करा' : 'Plan My Visit'}</span>
            </Link>
            <Link className="btn outline" href="/milestones">
              <span className="btn-icon">
                <CheckCircle2 size={16} />
              </span>
              <span>{isMr ? 'भ्रमंती यशोगाथा पहा' : 'Explorer Milestones'}</span>
            </Link>
          </div>

          {/* Source Transparency & Provenance Strip */}
          <div
            className="hero-anim-trust"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 20,
              flexWrap: 'wrap',
              marginTop: 22,
              paddingTop: 16,
              borderTop: '1px solid var(--line-light)',
              fontSize: '12.5px',
              color: 'var(--muted)',
              fontWeight: 600,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <ShieldCheck size={14} color="#059669" />
              <span>{isMr ? 'महाराष्ट्र पर्यटन व पुरातत्व खात्याकडून प्रमाणित' : 'Maharashtra Tourism & ASI Ground-Truth Data'}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Bus size={14} color="#059669" />
              <span>{isMr ? 'पुणे मेट्रो व PMPML थेट वेळापत्रक' : 'Integrated Pune Metro & PMPML Transit'}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Clock size={14} color="#059669" />
              <span>{isMr ? 'तपासलेले प्रवेश शुल्क आणि वेळ' : 'Verified Operating Hours & Ticket Tariffs'}</span>
            </div>
          </div>
        </div>

        {/* Animated Pune Calligraphy & Royal Crest Watermark */}
        <HeroWatermarkAnimation />
      </section>

      {/* CURATED HIGHLIGHTS: Editor's Picks */}
      <section className="wrap scroll-reveal-group" style={{ marginBottom: '36px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
          <div>
            <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--primary)' }}>
              {isMr ? 'संपादकांची निवड' : "Curator's Highlights"}
            </span>
            <h2 style={{ fontSize: '22px', margin: '2px 0 0', fontWeight: 800 }}>
              {isMr ? 'पुण्याचे चार मानाचे ऐतिहासिक स्तंभ' : 'Four Iconic Pillars of Pune Heritage'}
            </h2>
          </div>
          <Link
            href="/milestones"
            style={{ fontSize: 13, fontWeight: 700, color: 'var(--primary)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 4 }}
          >
            <span>{isMr ? 'पुणेकर यशोगाथा व पदके पहा' : 'Earn Explorer Badges & Milestones'}</span>
            <ArrowRight size={14} />
          </Link>
        </div>

        <div className="grid curator-grid">
          {/* Card 1: Sinhagad Fort */}
          <div
            className="scroll-reveal-child"
            style={{
              '--reveal-i': 0,
              background: 'var(--card)',
              border: '1px solid var(--line)',
              borderRadius: 'var(--radius-md)',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: 'var(--shadow-xs)',
            } as React.CSSProperties}
          >
            <div style={{ position: 'relative', width: '100%', aspectRatio: '16 / 9', overflow: 'hidden' }}>
              <Image
                src="/images/places/sinhagad-fort.jpg"
                alt="Sinhagad Fort"
                width={320}
                height={180}
                priority
                sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 320px"
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
              <span
                style={{
                  position: 'absolute',
                  top: 10,
                  left: 10,
                  background: 'rgba(15, 23, 42, 0.85)',
                  color: '#ffffff',
                  fontSize: '10.5px',
                  fontWeight: 700,
                  padding: '2px 8px',
                  borderRadius: 'var(--radius-sm)',
                  letterSpacing: '0.04em',
                }}
              >
                {isMr ? 'किल्ले · सह्याद्री' : 'Historic Fort · Donje'}
              </span>
            </div>
            <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0 }}>
              <div style={{ minHeight: 44, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                <strong style={{ fontSize: '15px', color: 'var(--ink)', marginBottom: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {isMr ? 'सिंहगड किल्ला (कोंढाणा)' : "Sinhagad Fort (Lion's Fort)"}
                </strong>
                <span style={{ fontSize: '12px', color: 'var(--muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {isMr ? 'सुभेदार तानाजी मालुसरे यांचा पराक्रम · १,३१२ मीटर' : 'Tanaji Malusare 1670 Battleground · 1,312m Ridge'}
                </span>
              </div>
              <p style={{ fontSize: '12.5px', color: 'var(--muted)', lineHeight: 1.45, margin: '8px 0 12px', minHeight: '38px', maxHeight: '38px', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                {isMr
                  ? 'कल्याण दरवाजा, तानाजी समाधी आणि अप्रतिम सह्याद्री निसर्ग दृश्ये.'
                  : 'Iconic Sahyadri hill fortress known for Kalyan Darwaza and panoramic valley vistas.'}
              </p>
              <div style={{ marginTop: 'auto', paddingTop: 10, borderTop: '1px solid var(--line-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, whiteSpace: 'nowrap' }}>
                <span style={{ fontSize: '11.5px', color: '#047857', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                  <ShieldCheck size={12} />
                  {isMr ? 'सकाळी ६ ते सायं ६' : '06:00 – 18:00'}
                </span>
                <Link
                  href="/places/sinhagad-fort"
                  aria-label={isMr ? 'सिंहगड माहिती — संपूर्ण इतिहास व भेट मार्गदर्शक' : 'Sinhagad Guide — View visitor details and history'}
                  style={{ fontSize: '12px', fontWeight: 700, color: 'var(--primary)', textDecoration: 'none', flexShrink: 0 }}
                >
                  {isMr ? 'सिंहगड माहिती →' : 'Sinhagad Guide →'}
                </Link>
              </div>
              <div style={{ marginTop: 8, paddingTop: 6, borderTop: '1px dashed var(--line)', display: 'flex', alignItems: 'center', gap: 5, fontSize: '11px', color: 'var(--muted)' }}>
                <Info size={11} style={{ flexShrink: 0, color: 'var(--primary)' }} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {isMr ? 'अधिकृत संदर्भ: ASI व MTDC संरक्षित स्मारक' : 'Source: ASI & MTDC Official Archives'}
                </span>
              </div>
            </div>
          </div>

          {/* Card 2: Shaniwar Wada */}
          <div
            className="scroll-reveal-child"
            style={{
              '--reveal-i': 1,
              background: 'var(--card)',
              border: '1px solid var(--line)',
              borderRadius: 'var(--radius-md)',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: 'var(--shadow-xs)',
            } as React.CSSProperties}
          >
            <div style={{ position: 'relative', width: '100%', aspectRatio: '16 / 9', overflow: 'hidden' }}>
              <Image
                src="/images/places/shaniwar-wada.jpg"
                alt="Shaniwar Wada"
                width={320}
                height={180}
                loading="lazy"
                sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 320px"
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
              <span
                style={{
                  position: 'absolute',
                  top: 10,
                  left: 10,
                  background: 'rgba(15, 23, 42, 0.85)',
                  color: '#ffffff',
                  fontSize: '10.5px',
                  fontWeight: 700,
                  padding: '2px 8px',
                  borderRadius: 'var(--radius-sm)',
                  letterSpacing: '0.04em',
                }}
              >
                {isMr ? 'वाडे · शनिवार पेठ' : 'Peshwa Seat · Shaniwar Peth'}
              </span>
            </div>
            <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0 }}>
              <div style={{ minHeight: 44, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                <strong style={{ fontSize: '15px', color: 'var(--ink)', marginBottom: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {isMr ? 'शनिवार वाडा' : 'Shaniwar Wada'}
                </strong>
                <span style={{ fontSize: '12px', color: 'var(--muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {isMr ? 'पेशवे बाजीराव पहिले · १७३२ ची भव्य तटबंदी' : 'Peshwa Baji Rao I · 1732 CE Stone Citadel'}
                </span>
              </div>
              <p style={{ fontSize: '12.5px', color: 'var(--muted)', lineHeight: 1.45, margin: '8px 0 12px', minHeight: '38px', maxHeight: '38px', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                {isMr
                  ? 'मराठा साम्राज्याची राजधानी, दिल्ली दरवाजा व १६ कमळांचा कारंजा.'
                  : 'The historic seat of the Peshwa rulers, Delhi Darwaza spikes, and Hazari Karanje.'}
              </p>
              <div style={{ marginTop: 'auto', paddingTop: 10, borderTop: '1px solid var(--line-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, whiteSpace: 'nowrap' }}>
                <span style={{ fontSize: '11.5px', color: '#047857', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                  <ShieldCheck size={12} />
                  {isMr ? 'सकाळी ९:३० ते सायं ५:३०' : '09:30 – 17:30'}
                </span>
                <Link
                  href="/places/shaniwar-wada"
                  aria-label={isMr ? 'शनिवार वाडा माहिती — संपूर्ण इतिहास व भेट मार्गदर्शक' : 'Shaniwar Wada Guide — View visitor details and history'}
                  style={{ fontSize: '12px', fontWeight: 700, color: 'var(--primary)', textDecoration: 'none', flexShrink: 0 }}
                >
                  {isMr ? 'शनिवार वाडा माहिती →' : 'Shaniwar Wada Guide →'}
                </Link>
              </div>
              <div style={{ marginTop: 8, paddingTop: 6, borderTop: '1px dashed var(--line)', display: 'flex', alignItems: 'center', gap: 5, fontSize: '11px', color: 'var(--muted)' }}>
                <Info size={11} style={{ flexShrink: 0, color: 'var(--primary)' }} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {isMr ? 'अधिकृत संदर्भ: भारतीय पुरातत्व सर्वेक्षण (ASI)' : 'Source: Archaeological Survey of India (ASI)'}
                </span>
              </div>
            </div>
          </div>

          {/* Card 3: Raja Dinkar Kelkar Museum */}
          <div
            className="scroll-reveal-child"
            style={{
              '--reveal-i': 2,
              background: 'var(--card)',
              border: '1px solid var(--line)',
              borderRadius: 'var(--radius-md)',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: 'var(--shadow-xs)',
            } as React.CSSProperties}
          >
            <div style={{ position: 'relative', width: '100%', aspectRatio: '16 / 9', overflow: 'hidden' }}>
              <Image
                src="/images/places/raja-dinkar-kelkar-museum.jpg"
                alt="Raja Dinkar Kelkar Museum"
                width={320}
                height={180}
                loading="lazy"
                sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 320px"
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
              <span
                style={{
                  position: 'absolute',
                  top: 10,
                  left: 10,
                  background: 'rgba(15, 23, 42, 0.85)',
                  color: '#ffffff',
                  fontSize: '10.5px',
                  fontWeight: 700,
                  padding: '2px 8px',
                  borderRadius: 'var(--radius-sm)',
                  letterSpacing: '0.04em',
                }}
              >
                {isMr ? 'वस्तुसंग्रहालय · शुक्रवार पेठ' : 'Museum · Shukrawar Peth'}
              </span>
            </div>
            <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0 }}>
              <div style={{ minHeight: 44, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                <strong style={{ fontSize: '15px', color: 'var(--ink)', marginBottom: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {isMr ? 'राजा दिनकर केळकर संग्रहालय' : 'Raja Dinkar Kelkar Museum'}
                </strong>
                <span style={{ fontSize: '12px', color: 'var(--muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {isMr ? '२०,०००+ ऐतिहासिक दुर्मिळ वस्तू व मस्तानी महाल' : '20,000+ Maratha Artifacts & Mastani Mahal'}
                </span>
              </div>
              <p style={{ fontSize: '12.5px', color: 'var(--muted)', lineHeight: 1.45, margin: '8px 0 12px', minHeight: '38px', maxHeight: '38px', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                {isMr
                  ? 'डॉ. दिनकर केळकर यांचा जीवनगौरव संग्रह: वाद्ये, शस्त्रे व हस्तकला.'
                  : 'Priceless single-collector treasury of 18th-century textiles, instruments, and arms.'}
              </p>
              <div style={{ marginTop: 'auto', paddingTop: 10, borderTop: '1px solid var(--line-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, whiteSpace: 'nowrap' }}>
                <span style={{ fontSize: '11.5px', color: '#047857', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                  <ShieldCheck size={12} />
                  {isMr ? 'सकाळी १० ते सायं ५:३०' : '10:00 – 17:30'}
                </span>
                <Link
                  href="/places/raja-dinkar-kelkar-museum"
                  aria-label={isMr ? 'केळकर संग्रहालय माहिती — दुर्मिळ वस्तू व भेट मार्गदर्शक' : 'Kelkar Museum Guide — View Raja Dinkar Kelkar Museum details and artifacts'}
                  style={{ fontSize: '12px', fontWeight: 700, color: 'var(--primary)', textDecoration: 'none', flexShrink: 0 }}
                >
                  {isMr ? 'केळकर संग्रहालय माहिती →' : 'Kelkar Museum Guide →'}
                </Link>
              </div>
              <div style={{ marginTop: 8, paddingTop: 6, borderTop: '1px dashed var(--line)', display: 'flex', alignItems: 'center', gap: 5, fontSize: '11px', color: 'var(--muted)' }}>
                <Info size={11} style={{ flexShrink: 0, color: 'var(--primary)' }} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {isMr ? 'अधिकृत संदर्भ: राजा केळकर म्युझियम ट्रस्ट व MTDC' : 'Source: Kelkar Museum Trust & MTDC Archives'}
                </span>
              </div>
            </div>
          </div>

          {/* Card 4: Pataleshwar Cave Temple */}
          <div
            className="scroll-reveal-child"
            style={{
              '--reveal-i': 3,
              background: 'var(--card)',
              border: '1px solid var(--line)',
              borderRadius: 'var(--radius-md)',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: 'var(--shadow-xs)',
            } as React.CSSProperties}
          >
            <div style={{ position: 'relative', width: '100%', aspectRatio: '16 / 9', overflow: 'hidden' }}>
              <Image
                src="/images/places/pataleshwar-cave-temple.jpg"
                alt="Pataleshwar Cave Temple"
                width={320}
                height={180}
                loading="lazy"
                sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 320px"
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
              <span
                style={{
                  position: 'absolute',
                  top: 10,
                  left: 10,
                  background: 'rgba(15, 23, 42, 0.85)',
                  color: '#ffffff',
                  fontSize: '10.5px',
                  fontWeight: 700,
                  padding: '2px 8px',
                  borderRadius: 'var(--radius-sm)',
                  letterSpacing: '0.04em',
                }}
              >
                {isMr ? 'प्राचीन लेणी · शिवाजीनगर' : 'Rock-Cut Shrine · Shivajinagar'}
              </span>
            </div>
            <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0 }}>
              <div style={{ minHeight: 44, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                <strong style={{ fontSize: '15px', color: 'var(--ink)', marginBottom: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {isMr ? 'पाताळेश्वर लेणी मंदिर' : 'Pataleshwar Cave Temple'}
                </strong>
                <span style={{ fontSize: '12px', color: 'var(--muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {isMr ? '८वे शतक · राष्ट्रकूटकालीन अखंड कातळात कोरलेले मंदिर' : '8th-Century Rashtrakuta Monolithic Shrine'}
                </span>
              </div>
              <p style={{ fontSize: '12.5px', color: 'var(--muted)', lineHeight: 1.45, margin: '8px 0 12px', minHeight: '38px', maxHeight: '38px', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                {isMr
                  ? 'जंगली महाराज रस्त्यावरील बेसाल्ट खडकातील वर्तुळाकार नंदी मंडप व शिवमंदिर.'
                  : 'Carved out of single basalt rock, featuring a circular Nandi pavilion on JM Road.'}
              </p>
              <div style={{ marginTop: 'auto', paddingTop: 10, borderTop: '1px solid var(--line-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, whiteSpace: 'nowrap' }}>
                <span style={{ fontSize: '11.5px', color: '#047857', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                  <ShieldCheck size={12} />
                  {isMr ? 'सकाळी ८:३० ते सायं ५:३०' : '08:30 – 17:30'}
                </span>
                <Link
                  href="/places/pataleshwar-cave-temple"
                  aria-label={isMr ? 'पाताळेश्वर लेणी माहिती — अखंड कातळातील शिवमंदिर तपशील' : 'Pataleshwar Cave Guide — View Pataleshwar Cave Temple monolithic shrine details'}
                  style={{ fontSize: '12px', fontWeight: 700, color: 'var(--primary)', textDecoration: 'none', flexShrink: 0 }}
                >
                  {isMr ? 'पाताळेश्वर लेणी माहिती →' : 'Pataleshwar Cave Guide →'}
                </Link>
              </div>
              <div style={{ marginTop: 8, paddingTop: 6, borderTop: '1px dashed var(--line)', display: 'flex', alignItems: 'center', gap: 5, fontSize: '11px', color: 'var(--muted)' }}>
                <Info size={11} style={{ flexShrink: 0, color: 'var(--primary)' }} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {isMr ? 'अधिकृत संदर्भ: ASI राष्ट्रीय संरक्षित स्मारक (८वे शतक)' : 'Source: ASI National Monument Archives (8th c.)'}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* CURATED TRAILS: Explore by Experience */}
      <section className="wrap scroll-reveal-group" style={{ marginBottom: '36px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
          <div>
            <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--primary)' }}>
              {isMr ? 'विषयवार वाटा' : 'Thematic Pune Trails'}
            </span>
            <h2 style={{ fontSize: '22px', margin: '2px 0 0', fontWeight: 800 }}>
              {isMr ? 'अभिरुचीनुसार वारसा मार्ग निवडा' : 'Explore Pune by Cultural Experience'}
            </h2>
          </div>
          <Link
            href="/planner"
            style={{ fontSize: 13, fontWeight: 700, color: 'var(--primary)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 4 }}
          >
            <span>{isMr ? 'कस्टम सहल प्लॅन करा' : 'Custom Itinerary Planner'}</span>
            <ArrowRight size={14} />
          </Link>
        </div>

        <div className="grid">
          {/* Trail 1: Forts */}
          <div
            className="trail-card scroll-reveal-child"
            style={{
              '--reveal-i': 0,
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              padding: '20px',
              background: 'var(--card)',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--line)',
              boxShadow: 'var(--shadow-xs)',
            } as React.CSSProperties}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 'var(--radius-sm)',
                  background: '#ffedd5',
                  color: '#c2410c',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Mountain size={20} />
              </div>
              <span style={{ fontSize: '11px', fontWeight: 700, color: '#9a3412', background: '#ffedd5', padding: '3px 8px', borderRadius: 'var(--radius-sm)' }}>
                {isMr ? `${categoryCounts?.forts ?? 15} गड-किल्ले` : `${categoryCounts?.forts ?? 15} Forts`}
              </span>
            </div>
            <div>
              <strong style={{ display: 'block', fontSize: '15px', color: 'var(--ink)', marginBottom: 4 }}>
                <Link
                  href="/destinations/forts"
                  style={{ color: 'inherit', textDecoration: 'none' }}
                >
                  {isMr ? 'सह्याद्रीचे अजिंक्य किल्ले' : 'Sahyadri Forts & Bastions'}
                </Link>
              </strong>
              <p style={{ margin: 0, fontSize: '12.5px', color: 'var(--muted)', lineHeight: 1.45 }}>
                {isMr ? 'सिंहगड, राजगड, तोरणा आणि लोहगड — छत्रपती शिवाजी महाराजांचा पराक्रमी वारसा.' : 'Sinhagad, Rajgad, Torna & Lohagad — historic mountain strongholds of Shivaji Maharaj.'}
              </p>
            </div>
            <Link
              href="/destinations/forts"
              style={{ marginTop: 'auto', fontSize: '12px', fontWeight: 700, color: 'var(--primary)', display: 'inline-flex', alignItems: 'center', gap: 4, textDecoration: 'none' }}
            >
              <span>{isMr ? 'किल्ले सूची पहा' : 'View Forts'}</span>
              <ChevronRight size={14} />
            </Link>
          </div>

          {/* Trail 2: Heritage Wadas */}
          <div
            className="trail-card scroll-reveal-child"
            style={{
              '--reveal-i': 1,
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              padding: '20px',
              background: 'var(--card)',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--line)',
              boxShadow: 'var(--shadow-xs)',
            } as React.CSSProperties}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 'var(--radius-sm)',
                  background: '#fae8ff',
                  color: '#86198f',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Landmark size={20} />
              </div>
              <span style={{ fontSize: '11px', fontWeight: 700, color: '#86198f', background: '#fae8ff', padding: '3px 8px', borderRadius: 'var(--radius-sm)' }}>
                {isMr ? `${categoryCounts?.heritage ?? 8} ऐतिहासिक वास्तू` : `${categoryCounts?.heritage ?? 8} Wadas & Heritage`}
              </span>
            </div>
            <div>
              <strong style={{ display: 'block', fontSize: '15px', color: 'var(--ink)', marginBottom: 4 }}>
                <Link
                  href="/destinations/heritage"
                  style={{ color: 'inherit', textDecoration: 'none' }}
                >
                  {isMr ? 'पेशवेकालीन वाडे व राजवाडे' : 'Peshwa Era Wadas & Palaces'}
                </Link>
              </strong>
              <p style={{ margin: 0, fontSize: '12.5px', color: 'var(--muted)', lineHeight: 1.45 }}>
                {isMr ? 'शनिवार वाडा, लाल महाल आणि विश्रामबाग वाडा — पेशवाईच्या वैभवशाली लाकडी वास्तू.' : 'Shaniwar Wada, Lal Mahal & Vishrambaug Wada — signature Peshwa architecture.'}
              </p>
            </div>
            <Link
              href="/destinations/heritage"
              style={{ marginTop: 'auto', fontSize: '12px', fontWeight: 700, color: 'var(--primary)', display: 'inline-flex', alignItems: 'center', gap: 4, textDecoration: 'none' }}
            >
              <span>{isMr ? 'वाडे सूची पहा' : 'View Wadas'}</span>
              <ChevronRight size={14} />
            </Link>
          </div>

          {/* Trail 3: Sacred Temples */}
          <div
            className="trail-card scroll-reveal-child"
            style={{
              '--reveal-i': 2,
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              padding: '20px',
              background: 'var(--card)',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--line)',
              boxShadow: 'var(--shadow-xs)',
            } as React.CSSProperties}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 'var(--radius-sm)',
                  background: '#fef9c3',
                  color: '#854d0e',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Sun size={20} />
              </div>
              <span style={{ fontSize: '11px', fontWeight: 700, color: '#854d0e', background: '#fef9c3', padding: '3px 8px', borderRadius: 'var(--radius-sm)' }}>
                {isMr ? `${categoryCounts?.temples ?? 10} तीर्थक्षेत्रे` : `${categoryCounts?.temples ?? 10} Shrines`}
              </span>
            </div>
            <div>
              <strong style={{ display: 'block', fontSize: '15px', color: 'var(--ink)', marginBottom: 4 }}>
                <Link
                  href="/destinations/temples"
                  style={{ color: 'inherit', textDecoration: 'none' }}
                >
                  {isMr ? 'पुण्यनगरीची पवित्र मंदिरे' : 'Sacred Sanctuaries & Temples'}
                </Link>
              </strong>
              <p style={{ margin: 0, fontSize: '12.5px', color: 'var(--muted)', lineHeight: 1.45 }}>
                {isMr ? 'दगडूशेठ हलवाई गणपती, ओंकारेश्वर, आळंदी व देहू — शतकांची वारकरी परंपरा.' : 'Dagdusheth Ganpati, Omkareshwar, Alandi & Dehu — centuries of spiritual devotion.'}
              </p>
            </div>
            <Link
              href="/destinations/temples"
              style={{ marginTop: 'auto', fontSize: '12px', fontWeight: 700, color: 'var(--primary)', display: 'inline-flex', alignItems: 'center', gap: 4, textDecoration: 'none' }}
            >
              <span>{isMr ? 'मंदिरे सूची पहा' : 'View Temples'}</span>
              <ChevronRight size={14} />
            </Link>
          </div>

          {/* Trail 4: Museums & Reformers */}
          <div
            className="trail-card scroll-reveal-child"
            style={{
              '--reveal-i': 3,
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              padding: '20px',
              background: 'var(--card)',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--line)',
              boxShadow: 'var(--shadow-xs)',
            } as React.CSSProperties}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 'var(--radius-sm)',
                  background: '#e0f2fe',
                  color: '#0369a1',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <BookOpen size={20} />
              </div>
              <span style={{ fontSize: '11px', fontWeight: 700, color: '#0369a1', background: '#e0f2fe', padding: '3px 8px', borderRadius: 'var(--radius-sm)' }}>
                {isMr ? `${categoryCounts?.museums ?? 7} वस्तुसंग्रहालये` : `${categoryCounts?.museums ?? 7} Museums`}
              </span>
            </div>
            <div>
              <strong style={{ display: 'block', fontSize: '15px', color: 'var(--ink)', marginBottom: 4 }}>
                <Link
                  href="/destinations/museums"
                  style={{ color: 'inherit', textDecoration: 'none' }}
                >
                  {isMr ? 'सुधारक व वस्तुसंग्रहालये' : 'Museums & Social Reformers'}
                </Link>
              </strong>
              <p style={{ margin: 0, fontSize: '12.5px', color: 'var(--muted)', lineHeight: 1.45 }}>
                {isMr ? 'महात्मा फुले वाडा, राजा दिनकर केळकर व आगाखान पॅलेस — समाजक्रांतीचे साक्षिदार.' : 'Phule Wada, Kelkar Museum & Aga Khan Palace — freedom struggle & social equity.'}
              </p>
            </div>
            <Link
              href="/destinations/museums"
              style={{ marginTop: 'auto', fontSize: '12px', fontWeight: 700, color: 'var(--primary)', display: 'inline-flex', alignItems: 'center', gap: 4, textDecoration: 'none' }}
            >
              <span>{isMr ? 'संग्रहालये पहा' : 'View Museums'}</span>
              <ChevronRight size={14} />
            </Link>
          </div>

          {/* Trail 5: Nature & Lakes */}
          <div
            className="trail-card scroll-reveal-child"
            style={{
              '--reveal-i': 4,
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              padding: '20px',
              background: 'var(--card)',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--line)',
              boxShadow: 'var(--shadow-xs)',
            } as React.CSSProperties}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 'var(--radius-sm)',
                  background: '#d1fae5',
                  color: '#065f46',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Compass size={20} />
              </div>
              <span style={{ fontSize: '11px', fontWeight: 700, color: '#065f46', background: '#d1fae5', padding: '3px 8px', borderRadius: 'var(--radius-sm)' }}>
                {isMr ? `${categoryCounts?.nature ?? 6} निसर्गस्थळे` : `${categoryCounts?.nature ?? 6} Nature Sites`}
              </span>
            </div>
            <div>
              <strong style={{ display: 'block', fontSize: '15px', color: 'var(--ink)', marginBottom: 4 }}>
                <Link
                  href="/destinations/nature"
                  style={{ color: 'inherit', textDecoration: 'none' }}
                >
                  {isMr ? 'निसर्गरम्य तलाव व उद्याने' : 'Sahyadri Lakes & Serene Parks'}
                </Link>
              </strong>
              <p style={{ margin: 0, fontSize: '12.5px', color: 'var(--muted)', lineHeight: 1.45 }}>
                {isMr ? 'खडकवासला धरण, ओकायामा गार्डन व पाषाण तलाव — शांत व निसर्गरम्य वाटा.' : 'Khadakwasla Dam, Okayama Friendship Garden & Pashan Lake — tranquil waters.'}
              </p>
            </div>
            <Link
              href="/destinations/nature"
              style={{ marginTop: 'auto', fontSize: '12px', fontWeight: 700, color: 'var(--primary)', display: 'inline-flex', alignItems: 'center', gap: 4, textDecoration: 'none' }}
            >
              <span>{isMr ? 'निसर्गस्थळे पहा' : 'View Nature'}</span>
              <ChevronRight size={14} />
            </Link>
          </div>

          {/* Trail 6: Traditional Gastronomy */}
          <div
            className="trail-card scroll-reveal-child"
            style={{
              '--reveal-i': 5,
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              padding: '20px',
              background: 'var(--card)',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--line)',
              boxShadow: 'var(--shadow-xs)',
            } as React.CSSProperties}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 'var(--radius-sm)',
                  background: '#fee2e2',
                  color: '#991b1b',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Utensils size={20} />
              </div>
              <span style={{ fontSize: '11px', fontWeight: 700, color: '#991b1b', background: '#fee2e2', padding: '3px 8px', borderRadius: 'var(--radius-sm)' }}>
                {isMr ? 'पुणेरी चव' : 'Gastronomy'}
              </span>
            </div>
            <div>
              <strong style={{ display: 'block', fontSize: '15px', color: 'var(--ink)', marginBottom: 4 }}>
                <Link
                  href="/destinations/food"
                  style={{ color: 'inherit', textDecoration: 'none' }}
                >
                  {isMr ? 'पुणेरी खाद्यसंस्कृती' : 'Punekar Food & Culinary Heritage'}
                </Link>
              </strong>
              <p style={{ margin: 0, fontSize: '12.5px', color: 'var(--muted)', lineHeight: 1.45 }}>
                {isMr ? 'काटाकिर्र मिसळ, चितळे बाकरवडी, सुजाता मस्तानी आणि वैशालीचा चविष्ट वारसा.' : 'Authentic Puneri misal, Chitale Bakarwadi, Sujata Mastani & FC Road institutions.'}
              </p>
            </div>
            <Link
              href="/destinations/food"
              style={{ marginTop: 'auto', fontSize: '12px', fontWeight: 700, color: 'var(--primary)', display: 'inline-flex', alignItems: 'center', gap: 4, textDecoration: 'none' }}
            >
              <span>{isMr ? 'खाद्यसंस्कृती पहा' : 'Explore Food'}</span>
              <ChevronRight size={14} />
            </Link>
          </div>
        </div>
      </section>

      {/* PLAN BY TIME: Duration Planning Matrix */}
      <section className="wrap scroll-reveal" style={{ marginBottom: '36px' }}>
        <div
          style={{
            background: 'var(--card)',
            border: '1px solid var(--line)',
            borderRadius: 'var(--radius-md)',
            padding: '24px',
            boxShadow: 'var(--shadow-xs)',
          }}
        >
          <div style={{ marginBottom: 18 }}>
            <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--primary)' }}>
              {isMr ? 'वेळेनुसार सहल' : 'Plan by Available Time'}
            </span>
            <h3 style={{ fontSize: '20px', margin: '2px 0 0', fontWeight: 800 }}>
              {isMr ? 'तुमच्याकडे उपलब्ध वेळेनुसार आदर्श मार्ग' : 'Smart Routing for Every Schedule'}
            </h3>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
              gap: '16px',
            }}
          >
            {/* 2 Hours */}
            <div style={{ padding: '16px', borderRadius: 'var(--radius-sm)', background: 'var(--card)', border: '1px solid var(--line)' }}>
              <span style={{ fontSize: '11px', fontWeight: 800, color: 'var(--accent)', textTransform: 'uppercase' }}>
                {isMr ? '२ तास' : '2 Hours'}
              </span>
              <strong style={{ display: 'block', fontSize: '14px', color: 'var(--ink)', margin: '4px 0 2px' }}>
                {isMr ? 'पेठांमधील पदभ्रमण' : 'Old City Peth Heritage Walk'}
              </strong>
              <p style={{ margin: 0, fontSize: '12px', color: 'var(--muted)', lineHeight: 1.4 }}>
                {isMr ? 'शनिवार वाडा → लाल महाल → कसबा गणपती पायी फेरी.' : 'Shaniwar Wada → Lal Mahal → Kasba Ganpati walking loop.'}
              </p>
            </div>

            {/* Half Day */}
            <div style={{ padding: '16px', borderRadius: 'var(--radius-sm)', background: 'var(--card)', border: '1px solid var(--line)' }}>
              <span style={{ fontSize: '11px', fontWeight: 800, color: 'var(--clay)', textTransform: 'uppercase' }}>
                {isMr ? 'अर्धा दिवस (४–५ तास)' : 'Half Day (4–5 Hours)'}
              </span>
              <strong style={{ display: 'block', fontSize: '14px', color: 'var(--ink)', margin: '4px 0 2px' }}>
                {isMr ? 'सह्याद्री गडभ्रमण' : 'The Citadel Excursion'}
              </strong>
              <p style={{ margin: 0, fontSize: '12px', color: 'var(--muted)', lineHeight: 1.4 }}>
                {isMr ? 'सिंहगड किल्ला सकाळची चढाई आणि डोणजे पायथा पिठलं भाकरी.' : 'Sinhagad dawn ascent, Tanaji memorial & Donje ghat food.'}
              </p>
            </div>

            {/* Full Day */}
            <div style={{ padding: '16px', borderRadius: 'var(--radius-sm)', background: 'var(--card)', border: '1px solid var(--line)' }}>
              <span style={{ fontSize: '11px', fontWeight: 800, color: 'var(--primary)', textTransform: 'uppercase' }}>
                {isMr ? 'पूर्ण दिवस (८ तास)' : 'Full Day (8 Hours)'}
              </span>
              <strong style={{ display: 'block', fontSize: '14px', color: 'var(--ink)', margin: '4px 0 2px' }}>
                {isMr ? 'पुणे महापरिक्रमा' : 'Grand Pune Circuit'}
              </strong>
              <p style={{ margin: 0, fontSize: '12px', color: 'var(--muted)', lineHeight: 1.4 }}>
                {isMr ? 'शनिवार वाडा + केळकर संग्रहालय + खडकवासला सूर्यास्त.' : 'Shaniwar Wada + Kelkar Museum + Khadakwasla sunset.'}
              </p>
            </div>

            {/* Weekend */}
            <div style={{ padding: '16px', borderRadius: 'var(--radius-sm)', background: 'var(--card)', border: '1px solid var(--line)' }}>
              <span style={{ fontSize: '11px', fontWeight: 800, color: '#a855f7', textTransform: 'uppercase' }}>
                {isMr ? '२ दिवसांची सहल' : 'Weekend (2 Days)'}
              </span>
              <strong style={{ display: 'block', fontSize: '14px', color: 'var(--ink)', margin: '4px 0 2px' }}>
                {isMr ? 'सह्याद्री व वारकरी पट्टा' : 'Deep Sahyadri & Temple Trail'}
              </strong>
              <p style={{ margin: 0, fontSize: '12px', color: 'var(--muted)', lineHeight: 1.4 }}>
                {isMr ? 'राजगड किंवा तोरणा ट्रेक + आळंदी आणि देहू तीर्थक्षेत्र.' : 'Rajgad/Torna trek + Alandi & Dehu spiritual heritage.'}
              </p>
            </div>
          </div>
        </div>
      </section>
        </>
      )}

      {/* MAIN CATALOGUE: Fact-Rich Places Grid */}
      <div className="wrap scroll-reveal" id="explore-places">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--primary)' }}>
                {isMr ? 'प्रमाणित ठिकाणे' : 'Verified Directory'}
              </span>
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: 600,
                  color: 'var(--muted)',
                  background: 'rgba(2, 132, 199, 0.08)',
                  padding: '2px 8px',
                  borderRadius: 999,
                  border: '1px solid rgba(2, 132, 199, 0.2)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <Calendar size={11} style={{ color: 'var(--primary)' }} />
                {isMr ? 'अद्ययावत: नोव्हेंबर २०२६' : 'Updated: November 2026'}
              </span>
            </div>
            <h2 style={{ fontSize: '22px', margin: '2px 0 0', fontWeight: 800 }}>
              {isMr ? 'पुण्यातील सर्व ऐतिहासिक व प्रेक्षणीय स्थळे' : 'The Complete Pune Landmark Directory'}
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: '12.5px', color: 'var(--muted)' }}>
              {isMr
                ? 'माहिती पडताळणी: भारतीय पुरातत्व सर्वेक्षण (ASI), महाराष्ट्र पर्यटन विकास महामंडळ (MTDC) व पीएमपीएमएल.'
                : 'How we verify data: Field-verified with Archaeological Survey of India (ASI), MTDC, and official municipal transit portals.'}
            </p>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <span
                style={{
                  background: 'rgba(5, 220, 105, 0.1)',
                  color: '#059669',
                  border: '1px solid rgba(5, 220, 105, 0.25)',
                  borderRadius: 999,
                  padding: '3px 10px',
                  fontSize: '12px',
                  fontWeight: 700,
                }}
              >
                ✓ {isMr ? `${masterTotal} प्रकाशित` : `${masterTotal} Published`}
              </span>
              <span
                style={{
                  background: 'rgba(2, 132, 199, 0.1)',
                  color: '#0284c7',
                  border: '1px solid rgba(2, 132, 199, 0.25)',
                  borderRadius: 999,
                  padding: '3px 10px',
                  fontSize: '12px',
                  fontWeight: 700,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <ShieldCheck size={13} />
                <span>{isMr ? `${verifiedCount ?? masterTotal} स्रोत-पडताळलेली` : `${verifiedCount ?? masterTotal} Source-Verified`}</span>
              </span>
              <span
                style={{
                  background: 'rgba(100, 116, 139, 0.1)',
                  color: 'var(--muted)',
                  border: '1px solid rgba(100, 116, 139, 0.2)',
                  borderRadius: 999,
                  padding: '3px 8px',
                  fontSize: '11.5px',
                  fontWeight: 600,
                }}
              >
                {isMr ? `${needsReviewCount ?? 0} पुनरावलोकनाधीन` : `${needsReviewCount ?? 0} Needs Review`}
              </span>
            </div>
            {totalCount > 0 && (
              <span style={{ color: 'var(--muted)', fontSize: '12.5px', fontWeight: 600 }}>
                {isMr
                  ? (searchTerm || currentCat ? `शोध निकाल: ${totalCount} ठिकाणे` : `एकूण ${totalCount} पैकी दर्शविलेले`)
                  : (searchTerm || currentCat ? `Filtered: ${totalCount} places match` : `Showing all ${totalCount} verified places`)}
              </span>
            )}
          </div>
        </div>

        {/* Circular Category Badge Navigation with Native Smooth Scrolling (Requirement 4) */}
        <nav
          className="chips category-nav-scroll"
          aria-label="Categories"
          style={{
            display: 'flex',
            gap: 10,
            flexWrap: 'wrap',
            alignItems: 'center',
            marginBottom: 20,
          }}
        >
          {/* Active Pune Locality Selector Button */}
          <button
            type="button"
            onClick={() => setIsLocationModalOpen(true)}
            className="chip"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '6px 14px',
              borderRadius: '999px',
              cursor: 'pointer',
              background: savedLoc ? '#ecfdf5' : 'var(--card)',
              color: savedLoc ? '#065f46' : 'var(--ink)',
              border: savedLoc ? '1.5px solid #10b981' : '1px solid var(--line)',
              fontWeight: 700,
              fontSize: '13px',
              transition: 'all 0.15s ease',
            }}
            title={isMr ? 'पुणे परिसर निवडा किंवा बदला' : 'Select or change Pune locality'}
          >
            <MapPin size={14} color={savedLoc ? '#059669' : 'currentColor'} />
            <span>
              {savedLoc
                ? isMr
                  ? `${savedLoc.nameMr} (बदला)`
                  : `${savedLoc.nameEn} (Change)`
                : isMr
                ? 'पुणे परिसर निवडा'
                : 'Select Pune Locality'}
            </span>
          </button>

          <Link
            className="chip"
            href={isDestinations ? "/destinations" : "/"}
            aria-current={!currentCat && !sortByNearMe}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '6px 14px',
              borderRadius: '999px',
            }}
          >
            <Image
              src="/assets/explore-pune-logo.png"
              alt=""
              width={22}
              height={22}
              loading="lazy"
              decoding="async"
              className="cat-badge-img"
            />
            <span>{isMr ? 'सर्व ठिकाणे' : 'All Places'}</span>
          </Link>

          {/* Verified Free Entry Filter (₹0 Only) */}
          <Link
            className="chip"
            href="/destinations/free"
            aria-label="Filter by verified free entry places"
            aria-current={currentCat === 'free'}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '6px 14px',
              borderRadius: '999px',
              fontWeight: currentCat === 'free' ? 700 : 500,
            }}
          >
            <Ticket size={14} style={{ display: 'inline-block' }} />
            <span>{isMr ? 'मोफत प्रवेश (₹०)' : 'Free Entry (₹0)'}</span>
          </Link>

          {categories.map((c) => {
            const badgeImg = CATEGORY_BADGES[c.slug] || '/images/places/shaniwar-wada.jpg';
            const displayName = isMr ? (CATEGORY_NAMES_MR[c.slug] || c.name) : c.name;
            return (
              <Link
                key={c.slug}
                className="chip"
                href={`/destinations/${c.slug}`}
                aria-label={`Explore ${displayName} category`}
                aria-current={currentCat === c.slug}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '6px 14px',
                  borderRadius: '999px',
                }}
              >
                <Image
                  src={badgeImg}
                  alt=""
                  width={22}
                  height={22}
                  loading="lazy"
                  decoding="async"
                  className="cat-badge-img"
                />
                <span>{displayName}</span>
              </Link>
            );
          })}
        </nav>

        {/* Locality Proximity Banner */}
        {sortByNearMe && userCoords && (
          <div
            style={{
              background: '#ecfdf5',
              border: '1px solid #10b981',
              borderRadius: 'var(--radius-md)',
              padding: '12px 18px',
              marginBottom: '24px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 12,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                color: '#065f46',
                fontSize: 13.5,
                fontWeight: 600,
              }}
            >
              <MapPin size={16} />
              <span>
                {isMr
                  ? `निवडलेल्या स्थानावरून (${savedLoc ? savedLoc.nameMr : 'मध्यवर्ती पुणे'}) अंतराच्या क्रमाने मांडलेली ठिकाणे`
                  : `Attractions sorted by proximity to ${savedLoc ? savedLoc.nameEn : 'Central Pune'}`}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSortByNearMe(false)}
              className="chip"
              style={{
                fontSize: 12,
                padding: '4px 12px',
                cursor: 'pointer',
                background: 'var(--card)',
                border: '1px solid #10b981',
                color: '#065f46',
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
              }}
            >
              <X size={12} />
              <span>{isMr ? 'मूळ क्रम दाखवा' : 'Reset to default order'}</span>
            </button>
          </div>
        )}

        {/* Places Grid */}
        {places.length === 0 ? (
          <div className="panel" style={{ textAlign: 'center', padding: '48px 24px', margin: '24px 0' }}>
            <Search size={36} color="var(--muted)" style={{ margin: '0 auto 12px' }} />
            <p style={{ fontSize: '16px', color: 'var(--muted)', margin: '0 0 16px' }}>
              {t('hero.noPlaces')}
            </p>
            <Link href="/" className="btn outline">
              {t('hero.resetFilters')}
            </Link>
          </div>
        ) : (
          <>
            {/* Scroll-Driven Pune Regional Explorer Navigation (Requirement 4) */}
            <div style={{ marginBottom: 20 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, flexWrap: 'wrap', gap: 6 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink-secondary)', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Compass size={14} style={{ display: 'inline-block' }} />
                  <span>{isMr ? 'पुणे ऐतिहासिक व भौगोलिक विभाग:' : 'Explore by Pune Heritage Zone:'}</span>
                </div>
                {selectedZone !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setSelectedZone('all')}
                    style={{ fontSize: 12, color: '#047857', background: 'none', border: 'none', cursor: 'pointer', fontWeight: 600, textDecoration: 'underline' }}
                  >
                    {isMr ? 'सर्व विभाग दाखवा' : 'Show All Zones'}
                  </button>
                )}
              </div>
              <div
                style={{
                  display: 'flex',
                  gap: 8,
                  overflowX: 'auto',
                  paddingBottom: 6,
                  scrollbarWidth: 'none',
                }}
              >
                {PUNE_GEOGRAPHIC_ZONES.map((zone) => {
                  const isSelected = selectedZone === zone.id;
                  const ZoneIcon = zone.icon;
                  return (
                    <button
                      key={zone.id}
                      type="button"
                      onClick={() => setSelectedZone(zone.id)}
                      className="chip"
                      style={{
                        flexShrink: 0,
                        fontSize: 12.5,
                        fontWeight: isSelected ? 800 : 600,
                        padding: '6px 14px',
                        borderRadius: 999,
                        background: isSelected ? '#047857' : '#ffffff',
                        color: isSelected ? '#ffffff' : 'var(--ink)',
                        border: isSelected ? '1px solid #047857' : '1px solid var(--line)',
                        boxShadow: isSelected ? '0 2px 8px rgba(4, 220, 87, 0.25)' : 'none',
                        cursor: 'pointer',
                        transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      <ZoneIcon size={13} style={{ flexShrink: 0 }} />
                      <span>{isMr ? zone.nameMr : zone.nameEn}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid">
              {displayedPlaces.map((p, idx) => {
                const catObj = p.place_categories?.[0] || { name: p.category_slug || 'Spot' };
                const catDisplayName = isMr ? (CATEGORY_NAMES_MR[p.category_slug || ''] || catObj.name) : catObj.name;
                const tierLabel = isMr ? (TIER_MR[p.data_tier] || 'तपासलेले') : (TIER_EN[p.data_tier] || 'Verified');
                const price = p.place_prices?.[0];
                const badgeImg = CATEGORY_BADGES[p.category_slug || ''] || '/images/places/shaniwar-wada.jpg';
                const opStatus = getOperatingStatus(p);
                const isSaved = savedIds.includes(p.id);
                const locality = getPlaceLocality(p, isMr);
                const durationLabel = formatDuration(p.recommended_duration_minutes, isMr);
                const ticketLabel = formatTicket(p, isMr);

                return (
                  <article
                    key={p.id}
                    className={`card place-card-interactive ${idx > 5 ? 'card-deferred' : ''}`}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      '--card-i': Math.min(idx, 5),
                    } as React.CSSProperties}
                  >
                    {/* Landmark Photo Banner with Tactile Stack & Shared Element Flight Transition */}
                    <div
                      className="card-media"
                      style={{ position: 'relative', overflow: 'hidden' }}
                    >
                      <Link
                        href={`/places/${p.slug}`}
                        aria-label={`View photo of ${p.name}`}
                        style={{ display: 'block', width: '100%', height: '100%' }}
                        title={isMr ? `${p.name_mr || p.name} माहिती व थेट छायाचित्र स्लाइडशो` : `View ${p.name} details & automatic slideshow`}
                        onClick={(e) => {
                          if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                          const imgEl = e.currentTarget.querySelector('.place-card-img-zoom') as HTMLElement;
                          if (imgEl) {
                            e.preventDefault();
                            startPhotoTransition({
                              src: p.image_url || badgeImg,
                              alt: p.name,
                              element: imgEl,
                              targetHref: `/places/${p.slug}`,
                              slug: p.slug,
                            });
                          }
                        }}
                      >
                        {/* 3-Photo Tactile Print Stack (Requirement 7) */}
                        <div className="travel-photo-stack">
                          <div className="travel-photo-stack-layer travel-photo-stack-layer-2" />
                          <div className="travel-photo-stack-layer travel-photo-stack-layer-1" />
                          <div className="travel-photo-stack-main" style={{ position: 'relative', width: '100%', aspectRatio: '16 / 10' }}>
                            <Image
                              src={p.image_url || badgeImg}
                              alt={isMr ? (p.name_mr || p.name) : p.name}
                              width={360}
                              height={225}
                              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 360px"
                              loading={idx < 2 && page === 1 ? 'eager' : 'lazy'}
                              priority={idx === 0 && page === 1}
                              className="place-card-img-zoom"
                              style={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover' }}
                            />
                          </div>
                        </div>

                        {/* Interactive Slideshow Indicator Badge */}
                        <div
                          style={{
                            position: 'absolute',
                            bottom: 8,
                            left: 8,
                            zIndex: 5,
                            background: 'rgba(15, 23, 42, 0.85)',
                            backdropFilter: 'blur(6px)',
                            color: '#ffffff',
                            fontSize: '11px',
                            fontWeight: 700,
                            padding: '3px 8px',
                            borderRadius: 'var(--radius-sm)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                            border: '1px solid rgba(255, 255, 255, 0.2)',
                            boxShadow: '0 2px 6px rgba(0,0,0,0.3)',
                          }}
                        >
                          <Camera size={12} />
                          <span>{isMr ? `${p.name_mr || p.name} फोटो` : `${p.name.split(' (')[0].split(' & ')[0]} Photos`}</span>
                        </div>
                      </Link>

                      {/* Native Audio Pronunciation Tool */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          handleSpeak(p);
                        }}
                        className={`card-action-btn card-action-sound ${speakingId === p.id ? 'active-speaking' : ''}`}
                        style={{ position: 'absolute', top: 10, left: 10, zIndex: 10 }}
                        title={isMr ? `${p.name_mr || p.name} चा पुणेरी उच्चार ऐका` : `Listen native pronunciation of ${p.name}`}
                        aria-label={isMr ? `${p.name_mr || p.name} चा पुणेरी उच्चार ऐका` : `Listen pronunciation of ${p.name}`}
                      >
                        <Volume2
                          size={16}
                          strokeWidth={2.2}
                          color={speakingId === p.id ? '#059669' : 'currentColor'}
                          aria-hidden="true"
                        />
                      </button>

                      {/* Bookmark Tool (Requirement 14) */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          handleToggleSave(p);
                        }}
                        className={`card-action-btn card-action-bookmark ${isSaved ? 'active-saved' : ''} ${poppingBookmarkId === p.id ? 'bookmark-btn-pop' : ''}`}
                        style={{ position: 'absolute', top: 10, right: 10, zIndex: 10 }}
                        title={isSaved ? (isMr ? 'आवडत्या यादीतून काढा' : 'Remove from Wishlist') : (isMr ? 'आवडत्या यादीत जोडा' : 'Save to Wishlist')}
                        aria-label={isSaved
                          ? (isMr ? `${p.name_mr || p.name} आवडत्या यादीतून काढा` : `Remove ${p.name} from saved places`)
                          : (isMr ? `${p.name_mr || p.name} आवडत्या यादीत जोडा` : `Save ${p.name} to wishlist`)}
                      >
                        <Bookmark
                          size={16}
                          strokeWidth={2.2}
                          fill={isSaved ? '#e11d48' : 'none'}
                          color={isSaved ? '#e11d48' : 'currentColor'}
                          aria-hidden="true"
                        />
                      </button>
                    </div>

                    {/* Card Body Wrapper for consistent padding and flex layout */}
                    <div className="card-body" style={{ padding: '16px 18px 14px', display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0 }}>
                    {/* Metadata Row: Category · Locality & Distance */}
                    <div className="card-top" style={{ minHeight: 26, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, width: '100%' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, flex: '1 1 auto' }}>
                        <span className="cat" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '200px' }} title={`${catDisplayName} · ${locality}`}>
                          {catDisplayName} · {locality}
                        </span>
                      </div>
                      <div style={{ display: 'flex', gap: 4, alignItems: 'center', flexShrink: 0 }}>
                        {p.distanceKm !== undefined && (
                          <span
                            className="tier"
                            style={{
                              background: '#ecfdf5',
                              color: '#065f46',
                              borderColor: '#10b981',
                              fontWeight: 700,
                              fontSize: '10.5px',
                              padding: '2px 6px',
                              whiteSpace: 'nowrap',
                              flexShrink: 0,
                            }}
                          >
                            {p.distanceKm} {isMr ? 'किमी' : 'km'}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Landmark Title */}
                    <div
                      style={{
                        minHeight: 52,
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'flex-start',
                        minWidth: 0,
                        margin: '2px 0 4px',
                      }}
                    >
                      <Link
                        href={`/places/${p.slug}`}
                        aria-label={`Explore ${p.name} travel guide`}
                        style={{ textDecoration: 'none', color: 'inherit' }}
                      >
                        <h2
                          style={{
                            fontSize: isMr ? '17px' : '16.5px',
                            fontFamily: isMr ? 'var(--deva)' : 'inherit',
                            margin: '0 0 2px',
                            lineHeight: 1.25,
                            display: '-webkit-box',
                            WebkitLineClamp: 2,
                            WebkitBoxOrient: 'vertical',
                            overflow: 'hidden',
                            wordBreak: 'normal',
                            overflowWrap: 'break-word',
                            color: 'var(--ink)',
                          }}
                        >
                          {isMr && p.name_mr
                            ? p.name_mr
                            : p.name.length > 45
                            ? p.name.split(' (')[0].split(' & ')[0]
                            : p.name}
                        </h2>
                      </Link>
                      <div
                        style={{
                          fontSize: '12px',
                          color: 'var(--muted)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          height: 16,
                        }}
                      >
                        {isMr ? p.name : p.name_mr}
                      </div>
                    </div>

                    {/* Editorial Description */}
                    <p
                      style={{
                        fontSize: '13px',
                        color: 'var(--muted)',
                        lineHeight: 1.45,
                        margin: '0 0 8px',
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                        minHeight: '38px',
                        maxHeight: '38px',
                        wordBreak: 'normal',
                        overflowWrap: 'break-word',
                        fontFamily: isMr ? 'var(--deva)' : 'inherit',
                      }}
                      title={(isMr ? (p.description_mr || p.description) : p.description) || ''}
                    >
                      {(isMr ? (p.description_mr || p.description) : p.description) ||
                        (isMr ? 'पुण्यातील हे प्रेक्षणीय ठिकाण पाहण्यासारखे आहे.' : 'A wonderful landmark to explore in Pune.')}
                    </p>

                    {/* Operational Details Row: Hours & Visit Duration */}
                    <div style={{ marginTop: 'auto', minHeight: 26, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, minWidth: 0 }}>
                      <span className={`status-badge ${opStatus.badgeClass}`} style={{ minWidth: 0, maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        <span
                          style={{
                            width: 6,
                            height: 6,
                            borderRadius: '50%',
                            background: opStatus.isOpen ? '#059669' : '#dc2626',
                            display: 'inline-block',
                            flexShrink: 0,
                          }}
                        />
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {isMr ? opStatus.statusTextMr : opStatus.statusTextEn}
                        </span>
                      </span>
                      {durationLabel && (
                        <span style={{ fontSize: '11px', color: 'var(--muted)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0, whiteSpace: 'nowrap' }}>
                          <Clock size={11} style={{ flexShrink: 0 }} />
                          <span>{durationLabel}</span>
                        </span>
                      )}
                    </div>
                    </div>{/* end .card-body */}

                    {/* Entry Fee & Provenance Footer */}
                    <div
                      style={{
                        marginTop: 'auto',
                        padding: '12px 18px 16px',
                        borderTop: '1px solid var(--line)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 10,
                        flexWrap: 'wrap',
                        minHeight: 58,
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          minWidth: 0,
                          flex: '1 1 auto',
                          marginRight: 4,
                        }}
                      >
                        <span
                          style={{
                            fontSize: '12.5px',
                            fontWeight: 700,
                            color: 'var(--clay)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                            whiteSpace: 'nowrap',
                          }}
                          title={ticketLabel}
                        >
                          <Ticket size={13} style={{ flexShrink: 0 }} />
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {ticketLabel}
                          </span>
                        </span>
                        <span
                          style={{
                            fontSize: '10.5px',
                            color: 'var(--muted)',
                            fontWeight: 600,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            marginTop: 3,
                            whiteSpace: 'nowrap',
                          }}
                          title={tierLabel}
                        >
                          <ShieldCheck size={12} color="#059669" style={{ flexShrink: 0 }} />
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {tierLabel}
                          </span>
                        </span>
                      </div>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexShrink: 0 }}>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            openDirectionsModal({
                              id: p.id,
                              name: p.name,
                              nameMr: p.name_mr,
                              latitude: p.latitude,
                              longitude: p.longitude,
                              address: p.address,
                              addressMr: p.address_mr,
                              slug: p.slug,
                              imageUrl: p.image_url,
                              category: p.category_slug,
                            });
                          }}
                          className="btn outline"
                          style={{
                            padding: '6px 10px',
                            fontSize: '11.5px',
                            fontWeight: 700,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            borderColor: '#10b981',
                            color: '#065f46',
                            background: '#ecfdf5',
                            cursor: 'pointer',
                            whiteSpace: 'nowrap',
                            flexShrink: 0,
                          }}
                          title={isMr ? `${p.name_mr || p.name} चा मार्ग शोधा` : `Get directions to ${p.name}`}
                        >
                          <Navigation size={12} style={{ display: 'inline-block' }} />
                          <span>{isMr ? 'मार्ग' : 'Route'}</span>
                        </button>
                        <Link
                          href={`/places/${p.slug}`}
                          aria-label={`View visitor guide and timings for ${p.name}`}
                          className="btn outline"
                          style={{
                            padding: '6px 12px',
                            fontSize: '12px',
                            fontWeight: 700,
                            whiteSpace: 'nowrap',
                            flexShrink: 0,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                          }}
                          title={isMr ? `${p.name_mr || p.name} माहिती व मार्गदर्शक` : `${p.name} Visitor Guide`}
                        >
                          <span>{isMr ? 'मार्गदर्शक' : 'Guide'}</span>
                          <ChevronRight size={13} style={{ flexShrink: 0 }} />
                        </Link>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            {/* "Show All Places" Action Button when limited places are shown */}
            {isDefaultHome && !showAll && places.length > 6 && (
              <div style={{ textAlign: 'center', margin: '36px 0 20px' }}>
                <button
                  type="button"
                  onClick={() => setShowAll(true)}
                  className="btn"
                  style={{
                    padding: '12px 32px',
                    fontSize: '14px',
                    fontWeight: 700,
                    borderRadius: 'var(--radius-sm)',
                    boxShadow: 'var(--shadow-sm)',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '10px',
                  }}
                >
                  <span>{isMr ? 'पुण्यातील सर्व ठिकाणे पहा' : 'Show All Verified Places'}</span>
                  <span
                    style={{
                      background: 'rgba(255, 255, 255, 0.22)',
                      padding: '2px 8px',
                      borderRadius: 'var(--radius-sm)',
                      fontSize: '12px',
                    }}
                  >
                    {totalCount} {isMr ? 'ठिकाणे' : 'Places'} →
                  </span>
                </button>
              </div>
            )}

            {/* Collapse toggle back to top 6 */}
            {isDefaultHome && showAll && places.length > 6 && (
              <div style={{ textAlign: 'center', margin: '20px 0 28px' }}>
                <button
                  type="button"
                  onClick={() => setShowAll(false)}
                  className="chip"
                  style={{ cursor: 'pointer', fontSize: '13px', padding: '6px 18px' }}
                >
                  {isMr ? '↑ फक्त मुख्य ६ ठिकाणे दाखवा' : '↑ Show Top 6 Featured Only'}
                </button>
              </div>
            )}
          </>
        )}

        {/* Pagination */}
        {(!isDefaultHome || showAll) && totalPages > 1 && (
          <div className="pager">
            {page > 1 && (
              <Link className="btn outline" href={href(page - 1)} rel="nofollow" aria-label="Go to previous page">
                {isMr ? '← मागील' : '← Previous'}
              </Link>
            )}
            <span style={{ color: 'var(--muted)', fontSize: '14px' }}>
              {isMr ? `पान ${page} / ${totalPages}` : `Page ${page} of ${totalPages}`}
            </span>
            {page < totalPages && (
              <Link className="btn outline" href={href(page + 1)} rel="nofollow" aria-label="Go to next page">
                {isMr ? 'पुढील →' : 'Next →'}
              </Link>
            )}
          </div>
        )}

        {/* EDITORIAL FIELD NOTES & HISTORICAL ESSAYS */}
        <section className="scroll-reveal section-deferred" style={{ marginTop: '48px', marginBottom: '36px' }}>
          <div style={{ marginBottom: 16 }}>
            <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--primary)' }}>
              {isMr ? 'ऐतिहासिक नोंदी व संदर्भ' : 'Cultural Context & Field Notes'}
            </span>
            <h3 style={{ fontSize: '20px', margin: '2px 0 0', fontWeight: 800 }}>
              {isMr ? 'पुण्याच्या इतिहासातील महत्त्वाचे टप्पे' : 'Stories Behind the Living Heritage'}
            </h3>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
              gap: '18px',
            }}
          >
            {/* Note 1 */}
            <div
              style={{
                background: 'var(--card)',
                border: '1px solid var(--line)',
                borderRadius: 'var(--radius-md)',
                padding: '20px',
                boxShadow: 'var(--shadow-xs)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                <History size={16} color="var(--primary)" />
                <span style={{ fontSize: '11.5px', fontWeight: 700, color: 'var(--primary)', textTransform: 'uppercase' }}>
                  {isMr ? 'किल्ले स्थापत्य' : 'Hill Fortress Architecture'}
                </span>
              </div>
              <strong style={{ display: 'block', fontSize: '15px', color: 'var(--ink)', marginBottom: 6 }}>
                {isMr ? 'सह्याद्रीची नैसर्गिक तटबंदी' : 'The Sahyadri Fort System'}
              </strong>
              <p style={{ margin: 0, fontSize: '13px', color: 'var(--muted)', lineHeight: 1.5 }}>
                {isMr
                  ? 'छत्रपती शिवाजी महाराजांनी सह्याद्रीच्या बेसाल्ट कड्यांचा वापर करून गड उभारले. सिंहगड आणि राजगड या किल्ल्यांवर पाण्याचे टाके आणि कल्याण दरवाजा तत्कालीन उत्कृष्ट दुर्गबांधणीचे उदाहरण आहेत.'
                  : "Chhatrapati Shivaji Maharaj transformed Sahyadri's volcanic basalt cliffs into unassailable citadels. Rainwater harvesting tanks at Sinhagad and Rajgad remain functional engineering marvels."}
              </p>
            </div>

            {/* Note 2 */}
            <div
              style={{
                background: 'var(--card)',
                border: '1px solid var(--line)',
                borderRadius: 'var(--radius-md)',
                padding: '20px',
                boxShadow: 'var(--shadow-xs)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                <Landmark size={16} color="var(--primary)" />
                <span style={{ fontSize: '11.5px', fontWeight: 700, color: 'var(--primary)', textTransform: 'uppercase' }}>
                  {isMr ? 'नगररचना' : 'Urban Planning'}
                </span>
              </div>
              <strong style={{ display: 'block', fontSize: '15px', color: 'var(--ink)', marginBottom: 6 }}>
                {isMr ? 'पुण्यातील ऐतिहासिक पेठांची रचना' : 'The Peshwa Peth Settlement System'}
              </strong>
              <p style={{ margin: 0, fontSize: '13px', color: 'var(--muted)', lineHeight: 1.5 }}>
                {isMr
                  ? '१७ व्या व १८ व्या शतकात शनिवार, रविवार, सोमवार अशा वारांवरून व महापुरुषांच्या नावाने वसविलेल्या १७ पेठा आजही पुण्याचा व्यावसायिक व सांस्कृतिक केंद्रबिंदू आहेत.'
                  : 'From 1720 onwards, the Peshwas planned 17 dedicated peths, named after days of the week and founders, establishing specialized trading hubs that thrive to this day.'}
              </p>
            </div>

            {/* Note 3 */}
            <div
              style={{
                background: 'var(--card)',
                border: '1px solid var(--line)',
                borderRadius: 'var(--radius-md)',
                padding: '20px',
                boxShadow: 'var(--shadow-xs)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                <BookOpen size={16} color="var(--primary)" />
                <span style={{ fontSize: '11.5px', fontWeight: 700, color: 'var(--primary)', textTransform: 'uppercase' }}>
                  {isMr ? 'समाजसुधारणा' : 'Social Renaissance'}
                </span>
              </div>
              <strong style={{ display: 'block', fontSize: '15px', color: 'var(--ink)', marginBottom: 6 }}>
                {isMr ? 'भिडे वाडा व शिक्षणक्रांती' : '1848: The Dawn of Women’s Education'}
              </strong>
              <p style={{ margin: 0, fontSize: '13px', color: 'var(--muted)', lineHeight: 1.5 }}>
                {isMr
                  ? 'क्रांतिज्योती सावित्रीबाई फुले व महात्मा जोतीराव फुले यांनी १ जानेवारी १८४८ रोजी भिडे वाड्यात मुलींची पहिली शाळा सुरू करून देशात समता व ज्ञानाची मुहूर्तमेढ रोवली.'
                  : "On 1 January 1848, Savitribai Phule and Mahatma Jyotirao Phule established India's first indigenous school for girls at Bhide Wada, igniting a national social revolution."}
              </p>
            </div>
          </div>
        </section>

        {/* SEO & Traveler FAQ Section (Matches Schema.org FAQPage) */}
        <section
          className="section-deferred wrap"
          style={{
            marginTop: '32px',
            marginBottom: '32px',
            padding: '24px',
            background: 'var(--card)',
            border: '1px solid var(--line)',
            borderRadius: 'var(--radius-md)',
            boxShadow: 'var(--shadow-xs)',
          }}
          aria-labelledby="faq-section-heading"
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <Info size={16} color="var(--primary)" />
            <span style={{ fontSize: '11.5px', fontWeight: 800, color: 'var(--primary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              {isMr ? 'वारंवार विचारले जाणारे प्रश्न' : 'Frequently Asked Questions'}
            </span>
          </div>
          <h2
            id="faq-section-heading"
            style={{
              fontSize: 'clamp(20px, 2.5vw, 26px)',
              fontWeight: 800,
              color: 'var(--ink)',
              margin: '0 0 16px 0',
              letterSpacing: '-0.02em',
            }}
          >
            {isMr ? 'पुणे पर्यटन व माहिती संदर्भात महत्त्वाचे प्रश्न' : 'Exploring Pune: Traveler Questions & Local Insights'}
          </h2>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <details
              style={{
                background: 'var(--bg)',
                border: '1px solid var(--line)',
                borderRadius: 'var(--radius-sm)',
                padding: '14px 18px',
                cursor: 'pointer',
              }}
            >
              <summary style={{ fontWeight: 700, fontSize: '15px', color: 'var(--ink)' }}>
                {isMr ? 'पुण्यातील सर्वोत्तम प्रेक्षणीय स्थळे कोणती आहेत?' : 'What are the top must-visit places in Pune?'}
              </summary>
              <p style={{ margin: '10px 0 0 0', fontSize: '13.5px', color: 'var(--muted)', lineHeight: 1.6 }}>
                {isMr
                  ? 'पुण्यातील प्रमुख पर्यटन स्थळांमध्ये शनिवार वाडा, सिंहगड किल्ला, आगाखान पॅलेस, श्रीमंत दगडूशेठ हलवाई गणपती मंदिर, ८व्या शतकातील पाताळेश्वर लेणी, राजा दिनकर केळकर संग्रहालय आणि पु. ल. देशपांडे उद्यान (ओकायामा गार्डन) यांचा समावेश होतो.'
                  : 'The top places to visit in Pune include Shaniwar Wada (Peshwa palace fortress), Sinhagad Fort (historic mountain battleground), Aga Khan Palace (Gandhi memorial), Dagdusheth Halwai Ganpati Temple, the 8th-century rock-cut Pataleshwar Caves, Raja Dinkar Kelkar Museum, and Okayama Friendship Garden (Pu La Deshpande Garden).'}
              </p>
            </details>

            <details
              style={{
                background: 'var(--bg)',
                border: '1px solid var(--line)',
                borderRadius: 'var(--radius-sm)',
                padding: '14px 18px',
                cursor: 'pointer',
              }}
            >
              <summary style={{ fontWeight: 700, fontSize: '15px', color: 'var(--ink)' }}>
                {isMr ? 'पुणे फिरण्यासाठी किती दिवस पुरेसे आहेत?' : 'How many days are needed to explore Pune?'}
              </summary>
              <p style={{ margin: '10px 0 0 0', fontSize: '13.5px', color: 'var(--muted)', lineHeight: 1.6 }}>
                {isMr
                  ? 'पुणे व्यवस्थित फिरण्यासाठी २ ते ३ दिवसांचा कालावधी आदर्श आहे. पहिल्या दिवशी मध्यवर्ती ऐतिहासिक वाडे व मंदिरे, दुसऱ्या दिवशी सिंहगड किल्ला व खडकवासला धरण, आणि तिसऱ्या दिवशी आगाखान पॅलेस व प्रसिद्ध संग्रहालयांना भेट देता येते.'
                  : 'A 2 to 3 day itinerary is ideal to explore Pune. Day 1 can cover central heritage monuments (Shaniwar Wada, Lal Mahal, Dagdusheth Ganpati, Raja Dinkar Kelkar Museum). Day 2 is perfect for a morning trek to Sinhagad Fort, followed by Khadakwasla Dam and Pu La Deshpande Garden. Day 3 can explore Aga Khan Palace, Pataleshwar Caves, and Koregaon Park cafes.'}
              </p>
            </details>

            <details
              style={{
                background: 'var(--bg)',
                border: '1px solid var(--line)',
                borderRadius: 'var(--radius-sm)',
                padding: '14px 18px',
                cursor: 'pointer',
              }}
            >
              <summary style={{ fontWeight: 700, fontSize: '15px', color: 'var(--ink)' }}>
                {isMr ? 'पुण्याजवळील सर्वात प्रसिद्ध किल्ले कोणते?' : 'What are the most famous forts to visit near Pune?'}
              </summary>
              <p style={{ margin: '10px 0 0 0', fontSize: '13.5px', color: 'var(--muted)', lineHeight: 1.6 }}>
                {isMr
                  ? 'पुण्याजवळील सर्वात लोकप्रिय किल्ले म्हणजे सिंहगड किल्ला (३० किमी), राजगड किल्ला (स्वराज्याची पहिली राजधानी), तोरणा किल्ला (प्रचंडगड), लोहगड किल्ला (लोणावळ्याजवळ) आणि जुन्नरमधील शिवनेरी किल्ला (छत्रपती शिवाजी महाराजांचे जन्मस्थान).'
                  : 'The most famous forts near Pune are Sinhagad Fort (30 km, accessible by road and trek), Rajgad Fort (capital of Shivaji Maharaj’s realm), Torna Fort (Prachandagad), Lohagad Fort near Lonavala, and Shivneri Fort (birthplace of Chhatrapati Shivaji Maharaj in Junnar).'}
              </p>
            </details>

            <details
              style={{
                background: 'var(--bg)',
                border: '1px solid var(--line)',
                borderRadius: 'var(--radius-sm)',
                padding: '14px 18px',
                cursor: 'pointer',
              }}
            >
              <summary style={{ fontWeight: 700, fontSize: '15px', color: 'var(--ink)' }}>
                {isMr ? 'पुणे मेट्रो व पीएमपीएमएल बसेसने पर्यटन कसे करावे?' : 'How do I travel around Pune using Pune Metro and PMPML buses?'}
              </summary>
              <p style={{ margin: '10px 0 0 0', fontSize: '13.5px', color: 'var(--muted)', lineHeight: 1.6 }}>
                {isMr
                  ? 'पुणे मेट्रोच्या पर्पल लाईन (पीसीएमसी ते स्वारगेट) आणि ॲक्वा लाईन (वनाज ते रामवाडी) द्वारे मध्यवर्ती ठिकाणी जलद पोहोचता येते. शनिवार वाडा व दगडूशेठसाठी मंडई किंवा कसबा पेठ स्थानकावर उतरावे. सिंहगड किल्ल्यासाठी स्वारगेटवरून पीएमपीएमएल बस क्रमांक ५० उपलब्ध आहे.'
                  : 'Pune Metro operates Line 1 (Purple Line: PCMC to Swargate) and Line 2 (Aqua Line: Vanaz to Ramwadi). For historic core sites like Shaniwar Wada and Dagdusheth, alight at Mandai or Kasba Peth Metro Stations. For Sinhagad Fort, board PMPML Bus Route 50 from Swargate to Sinhagad Foothills (Donje / Golewadi). Explore Pune provides verified bus and metro routes for all 192 destinations.'}
              </p>
            </details>

            <details
              style={{
                background: 'var(--bg)',
                border: '1px solid var(--line)',
                borderRadius: 'var(--radius-sm)',
                padding: '14px 18px',
                cursor: 'pointer',
              }}
            >
              <summary style={{ fontWeight: 700, fontSize: '15px', color: 'var(--ink)' }}>
                {isMr ? 'पुण्यातील किल्ल्यांची ३डी व्हर्च्युअल टूर उपलब्ध आहे का?' : 'Is there an interactive 3D virtual tour available for Pune forts?'}
              </summary>
              <p style={{ margin: '10px 0 0 0', fontSize: '13.5px', color: 'var(--muted)', lineHeight: 1.6 }}>
                {isMr
                  ? 'होय! एक्सप्लोर पुणे पोर्टलवर सिंहगड किल्ल्याची भौगोलिकदृष्ट्या अचूक ३डी पुनर्बांधणी उपलब्ध आहे (/sinhagad). पर्यटक थेट वेब ब्राउझरमध्ये पुणे दरवाजाचे तीन दरवाजे आणि मराठा बुरुजांचे तपशील पाहू शकतात.'
                  : 'Yes! Explore Pune offers an independent, geographically accurate 3D heritage reconstruction of Sinhagad Fort (accessible at /sinhagad). Visitors can walk through the historical three-gate sequence of Pune Darwaza and inspect Maratha stone fortification bastions in full 3D directly in their web browser.'}
              </p>
            </details>
          </div>
        </section>

        {/* Smart Trip Planner Callout */}
        <div
          className="section-deferred"
          style={{
            marginTop: '20px',
            marginBottom: '40px',
            background: 'linear-gradient(135deg, #064e3b 0%, #065f46 60%, #047857 100%)',
            color: '#ffffff',
            borderRadius: 'var(--radius-md)',
            padding: '32px 28px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 20,
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <div style={{ maxWidth: '640px' }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: '11px',
                fontWeight: 800,
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                background: 'rgba(255, 255, 255, 0.2)',
                padding: '4px 10px',
                borderRadius: 'var(--radius-sm)',
                marginBottom: 10,
              }}
            >
              <Calendar size={13} />
              <span>{isMr ? 'मोफत सहल नियोजन' : 'Curated Trip Planning'}</span>
            </span>
            <h3 style={{ fontSize: '22px', fontWeight: 800, margin: '0 0 8px', color: '#ffffff' }}>
              {isMr ? 'पुणे भ्रमंतीचे परिपूर्ण नियोजन करा' : 'Build Your Custom Pune Itinerary'}
            </h3>
            <p style={{ fontSize: '14px', lineHeight: 1.5, opacity: 0.92, margin: 0 }}>
              {isMr
                ? 'किल्ले, वाडे आणि मंदिरांसाठी थेट मेट्रो व पीएमपीएमएल बस मार्गांसह १ किंवा २ दिवसांची आदर्श सहल रूपरेषा तयार करा आणि मोफत PDF डाउनलोड करा.'
                : 'Generate tailored 1-day or 2-day itineraries complete with real Pune Metro & PMPML bus routes, ticket fares, and downloadable PDF travel schedules.'}
            </p>
          </div>

          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            <Link
              href="/planner"
              className="btn"
              style={{
                background: 'var(--card)',
                color: '#065f46',
                fontWeight: 800,
                padding: '11px 22px',
                fontSize: '14px',
                borderRadius: 'var(--radius-sm)',
                boxShadow: '0 2px 8px rgba(0, 0, 0, 0.15)',
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <Calendar size={15} color="#065f46" />
              <span style={{ color: '#065f46', fontWeight: 800 }}>
                {isMr ? 'सहल प्लॅन करा' : 'Launch Trip Planner'}
              </span>
            </Link>

            <Link
              href="/milestones"
              className="btn"
              style={{
                background: 'rgba(255, 255, 255, 0.18)',
                border: '1.5px solid rgba(255, 255, 255, 0.65)',
                color: '#ffffff',
                fontWeight: 800,
                padding: '11px 20px',
                fontSize: '14px',
                borderRadius: 'var(--radius-sm)',
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <CheckCircle2 size={15} color="#ffffff" />
              <span style={{ color: '#ffffff', fontWeight: 800 }}>
                {isMr ? 'यशोगाथा पहा' : 'View Milestones'}
              </span>
            </Link>
          </div>
        </div>

        {/* Community Feedback Section */}
        <FeedbackSection />
      </div>

      {/* Pune Locality Picker Modal */}
      <LocationPickerModal
        isOpen={isLocationModalOpen}
        onClose={() => setIsLocationModalOpen(false)}
        onLocationSelected={(loc) => {
          setSavedLoc(loc);
          setUserCoords({ lat: loc.lat, lng: loc.lng });
          setSortByNearMe(true);
          setShowAll(true);
        }}
      />

      {/* Interactive Landmark Photo Slideshow Modal */}
      <PlacePhotoSlideshowModal
        isOpen={Boolean(slideshowPlace)}
        onClose={() => setSlideshowPlace(null)}
        place={slideshowPlace}
      />

      {/* Tiny Bookmark Confirmation Toast (Requirement 14) */}
      {toastMessage && (
        <div className="pune-toast-pill" role="status" aria-live="polite">
          <Bookmark size={14} style={{ display: 'inline-block' }} />
          <span>{toastMessage}</span>
        </div>
      )}
    </>
  );
}
