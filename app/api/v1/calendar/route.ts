import { NextRequest, NextResponse } from 'next/server';
import { isFeatureEnabled } from '@/lib/featureFlags';
import { isLimited } from '@/lib/rateLimit';
import { getCachedPlacesData } from '@/lib/serverPlaces';
import {
  evaluatePlaceSafetyStatus,
  fetchPuneOpenMeteoForecast,
  getReviewedAdvisories,
} from '@/lib/safetyCalendar';

export async function GET(req: NextRequest) {
  if (!isFeatureEnabled('safetyCalendar')) {
    return NextResponse.json(
      { error: { code: 'FEATURE_DISABLED', message: 'Safety calendar is disabled.' } },
      { status: 404 }
    );
  }

  if (isLimited(req, 'safety-calendar-api', 120, 60_000)) {
    return NextResponse.json(
      { error: { code: 'RATE_LIMITED', message: 'Too many requests.' } },
      { status: 429, headers: { 'Retry-After': '30' } }
    );
  }

  const slug = req.nextUrl.searchParams.get('slug')?.trim().toLowerCase();
  const date = req.nextUrl.searchParams.get('date')?.trim() || undefined;

  const [forecast, advisories] = await Promise.all([
    fetchPuneOpenMeteoForecast(),
    Promise.resolve(getReviewedAdvisories()),
  ]);

  if (slug) {
    const { places } = await getCachedPlacesData();
    const place = places.find((p: any) => (p.slug || p.id) === slug);
    if (!place) {
      return NextResponse.json(
        { error: { code: 'NOT_FOUND', message: 'Destination not found.' } },
        { status: 404 }
      );
    }

    const evaluation = evaluatePlaceSafetyStatus(
      {
        slug: place.slug || place.id,
        name: place.name,
        category: place.category,
        category_slug: place.category_slug,
        verification_tier: place.verification_tier,
        opening_hours: place.opening_hours,
      },
      advisories,
      forecast,
      date
    );

    return NextResponse.json(
      { evaluation, forecast },
      { headers: { 'Cache-Control': 'public, s-maxage=1800, stale-while-revalidate=3600' } }
    );
  }

  return NextResponse.json(
    { forecast, advisories },
    { headers: { 'Cache-Control': 'public, s-maxage=1800, stale-while-revalidate=3600' } }
  );
}
