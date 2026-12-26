import React from 'react';
import { notFound } from 'next/navigation';
import { isFeatureEnabled } from '@/lib/featureFlags';
import { getCachedPlacesData } from '@/lib/serverPlaces';
import { fetchPuneOpenMeteoForecast, getReviewedAdvisories } from '@/lib/safetyCalendar';
import SafetyCalendarClient from '@/components/SafetyCalendarClient';

export const revalidate = 3600;

export default async function SafetyCalendarPage() {
  if (!isFeatureEnabled('safetyCalendar')) {
    notFound();
  }

  const [{ places }, forecast] = await Promise.all([
    getCachedPlacesData(),
    fetchPuneOpenMeteoForecast(),
  ]);
  const advisories = getReviewedAdvisories();
  const todayIstIso = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

  const compactPlaces = places.map((p: any) => ({
    slug: p.slug || p.id,
    name: p.name,
    name_mr: p.name_mr,
    category: p.category,
    category_slug: p.category_slug,
    verification_tier: p.verification_tier,
    opening_hours: p.opening_hours,
  }));

  return (
    <SafetyCalendarClient
      places={compactPlaces}
      advisories={advisories}
      forecast={forecast}
      todayIstIso={todayIstIso}
    />
  );
}
