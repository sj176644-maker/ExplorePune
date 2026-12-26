'use client';
/* eslint-disable @next/next/no-img-element */

import React, { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useLanguage } from '@/lib/LanguageContext';
import { getAllPlaces } from '@/lib/experience/selectors';
import { ExperiencePlace } from '@/lib/experience/types';
import {
  PUNE_TALUKAS,
  getTalukaOrRegion,
  MapStyleKey,
} from '@/lib/experience/puneDistrictData';
import type { MapLayerState } from '@/components/experience/DistrictMapControls';
import type { DistrictMapHandle } from '@/components/experience/LivePuneDistrictMap';
import { openDirectionsModal } from '@/lib/navigationService';
import { suggestPlaces } from '@/lib/placeSearchSuggest';
import SearchSuggestionsDropdown from '@/components/SearchSuggestionsDropdown';
import {
  Search,
  RotateCcw,
  Maximize2,
  Minimize2,
  MapPin,
  Clock,
  Ticket,
  Navigation,
  ExternalLink,
  X,
  Layers,
  Footprints,
  Box,
  Satellite,
} from 'lucide-react';
import './experience.css';

const LivePuneDistrictMap = dynamic(
  () => import('@/components/experience/LivePuneDistrictMap'),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-full flex flex-col items-center justify-center bg-slate-50 dark:bg-black text-slate-600 dark:text-zinc-400 gap-3">
        <div className="w-8 h-8 rounded-full border-2 border-slate-400 dark:border-zinc-600 border-t-transparent animate-spin" />
        <p className="text-sm font-medium">Loading Pune District Map…</p>
      </div>
    ),
  }
);

const CATEGORY_PILLS = [
  { id: 'all', en: 'All', mr: 'सर्व' },
  { id: 'forts', en: 'Forts', mr: 'किल्ले' },
  { id: 'heritage', en: 'Heritage', mr: 'वारसा' },
  { id: 'temples', en: 'Temples', mr: 'मंदिरे' },
  { id: 'nature', en: 'Nature', mr: 'निसर्ग' },
  { id: 'museums', en: 'Museums', mr: 'संग्रहालये' },
  { id: 'parks', en: 'Parks', mr: 'उद्याने' },
  { id: 'food', en: 'Food', mr: 'खाद्यपदार्थ' },
];

const MAP_MODES: Array<{ key: 'model' | 'satellite'; en: string; mr: string }> = [
  { key: 'model', en: '3D', mr: '३डी' },
  { key: 'satellite', en: 'Satellite Live Map', mr: 'सॅटेलाइट लाइव्ह नकाशा' },
];

