import { describe, it, expect } from 'vitest';
import { generateCleanItineraryPdf } from '@/lib/generateCleanItineraryPdf';
import type { ItineraryPdfData, ItineraryPdfStop } from '@/lib/generateItineraryPdf';

const BASE_STOPS: ItineraryPdfStop[] = [
  {
    index: 1,
    placeSlug: 'shaniwar-wada',
    name: 'Shaniwar Wada',
    nameMr: 'शनिवार वाडा',
    arrivalTime: '09:15 AM',
    departureTime: '10:30 AM',
    visitMinutes: 75,
    travelMinutes: 15,
    entryCost: 25,
    latitude: 18.5195,
    longitude: 73.8553,
    nearestMetro: 'Budhwar Peth Metro',
    nearestBus: 'PMPML Bus 24',
  },
  {
    index: 2,
    placeSlug: 'sinhagad-fort',
    name: 'Sinhagad Fort',
    nameMr: 'सिंहगड किल्ला',
    arrivalTime: '11:30 AM',
    departureTime: '01:30 PM',
    visitMinutes: 220,
    travelMinutes: 60,
    entryCost: 50,
    latitude: 18.3663,
    longitude: 73.7559,
    nearestBus: 'PMPML Bus 50 to Donje',
  },
];

const SAMPLE_DATA: ItineraryPdfData = {
  userName: 'Suraj Dhok',
  planTitle: 'Peshwa Heritage & Sinhagad Trail',
  planTitleMr: 'पेशवे वारसा आणि सिंहगड सफर',
  planTheme: 'Forts, historic wadas, and verified transit connections',
  planThemeMr: 'किल्ले, ऐतिहासिक वाडे आणि सार्वजनिक वाहतूक',
  badge: '🏰',
  startLocationName: 'Central Pune (Shaniwar Wada)',
  startTime: '09:00 AM',
  travelMode: 'public_transit',
  totalDurationMinutes: 270,
  bufferMinutes: 20,
  estimatedCost: 75,
  totalDistanceKm: 28.4,
  stops: BASE_STOPS,
};

describe('Magazine-Grade Bilingual Trip Planner PDF (English & Marathi)', () => {
  it('generates a 5-page magazine PDF for 2 stops in English (Cover, Map/Timeline, Profiles, Culture/Budget, Closing)', async () => {
    const doc = await generateCleanItineraryPdf(SAMPLE_DATA, 'en');
    expect(doc).toBeDefined();
    expect(doc.getNumberOfPages()).toBe(5);
    const output = doc.output();
    expect(output).toContain('EXPLORE PUNE');
    expect(output).toContain('Shaniwar Wada');
    expect(output).toContain('Sinhagad Fort');
    expect(output).toContain('Every journey has a story. Make Pune yours.');
  });

  it('generates a separate Marathi magazine PDF cleanly without throwing', async () => {
    const doc = await generateCleanItineraryPdf(SAMPLE_DATA, 'mr');
    expect(doc).toBeDefined();
    expect(doc.getNumberOfPages()).toBe(5);
    expect(doc.output().length).toBeGreaterThan(5000);
  });

  it('adapts dynamically for 1 stop, 5 stops, and 10 stops with missing optional data', async () => {
    const oneStop = await generateCleanItineraryPdf(
      { ...SAMPLE_DATA, stops: [BASE_STOPS[0]] },
      'en'
    );
    expect(oneStop.getNumberOfPages()).toBe(5);

    const fiveStops = await generateCleanItineraryPdf(
      {
        ...SAMPLE_DATA,
        stops: Array.from({ length: 5 }, (_, i) => ({
          index: i + 1,
          name: `Long Pune Destination Name Number ${i + 1} With Heritage Significance`,
          visitMinutes: 45,
          travelMinutes: 15,
        })),
      },
      'en'
    );
    expect(fiveStops.getNumberOfPages()).toBe(7);

    const tenStops = await generateCleanItineraryPdf(
      {
        ...SAMPLE_DATA,
        stops: Array.from({ length: 10 }, (_, i) => ({
          index: i + 1,
          name: `Pune Stop ${i + 1}`,
          visitMinutes: 30,
          travelMinutes: 10,
        })),
      },
      'mr'
    );
    expect(tenStops.getNumberOfPages()).toBe(9);
  });

  it('supports Travel & Memory editions, clickable PDF hyperlinks, group budget, and Not available fallbacks', async () => {
    const travelDoc = await generateCleanItineraryPdf(
      {
        ...SAMPLE_DATA,
        travelersCount: 4,
        stops: [
          ...BASE_STOPS,
          { index: 3, name: 'Unlisted Spot', visitMinutes: 30, travelMinutes: 10 },
        ],
      },
      'en',
      { edition: 'travel' }
    );
    const travelOut = travelDoc.output();
    expect(travelOut).toContain('Not available');
    expect(travelOut).toContain('4 Travelers');
    expect(travelOut).toContain('Est. Group \\(4\\):');
    expect(travelOut).toContain('https://www.google.com/maps/');
    expect(travelOut).toContain('com.pmpml.aplapmpml');
    expect(travelOut).toContain('https://explorepune-guide.vercel.app/places/shaniwar-wada');

    const memoryDoc = await generateCleanItineraryPdf(
      { ...SAMPLE_DATA, travelersCount: 2 },
      'en',
      { edition: 'memory' }
    );
    expect(memoryDoc.getNumberOfPages()).toBe(3);
    const memoryOut = memoryDoc.output();
    expect(memoryOut).toContain('Memory Edition');
    expect(memoryOut).toContain('Memories & Personal Notes:');
  });
});
