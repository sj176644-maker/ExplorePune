import type { Metadata } from 'next';
import Link from 'next/link';
import { getCachedPlacesData } from '@/lib/serverPlaces';
import { Compass, Clock, Train, Mountain, Utensils, Calendar, ArrowRight } from 'lucide-react';
import PuneTripFinderWidget, { type FinderPlaceItem } from '@/components/PuneTripFinderWidget';

export const revalidate = 86400;

export const metadata: Metadata = {
  title: 'Pune Tourism Guide 2026 — 192 Best Places to Visit, Forts, Temples & Itineraries',
  description:
    'Complete Pune tourism and travel exploration guide: 192 verified places to visit in Pune, Sinhagad & Rajgad forts, Shaniwar Wada, Dagdusheth Ganpati, Pune Metro & PMPML routes, 3D district map, and 1–3 day itineraries.',
  keywords: [
    'pune tourism',
    'places to visit in pune',
    'pune tourist places',
    'things to do in pune',
    'best places in pune',
    'pune travel guide',
    'one day trip near pune',
    'weekend getaways near pune',
    'pune sightseeing',
    'पुणे पर्यटन स्थळे',
  ],
  alternates: {
    canonical: '/pune-tourism',
  },
  openGraph: {
    title: 'Pune Tourism Guide — 192 Verified Places to Visit in Pune | Explore Pune',
    description:
      'Discover the best of Pune tourism: hill forts, Peshwa heritage, temples, museums, food trails, 3D district atlas, and live Metro & PMPML transit.',
    url: '/pune-tourism',
    siteName: 'Explore Pune',
    locale: 'en_IN',
    type: 'article',
    images: [
      {
        url: '/images/pune-map-hero.jpg',
        width: 1200,
        height: 630,
        alt: 'Pune Tourism Complete Travel Guide — Explore Pune',
      },
    ],
  },
};