export default function ExperiencePage() {
  const { lang } = useLanguage();
  const isMr = lang === 'mr';

  const allPlaces = useMemo(() => getAllPlaces(), []);
  const mapRef = useRef<DistrictMapHandle | null>(null);
  const mapStageRef = useRef<HTMLDivElement | null>(null);

  const [currentStyle, setCurrentStyle] = useState<MapStyleKey>('model');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [selectedTaluka, setSelectedTaluka] = useState('all');
  const [selectedPlace, setSelectedPlace] = useState<ExperiencePlace | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchActiveIdx, setSearchActiveIdx] = useState(-1);
  const expSearchRef = useRef<HTMLDivElement | null>(null);
  const [hoverTaluka, setHoverTaluka] = useState<{ talukaId: string; x: number; y: number } | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [layerState, setLayerState] = useState<MapLayerState>({
    districtBoundary: true,
    talukaBoundaries: true,
    rivers: true,
    highways: true,
    markers: true,
  });

  // Debounce search input to prevent map thrashing
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearchQuery(searchQuery);
    }, 220);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (expSearchRef.current && !expSearchRef.current.contains(e.target as Node)) {
        setIsSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const expSearchSuggestions = useMemo(
    () => (isSearchOpen && searchQuery.trim().length >= 1 ? suggestPlaces(allPlaces, searchQuery, 6) : []),
    [isSearchOpen, searchQuery, allPlaces]
  );

  // Compute place counts per taluka dynamically from the canonical dataset
  const talukaCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const t of PUNE_TALUKAS) counts[t.id] = 0;
    for (const p of allPlaces) {
      const t = getTalukaOrRegion(p.latitude, p.longitude, p.address);
      counts[t.id] = (counts[t.id] || 0) + 1;
    }
    return counts;
  }, [allPlaces]);

  const activeTalukaObj = useMemo(
    () => (selectedTaluka !== 'all' ? PUNE_TALUKAS.find((t) => t.id === selectedTaluka) || null : null),
    [selectedTaluka]
  );

  const activeTalukaPlaces = useMemo(() => {
    if (!activeTalukaObj) return [];
    return allPlaces.filter((p) => {
      const t = getTalukaOrRegion(p.latitude, p.longitude, p.address);
      return t.id === activeTalukaObj.id;
    });
  }, [activeTalukaObj, allPlaces]);

  const featuredPlaces = useMemo(() => allPlaces.slice(0, 6), [allPlaces]);

  const handleTalukaSelect = useCallback((talukaId: string) => {
    setSelectedTaluka(talukaId);
    setSelectedPlace(null);
    mapRef.current?.flyToTaluka(talukaId);
  }, []);

  const handlePlaceSelect = useCallback((place: ExperiencePlace) => {
    setSelectedPlace(place);
    const t = getTalukaOrRegion(place.latitude, place.longitude, place.address);
    setSelectedTaluka(t.id);
    mapRef.current?.flyToPlace(place);
  }, []);

  const handleResetView = useCallback(() => {
    setSelectedTaluka('all');
    setSelectedPlace(null);
    setSelectedCategory('all');
    setSearchQuery('');
    mapRef.current?.resetDistrictView();
  }, []);

  const handleToggleFullscreen = useCallback(() => {
    const el = mapStageRef.current;
    if (!el || typeof document === 'undefined') return;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => {});
    }
  }, []);

  const noopCursor = useCallback(() => {}, []);
  const noopCamera = useCallback(() => {}, []);

  const hoveredTalukaDef = hoverTaluka
    ? PUNE_TALUKAS.find((t) => t.id === hoverTaluka.talukaId)
    : null;

  return (
    <main className="min-h-screen bg-white text-slate-900 dark:bg-black dark:text-zinc-100 transition-colors">
      {/* Top Map Header */}
      <section className="border-b border-slate-200 dark:border-zinc-800 bg-white dark:bg-black px-4 py-5 sm:px-6">
        <div className="mx-auto max-w-7xl flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-slate-500 dark:text-zinc-400">
                {isMr
                  ? `पुणे जिल्हा नकाशा · ${allPlaces.length} ठिकाणे · ${PUNE_TALUKAS.length} तालुके`
                  : `Pune District · ${allPlaces.length} Places · ${PUNE_TALUKAS.length} Talukas`}
              </p>
              <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                {isMr ? 'पुणे जिल्हा ३डी आणि सॅटेलाइट नकाशा' : 'Pune District Map'}
              </h1>
            </div>

            {/* Search & Map Actions */}
            <div className="flex flex-wrap items-center gap-2">
              <div ref={expSearchRef} className="relative">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-zinc-500" />
                <input
                  type="search"
                  autoComplete="off"
                  value={searchQuery}
                  onFocus={() => setIsSearchOpen(true)}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setIsSearchOpen(true);
                    setSearchActiveIdx(-1);
                  }}
                  onKeyDown={(e) => {
                    if (!isSearchOpen || expSearchSuggestions.length === 0) return;
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      setSearchActiveIdx((prev) => (prev + 1) % expSearchSuggestions.length);
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      setSearchActiveIdx((prev) => (prev <= 0 ? expSearchSuggestions.length - 1 : prev - 1));
                    } else if (e.key === 'Escape') {
                      setIsSearchOpen(false);
                    } else if (e.key === 'Enter' && searchActiveIdx >= 0 && expSearchSuggestions[searchActiveIdx]) {
                      e.preventDefault();
                      const chosen = expSearchSuggestions[searchActiveIdx] as ExperiencePlace;
                      handlePlaceSelect(chosen);
                      setSearchQuery(isMr ? chosen.name_mr || chosen.name : chosen.name);
                      setIsSearchOpen(false);
                    }
                  }}
                  placeholder={isMr ? 'ठिकाण किंवा तालुका शोधा…' : 'Search places or talukas…'}
                  className="w-56 sm:w-64 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 py-2 pl-9 pr-3 text-sm text-slate-900 dark:text-zinc-100 placeholder-slate-400 dark:placeholder-zinc-500 focus:border-emerald-600 dark:focus:border-emerald-500 focus:outline-none"
                />
                <SearchSuggestionsDropdown
                  suggestions={expSearchSuggestions}
                  activeIndex={searchActiveIdx}
                  isMr={isMr}
                  onSelect={(item) => {
                    const chosen = item as ExperiencePlace;
                    handlePlaceSelect(chosen);
                    setSearchQuery(isMr ? chosen.name_mr || chosen.name : chosen.name);
                  }}
                  onClose={() => setIsSearchOpen(false)}
                />
              </div>

              <button
                type="button"
                onClick={handleResetView}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-900 transition"
              >
                <RotateCcw size={14} />
                <span>{isMr ? 'रीसेट' : 'Reset'}</span>
              </button>

              <button
                type="button"
                onClick={handleToggleFullscreen}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-900 transition"
              >
                {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                <span className="hidden sm:inline">{isFullscreen ? (isMr ? 'बाहेर पडा' : 'Exit') : (isMr ? 'पूर्ण स्क्रीन' : 'Fullscreen')}</span>
              </button>
            </div>
          </div>

          {/* Filter & Strictly Two Map Options (3D & Satellite Live Map) */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Category Filter */}
            <div className="flex flex-wrap items-center gap-1.5">
              {CATEGORY_PILLS.map((cat) => {
                const active = selectedCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                      active
                        ? 'bg-slate-900 text-white dark:bg-white dark:text-black'
                        : 'border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-slate-700 dark:text-zinc-300 hover:border-slate-400 dark:hover:border-zinc-600'
                    }`}
                  >
                    {isMr ? cat.mr : cat.en}
                  </button>
                );
              })}
            </div>

            {/* Strictly 2 Map Mode Options + Borders Toggle */}
            <div className="flex flex-wrap items-center gap-2">
              <div
                className="inline-flex rounded-lg border border-slate-300 dark:border-zinc-700 bg-slate-100 dark:bg-zinc-950 p-0.5"
                role="group"
                aria-label="Map view mode"
              >
                {MAP_MODES.map((m) => {
                  const active = currentStyle === m.key;
                  return (
                    <button
                      key={m.key}
                      type="button"
                      onClick={() => setCurrentStyle(m.key)}
                      aria-pressed={active}
                      className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                        active
                          ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200'
                      }`}
                    >
                      {m.key === 'model' ? <Box size={13} /> : <Satellite size={13} />}
                      <span>{isMr ? m.mr : m.en}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() =>
                  setLayerState((prev) => ({
                    ...prev,
                    talukaBoundaries: !prev.talukaBoundaries,
                  }))
                }
                aria-pressed={layerState.talukaBoundaries}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                  layerState.talukaBoundaries
                    ? 'border-slate-900 bg-slate-900 text-white dark:border-zinc-200 dark:bg-zinc-200 dark:text-black'
                    : 'border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-slate-700 dark:text-zinc-300'
                }`}
              >
                <Layers size={13} />
                <span>{isMr ? 'सीमा' : 'Borders'}</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Main Interactive Map + Inspector Workspace */}
      <section className="mx-auto max-w-7xl px-4 py-5 sm:px-6">
        <div
          ref={mapStageRef}
          className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch"
        >
          {/* Interactive Map Canvas */}
          <div className="lg:col-span-8 relative h-[520px] sm:h-[620px] rounded-xl overflow-hidden border border-slate-200 dark:border-zinc-800 bg-slate-100 dark:bg-zinc-950 shadow-sm">
            <LivePuneDistrictMap
              ref={mapRef}
              currentStyle={currentStyle}
              layerState={layerState}
              selectedPlace={selectedPlace}
              selectedCategory={selectedCategory}
              selectedTaluka={selectedTaluka}
              searchQuery={debouncedSearchQuery}
              onPlaceSelect={handlePlaceSelect}
              onTalukaSelect={handleTalukaSelect}
              onTalukaHover={setHoverTaluka}
              onCursorMove={noopCursor}
              onCameraChange={noopCamera}
              is3d={true}
              lang={lang}
            />

            {/* Hover-Only Taluka Tooltip */}
            {hoveredTalukaDef && hoverTaluka && (
              <div
                className="pointer-events-none absolute z-30 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-1.5 text-xs shadow-md"
                style={{
                  left: Math.min(Math.max(12, hoverTaluka.x + 14), 520),
                  top: Math.max(12, hoverTaluka.y - 42),
                }}
              >
                <div className="font-bold text-slate-900 dark:text-white">
                  {isMr ? hoveredTalukaDef.nameMr : hoveredTalukaDef.nameEn}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-zinc-400">
                  {talukaCounts[hoveredTalukaDef.id] || 0}{' '}
                  {isMr ? 'ठिकाणे · क्लिक करा' : 'places · Click to select'}
                </div>
              </div>
            )}

            {/* Helper Hint */}
            {!selectedPlace && selectedTaluka === 'all' && (
              <div className="pointer-events-none absolute bottom-3 left-3 z-20 rounded-lg border border-slate-200 dark:border-zinc-800 bg-white/95 dark:bg-zinc-950/95 px-3 py-1.5 text-xs text-slate-700 dark:text-zinc-300 shadow-sm">
                {isMr
                  ? 'कोणत्याही तालुक्यावर किंवा ठिकाणावर क्लिक करा'
                  : 'Select any Taluka or marker on the map to view details'}
              </div>
            )}
          </div>

          {/* Right Inspector Panel (White in Light Mode, Black in Dark Mode) */}
          <aside className="lg:col-span-4 flex flex-col rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-5 max-h-[620px] overflow-y-auto">
            {selectedPlace ? (
              <div className="flex flex-col gap-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-md bg-slate-100 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-slate-700 dark:text-zinc-300">
                    {selectedPlace.category}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedPlace(null)}
                    aria-label="Close destination panel"
                    className="rounded-lg p-1 text-slate-400 dark:text-zinc-500 hover:bg-slate-100 dark:hover:bg-zinc-900 hover:text-slate-900 dark:hover:text-white"
                  >
                    <X size={16} />
                  </button>
                </div>

                {selectedPlace.image_url && (
                  <div className="relative h-44 w-full overflow-hidden rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-100 dark:bg-zinc-900">
                    <img
                      src={selectedPlace.image_url}
                      alt={isMr ? selectedPlace.name_mr || selectedPlace.name : selectedPlace.name}
                      className="h-full w-full object-cover"
                    />
                  </div>
                )}

                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                    {isMr ? selectedPlace.name_mr || selectedPlace.name : selectedPlace.name}
                  </h2>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500 dark:text-zinc-400">
                    <MapPin size={13} className="shrink-0 text-emerald-700 dark:text-emerald-400" />
                    <span>{isMr ? selectedPlace.address_mr || selectedPlace.address : selectedPlace.address}</span>
                  </p>
                </div>

                <p className="text-xs leading-relaxed text-slate-600 dark:text-zinc-300">
                  {isMr
                    ? selectedPlace.description_mr || selectedPlace.description
                    : selectedPlace.description}
                </p>

                <div className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 p-3 text-xs">
                  {selectedPlace.opening_hours && (
                    <div className="flex items-start gap-2 text-slate-700 dark:text-zinc-300">
                      <Clock size={14} className="mt-0.5 shrink-0 text-slate-500 dark:text-zinc-400" />
                      <span>{selectedPlace.opening_hours}</span>
                    </div>
                  )}
                  {selectedPlace.entry_fee && (
                    <div className="flex items-start gap-2 text-slate-700 dark:text-zinc-300">
                      <Ticket size={14} className="mt-0.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                      <span>{selectedPlace.entry_fee}</span>
                    </div>
                  )}
                </div>

                <div className="mt-1 flex flex-wrap gap-2">
                  <Link
                    href={`/places/${selectedPlace.slug}`}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 px-3.5 py-2.5 text-xs font-semibold text-white transition"
                  >
                    <span>{isMr ? 'संपूर्ण माहिती पहा' : 'Explore Destination'}</span>
                    <ExternalLink size={13} />
                  </Link>
                  <button
                    type="button"
                    onClick={() =>
                      openDirectionsModal({
                        id: selectedPlace.id,
                        name: selectedPlace.name,
                        nameMr: selectedPlace.name_mr,
                        latitude: selectedPlace.latitude,
                        longitude: selectedPlace.longitude,
                        address: selectedPlace.address,
                        addressMr: selectedPlace.address_mr,
                        slug: selectedPlace.slug,
                        imageUrl: selectedPlace.image_url,
                        category: selectedPlace.category_slug,
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3.5 py-2.5 text-xs font-semibold text-slate-800 dark:text-zinc-100 hover:bg-slate-50 dark:hover:bg-zinc-800 transition"
                  >
                    <Navigation size={13} />
                    <span>{isMr ? 'मार्ग' : 'Directions'}</span>
                  </button>
                </div>
              </div>
            ) : activeTalukaObj ? (
              <div className="flex flex-col gap-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-md bg-slate-100 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 dark:text-zinc-300">
                    {isMr ? 'निवडलेला तालुका' : 'Selected Taluka'}
                  </span>
                  <button
                    type="button"
                    onClick={handleResetView}
                    className="text-xs font-semibold text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white"
                  >
                    {isMr ? 'सर्व तालुके' : 'Show All'}
                  </button>
                </div>

                <div>
                  <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                    {isMr ? activeTalukaObj.nameMr : activeTalukaObj.nameEn}
                  </h2>
                  <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
                    {isMr ? 'मुख्यालय:' : 'HQ:'}{' '}
                    {isMr ? activeTalukaObj.headquartersMr : activeTalukaObj.headquartersEn} ·{' '}
                    {activeTalukaPlaces.length} {isMr ? 'ठिकाणे' : 'destinations'}
                  </p>
                </div>

                <p className="text-xs leading-relaxed text-slate-600 dark:text-zinc-300">
                  {isMr ? activeTalukaObj.significanceMr : activeTalukaObj.significanceEn}
                </p>

                <div className="border-t border-slate-200 dark:border-zinc-800 pt-3">
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                    {isMr ? 'या तालुक्यातील ठिकाणे' : 'Destinations in this Taluka'}
                  </h3>
                  <div className="flex flex-col gap-2">
                    {activeTalukaPlaces.slice(0, 12).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handlePlaceSelect(p)}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 px-3 py-2 text-left hover:border-slate-400 dark:hover:border-zinc-600 transition"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                            {isMr ? p.name_mr || p.name : p.name}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-zinc-400">{p.category}</div>
                        </div>
                        <span className="text-xs font-semibold text-slate-400 dark:text-zinc-500">→</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                    {isMr ? 'पुणे जिल्हा नकाशा मार्गदर्शक' : 'Pune District Explorer'}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-zinc-300">
                    {isMr
                      ? 'नकाशावर कोणत्याही तालुक्यावर किंवा ठिकाणावर क्लिक करा. ३डी आणि सॅटेलाइट लाइव्ह नकाशा दरम्यान स्विच करा.'
                      : 'Select any Taluka or destination pin on the map, or switch between 3D terrain and Satellite Live Map.'}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-center">
                  <div className="rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 p-3">
                    <div className="text-xl font-bold text-slate-900 dark:text-white">{PUNE_TALUKAS.length}</div>
                    <div className="text-[11px] text-slate-500 dark:text-zinc-400">{isMr ? 'तालुके' : 'Talukas'}</div>
                  </div>
                  <div className="rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 p-3">
                    <div className="text-xl font-bold text-emerald-700 dark:text-emerald-400">{allPlaces.length}</div>
                    <div className="text-[11px] text-slate-500 dark:text-zinc-400">{isMr ? 'ठिकाणे' : 'Places'}</div>
                  </div>
                </div>

                <div className="border-t border-slate-200 dark:border-zinc-800 pt-3">
                  <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                    {isMr ? 'झटपट तालुका निवडा' : 'Select Taluka'}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {PUNE_TALUKAS.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => handleTalukaSelect(t.id)}
                        className="rounded-md border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-zinc-300 hover:border-slate-400 dark:hover:border-zinc-600 transition"
                      >
                        {isMr ? t.nameMr : t.nameEn.replace(' Taluka', '')} ({talukaCounts[t.id] || 0})
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </aside>
        </div>
      </section>

      {/* Explore by Taluka */}
      <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6 border-t border-slate-200 dark:border-zinc-800">
        <div className="mb-5">
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            {isMr ? 'तालुक्यानुसार एक्सप्लोर करा' : 'Explore by Taluka'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-zinc-400">
            {isMr
              ? 'कोणत्याही तालुक्यावर क्लिक करून थेट नकाशावर पहा'
              : 'Select a taluka to focus the map and view its destinations'}
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
          {PUNE_TALUKAS.map((t) => {
            const isActive = selectedTaluka === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  handleTalukaSelect(t.id);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`rounded-xl border p-4 text-left transition ${
                  isActive
                    ? 'border-slate-900 bg-slate-50 dark:border-white dark:bg-zinc-900'
                    : 'border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 hover:border-slate-400 dark:hover:border-zinc-600'
                }`}
              >
                <div className="text-sm font-semibold text-slate-900 dark:text-white">
                  {isMr ? t.nameMr : t.nameEn.replace(' Taluka', '')}
                </div>
                <div className="mt-1 text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                  {talukaCounts[t.id] || 0} {isMr ? 'ठिकाणे' : 'places'}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Featured Destinations & My Journey */}
      <section className="mx-auto max-w-7xl px-4 pb-14 pt-4 sm:px-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            {isMr ? 'प्रमुख प्रमाणित ठिकाणे' : 'Featured Destinations'}
          </h2>
          <Link
            href="/journey"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-900 transition"
          >
            <Footprints size={14} />
            <span>{isMr ? 'माझी सफर (My Journey)' : 'Open My Journey'}</span>
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {featuredPlaces.map((p) => (
            <Link
              key={p.id}
              href={`/places/${p.slug}`}
              className="group overflow-hidden rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 hover:border-slate-400 dark:hover:border-zinc-600 transition flex flex-col"
            >
              {p.image_url && (
                <div className="h-40 w-full overflow-hidden bg-slate-100 dark:bg-zinc-900">
                  <img
                    src={p.image_url}
                    alt={isMr ? p.name_mr || p.name : p.name}
                    loading="lazy"
                    className="h-full w-full object-cover group-hover:scale-105 transition duration-300"
                  />
                </div>
              )}
              <div className="p-4 flex flex-col gap-1">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                  {p.category}
                </span>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {isMr ? p.name_mr || p.name : p.name}
                </h3>
                <p className="text-xs text-slate-600 dark:text-zinc-400 line-clamp-2">
                  {isMr ? p.description_mr || p.description : p.description}
                </p>
              </div>
            </Link>
          ))}
        </div>
      </section>
    </main>
  );
}
