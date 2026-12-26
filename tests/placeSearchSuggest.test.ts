import { describe, it, expect } from 'vitest';
import { suggestPlaces, SearchablePlaceItem } from '@/lib/placeSearchSuggest';

const PLACES: SearchablePlaceItem[] = [
  { slug: 'sinhagad-fort', name: 'Sinhagad Fort', name_mr: 'सिंहगड किल्ला', category: 'Forts', popularity_score: 98 },
  { slug: 'shaniwar-wada', name: 'Shaniwar Wada', name_mr: 'शनिवार वाडा', category: 'Heritage', popularity_score: 99 },
  { slug: 'aga-khan-palace', name: 'Aga Khan Palace', name_mr: 'आगाखान पॅलेस', category: 'Heritage', popularity_score: 92 },
  { slug: 'shreemant-dagdusheth-halwai-ganpati', name: 'Dagdusheth Halwai Ganpati', name_mr: 'दगडूशेठ हलवाई गणपती', category: 'Temples', popularity_score: 99 },
  { slug: 'khadakwasla-dam', name: 'Khadakwasla Dam', name_mr: 'खडकवासला धरण', category: 'Nature', popularity_score: 88 },
];

describe('Place Search Autocomplete (suggestPlaces)', () => {
  it('guesses places immediately from partial prefixes', () => {
    const res = suggestPlaces(PLACES, 'sin');
    expect(res[0]?.slug).toBe('sinhagad-fort');
  });

  it('guesses places from small spelling typos', () => {
    expect(suggestPlaces(PLACES, 'singhad')[0]?.slug).toBe('sinhagad-fort');
    expect(suggestPlaces(PLACES, 'shaniwr')[0]?.slug).toBe('shaniwar-wada');
  });

  it('guesses places in Marathi Devanagari', () => {
    const res = suggestPlaces(PLACES, 'दगडू');
    expect(res[0]?.slug).toBe('shreemant-dagdusheth-halwai-ganpati');
  });

  it('returns empty array on blank query', () => {
    expect(suggestPlaces(PLACES, '   ')).toEqual([]);
  });
});