export default async function PuneTourismPillarPage() {
  const { places, categories } = await getCachedPlacesData();
  const topPlaces = [...places]
    .sort((a, b) => (b.popularity_score || 0) - (a.popularity_score || 0))
    .slice(0, 12);

  const finderPlaces: FinderPlaceItem[] = places.map((p) => ({
    slug: p.slug,
    name: p.name,
    name_mr: p.name_mr,
    category: p.category,
    category_slug: p.category_slug,
    image_url: p.image_url,
    opening_hours: p.opening_hours,
    entry_fee: p.entry_fee,
    fee_status: p.fee_status,
    recommended_duration_minutes: p.recommended_duration_minutes,
    latitude: p.latitude,
    longitude: p.longitude,
    address: p.address,
    popularity_score: p.popularity_score,
  }));

  const siteUrl = 'https://explorepune-guide.vercel.app';
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'TravelGuide',
    name: 'Pune Tourism & Exploration Guide — Explore Pune',
    description:
      'Authoritative Pune tourism guide covering 192 field-verified forts, heritage monuments, temples, museums, nature trails, and transit routes.',
    url: `${siteUrl}/pune-tourism`,
    about: {
      '@type': 'City',
      name: 'Pune',
      containedInPlace: {
        '@type': 'AdministrativeArea',
        name: 'Maharashtra, India',
      },
    },
  };

  return (
    <main className="min-h-screen bg-[var(--background)] text-[var(--foreground)]">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-12">
        {/* Hero Header */}
        <header className="rounded-3xl border border-[var(--border)] bg-[var(--card)] p-6 sm:p-10 shadow-sm">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-xs font-bold uppercase tracking-wider mb-4">
            <Compass size={13} />
            <span>Official Pune Tourism &amp; Heritage Field Guide</span>
          </div>
          <h1 className="text-3xl sm:text-5xl font-black tracking-tight text-[var(--ink)] leading-tight">
            Pune Tourism: {places.length} Best Places to Visit &amp; Explore
          </h1>
          <p className="mt-4 text-base sm:text-lg text-[var(--muted)] max-w-3xl leading-relaxed">
            Plan your Pune trip with verified visiting hours, entry ticket fees, Sahyadri fort treks,
            Peshwa-era palaces, Pune Metro &amp; PMPML bus connectivity, and an interactive 3D district atlas.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/experience"
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-slate-900 text-amber-400 font-bold text-sm hover:opacity-90 transition-opacity"
            >
              <Compass size={16} />
              <span>Explore 3D Pune Map</span>
            </Link>
            <Link
              href="/planner"
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 text-white font-bold text-sm hover:bg-emerald-500 transition-colors"
            >
              <Calendar size={16} />
              <span>Build 1–3 Day Itinerary</span>
            </Link>
            <Link
              href="/destinations"
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)] text-[var(--ink)] font-bold text-sm hover:opacity-80 transition-opacity"
            >
              <span>Browse All {places.length} Places</span>
              <ArrowRight size={15} />
            </Link>
          </div>
        </header>

        {/* Interactive Vibe & Distance Trip Finder */}
        <PuneTripFinderWidget places={finderPlaces} />

        {/* Category Clusters */}
        <section aria-labelledby="tourism-categories">
          <h2 id="tourism-categories" className="text-2xl font-extrabold text-[var(--ink)] mb-4">
            Explore Pune Tourism by Interest
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {categories.map((cat) => (
              <Link
                key={cat.slug}
                href={`/destinations/${cat.slug}`}
                className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 hover:border-emerald-500/50 transition-colors"
              >
                <div className="text-sm font-extrabold text-[var(--ink)]">{cat.name}</div>
                <div className="text-xs text-[var(--muted)] mt-1">
                  {cat.count} verified places →
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* Top 12 Must-Visit Places in Pune */}
        <section aria-labelledby="top-places-pune">
          <div className="flex items-center justify-between flex-wrap gap-2 mb-5">
            <h2 id="top-places-pune" className="text-2xl font-extrabold text-[var(--ink)]">
              Top Must-Visit Tourist Places in Pune
            </h2>
            <Link href="/destinations" className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
              View all {places.length} guides →
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {topPlaces.map((place) => (
              <article
                key={place.slug}
                className="rounded-2xl border border-[var(--border)] bg-[var(--card)] overflow-hidden flex flex-col"
              >
                <div className="h-44 w-full bg-slate-900 overflow-hidden">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={place.image_url || `/images/places/${place.slug}.jpg`}
                    alt={`${place.name} — Pune Tourism`}
                    loading="lazy"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-4 flex flex-col flex-1 gap-2">
                  <div className="flex items-center justify-between text-xs text-[var(--muted)]">
                    <span className="font-bold text-emerald-600 dark:text-emerald-400 uppercase">
                      {place.category}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock size={12} />
                      <span>{place.opening_hours || 'Daily'}</span>
                    </span>
                  </div>
                  <h3 className="text-base font-extrabold text-[var(--ink)]">{place.name}</h3>
                  <p className="text-xs text-[var(--muted)] line-clamp-2 flex-1">
                    {place.description}
                  </p>
                  <div className="pt-2 border-t border-[var(--border)] flex items-center justify-between text-xs">
                    <span className="font-semibold text-[var(--ink)]">
                      {place.entry_fee || 'Verified'}
                    </span>
                    <Link
                      href={`/places/${place.slug}`}
                      className="font-bold text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1"
                    >
                      <span>Visitor Guide</span>
                      <ArrowRight size={13} />
                    </Link>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* Practical Pune Travel & Transit Guide */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-5" aria-label="Pune Travel Essentials">
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-2">
            <div className="inline-flex items-center gap-2 text-emerald-600 dark:text-emerald-400 font-bold text-sm">
              <Train size={16} />
              <span>Pune Metro &amp; PMPML</span>
            </div>
            <p className="text-xs text-[var(--muted)] leading-relaxed">
              Use Pune Metro Purple Line (PCMC–Swargate) and Aqua Line (Vanaz–Ramwadi) for central heritage sites,
              and PMPML Route 50 from Swargate for Sinhagad Fort foothills.
            </p>
            <Link href="/pmpml" className="text-xs font-bold text-emerald-600 dark:text-emerald-400 inline-block">
              Explore Transit Network →
            </Link>
          </div>

          <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-2">
            <div className="inline-flex items-center gap-2 text-amber-600 dark:text-amber-400 font-bold text-sm">
              <Mountain size={16} />
              <span>Sahyadri Forts &amp; Monsoons</span>
            </div>
            <p className="text-xs text-[var(--muted)] leading-relaxed">
              October–February offers crisp sightseeing weather (15–28°C), while July–September turns Sinhagad, Rajgad,
              Torna, and Tamhini Ghat into lush green monsoon treks.
            </p>
            <Link href="/destinations/forts" className="text-xs font-bold text-amber-600 dark:text-amber-400 inline-block">
              Explore 22 Pune Forts →
            </Link>
          </div>

          <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-2">
            <div className="inline-flex items-center gap-2 text-sky-600 dark:text-sky-400 font-bold text-sm">
              <Utensils size={16} />
              <span>Puneri Food &amp; Old Peths</span>
            </div>
            <p className="text-xs text-[var(--muted)] leading-relaxed">
              Pair morning heritage walks around Shaniwar Wada and Lal Mahal with iconic Puneri Misal, Sujata Mastani,
              Chitale Bakarwadi, and Camp cafes.
            </p>
            <Link href="/destinations/food" className="text-xs font-bold text-sky-600 dark:text-sky-400 inline-block">
              Explore 24 Food Spots →
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
