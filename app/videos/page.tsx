import type { Metadata } from 'next';
import Link from 'next/link';
import { Film, Compass, Train, ArrowRight } from 'lucide-react';

export const revalidate = 86400;

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://explorepune-guide.vercel.app';

interface VideoItem {
  id: string;
  title: string;
  description: string;
  contentUrl: string;
  thumbnailUrl: string;
  durationIso: string;
  durationLabel: string;
  uploadDate: string;
  inLanguage: string;
  isVertical?: boolean;
}

const EXPLORE_PUNE_VIDEOS: VideoItem[] = [
  {
    id: 'explore-pune-full-film',
    title: 'Explore Pune — Official 60s Travel & Heritage Launch Film',
    description:
      'Official promotional film showcasing Pune heritage monuments, Sahyadri hill forts, 3D district atlas, and smart public transport on Explore Pune.',
    contentUrl: `${SITE_URL}/videos/explore-pune-full-film.mp4`,
    thumbnailUrl: `${SITE_URL}/images/pune-map-hero.jpg`,
    durationIso: 'PT1M0S',
    durationLabel: '1:00',
    uploadDate: '2026-12-02T17:00:00+05:30',
    inLanguage: 'en-IN',
  },
  {
    id: 'explore-pune-intro',
    title: 'Explore Pune — Heritage, Forts and Smart Mobility Platform Tour',
    description:
      'Complete interactive guide to historic forts, Peshwa wadas, ancient temples, museums, and Sahyadri trails in Pune.',
    contentUrl: `${SITE_URL}/videos/explore-pune-intro.mp4`,
    thumbnailUrl: `${SITE_URL}/images/pune-map-hero.jpg`,
    durationIso: 'PT30S',
    durationLabel: '0:30',
    uploadDate: '2026-10-20T12:00:00+05:30',
    inLanguage: 'en-IN',
  },
  {
    id: 'explore-pune-ad-vertical',
    title: 'Explore Pune — Vertical Travel & Smart Transit Ad Reel',
    description:
      'Vertical showcase of Explore Pune destination guides, 3D Pune atlas, Trip Planner, and PMPML/Metro transit.',
    contentUrl: `${SITE_URL}/videos/explore-pune-ad-vertical.mp4`,
    thumbnailUrl: `${SITE_URL}/images/pune-map-hero.jpg`,
    durationIso: 'PT30S',
    durationLabel: '0:30',
    uploadDate: '2026-12-16T12:00:00+05:30',
    inLanguage: 'en-IN',
    isVertical: true,
  },
  {
    id: 'explore-pune-metro-transit-en',
    title: 'Explore Pune — Metro & PMPML Transit Showcase (English)',
    description:
      'Official video demonstration of Pune Metro Purple and Aqua lines, Civil Court interchange, PMPML bus route 51 Sinhagad timetable, and multi-modal transit planning on Explore Pune.',
    contentUrl: `${SITE_URL}/videos/explore-pune-metro-transit-en.mp4`,
    thumbnailUrl: `${SITE_URL}/videos/explore-pune-metro-transit-poster.jpg`,
    durationIso: 'PT1M52S',
    durationLabel: '1:52',
    uploadDate: '2026-10-29T10:00:00+05:30',
    inLanguage: 'en-IN',
  },
  {
    id: 'explore-pune-metro-transit-mr',
    title: 'Explore Pune — पुणे मेट्रो आणि PMPML बस प्रवास माहिती (मराठी)',
    description:
      'पुणे मेट्रो पर्पल व अ‍ॅक्वा लाईन, सिव्हिल कोर्ट इंटरचेंज, PMPML बस रूट ५१ सिंहगड वेळापत्रक आणि एक्सप्लोर पुणे पोर्टलचे अधिकृत प्रात्यक्षिक.',
    contentUrl: `${SITE_URL}/videos/explore-pune-metro-transit-mr.mp4`,
    thumbnailUrl: `${SITE_URL}/videos/explore-pune-metro-transit-poster.jpg`,
    durationIso: 'PT1M52S',
    durationLabel: '1:52',
    uploadDate: '2026-10-29T10:00:00+05:30',
    inLanguage: 'mr-IN',
  },
  {
    id: 'explore-pune-metro-transit-short',
    title: 'Explore Pune — Public Transit Short Teaser (25s)',
    description:
      '25-second quick tour of Pune Metro, PMPML bus schedules, and geospatial trip planner on Explore Pune.',
    contentUrl: `${SITE_URL}/videos/explore-pune-metro-transit-short.mp4`,
    thumbnailUrl: `${SITE_URL}/videos/explore-pune-metro-transit-poster.jpg`,
    durationIso: 'PT25S',
    durationLabel: '0:25',
    uploadDate: '2026-10-29T10:00:00+05:30',
    inLanguage: 'en-IN',
  },
];

