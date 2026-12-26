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
import {
  Compass,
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
} from 'lucide-react';
import './experience.css';

const LivePuneDistrictMap = dynamic(
  () => import('@/components/experience/LivePuneDistrictMap'),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-full flex flex-col items-center justify-center bg-slate-950 text-slate-300 gap-3">
        <div className="w-10 h-10 rounded-full border-2 border-amber-400 border-t-transparent animate-spin" />
        <p className="text-sm font-medium">Loading Pune District Atlas…</p>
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

const MAP_MODES: Array<{ key: MapStyleKey; en: string; mr: string }> = [
  { key: 'dark', en: 'Atlas', mr: 'नकाशा' },
  { key: 'satellite', en: 'Satellite', mr: 'सॅटेलाइट' },
  { key: 'topo', en: 'Terrain', mr: 'भूरूप' },
  { key: 'model', en: '3D Terrain', mr: '३डी भूभाग' },
];

export default function ExperiencePage() {
  const { lang } = useLanguage();
  const isMr = lang === 'mr';

  const allPlaces = useMemo(() => getAllPlaces(), []);
  const mapRef = useRef<DistrictMapHandle | null>(null);
  const mapStageRef = useRef<HTMLDivElement | null>(null);

  const [currentStyle, setCurrentStyle] = useState<MapStyleKey>('dark');
  const [is3d, setIs3d] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [selectedTaluka, setSelectedTaluka] = useState('all');
  const [selectedPlace, setSelectedPlace] = useState<ExperiencePlace | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');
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

  const featuredPlaces = useMemo(
    () => allPlaces.slice(0, 6),
    [allPlaces]
  );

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
    <main className="min-h-screen bg-slate-950 text-slate-100">
      {/* Top Modern Atlas Header */}
      <section className="border-b border-slate-800/80 bg-gradient-to-b from-slate-900/90 to-slate-950 px-4 py-5 sm:px-6">
        <div className="mx-auto max-w-7xl flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-amber-400">
                <Compass size={14} />
                <span>
                  {isMr
                    ? `पुणे जिल्हा संवादी नकाशा · ${allPlaces.length} ठिकाणे · ${PUNE_TALUKAS.length} तालुके`
                    : `Pune District Interactive Atlas · ${allPlaces.length} Places · ${PUNE_TALUKAS.length} Talukas`}
                </span>
              </div>
              <h1 className="mt-1 text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
                {isMr ? 'नकाशापलीकडचे पुणे अनुभवा' : 'Discover Pune Beyond The Map'}
              </h1>
            </div>

            {/* Search & Quick Map Actions */}
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={isMr ? 'ठिकाण किंवा तालुका शोधा…' : 'Search places or talukas…'}
                  className="w-56 sm:w-64 rounded-xl border border-slate-700 bg-slate-900/90 py-2 pl-9 pr-3 text-sm text-white placeholder-slate-400 focus:border-amber-400 focus:outline-none"
                />
              </div>

              <button
                type="button"
                onClick={handleResetView}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:border-amber-400/60 hover:text-white transition"
              >
                <RotateCcw size={14} />
                <span>{isMr ? 'रीसेट' : 'Reset View'}</span>
              </button>

              <button
                type="button"
                onClick={handleToggleFullscreen}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:border-amber-400/60 hover:text-white transition"
              >
                {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                <span className="hidden sm:inline">{isFullscreen ? (isMr ? 'बाहेर पडा' : 'Exit') : (isMr ? 'पूर्ण स्क्रीन' : 'Fullscreen')}</span>
              </button>
            </div>
          </div>

          {/* Filter & Style Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Category Pills */}
            <div className="flex flex-wrap items-center gap-1.5">
              {CATEGORY_PILLS.map((cat) => {
                const active = selectedCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                      active
                        ? 'bg-amber-400 text-slate-950 shadow-sm'
                        : 'border border-slate-700/80 bg-slate-900/70 text-slate-300 hover:border-slate-500 hover:text-white'
                    }`}
                  >
                    {isMr ? cat.mr : cat.en}
                  </button>
                );
              })}
            </div>

            {/* Map Mode & Layer Controls */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-xl border border-slate-700/80 bg-slate-900 p-0.5">
                {MAP_MODES.map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => setCurrentStyle(m.key)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                      currentStyle === m.key
                        ? 'bg-slate-700 text-amber-300'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {isMr ? m.mr : m.en}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setIs3d((prev) => !prev)}
                className={`rounded-xl border px-2.5 py-1.5 text-xs font-bold transition ${
                  is3d
                    ? 'border-amber-400/50 bg-amber-400/15 text-amber-300'
                    : 'border-slate-700 bg-slate-900 text-slate-300'
                }`}
              >
                {is3d ? '3D' : '2D'}
              </button>

              <button
                type="button"
                onClick={() =>
                  setLayerState((prev) => ({
                    ...prev,
                    talukaBoundaries: !prev.talukaBoundaries,
                  }))
                }
                className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
                  layerState.talukaBoundaries
                    ? 'border-amber-400/50 bg-amber-400/10 text-amber-300'
                    : 'border-slate-700 bg-slate-900 text-slate-400'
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
          {/* Interactive Map Canvas (70% on desktop) */}
          <div className="lg:col-span-8 relative h-[520px] sm:h-[620px] rounded-2xl overflow-hidden border border-slate-800 bg-slate-900 shadow-2xl">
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
              is3d={is3d}
              lang={lang}
            />

            {/* Hover-Only Taluka Tooltip (No permanent labels on map) */}
            {hoveredTalukaDef && hoverTaluka && (
              <div
                className="pointer-events-none absolute z-30 rounded-xl border border-amber-400/60 bg-slate-950/90 px-3 py-1.5 text-xs shadow-lg backdrop-blur-md"
                style={{
                  left: Math.min(Math.max(12, hoverTaluka.x + 14), 520),
                  top: Math.max(12, hoverTaluka.y - 42),
                }}
              >
                <div className="font-bold text-amber-300">
                  {isMr ? hoveredTalukaDef.nameMr : hoveredTalukaDef.nameEn}
                </div>
                <div className="text-[11px] text-slate-300">
                  {talukaCounts[hoveredTalukaDef.id] || 0}{' '}
                  {isMr ? 'ठिकाणे · क्लिक करा' : 'places · Click to highlight'}
                </div>
              </div>
            )}

            {/* Subtle Helper Hint */}
            {!selectedPlace && selectedTaluka === 'all' && (
              <div className="pointer-events-none absolute bottom-3 left-3 z-20 rounded-xl border border-slate-700/80 bg-slate-950/80 px-3 py-1.5 text-xs text-slate-300 backdrop-blur-md">
                {isMr
                  ? 'कोणत्याही तालुक्यावर क्लिक करा — सीमा उजळेल व ठिकाणे दिसतील'
                  : 'Click any Taluka on the map to glow its border and explore its places'}
              </div>
            )}
          </div>

          {/* Right Glassmorphism Inspector Panel (30% on desktop) */}
          <aside className="lg:col-span-4 flex flex-col rounded-2xl border border-slate-800 bg-slate-900/75 p-5 backdrop-blur-md max-h-[620px] overflow-y-auto">
            {selectedPlace ? (
              <div className="flex flex-col gap-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full bg-amber-400/15 border border-amber-400/40 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                    {selectedPlace.category}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedPlace(null)}
                    aria-label="Close destination panel"
                    className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                  >
                    <X size={16} />
                  </button>
                </div>

                {selectedPlace.image_url && (
                  <div className="relative h-44 w-full overflow-hidden rounded-xl border border-slate-800 bg-slate-950">
                    <img
                      src={selectedPlace.image_url}
                      alt={isMr ? selectedPlace.name_mr || selectedPlace.name : selectedPlace.name}
                      className="h-full w-full object-cover"
                    />
                  </div>
                )}

                <div>
                  <h2 className="text-lg font-extrabold text-white">
                    {isMr ? selectedPlace.name_mr || selectedPlace.name : selectedPlace.name}
                  </h2>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-400">
                    <MapPin size={13} className="shrink-0 text-amber-400" />
                    <span>{isMr ? selectedPlace.address_mr || selectedPlace.address : selectedPlace.address}</span>
                  </p>
                </div>

                <p className="text-xs leading-relaxed text-slate-300">
                  {isMr
                    ? selectedPlace.description_mr || selectedPlace.description
                    : selectedPlace.description}
                </p>

                <div className="grid grid-cols-1 gap-2 rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs">
                  {selectedPlace.opening_hours && (
                    <div className="flex items-start gap-2 text-slate-300">
                      <Clock size={14} className="mt-0.5 shrink-0 text-amber-400" />
                      <span>{selectedPlace.opening_hours}</span>
                    </div>
                  )}
                  {selectedPlace.entry_fee && (
                    <div className="flex items-start gap-2 text-slate-300">
                      <Ticket size={14} className="mt-0.5 shrink-0 text-emerald-400" />
                      <span>{selectedPlace.entry_fee}</span>
                    </div>
                  )}
                </div>

                <div className="mt-1 flex flex-wrap gap-2">
                  <Link
                    href={`/places/${selectedPlace.slug}`}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2.5 text-xs font-extrabold text-slate-950 hover:bg-amber-300 transition"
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
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2.5 text-xs font-bold text-white hover:border-amber-400/50 transition"
                  >
                    <Navigation size={13} />
                    <span>{isMr ? 'मार्ग' : 'Directions'}</span>
                  </button>
                </div>
              </div>
            ) : activeTalukaObj ? (
              <div className="flex flex-col gap-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full bg-amber-400/15 border border-amber-400/40 px-2.5 py-0.5 text-[11px] font-bold text-amber-300">
                    {isMr ? 'निवडलेला तालुका' : 'Selected Taluka'}
                  </span>
                  <button
                    type="button"
                    onClick={handleResetView}
                    className="text-xs font-semibold text-slate-400 hover:text-white"
                  >
                    {isMr ? 'सर्व तालुके' : 'Show All'}
                  </button>
                </div>

                <div>
                  <h2 className="text-xl font-extrabold text-white">
                    {isMr ? activeTalukaObj.nameMr : activeTalukaObj.nameEn}
                  </h2>
                  <p className="mt-1 text-xs text-slate-400">
                    {isMr ? 'मुख्यालय:' : 'HQ:'}{' '}
                    {isMr ? activeTalukaObj.headquartersMr : activeTalukaObj.headquartersEn} ·{' '}
                    {activeTalukaPlaces.length} {isMr ? 'ठिकाणे' : 'destinations'}
                  </p>
                </div>

                <p className="text-xs leading-relaxed text-slate-300">
                  {isMr ? activeTalukaObj.significanceMr : activeTalukaObj.significanceEn}
                </p>

                <div className="border-t border-slate-800 pt-3">
                  <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                    {isMr ? 'या तालुक्यातील ठिकाणे' : 'Destinations in this Taluka'}
                  </h3>
                  <div className="flex flex-col gap-2">
                    {activeTalukaPlaces.slice(0, 12).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handlePlaceSelect(p)}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2 text-left hover:border-amber-400/50 transition"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold text-white">
                            {isMr ? p.name_mr || p.name : p.name}
                          </div>
                          <div className="text-[11px] text-slate-400">{p.category}</div>
                        </div>
                        <span className="text-xs font-bold text-amber-400">→</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-4">
                <div>
                  <h2 className="text-lg font-extrabold text-white">
                    {isMr ? 'पुणे जिल्हा नकाशा मार्गदर्शक' : 'Pune District Explorer'}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">
                    {isMr
                      ? 'नकाशावर कोणत्याही तालुक्यावर किंवा ठिकाणाच्या चिन्हावर क्लिक करा. निवडलेल्या तालुक्याची सीमा सोनेरी प्रकाशाने उजळेल.'
                      : 'Select any Taluka on the map or below to illuminate its border and browse its forts, temples, heritage wadas, and nature spots.'}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-center">
                  <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                    <div className="text-xl font-extrabold text-amber-300">{PUNE_TALUKAS.length}</div>
                    <div className="text-[11px] text-slate-400">{isMr ? 'तालुके' : 'Talukas'}</div>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                    <div className="text-xl font-extrabold text-emerald-400">{allPlaces.length}</div>
                    <div className="text-[11px] text-slate-400">{isMr ? 'ठिकाणे' : 'Places'}</div>
                  </div>
                </div>

                <div className="border-t border-slate-800 pt-3">
                  <div className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                    {isMr ? 'झटपट तालुका निवडा' : 'Quick Select Taluka'}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {PUNE_TALUKAS.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => handleTalukaSelect(t.id)}
                        className="rounded-lg border border-slate-800 bg-slate-950/70 px-2.5 py-1 text-[11px] font-semibold text-slate-300 hover:border-amber-400/60 hover:text-amber-300 transition"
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

      {/* Section 3: Explore by Taluka */}
      <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6 border-t border-slate-900">
        <div className="mb-5 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-extrabold text-white">
              {isMr ? 'तालुक्यानुसार एक्सप्लोर करा' : 'Explore by Taluka'}
            </h2>
            <p className="text-xs text-slate-400">
              {isMr
                ? 'कोणत्याही तालुक्यावर क्लिक करून थेट नकाशावर पहा'
                : 'Click a region card to highlight its glowing border and focus the map'}
            </p>
          </div>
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
                className={`rounded-2xl border p-4 text-left transition ${
                  isActive
                    ? 'border-amber-400 bg-amber-400/10 shadow-lg shadow-amber-500/10'
                    : 'border-slate-800 bg-slate-900/60 hover:border-amber-400/50 hover:bg-slate-900'
                }`}
              >
                <div className="text-sm font-bold text-white">
                  {isMr ? t.nameMr : t.nameEn.replace(' Taluka', '')}
                </div>
                <div className="mt-1 text-xs text-amber-300 font-semibold">
                  {talukaCounts[t.id] || 0} {isMr ? 'ठिकाणे' : 'places'}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Section 4: Featured Destinations & My Journey */}
      <section className="mx-auto max-w-7xl px-4 pb-14 pt-4 sm:px-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-extrabold text-white">
            {isMr ? 'प्रमुख प्रमाणित ठिकाणे' : 'Featured Verified Destinations'}
          </h2>
          <Link
            href="/journey"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-bold text-amber-300 hover:border-amber-400/60 transition"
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
              className="group overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/70 hover:border-amber-400/50 transition flex flex-col"
            >
              {p.image_url && (
                <div className="h-40 w-full overflow-hidden bg-slate-950">
                  <img
                    src={p.image_url}
                    alt={isMr ? p.name_mr || p.name : p.name}
                    loading="lazy"
                    className="h-full w-full object-cover group-hover:scale-105 transition duration-300"
                  />
                </div>
              )}
              <div className="p-4 flex flex-col gap-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                  {p.category}
                </span>
                <h3 className="text-sm font-extrabold text-white">
                  {isMr ? p.name_mr || p.name : p.name}
                </h3>
                <p className="text-xs text-slate-400 line-clamp-2">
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
