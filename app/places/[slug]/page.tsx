import { notFound } from 'next/navigation';
import PlaceDetailClient from '@/components/PlaceDetailClient';
import { db } from '@/lib/firebase';
import { collection, query, where, limit, getDocs } from 'firebase/firestore';
import { ALL_STRUCTURED_PLACES } from '@/lib/chatKnowledgeEngine';
import { getCachedPlacesData } from '@/lib/serverPlaces';
import { getDestinationLiveStatus } from '@/lib/liveStatusService';
import { parseOpeningHoursRange } from '@/lib/operatingHours';

export const revalidate = 86400; // 24-hour ISR to minimize Vercel ISR writes across 200+ place pages

export async function generateStaticParams() {
  const slugSet = new Set<string>();

  try {
    const snap = await getDocs(collection(db, 'places'));
    snap.docs.forEach((d) => {
      const data = d.data();
      if (data.status === 'published') {
        const s = data.slug || d.id;
        if (s) slugSet.add(s);
      }
    });
  } catch (err) {
    console.warn('[generateStaticParams] Firestore fetch fallback to local places:', err);
  }

  if (Array.isArray(ALL_STRUCTURED_PLACES)) {
    ALL_STRUCTURED_PLACES.forEach((p) => {
      const s = p.slug || p.id;
      if (s) slugSet.add(s);
    });
  }

  return Array.from(slugSet).map((slug) => ({
    slug,
  }));
}

const SLUG_ALIASES: Record<string, string> = {
  'fc-road': 'vaishali-restaurant-fc-road',
  'fergusson-college-road': 'vaishali-restaurant-fc-road',
  'koregaon-park': 'osho-teerth-park',
  'pu-la-deshpande-garden': 'okayama-friendship-garden',
  'pul-deshpande-garden': 'okayama-friendship-garden',
  'phule-wada': 'mahatma-phule-wada',
  'jyotirao-phule-wada': 'mahatma-phule-wada',
  'omkareshwar': 'omkareshwar-temple',
  'trishund-ganpati': 'trishund-ganpati-temple',
  'balgandharva': 'balgandharva-ranga-mandir',
  'bhor-rajwada': 'bhor-rajwada-palace',
  'lenyadri': 'lenyadri-caves-ganpati',
  'chitale-bandhu': 'chitale-bandhu-bakarwadi',
  'sujata-mastani': 'sujata-mastani-sadashiv-peth',
  'kayani-bakery': 'kayani-bakery-camp',
  'someshwar-temple': 'someshwar-temple-pashan',
  'tambat-ali': 'tambat-ali-craft-quarter',
  'jangli-maharaj': 'jangli-maharaj-temple',
  'khunya-murlidhar': 'khunya-murlidhar-temple',
};

async function getPlaceData(slug: string) {
  const target = SLUG_ALIASES[slug] || slug;
  const verifiedLocal = ALL_STRUCTURED_PLACES.find((p) => p.slug === target || p.id === target) as any;

  try {
    const q = query(
      collection(db, 'places'),
      where('slug', '==', target),
      where('status', '==', 'published'),
      limit(1)
    );
    let snap = await getDocs(q);
    if (snap.empty) {
      const byId = await getDocs(
        query(collection(db, 'places'), where('__name__', '==', target), limit(1))
      );
      if (!byId.empty) snap = byId;
    }
    if (!snap.empty) {
      const remote = { id: snap.docs[0].id, ...snap.docs[0].data() } as any;
      if (verifiedLocal) {
        return {
          ...remote,
          opening_hours: verifiedLocal.opening_hours ?? remote.opening_hours,
          opening_hours_mr: verifiedLocal.opening_hours_mr ?? remote.opening_hours_mr,
          weekly_closure: verifiedLocal.weekly_closure ?? remote.weekly_closure,
          weekly_closure_mr: verifiedLocal.weekly_closure_mr ?? remote.weekly_closure_mr,
          entry_fee: verifiedLocal.entry_fee ?? remote.entry_fee,
          fee_status: verifiedLocal.fee_status ?? remote.fee_status,
          place_prices: verifiedLocal.place_prices ?? remote.place_prices,
          fee_details: verifiedLocal.fee_details ?? remote.fee_details,
          address: verifiedLocal.address ?? remote.address,
          address_mr: verifiedLocal.address_mr ?? remote.address_mr,
          last_checked: verifiedLocal.last_checked ?? remote.last_checked,
        };
      }
      return remote;
    }
  } catch (err) {
    console.warn(`[getPlaceData] Firestore query failed for ${slug}, checking fallback:`, err);
  }

  // Fallback to verified local structured places database
  if (verifiedLocal) {
    return verifiedLocal;
  }

  return null;
}