export const metadata: Metadata = {
  title: 'Explore Pune Videos — Heritage Films, 3D Atlas & Metro/PMPML Guides',
  description:
    'Watch official Explore Pune tourism films, Sahyadri fort reels, and English & Marathi video guides for Pune Metro and PMPML transit.',
  alternates: {
    canonical: '/videos',
  },
  openGraph: {
    title: 'Explore Pune Official Videos & Travel Films',
    description:
      'Watch Explore Pune heritage launch films, vertical travel reels, and Pune Metro & PMPML transit showcases.',
    url: `${SITE_URL}/videos`,
    type: 'video.other',
    images: [
      {
        url: `${SITE_URL}/images/pune-map-hero.jpg`,
        width: 1200,
        height: 630,
        alt: 'Explore Pune Official Videos',
      },
    ],
  },
};

export default function VideosWatchPage() {
  const videoSchemas = EXPLORE_PUNE_VIDEOS.map((v) => ({
    '@context': 'https://schema.org',
    '@type': 'VideoObject',
    name: v.title,
    description: v.description,
    thumbnailUrl: v.thumbnailUrl,
    uploadDate: v.uploadDate,
    duration: v.durationIso,
    contentUrl: v.contentUrl,
    embedUrl: `${SITE_URL}/videos#${v.id}`,
    inLanguage: v.inLanguage,
    isFamilyFriendly: true,
    publisher: {
      '@type': 'Organization',
      name: 'Explore Pune',
      logo: {
        '@type': 'ImageObject',
        url: `${SITE_URL}/assets/explore-pune-logo.png`,
      },
    },
  }));

  return (
    <main className="min-h-screen bg-[var(--background)] text-[var(--foreground)]">
      {videoSchemas.map((schema, idx) => (
        <script
          key={EXPLORE_PUNE_VIDEOS[idx].id}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
        />
      ))}

      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-10">
        <header className="rounded-3xl border border-[var(--border)] bg-[var(--card)] p-6 sm:p-8 shadow-sm">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs font-bold uppercase tracking-wider mb-3">
            <Film size={13} />
            <span>Official Explore Pune Video Gallery</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-[var(--ink)]">
            Explore Pune Films, 3D Atlas &amp; Transit Guides
          </h1>
          <p className="mt-3 text-sm sm:text-base text-[var(--muted)] max-w-3xl">
            Watch our official heritage launch films and bilingual Pune Metro &amp; PMPML transit walkthroughs.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              href="/experience"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-amber-400 font-bold text-xs sm:text-sm"
            >
              <Compass size={15} />
              <span>Open 3D Pune Map</span>
            </Link>
            <Link
              href="/pune-tourism"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white font-bold text-xs sm:text-sm"
            >
              <span>Pune Tourism Guide</span>
              <ArrowRight size={14} />
            </Link>
            <Link
              href="/pmpml"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)] text-[var(--ink)] font-bold text-xs sm:text-sm"
            >
              <Train size={15} />
              <span>Metro &amp; PMPML Transit</span>
            </Link>
          </div>
        </header>

        <section aria-label="Explore Pune Videos" className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {EXPLORE_PUNE_VIDEOS.map((video) => (
            <article
              key={video.id}
              id={video.id}
              className="rounded-2xl border border-[var(--border)] bg-[var(--card)] overflow-hidden flex flex-col shadow-sm"
            >
              <div className="bg-slate-950 flex items-center justify-center aspect-video">
                <video
                  controls
                  preload="metadata"
                  playsInline
                  poster={video.thumbnailUrl}
                  className={video.isVertical ? 'h-full w-auto max-h-[340px]' : 'w-full h-full object-cover'}
                >
                  <source src={video.contentUrl} type="video/mp4" />
                  Your browser does not support HTML5 video playback.
                </video>
              </div>
              <div className="p-4 flex flex-col gap-2 flex-1">
                <div className="flex items-center justify-between text-xs text-[var(--muted)] font-semibold">
                  <span className="uppercase">{video.inLanguage}</span>
                  <span>Duration {video.durationLabel}</span>
                </div>
                <h2 className="text-base font-extrabold text-[var(--ink)]">{video.title}</h2>
                <p className="text-xs text-[var(--muted)] leading-relaxed flex-1">
                  {video.description}
                </p>
              </div>
            </article>
          ))}
        </section>
      </div>
    </main>
  );
}
