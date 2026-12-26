export interface SearchablePlaceItem {
  id?: string;
  slug: string;
  name: string;
  name_mr?: string;
  category_slug?: string;
  category_name?: string;
  category_name_mr?: string;
  category?: string;
  image_url?: string;
  popularity_score?: number;
}

function editDistanceAtMost3(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 3) return 4;
  const dp: number[] = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    let rowMin = dp[0];
    for (let j = 1; j <= b.length; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
      if (dp[j] < rowMin) rowMin = dp[j];
    }
    if (rowMin > 3) return 4;
  }
  return dp[b.length];
}

function isSubsequence(needle: string, haystack: string): boolean {
  if (needle.length < 3 || needle.length > haystack.length) return false;
  let i = 0;
  for (let j = 0; j < haystack.length && i < needle.length; j++) {
    if (needle[i] === haystack[j]) i++;
  }
  return i === needle.length;
}

/**
 * Ranks and returns the top matching places for partial queries,
 * Marathi queries, and minor spelling typos (e.g. "singhad" -> "Sinhagad Fort").
 */
export function suggestPlaces<T extends SearchablePlaceItem>(
  places: T[],
  rawQuery: string,
  limit = 6
): T[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q || !places || places.length === 0) return [];

  const scored: Array<{ item: T; score: number }> = [];

  for (const item of places) {
    const name = (item.name || '').toLowerCase();
    const nameMr = (item.name_mr || '').toLowerCase();
    const slug = (item.slug || '').toLowerCase();
    const cat = (item.category_name || item.category || item.category_slug || '').toLowerCase();

    let score = 0;

    if (name.startsWith(q) || nameMr.startsWith(q)) {
      score = 120;
    } else if (
      name.split(/\s+/).some((w) => w.startsWith(q)) ||
      nameMr.split(/\s+/).some((w) => w.startsWith(q))
    ) {
      score = 95;
    } else if (name.includes(q) || nameMr.includes(q) || slug.includes(q)) {
      score = 75;
    } else if (cat.includes(q)) {
      score = 45;
    } else if (q.length >= 4) {
      const words = name.split(/[\s-]+/).filter((w) => w.length >= 4);
      let bestDist = 4;
      for (const w of words) {
        const prefix = w.slice(0, Math.min(w.length, q.length + 1));
        const d = Math.min(editDistanceAtMost3(q, w), editDistanceAtMost3(q, prefix));
        if (d < bestDist) bestDist = d;
      }
      const maxAllowed = q.length >= 6 ? 3 : 2;
      if (bestDist <= maxAllowed) {
        score = 55 - bestDist * 10;
      } else if (isSubsequence(q, name.replace(/\s+/g, ''))) {
        score = 25;
      }
    }

    if (score > 0) {
      const pop = typeof item.popularity_score === 'number' ? item.popularity_score : 50;
      scored.push({ item, score: score + pop * 0.05 });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((s) => s.item);
}