function getRelatedPlaces(place: any, pool: any[], count = 4) {
  const currentCategory = place.category_slug || place.category;
  const currentSlug = place.slug || place.id;

  const dataset = pool && pool.length > 0 ? pool : ALL_STRUCTURED_PLACES;

  const sameCategory = dataset.filter(
    (p: any) =>
      p.slug !== currentSlug &&
      p.id !== currentSlug &&
      (p.category_slug === currentCategory || p.category === currentCategory)
  );

  const others = dataset.filter(
    (p: any) =>
      p.slug !== currentSlug &&
      p.id !== currentSlug &&
      p.category_slug !== currentCategory &&
      p.category !== currentCategory
  );

  return [...sameCategory, ...others].slice(0, count);
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const canonicalSlug = SLUG_ALIASES[slug] || slug;
  const place = await getPlaceData(slug);

  if (place) {
    const feeStr =
      place.fee_status === 'free' || place.entry_fee === 0
        ? 'Free Entry'
        : place.entry_fee
        ? `Ticket ₹${place.entry_fee}`
        : 'Visitor Guide';
    const title = `${place.name} Pune — Timings, ${feeStr} & Visitor Guide`;
    const description =
      `Visiting ${place.name} in Pune? Check verified opening hours, ticket entry fee (${feeStr}), history, and public transit directions. ${place.description?.slice(0, 90) || ''}`.trim();
    const imageUrl = place.image_url || '/images/pune-map-hero.jpg';
    const canonicalPath = `/places/${canonicalSlug}`;

    return {
      title,
      description,
      alternates: {
        canonical: canonicalPath,
      },
      openGraph: {
        title: `${title} | Explore Pune`,
        description,
        url: canonicalPath,
        siteName: 'Explore Pune',
        type: 'article',
        images: [
          {
            url: imageUrl,
            width: 1200,
            height: 630,
            alt: `${place.name} Pune`,
          },
        ],
      },
      twitter: {
        card: 'summary_large_image',
        title: `${title} | Explore Pune`,
        description,
        images: [imageUrl],
      },
    };
  }

  return {
    title: 'Place Not Found',
    description: 'The requested Pune historic destination or heritage site could not be found.',
    robots: { index: false, follow: false },
  };
}

