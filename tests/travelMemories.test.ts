import { describe, it, expect, beforeEach } from 'vitest';
import placesCatalog from '@/data/pune_places_220.json';
import { ALL_PLACE_THEMES, themeSignature } from '@/lib/memories/placeThemes';
import {
  groupVisitsByDay,
  groupVisitsByMonth,
  groupVisitsByYear,
  toKolkataDateKey,
} from '@/lib/memories/grouping';
import { computeConstrainedDimensions, MAX_LONGEST_SIDE_PX } from '@/lib/memories/imagePrivacy';
import {
  deleteUserMemoryPhoto,
  listUserMemoryPhotos,
  saveUserMemoryPhoto,
} from '@/lib/memories/storage';
import { render, exportCanvasToBlob } from '@/lib/memories/renderer';
import { computeMemorySuggestions } from '@/lib/memories/suggestions';
import { MEMORY_SIZES, type MemoryRenderSettings } from '@/lib/memories/types';
import type { DestinationVisitRecord } from '@/lib/memoryAlbumStorage';

describe('My Travel Memories — Comprehensive Verification Suite', () => {
  beforeEach(() => {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.clear();
    }
  });

  it('1. generates a unique theme combination for every single destination (220/106)', () => {
    expect(ALL_PLACE_THEMES.length).toBe(placesCatalog.length);
    const signatures = new Set(ALL_PLACE_THEMES.map(themeSignature));
    expect(signatures.size).toBe(ALL_PLACE_THEMES.length);
  });

  it('2. groups visits accurately around midnight in Asia/Kolkata (IST)', () => {
    // 2026-12-15T18:15:00Z = 2026-12-15 23:45 IST
    // 2026-12-15T18:45:00Z = 2026-12-16 00:15 IST
    expect(toKolkataDateKey('2026-12-15T18:15:00Z')).toBe('2026-12-15');
    expect(toKolkataDateKey('2026-12-15T18:45:00Z')).toBe('2026-12-16');

    const visits: DestinationVisitRecord[] = [
      {
        id: 'v1',
        placeId: 'sinhagad-fort',
        placeSlug: 'sinhagad-fort',
        placeName: 'Sinhagad Fort',
        visitDate: '2026-12-15',
        visitedDate: '2026-12-15T18:15:00Z',
        createdAt: '2026-12-15T18:15:00Z',
      },
      {
        id: 'v2',
        placeId: 'shaniwar-wada',
        placeSlug: 'shaniwar-wada',
        placeName: 'Shaniwar Wada',
        visitDate: '2026-12-16',
        visitedDate: '2026-12-15T18:45:00Z',
        createdAt: '2026-12-15T18:45:00Z',
      },
    ];

    const groups = groupVisitsByDay(visits, placesCatalog as any[]);
    expect(groups.length).toBe(2);
    expect(groups[0].dateKey).toBe('2026-12-16');
    expect(groups[1].dateKey).toBe('2026-12-15');
  });

  it('3. groups monthly visits and produces all 12 months with calm empty-month flags in yearly view', () => {
    const visits: DestinationVisitRecord[] = [
      {
        id: 'm1',
        placeId: 'shaniwar-wada',
        placeSlug: 'shaniwar-wada',
        placeName: 'Shaniwar Wada',
        visitDate: '2026-03-10',
        createdAt: '2026-03-10T10:00:00Z',
      },
      {
        id: 'm2',
        placeId: 'aga-khan-palace',
        placeSlug: 'aga-khan-palace',
        placeName: 'Aga Khan Palace',
        visitDate: '2026-03-22',
        createdAt: '2026-03-22T11:00:00Z',
      },
    ];

    const march = groupVisitsByMonth(visits, placesCatalog as any[], [], 2026, 3);
    expect(march.totalVisits).toBe(2);
    expect(march.uniquePlaces).toBe(2);

    const yearly = groupVisitsByYear(visits, placesCatalog as any[], [], 2026);
    expect(yearly.months.length).toBe(12);
    expect(yearly.months[2].isEmpty).toBe(false); // March
    expect(yearly.months[0].isEmpty).toBe(true); // January empty
  });

  it('4. constrains uploaded image dimensions to <= 2000px longest side', () => {
    const landscape = computeConstrainedDimensions(4000, 3000);
    expect(Math.max(landscape.width, landscape.height)).toBe(MAX_LONGEST_SIDE_PX);
    expect(landscape.width).toBe(2000);
    expect(landscape.height).toBe(1500);

    const small = computeConstrainedDimensions(800, 600);
    expect(small).toEqual({ width: 800, height: 600 });
  });

  it('5. isolates user memory photos so User B cannot access or delete User A photos', async () => {
    await saveUserMemoryPhoto('user-a', {
      id: 'photo-a1',
      destination_id: 'sinhagad-fort',
      visit_date: '2026-12-16',
      storage_path: 'user-a/sinhagad.jpg',
      data_url: 'data:image/jpeg;base64,AAA',
      crop: { x: 0, y: 0, zoom: 1 },
    });

    const userAPhotos = await listUserMemoryPhotos('user-a');
    const userBPhotos = await listUserMemoryPhotos('user-b');

    expect(userAPhotos.length).toBe(1);
    expect(userBPhotos.length).toBe(0);

    await deleteUserMemoryPhoto('user-b', 'photo-a1');
    const stillForA = await listUserMemoryPhotos('user-a');
    expect(stillForA.length).toBe(1);
  });

  it('6. renders all 3 sizes (portrait, square, landscape) with long names and exports PNG & JPG blobs', async () => {
    const calls: string[] = [];
    const mockCtx: any = {
      save: () => calls.push('save'),
      restore: () => calls.push('restore'),
      fillRect: () => {},
      strokeRect: () => {},
      beginPath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      arc: () => {},
      arcTo: () => {},
      quadraticCurveTo: () => {},
      closePath: () => {},
      clip: () => {},
      fill: () => {},
      stroke: () => {},
      translate: () => {},
      rotate: () => {},
      fillText: () => {},
      measureText: (txt: string) => ({ width: txt.length * 14 }),
      createLinearGradient: () => ({ addColorStop: () => {} }),
      drawImage: () => {},
    };

    const settings: MemoryRenderSettings = {
      fontChoice: 'editorial',
      accentColor: '#047857',
      paperTone: 'ivory',
      photoCrop: { x: 0, y: 0, zoom: 1 },
    };

    for (const sizeKey of Object.keys(MEMORY_SIZES) as Array<keyof typeof MEMORY_SIZES>) {
      await render(
        mockCtx,
        'place',
        {
          kind: 'place',
          payload: {
            placeName:
              'Shreemant Dagdusheth Halwai Sarvajanik Ganpati Mandir Budhwar Peth Pune',
            locationText: 'Budhwar Peth, Pune, Maharashtra 411002',
            visitDateText: '2026-12-16',
            photoUrl: null,
            theme: ALL_PLACE_THEMES[0],
          },
        },
        settings,
        sizeKey
      );
    }

    const fakeCanvas: any = {
      toBlob: (cb: (b: Blob | null) => void, type?: string) =>
        cb(new Blob(['img'], { type: type || 'image/png' })),
    };

    const pngBlob = await exportCanvasToBlob(fakeCanvas, 'png');
    const jpgBlob = await exportCanvasToBlob(fakeCanvas, 'jpg');
    expect(pngBlob.type).toBe('image/png');
    expect(jpgBlob.type).toBe('image/jpeg');
    expect(calls.length).toBeGreaterThan(0);
  });

  it('7. Supports 5 aspect ratios including 9:16 IG Story and High-Res Poster plus Studio settings', async () => {
    expect(Object.keys(MEMORY_SIZES)).toEqual(['portrait', 'story', 'square', 'landscape', 'poster']);
    expect(MEMORY_SIZES.story.width).toBe(1080);
    expect(MEMORY_SIZES.story.height).toBe(1920);
    expect(MEMORY_SIZES.poster.width).toBe(1600);
    expect(MEMORY_SIZES.poster.height).toBe(2400);

    const mockCtx: any = {
      canvas: { width: 1080, height: 1920 },
      fillStyle: '#000',
      strokeStyle: '#000',
      lineWidth: 1,
      font: '16px sans-serif',
      textAlign: 'left',
      filter: 'none',
      save: () => {},
      restore: () => {},
      fillRect: () => {},
      strokeRect: () => {},
      beginPath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      arc: () => {},
      arcTo: () => {},
      quadraticCurveTo: () => {},
      closePath: () => {},
      clip: () => {},
      fill: () => {},
      stroke: () => {},
      translate: () => {},
      rotate: () => {},
      fillText: () => {},
      measureText: (txt: string) => ({ width: txt.length * 12 }),
      createLinearGradient: () => ({ addColorStop: () => {} }),
      drawImage: () => {},
    };

    const studioSettings: MemoryRenderSettings = {
      fontChoice: 'heritage',
      accentColor: '#B45309',
      paperTone: 'sand',
      photoCrop: { x: 0.1, y: -0.1, zoom: 1.3 },
      customCaption: 'Morning mist over Sinhagad bastions.',
      textPosition: 'top',
      brightness: 115,
      contrast: 110,
      saturation: 120,
      warmth: 15,
      exposure: 10,
      rotation: 90,
      filterPreset: 'sahyadri',
      frameStyle: 'polaroid',
    };

    await render(
      mockCtx,
      'place',
      {
        kind: 'place',
        payload: {
          placeName: 'Sinhagad Fort',
          locationText: 'Donje Gaon, Pune',
          visitDateText: '2026-12-20',
          photoUrl: null,
          theme: ALL_PLACE_THEMES[0],
        },
      },
      studioSettings,
      'story'
    );
  });

  it('8. Computes smart auto-suggestions strictly from real visits without inventing empty data', () => {
    const emptySuggestions = computeMemorySuggestions([], [], placesCatalog as any, false);
    expect(emptySuggestions).toEqual([]);

    const sampleVisits: DestinationVisitRecord[] = [
      {
        id: 'v1',
        placeId: 'sinhagad-fort',
        placeSlug: 'sinhagad-fort',
        placeName: 'Sinhagad Fort',
        visitDate: '2026-12-15',
        visitedDate: '2026-12-15T10:00:00+05:30',
        createdAt: '2026-12-15T10:00:00+05:30',
      },
      {
        id: 'v2',
        placeId: 'shaniwar-wada',
        placeSlug: 'shaniwar-wada',
        placeName: 'Shaniwar Wada',
        visitDate: '2026-12-15',
        visitedDate: '2026-12-15T15:00:00+05:30',
        createdAt: '2026-12-15T15:00:00+05:30',
      },
    ];

    const suggestions = computeMemorySuggestions(sampleVisits, [], placesCatalog as any, false);
    expect(suggestions.map((s) => s.category)).toEqual(['place', 'day_trip', 'monthly', 'yearly']);
    expect(suggestions[0].slug).toBe('sinhagad-fort');
    expect(suggestions[1].dayKey).toBe('2026-12-15');
    expect(suggestions[2].month).toBe(12);
    expect(suggestions[3].year).toBe(2026);
  });
});
