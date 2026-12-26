import type { DestinationVisitRecord } from '@/lib/memoryAlbumStorage';
import {
  groupVisitsByDay,
  groupVisitsByMonth,
  groupVisitsByYear,
  toKolkataDateKey,
  type PlaceSummaryInput,
} from './grouping';
import type { MemoryCategory, MemoryPhotoRecord } from './types';

export interface MemorySuggestion {
  id: string;
  category: MemoryCategory;
  title: string;
  subtitle: string;
  slug?: string;
  dayKey?: string;
  year?: number;
  month?: number;
}

/**
 * Computes "Create My Memory Automatically" suggestions strictly from real
 * user visits and private uploaded photos. Never invents stats or empty months.
 */
export function computeMemorySuggestions(
  visits: DestinationVisitRecord[],
  userPhotos: MemoryPhotoRecord[],
  allPlaces: PlaceSummaryInput[],
  isMr = false
): MemorySuggestion[] {
  const suggestions: MemorySuggestion[] = [];
  const placeBySlug = new Map(allPlaces.map((p) => [p.slug, p]));

  // 1. Place suggestion from most recent user photo or visit
  const latestPhoto = userPhotos[0];
  const latestVisit = visits[0];
  const targetSlug =
    latestPhoto?.destination_id || latestVisit?.placeSlug || latestVisit?.placeId;
  if (targetSlug) {
    const place = placeBySlug.get(targetSlug);
    const placeName = isMr ? place?.name_mr || place?.name || targetSlug : place?.name || targetSlug;
    suggestions.push({
      id: `place-${targetSlug}`,
      category: 'place',
      slug: targetSlug,
      title: isMr
        ? `तुमच्या ${placeName} स्मृती तयार आहेत`
        : `Your ${placeName} memories are ready to create`,
      subtitle: latestPhoto
        ? isMr
          ? 'तुमच्या खाजगी फोटोसह'
          : 'Includes your private photo'
        : isMr
          ? 'तुमच्या नोंदवलेल्या भेटीवरून'
          : 'From your logged visit',
    });
  }

  // 2. Day Trip suggestion if there is at least one logged day
  const dayGroups = groupVisitsByDay(visits, allPlaces, userPhotos);
  if (dayGroups.length > 0) {
    const bestDay = dayGroups.find((d) => d.totalPlaces >= 2) || dayGroups[0];
    suggestions.push({
      id: `day-${bestDay.dateKey}`,
      category: 'day_trip',
      dayKey: bestDay.dateKey,
      title: isMr
        ? `${bestDay.displayDate} ची एकदिवसीय सहल तयार करा`
        : `Create ${bestDay.displayDate} day trip collage`,
      subtitle: isMr
        ? `${bestDay.totalPlaces} ठिकाणे जोडलेली`
        : `${bestDay.totalPlaces} ${bestDay.totalPlaces === 1 ? 'place' : 'places'} visited`,
    });
  }

  // 3. Monthly recap suggestion from the latest month that actually has visits
  const latestDateKey =
    latestVisit
      ? toKolkataDateKey(latestVisit.visitedDate || latestVisit.visitDate || latestVisit.createdAt)
      : latestPhoto?.visit_date
        ? toKolkataDateKey(latestPhoto.visit_date)
        : null;

  if (latestDateKey) {
    const [yStr, mStr] = latestDateKey.split('-');
    const year = Number(yStr);
    const month = Number(mStr);
    if (Number.isFinite(year) && Number.isFinite(month)) {
      const mGroup = groupVisitsByMonth(visits, allPlaces, userPhotos, year, month);
      if (mGroup.totalVisits > 0) {
        suggestions.push({
          id: `month-${mGroup.monthKey}`,
          category: 'monthly',
          year,
          month,
          title: isMr
            ? `तुमचा ${mGroup.monthName} ${year} प्रवास सारांश तयार करा`
            : `Create your ${mGroup.monthName} travel recap`,
          subtitle: isMr
            ? `${mGroup.uniquePlaces} ठिकाणे • ${mGroup.totalVisits} भेटी`
            : `${mGroup.uniquePlaces} places • ${mGroup.totalVisits} visits`,
        });
      }

      // 4. Yearly story suggestion if year has real visits
      const yGroup = groupVisitsByYear(visits, allPlaces, userPhotos, year);
      if (yGroup.totalVisits > 0) {
        suggestions.push({
          id: `year-${year}`,
          category: 'yearly',
          year,
          title: isMr
            ? `तुमची ${year} प्रवास कथा तयार आहे`
            : `Your ${year} travel story is ready`,
          subtitle: isMr
            ? `${yGroup.uniquePlaces} ठिकाणे एक्सप्लोर केली`
            : `${yGroup.uniquePlaces} destinations explored`,
        });
      }
    }
  }

  return suggestions;
}