export default async function PlaceDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const target = SLUG_ALIASES[slug] || slug;
  const place = await getPlaceData(slug);

  if (!place) {
    notFound();
  }

  const canonicalSlug = SLUG_ALIASES[slug] || place.slug || place.id || target;
  const canonicalUrl = `https://explorepune-guide.vercel.app/places/${encodeURIComponent(canonicalSlug)}`;

  const categorySlug = place.category_slug || place.category || 'heritage';
  const categoryName =
    categorySlug.charAt(0).toUpperCase() + categorySlug.slice(1);

  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      {
        '@type': 'ListItem',
        position: 1,
        name: 'Home',
        item: 'https://explorepune-guide.vercel.app/',
      },
      {
        '@type': 'ListItem',
        position: 2,
        name: 'Destinations',
        item: 'https://explorepune-guide.vercel.app/destinations',
      },
      {
        '@type': 'ListItem',
        position: 3,
        name: categoryName,
        item: `https://explorepune-guide.vercel.app/destinations/${encodeURIComponent(categorySlug)}`,
      },
      {
        '@type': 'ListItem',
        position: 4,
        name: place.name,
        item: canonicalUrl,
      },
    ],
  };

  const faqSchema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: [
      {
        '@type': 'Question',
        name: `What is the ticket entry fee for ${place.name}?`,
        acceptedAnswer: {
          '@type': 'Answer',
          text:
            place.fee_status === 'free' || place.entry_fee === 0
              ? `Entry to ${place.name} is completely free for all visitors.`
              : place.entry_fee
              ? `The ticket entry fee for ${place.name} is ₹${place.entry_fee} per adult.${place.fee_details?.foreigner ? ` For international tourists, entry fee is ₹${place.fee_details.foreigner}.` : ''}`
              : `Standard admission fees apply. Visitors can verify current municipal or ASI ticketing at the entrance gate.`,
        },
      },
      {
        '@type': 'Question',
        name: `What are the visiting hours for ${place.name}?`,
        acceptedAnswer: {
          '@type': 'Answer',
          text:
            place.place_hours && place.place_hours.length > 0
              ? `${place.name} is open from ${place.place_hours[0].opens_at || '9:00 AM'} to ${place.place_hours[0].closes_at || '6:00 PM'}.${place.place_hours[0].days ? ` (${place.place_hours[0].days})` : ''}`
              : `${place.name} is typically accessible daily from sunrise to sunset (approx. 6:00 AM to 6:00 PM). Visiting during daylight hours is recommended.`,
        },
      },
      {
        '@type': 'Question',
        name: `Where is ${place.name} located in Pune?`,
        acceptedAnswer: {
          '@type': 'Answer',
          text: `${place.name} is located at ${place.address || 'Pune District, Maharashtra, India'}. Visitors can reach it using Pune Metro, PMPML public transit, or local taxis.`,
        },
      },
      {
        '@type': 'Question',
        name: `What is the best time to visit ${place.name}?`,
        acceptedAnswer: {
          '@type': 'Answer',
          text:
            place.best_time ||
            'The ideal time to visit is between October and March during Pune’s pleasant winter weather, or early morning hours for cooler conditions and clear sightseeing.',
        },
      },
    ],
  };

  const touristAttractionSchema = {
    '@context': 'https://schema.org',
    '@type': 'TouristAttraction',
    name: place.name,
    alternateName: place.name_mr || undefined,
    description: place.description || undefined,
    image: place.image_url ? `https://explorepune-guide.vercel.app${place.image_url}` : undefined,
    url: canonicalUrl,
    mainEntityOfPage: canonicalUrl,
    hasMap:
      place.latitude && place.longitude
        ? `https://www.google.com/maps/search/?api=1&query=${place.latitude},${place.longitude}`
        : undefined,
    address: {
      '@type': 'PostalAddress',
      streetAddress: place.address || undefined,
      addressLocality: 'Pune',
      addressRegion: 'Maharashtra',
      addressCountry: 'IN',
    },
    geo:
      place.latitude && place.longitude
        ? {
            '@type': 'GeoCoordinates',
            latitude: place.latitude,
            longitude: place.longitude,
          }
        : undefined,
    isAccessibleForFree: place.fee_status === 'free' || place.entry_fee === 0,
    priceRange: place.fee_status === 'free' || place.entry_fee === 0 ? 'Free' : `₹${place.entry_fee}`,
    currenciesAccepted: 'INR',
    publicAccess: true,
    touristType: ['Heritage', 'History', 'Culture', 'Tourism', 'Sightseeing'],
    offers: {
      '@type': 'Offer',
      price: place.fee_status === 'free' || place.entry_fee === 0 ? '0' : String(place.entry_fee || '0'),
      priceCurrency: 'INR',
      availability: 'https://schema.org/InStock',
      url: canonicalUrl,
    },
    openingHoursSpecification: (() => {
      if (place.place_hours && place.place_hours.length > 0) {
        return place.place_hours.map((h: any) => ({
          '@type': 'OpeningHoursSpecification',
          dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
          opens: h.opens_at || '06:00',
          closes: h.closes_at || '18:00',
        }));
      }
      const parsed = parseOpeningHoursRange(place.opening_hours);
      const toHhMm = (mins: number) =>
        `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
      return [
        {
          '@type': 'OpeningHoursSpecification',
          dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
          opens: parsed.opensMinuteOfDay !== undefined ? toHhMm(parsed.opensMinuteOfDay) : '06:00',
          closes: parsed.closesMinuteOfDay !== undefined ? toHhMm(parsed.closesMinuteOfDay) : '18:00',
        },
      ];
    })(),
  };

  const { places: pool } = await getCachedPlacesData();
  const relatedPlaces = getRelatedPlaces(place, pool, 4);

  let initialLiveStatus = null;
  try {
    initialLiveStatus = await getDestinationLiveStatus(target);
  } catch (err) {
    console.warn(`[PlaceDetailPage] Live status fetch failed for ${target}:`, err);
  }

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(touristAttractionSchema) }}
      />
      <PlaceDetailClient
        place={place}
        relatedPlaces={relatedPlaces}
        initialLiveStatus={initialLiveStatus || undefined}
      />
    </>
  );
}
