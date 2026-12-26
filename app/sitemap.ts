import type { MetadataRoute } from 'next';
import { db } from '@/lib/firebase';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { ALL_STRUCTURED_PLACES } from '@/lib/chatKnowledgeEngine';

export const revalidate = 3600;

function withTimeout<T>(promise: Promise<T>, ms = 1500): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error('timeout')), ms)),
  ]);
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://explorepune-guide.vercel.app';
  // Stable audit and release timestamp to eliminate Search Console dynamic lastmod churn
  const auditReleaseDate = new Date('2026-12-25T00:00:00.000Z');

  // Core public indexable routes
  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: baseUrl,
      lastModified: auditReleaseDate,
      changeFrequency: 'daily',
      priority: 1.0,
      images: [`${baseUrl}/images/pune-map-hero.jpg`],
    },
    {
      url: `${baseUrl}/videos`,
      lastModified: auditReleaseDate,
      changeFrequency: 'weekly',
      priority: 0.9,
      images: [`${baseUrl}/images/pune-map-hero.jpg`],
      videos: [
        {
          title: 'Explore Pune — Heritage, Forts and Smart Mobility Platform Tour',
          thumbnail_loc: `${baseUrl}/images/pune-map-hero.jpg`,
          description: 'Complete interactive guide to historic forts, Peshwa wadas, ancient temples, museums, and Sahyadri trails in Pune.',
          content_loc: `${baseUrl}/videos/explore-pune-intro.mp4`,
          duration: 30,
          family_friendly: 'yes',
        },
        {
          title: 'Explore Pune — Official 60s Travel &amp; Heritage Launch Film',
          thumbnail_loc: `${baseUrl}/images/pune-map-hero.jpg`,
          description: 'Official promotional film showcasing Pune heritage monuments, Sahyadri hill forts, 3D district atlas, and smart public transport on Explore Pune.',
          content_loc: `${baseUrl}/videos/explore-pune-full-film.mp4`,
          duration: 60,
          family_friendly: 'yes',
        },
        {
          title: 'Explore Pune — Vertical Travel &amp; Smart Transit Ad Reel',
          thumbnail_loc: `${baseUrl}/images/pune-map-hero.jpg`,
          description: 'Vertical showcase of Explore Pune destination guides, 3D Pune atlas, Trip Planner, and PMPML/Metro transit.',
          content_loc: `${baseUrl}/videos/explore-pune-ad-vertical.mp4`,
          duration: 30,
          family_friendly: 'yes',
        },
      ],
    },
    {
      url: `${baseUrl}/pune-tourism`,
      lastModified: auditReleaseDate,
      changeFrequency: 'daily',
      priority: 0.95,
      images: [`${baseUrl}/images/pune-map-hero.jpg`],
    },
    {
      url: `${baseUrl}/experience`,
      lastModified: auditReleaseDate,
      changeFrequency: 'daily',
      priority: 0.95,
      images: [`${baseUrl}/images/pune-map-hero.jpg`],
    },
    {
      url: `${baseUrl}/experience/sinhagad`,
      lastModified: auditReleaseDate,
      changeFrequency: 'weekly',
      priority: 0.9,
      images: [`${baseUrl}/images/places/sinhagad-fort.jpg`],
    },
    {
      url: `${baseUrl}/sinhagad`,
      lastModified: auditReleaseDate,
      changeFrequency: 'daily',
      priority: 0.95,
      images: [`${baseUrl}/images/places/sinhagad-fort.jpg`],
    },
    {
      url: `${baseUrl}/destinations`,
      lastModified: auditReleaseDate,
      changeFrequency: 'daily',
      priority: 0.95,
    },
    {
      url: `${baseUrl}/planner`,
      lastModified: auditReleaseDate,
      changeFrequency: 'weekly',
      priority: 0.9,
    },
    {
      url: `${baseUrl}/calendar`,
      lastModified: auditReleaseDate,
      changeFrequency: 'daily',
      priority: 0.85,
    },
    {
      url: `${baseUrl}/pmpml`,
      lastModified: auditReleaseDate,
      changeFrequency: 'weekly',
      priority: 0.9,
    },
    {
      url: `${baseUrl}/play-metro-transit.html`,
      lastModified: auditReleaseDate,
      changeFrequency: 'weekly',
      priority: 0.85,
      videos: [
        {
          title: 'Explore Pune — Metro &amp; PMPML Transit Showcase (English)',
          thumbnail_loc: `${baseUrl}/videos/explore-pune-metro-transit-poster.jpg`,
          description: 'Official video demonstration of Pune Metro Purple and Aqua lines, Civil Court interchange, PMPML bus route 51 Sinhagad timetable, and multi-modal transit planning on Explore Pune.',
          content_loc: `${baseUrl}/videos/explore-pune-metro-transit-en.mp4`,
          duration: 112,
          family_friendly: 'yes',
        },
        {
          title: 'Explore Pune — पुणे मेट्रो आणि PMPML बस प्रवास माहिती (मराठी)',
          thumbnail_loc: `${baseUrl}/videos/explore-pune-metro-transit-poster.jpg`,
          description: 'पुणे मेट्रो पर्पल व अ‍ॅक्वा लाईन, सिव्हिल कोर्ट इंटरचेंज, PMPML बस रूट ५१ सिंहगड वेळापत्रक आणि एक्सप्लोर पुणे पोर्टलचे अधिकृत प्रात्यक्षिक.',
          content_loc: `${baseUrl}/videos/explore-pune-metro-transit-mr.mp4`,
          duration: 112,
          family_friendly: 'yes',
        },
        {
          title: 'Explore Pune — Public Transit Short Teaser (25s)',
          thumbnail_loc: `${baseUrl}/videos/explore-pune-metro-transit-poster.jpg`,
          description: '25-second quick tour of Pune Metro, PMPML bus schedules, and geospatial trip planner on Explore Pune.',
          content_loc: `${baseUrl}/videos/explore-pune-metro-transit-short.mp4`,
          duration: 25,
          family_friendly: 'yes',
        },
      ],
    },
    ...['forts', 'heritage', 'temples', 'museums', 'nature', 'parks', 'food', 'free'].map(
      (cat) => ({
        url: `${baseUrl}/destinations/${cat}`,
        lastModified: auditReleaseDate,
        changeFrequency: 'weekly' as const,
        priority: 0.9,
      })
    ),
    {
      url: `${baseUrl}/community`,
      lastModified: auditReleaseDate,
      changeFrequency: 'daily',
      priority: 0.8,
    },
    {
      url: `${baseUrl}/blogs`,
      lastModified: auditReleaseDate,
      changeFrequency: 'daily',
      priority: 0.8,
    },
    {
      url: `${baseUrl}/help`,
      lastModified: auditReleaseDate,
      changeFrequency: 'weekly',
      priority: 0.85,
    },
    {
      url: `${baseUrl}/help/website-guide`,
      lastModified: auditReleaseDate,
      changeFrequency: 'weekly',
      priority: 0.85,
    },
    {
      url: `${baseUrl}/about`,
      lastModified: auditReleaseDate,
      changeFrequency: 'monthly',
      priority: 0.7,
    },
    {
      url: `${baseUrl}/data`,
      lastModified: auditReleaseDate,
      changeFrequency: 'monthly',
      priority: 0.6,
    },
    {
      url: `${baseUrl}/milestones`,
      lastModified: auditReleaseDate,
      changeFrequency: 'monthly',
      priority: 0.5,
    },
    {
      url: `${baseUrl}/privacy`,
      lastModified: auditReleaseDate,
      changeFrequency: 'yearly',
      priority: 0.3,
    },
    {
      url: `${baseUrl}/cookies`,
      lastModified: auditReleaseDate,
      changeFrequency: 'yearly',
      priority: 0.4,
    },
    {
      url: `${baseUrl}/terms`,
      lastModified: auditReleaseDate,
      changeFrequency: 'yearly',
      priority: 0.3,
    },
  ];

  // Verified destination places
  const placeSlugs = new Set<string>();

  // Try fetching live published places from Firestore
  try {
    const snap = await withTimeout(getDocs(collection(db, 'places')), 1200);
    snap.docs.forEach((d) => {
      const data = d.data();
      if (data.status === 'published' && data.slug) {
        placeSlugs.add(data.slug);
      }
    });
  } catch {
    // Graceful fallback to verified structured places
  }

  // Ensure all structured places are covered as baseline
  if (Array.isArray(ALL_STRUCTURED_PLACES)) {
    ALL_STRUCTURED_PLACES.forEach((p) => {
      if (p.slug) placeSlugs.add(p.slug);
      else if (p.id) placeSlugs.add(p.id);
    });
  }

  const destinationRoutes: MetadataRoute.Sitemap = Array.from(placeSlugs).map((slug) => {
    const place = ALL_STRUCTURED_PLACES.find((p) => (p.slug || p.id) === slug) as any;
    const rawDate = place?.last_checked || place?.verification?.lastChecked;
    const placeDate = rawDate ? new Date(rawDate) : auditReleaseDate;

    return {
      url: `${baseUrl}/places/${encodeURIComponent(slug)}`,
      lastModified: placeDate,
      changeFrequency: 'weekly',
      priority: 0.85,
      images: [`${baseUrl}/images/places/${encodeURIComponent(slug)}.jpg`],
    };
  });

  // Published blog stories
  const blogRoutes: MetadataRoute.Sitemap = [];
  try {
    const blogSnap = await withTimeout(
      getDocs(query(collection(db, 'blogs'), where('status', '==', 'published'))),
      1200
    );
    blogSnap.docs.forEach((d) => {
      const data = d.data();
      if (data.slug && !data.is_draft) {
        blogRoutes.push({
          url: `${baseUrl}/blogs/${encodeURIComponent(data.slug)}`,
          lastModified: data.published_at ? new Date(data.published_at) : auditReleaseDate,
          changeFrequency: 'monthly',
          priority: 0.75,
        });
      }
    });
  } catch {
    // Graceful fallback if blogs not fetched during build
  }

  return [...staticRoutes, ...destinationRoutes, ...blogRoutes];
}
